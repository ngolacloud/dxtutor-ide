//! What the host does with a finished turn (ADR-0012 B2): the turn's report for the UI and the Project, and Auto
//! mode's validation — the checks after the provisional changes, and undoing them when the checks got worse. Moved
//! from `codev_agent.rs` unchanged.

use super::*;

/// The turn's report (HARNESS-07): sent to the UI and kept in the project database with
/// the turn's issue — only when the turn did something (changed files, ran commands).
pub(super) fn report_turn(
    s: &Session,
    log: tutor_agent::report::TurnLog,
    emit: &dyn Fn(AgentEvent),
) {
    if !log.worth_reporting() {
        return;
    }
    let todos = s.flow.todos.lock().unwrap().clone();
    let markdown = log.markdown(&todos, now_ms() as u64);
    let title = log.title();
    emit(AgentEvent::Report {
        title: title.clone(),
        markdown: markdown.clone(),
    });
    if let Some(db) = &s.change_log {
        let issue = s.issue_key.lock().unwrap().clone();
        // ADR-0022 W1: with the plan the person approved, for whoever takes the issue up after this session
        let plan = s
            .flow
            .plan
            .lock()
            .unwrap()
            .as_ref()
            .map(|p| s.redactor.mask(p.text.trim()));
        let markdown = match plan.filter(|p| !p.is_empty() && issue.is_some()) {
            Some(p) => format!("{markdown}\n\n{}\n{p}", crate::board::PLAN_HEAD),
            None => markdown,
        };
        let root = s.board_root.display().to_string();
        let r = tutor_board::project::ProjectStore::open(db).and_then(|mut st| {
            let id = s
                .log
                .lock()
                .unwrap()
                .as_ref()
                .map(|l| l.path().display().to_string())
                .unwrap_or_default();
            st.record_artifact(&root, &id, issue.as_deref(), &title, &markdown, now_ms())
                .map_err(|e| e.message)
        });
        if let Err(e) = r {
            emit(AgentEvent::Notice {
                text: text::report_not_saved(e),
            });
        }
    }
}

/// How many times the agent may fix what its changes broke before they are undone.
pub(super) const MAX_REPAIRS: u32 = 2;

fn said(broken: &[Check]) -> String {
    broken
        .iter()
        .map(|c| format!("`{}` ({})", c.command, c.summary))
        .collect::<Vec<_>>()
        .join("; ")
}

/// What the model is told to fix its own changes: the checks that broke, with the end of what they wrote.
pub(super) fn repair_note(broken: &[Check], left: u32) -> String {
    let outputs: String = broken
        .iter()
        .filter(|c| !c.output.is_empty())
        .map(|c| format!("\n\n`{}`:\n{}", c.command, c.output))
        .collect();
    let after = if left == 0 {
        "Esta é a última tentativa: se continuar a falhar, os ficheiros voltam ao estado de antes do turno."
    } else {
        "Se não ficar resolvido, os ficheiros voltam ao estado de antes do turno."
    };
    format!(
        "[harness] As tuas alterações partiram o que antes passava: {}. Corrige agora a causa, com a alteração mais \
         pequena que resolve; não mudes nem apagues testes para os fazer passar, a não ser que o pedido mude o que eles \
         provam. {after} Acaba com uma resposta escrita: o que falhou e como ficou.{outputs}",
        said(broken)
    )
}

/// Auto mode, end of turn: runs the checks again. If a check that passed before the turn
/// now fails, the files go back to the turn's checkpoint and the provisional hunks are
/// rejected (`by: validation`); the model hears about it in its next message.
pub(super) fn validate(s: &Session, turn: AutoTurn, emit: &dyn Fn(AgentEvent)) {
    let baseline = turn.baseline.unwrap_or_default();
    if s.agent.ctx.cancel.load(Ordering::Relaxed) {
        emit(AgentEvent::Validation {
            status: ValidationStatus::Skipped,
            checks: vec![],
            baseline,
            accepted: false,
        });
        emit(AgentEvent::Notice {
            text: if turn.repairs > 0 {
                *s.flow.finished.lock().unwrap() = None;
                text::stopped_while_fixing()
            } else {
                text::stopped_unvalidated()
            },
        });
        return;
    }
    let after = turn.checked.unwrap_or_else(|| {
        emit(AgentEvent::Validation {
            status: ValidationStatus::Running,
            checks: vec![],
            baseline: baseline.clone(),
            accepted: false,
        });
        hunks::run_checks(&s.checks, &s.agent.ctx, s.sandbox.as_deref())
    });
    let broken = hunks::broke(&baseline, &after);
    if broken.is_empty() {
        emit(AgentEvent::Validation {
            status: ValidationStatus::Passed,
            checks: after,
            baseline,
            accepted: false,
        });
        record_change_sets(s, &turn.provisional_meta, "validation", emit);
        return;
    }
    let mut what = said(&broken);
    if turn.repairs > 0 {
        let n = turn.repairs;
        what = text::after_attempts(&what, n);
    }
    let restored = match (turn.checkpoint, s.agent.checkpoints.as_ref()) {
        (Some(cp), Some(cps)) => cps.restore(cp),
        _ => Err(text::no_turn_checkpoint()),
    };
    // the work the agent called finished is not there any more, or does not pass: the issue does not go to Review
    let unfinished = s.flow.finished.lock().unwrap().take().is_some();
    if restored.is_ok() {
        for hunk in &turn.provisional {
            emit(AgentEvent::HunkRejected {
                hunk: hunk.clone(),
                by: RejectedBy::Validation,
                reason: text::validation_failed(&what),
            });
        }
    }
    emit(AgentEvent::Validation {
        status: ValidationStatus::Failed,
        checks: after,
        baseline,
        accepted: false,
    });
    let (human, model) = match restored {
        Ok(_) => (
            text::validation_undone(&what),
            format!(
                "A validação automática falhou depois das tuas alterações ({what}) e os ficheiros \
                 foram repostos como estavam antes do turno: volta a lê-los antes de continuar."
            ),
        ),
        Err(e) => (
            text::validation_kept(&what, e),
            format!(
                "A validação automática falhou depois das tuas alterações ({what}); as alterações \
                 continuam no disco."
            ),
        ),
    };
    emit(AgentEvent::Notice { text: human });
    if unfinished {
        emit(AgentEvent::Notice {
            text: text::issue_not_done(),
        });
    }
    s.notes.lock().unwrap().push(model);
}
