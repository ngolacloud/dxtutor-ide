//! ADR-0010 A2b: the audit row of each decision about the blocks an ACP agent wants to write
//! ([`crate::acp_host`]) — the agent, the file, the lines, what was accepted and who decided — in the same log
//! as the Co-Dev's own writes. The row is written BEFORE the accepted blocks reach the disk (or the agent is
//! allowed to write them); when it cannot be written, the change is refused.

use std::path::Path;
use std::sync::Arc;

use tutor_agent::agent::Decision;
use tutor_board::project::{AuditEntry, ProjectStore};

/// Where the rows go (the Project store; the tests collect them). `Err`: not recorded.
pub type ReviewLog = Arc<dyn Fn(&Reviewed) -> Result<(), String> + Send + Sync>;

/// One decided review.
#[derive(Debug, Clone, PartialEq)]
pub struct Reviewed {
    /// relative to the folder
    pub path: String,
    /// the lines of its blocks (`3-4,9-9`), as in the Co-Dev's rows
    pub lines: Option<String>,
    pub accepted: usize,
    pub rejected: usize,
    /// `allowed`, `partial` or `denied`, as in the Co-Dev's rows
    pub outcome: &'static str,
    /// why the blocks were rejected
    pub reason: Option<String>,
    /// the run stopped before anyone decided
    pub cancelled: bool,
}

impl Reviewed {
    /// The row of `decision` about `path`. `whole`: the agent writes the edit itself, all of it or nothing, so
    /// one rejected block denies it. `None`: not a decision about blocks.
    pub fn of(
        path: &str,
        lines: Option<String>,
        decision: &Decision,
        whole: bool,
    ) -> Option<Reviewed> {
        let (accepted, rejected, reason, cancelled) = match decision {
            Decision::Hunks {
                accepted, rejected, ..
            } => {
                let mut why: Vec<&str> = vec![];
                for (_, r) in rejected {
                    if !why.contains(&r.as_str()) {
                        why.push(r);
                    }
                }
                let why = why.join("; ");
                (
                    accepted.len(),
                    rejected.len(),
                    (!why.is_empty()).then_some(why),
                    false,
                )
            }
            Decision::Deny(_, why) => (0, 0, Some(why.clone()), true),
            _ => return None,
        };
        let outcome = match (accepted, rejected) {
            (0, _) => "denied",
            (_, 0) => "allowed",
            _ if whole => "denied",
            _ => "partial",
        };
        Some(Reviewed {
            path: path.into(),
            lines,
            accepted,
            rejected,
            outcome,
            reason,
            cancelled,
        })
    }
}

/// The row as the log keeps it: `acp`/`hunks.review`, beside the agent's `acp`/`mcp.<action>`. The secrets are
/// masked here (a reason is free text, a file may be named after anything).
fn entry(
    agent: &str,
    r: &Reviewed,
    actor: &str,
    now: i64,
    redactor: &tutor_agent::redact::Redactor,
) -> AuditEntry {
    let clip = |s: &str| redactor.mask(&s.chars().take(2000).collect::<String>());
    AuditEntry {
        at: now,
        session: format!("acp:{agent}"),
        event: "call".into(),
        origin: "chat".into(),
        actor: actor.to_string(),
        mode: "manual".into(),
        tool: Some("acp".into()),
        call: Some("hunks.review".into()),
        path: Some(clip(&r.path)),
        lines: r.lines.clone(),
        command: Some(format!(
            "agent {agent}: {} accepted, {} rejected",
            r.accepted, r.rejected
        )),
        verdict: Some("ask".into()),
        outcome: Some(r.outcome.into()),
        decided_by: Some(if r.cancelled {
            "cancel".into()
        } else {
            format!("human:{actor}")
        }),
        decided_at: Some(now),
        reason: r.reason.as_deref().map(clip),
        ..AuditEntry::default()
    }
}

