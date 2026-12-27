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
                text: format!("não foi possível guardar o relatório do turno: {e}"),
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
                "Auto: paraste enquanto o Co-Dev corrigia o que as alterações partiram; ficam no disco e os testes ou o \
                 lint podem estar a falhar (podes voltar ao checkpoint do turno)."
            } else {
                "Auto: a validação não correu porque paraste o turno; as alterações provisórias \
                 ficam no disco (podes voltar ao checkpoint do turno)."
            }
            .into(),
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
        what.push_str(&format!(
            ", depois de {n} tentativa{} de correcção",
            if n == 1 { "" } else { "s" }
        ));
    }
    let restored = match (turn.checkpoint, s.agent.checkpoints.as_ref()) {
        (Some(cp), Some(cps)) => cps.restore(cp),
        _ => Err("este turno não tem checkpoint".to_string()),
    };
    // the work the agent called finished is not there any more, or does not pass: the issue does not go to Review
    let unfinished = s.flow.finished.lock().unwrap().take().is_some();
    if restored.is_ok() {
        for hunk in &turn.provisional {
            emit(AgentEvent::HunkRejected {
                hunk: hunk.clone(),
                by: RejectedBy::Validation,
                reason: format!("a validação falhou: {what}"),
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
            format!("Auto: a validação falhou ({what}); os ficheiros voltaram ao estado de antes do turno."),
            format!(
                "A validação automática falhou depois das tuas alterações ({what}) e os ficheiros \
                 foram repostos como estavam antes do turno: volta a lê-los antes de continuar."
            ),
        ),
        Err(e) => (
            format!("Auto: a validação falhou ({what}) e não foi possível repor os ficheiros: {e}. Revê as alterações."),
            format!(
                "A validação automática falhou depois das tuas alterações ({what}); as alterações \
                 continuam no disco."
            ),
        ),
    };
    emit(AgentEvent::Notice { text: human });
    if unfinished {
        emit(AgentEvent::Notice {
            text: "A issue não foi dada como acabada: o trabalho dela não passou na validação."
                .into(),
        });
    }
    s.notes.lock().unwrap().push(model);
}
