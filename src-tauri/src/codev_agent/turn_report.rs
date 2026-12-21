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
        });
        emit(AgentEvent::Notice {
            text: "Auto: a validação não correu porque paraste o turno; as alterações provisórias \
                   ficam no disco (podes voltar ao checkpoint do turno)."
                .into(),
        });
        return;
    }
    emit(AgentEvent::Validation {
        status: ValidationStatus::Running,
        checks: vec![],
        baseline: baseline.clone(),
    });
    let after = hunks::run_checks(&s.checks, &s.agent.ctx, s.sandbox.as_deref());
    let broken = hunks::broke(&baseline, &after);
    if broken.is_empty() {
        emit(AgentEvent::Validation {
            status: ValidationStatus::Passed,
            checks: after,
            baseline,
        });
        record_change_sets(s, &turn.provisional_meta, "validation", emit);
        return;
    }
    let what = broken
        .iter()
        .map(|c| format!("`{}` ({})", c.command, c.summary))
        .collect::<Vec<_>>()
        .join("; ");
    let restored = match (turn.checkpoint, s.agent.checkpoints.as_ref()) {
        (Some(cp), Some(cps)) => cps.restore(cp),
        _ => Err("este turno não tem checkpoint".to_string()),
    };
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
    s.notes.lock().unwrap().push(model);
}