/// The log of the runs of `agent` in `root`: the folder's Project store in the app's data folder `data`.
/// Without a data folder nothing can be recorded, so every change is refused.
pub fn project_log(agent: &str, root: &Path, data: Option<&Path>) -> ReviewLog {
    let agent = agent.to_string();
    let root = root.display().to_string();
    let db = data.map(|d| d.join("board.sqlite3"));
    Arc::new(move |r| {
        let db = db.as_ref().ok_or("the app has no data folder")?;
        let mut store = ProjectStore::open(db)?;
        let redactor = crate::place::Place {
            root: root.clone(),
            board: root.clone(),
        }
        .redactor();
        let e = entry(
            &agent,
            r,
            &crate::board::actor(&root),
            crate::board::now_ms(),
            &redactor,
        );
        store.record_audit(&root, &e).map_err(|e| e.message)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tutor_agent::agent::DeniedBy;

    fn hunks(accepted: &[&str], rejected: &[(&str, &str)]) -> Decision {
        Decision::Hunks {
            accepted: accepted.iter().map(|x| x.to_string()).collect(),
            rejected: rejected
                .iter()
                .map(|(h, r)| (h.to_string(), r.to_string()))
                .collect(),
            provisional: false,
        }
    }

    #[test]
    fn the_outcome_says_what_reaches_the_disk() {
        let of = |d: &Decision, whole| Reviewed::of("a.rs", None, d, whole).unwrap();
        assert_eq!(of(&hunks(&["1", "2"], &[]), false).outcome, "allowed");
        let partial = of(&hunks(&["1"], &[("2", "no"), ("3", "no")]), false);
        assert_eq!(
            (partial.outcome, partial.accepted, partial.rejected),
            ("partial", 1, 2)
        );
        assert_eq!(partial.reason.as_deref(), Some("no"));
        // the agent writes its edit whole: one rejected block and nothing is written
        assert_eq!(of(&hunks(&["1"], &[("2", "no")]), true).outcome, "denied");
        assert_eq!(of(&hunks(&[], &[("1", "no")]), false).outcome, "denied");
        let stopped = of(
            &Decision::Deny(DeniedBy::Rule, "the run stopped".into()),
            false,
        );
        assert!(stopped.cancelled && stopped.outcome == "denied");
    }

    #[test]
    fn the_row_goes_to_the_project_log_with_the_agent_and_without_secrets() {
        let (root, data) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        std::fs::write(
            root.path().join(".env"),
            "DB_PASSWORD=s3cr3t-of-the-folder\n",
        )
        .unwrap();
        let log = project_log("gemini-cli", root.path(), Some(data.path()));
        let d = hunks(&["1"], &[("2", "it prints s3cr3t-of-the-folder")]);
        log(&Reviewed::of("src/a.rs", Some("3-4,9-9".into()), &d, false).unwrap()).unwrap();
        let st = ProjectStore::open(&data.path().join("board.sqlite3")).unwrap();
        let rows = st.audit(&root.path().display().to_string(), None).unwrap();
        assert_eq!(rows.len(), 1);
        let r = &rows[0];
        assert_eq!(
            (r.tool.as_deref(), r.call.as_deref(), r.path.as_deref()),
            (Some("acp"), Some("hunks.review"), Some("src/a.rs"))
        );
        assert_eq!(r.lines.as_deref(), Some("3-4,9-9"));
        assert_eq!(r.outcome.as_deref(), Some("partial"));
        assert_eq!(
            r.command.as_deref(),
            Some("agent gemini-cli: 1 accepted, 1 rejected")
        );
        assert!(r.decided_by.as_deref().unwrap().starts_with("human:"));
        assert!(!r.reason.as_deref().unwrap().contains("s3cr3t"), "{r:?}");
        // no data folder: nothing can be recorded
        let none = project_log("gemini-cli", root.path(), None);
        assert!(none(&Reviewed::of("a", None, &d, false).unwrap()).is_err());
    }
}
