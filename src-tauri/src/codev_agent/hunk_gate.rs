//! What the host does with a call that carries hunks (ADR-0012 B2): the gate that decides between refusing,
//! writing provisionally and asking the person, and the record of the accepted hunks in the Project. Moved from
//! `codev_agent.rs` unchanged.

use super::*;

/// Records accepted hunks in the project database (a failure is a notice, never fatal).
pub(super) fn record_change_sets(
    s: &Session,
    metas: &[(String, HunkMeta)],
    decided_by: &str,
    emit: &dyn Fn(AgentEvent),
) {
    let Some(db) = &s.change_log else { return };
    if metas.is_empty() {
        return;
    }
    let issue = s.issue_key.lock().unwrap().clone();
    let root = s.board_root.display().to_string();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let r = tutor_board::project::ProjectStore::open(db).and_then(|mut st| {
        for (hunk, m) in metas {
            let cs = tutor_board::project::NewChangeSet {
                session: String::new(),
                call: m.call.clone(),
                hunk: hunk.clone(),
                path: m.path.clone(),
                start: m.start,
                end: m.end,
                added: m.added,
                removed: m.removed,
                decided_by: decided_by.to_string(),
                issue_key: issue.clone(),
            };
            st.record_change_set(&root, &cs, now)
                .map_err(|e| e.message)?;
        }
        Ok(())
    });
    if let Err(e) = r {
        emit(AgentEvent::Notice {
            text: format!("não foi possível registar as alterações no Project: {e}"),
        });
    }
}

/// How the host treats a call that carries hunks (RF-CODEV-STREAM §5; D1, D2).
#[derive(Debug, Clone, PartialEq)]
pub enum HunkGate {
    Deny(String),
    /// Auto: write now, validate at the end of the turn.
    Provisional,
    /// The human decides each hunk. `degraded`: Auto without a way to validate.
    Review {
        reason: String,
        degraded: bool,
    },
}

/// The policy's verdict, applied to a call with hunks. Rules that allow `edit` always do
/// not skip the review in Manual/Assist; protected files are reviewed even in Auto (the
/// policy asks for them); Auto applies provisionally only when it can validate and undo.
pub fn hunk_gate(verdict: Verdict, mode: Mode, can_validate: bool) -> HunkGate {
    let review = |r: &str, degraded| HunkGate::Review {
        reason: r.to_string(),
        degraded,
    };
    match verdict {
        Verdict::Deny { reason } => HunkGate::Deny(reason),
        Verdict::Ask { reason, .. } => HunkGate::Review {
            reason,
            degraded: false,
        },
        Verdict::Allow => match mode {
            Mode::Auto if can_validate => HunkGate::Provisional,
            Mode::Auto => review(
                "modo Auto sem validação automática (comando de testes ou lint e repositório \
                 git): revês cada alteração neste turno",
                true,
            ),
            Mode::Assist => review("modo Assistido: aceitas cada alteração no editor", false),
            Mode::Manual => review("modo Manual: aceitas cada alteração no editor", false),
        },
    }
}
