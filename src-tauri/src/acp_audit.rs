//! ADR-0010 A2b: the audit row of each decision about the blocks an ACP agent wants to write
//! ([`crate::acp_host`]) — the agent, the file, the lines, what was accepted and who decided — in the same log
//! as the Co-Dev's own writes. The row is written BEFORE the accepted blocks reach the disk (or the agent is
//! allowed to write them); when it cannot be written, the change is refused. A2c: the same for the answer to a
//! plain permission (running a command, a fetch): recorded before the agent gets it, or it is refused.

use std::path::Path;
use std::sync::Arc;

use serde_json::Value;
use tutor_agent::acp::PermissionOption;
use tutor_agent::agent::Decision;
use tutor_board::project::{AuditEntry, ProjectStore};

/// Where the rows go (the Project store; the tests collect them). `Err`: not recorded.
pub type DecisionLog = Arc<dyn Fn(&Decided) -> Result<(), String> + Send + Sync>;

/// What a person decided about an agent.
#[derive(Debug, Clone, PartialEq)]
pub enum Decided {
    /// the blocks of an edit
    Review(Reviewed),
    /// a plain permission
    Permission(Answered),
}

/// One answered `session/request_permission` that was not an edit shown as blocks.
#[derive(Debug, Clone, PartialEq)]
pub struct Answered {
    /// the kind the agent gives it (`execute`, `fetch`…)
    pub kind: String,
    pub title: String,
    /// the command of a call that runs one
    pub command: Option<String>,
    /// relative to the folder
    pub path: Option<String>,
    /// the option chosen, by its name and kind (`Allow (allow_once)`); `None`: none of them
    pub option: Option<String>,
    pub allowed: bool,
    /// the run stopped before anyone answered
    pub cancelled: bool,
    /// nobody was asked: the rules of the mode decided (dxtutor's own final check)
    pub by_rule: bool,
}

impl Answered {
    /// The row of the answer to the permission for `call`. `title`: the one the call was announced with, for a
    /// request that does not repeat it. `path` is already relative.
    pub fn of(
        call: &Value,
        title: Option<String>,
        path: Option<String>,
        option: Option<&PermissionOption>,
        cancelled: bool,
    ) -> Answered {
        let text = |v: &Value| {
            v.as_str()
                .filter(|s| !s.trim().is_empty())
                .map(str::to_string)
        };
        let input = &call["rawInput"]["command"];
        Answered {
            kind: text(&call["kind"]).unwrap_or_else(|| "other".into()),
            title: text(&call["title"]).or(title).unwrap_or_default(),
            // a line, or the program and its arguments
            command: text(input).or_else(|| {
                let words: Vec<&str> = input.as_array()?.iter().filter_map(Value::as_str).collect();
                (!words.is_empty()).then(|| words.join(" "))
            }),
            path,
            option: option.map(|o| format!("{} ({})", o.name, o.kind)),
            // a kind this version does not know lets something happen, for all it can tell
            allowed: option.is_some_and(|o| !o.kind.starts_with("reject")),
            cancelled,
            by_rule: false,
        }
    }

    fn outcome(&self) -> &'static str {
        if self.allowed {
            "allowed"
        } else {
            "denied"
        }
    }
}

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

/// The row as the log keeps it: `acp`/`hunks.review` or `acp`/`permission`, beside the agent's
/// `acp`/`mcp.<action>`. The secrets are masked here (a reason, a title and a command are free text, a file may
/// be named after anything).
fn entry(
    agent: &str,
    d: &Decided,
    actor: &str,
    now: i64,
    redactor: &tutor_agent::redact::Redactor,
) -> AuditEntry {
    // masked first: cutting could leave half a secret, which no longer looks like one
    let clip = |s: &str| redactor.mask(s).chars().take(2000).collect::<String>();
    let base = AuditEntry {
        at: now,
        session: format!("acp:{agent}"),
        event: "call".into(),
        origin: "chat".into(),
        actor: actor.to_string(),
        mode: "manual".into(),
        tool: Some("acp".into()),
        verdict: Some("ask".into()),
        decided_at: Some(now),
        ..AuditEntry::default()
    };
    let by = |cancelled: bool| {
        Some(if cancelled {
            "cancel".into()
        } else {
            format!("human:{actor}")
        })
    };
    match d {
        Decided::Review(r) => AuditEntry {
            call: Some("hunks.review".into()),
            path: Some(clip(&r.path)),
            lines: r.lines.clone(),
            command: Some(format!(
                "agent {agent}: {} accepted, {} rejected",
                r.accepted, r.rejected
            )),
            outcome: Some(r.outcome.into()),
            decided_by: by(r.cancelled),
            reason: r.reason.as_deref().map(clip),
            ..base
        },
        Decided::Permission(p) => {
            // the answer first: a long command never pushes it out of the row
            let mut what = format!(
                "agent {agent}: {} → {} «{}»",
                p.kind,
                p.option.as_deref().unwrap_or("no option"),
                p.title
            );
            if let Some(c) = p.command.as_deref().filter(|c| !p.title.contains(*c)) {
                what.push_str(&format!(": {c}"));
            }
            AuditEntry {
                call: Some("permission".into()),
                path: p.path.as_deref().map(clip),
                command: Some(clip(&what)),
                outcome: Some(p.outcome().into()),
                decided_by: if p.by_rule {
                    Some("rule".into())
                } else {
                    by(p.cancelled)
                },
                ..base
            }
        }
    }
}

/// The log of the runs of `agent` in `root`: the folder's Project store in the app's data folder `data`.
/// Without a data folder nothing can be recorded, so every change is refused.
pub fn project_log(agent: &str, root: &Path, data: Option<&Path>) -> DecisionLog {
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

/// ADR-0010 G2a: the accepted blocks of a run of `agent` that works on `issue`, as change sets of the Project (the
/// same rows the Co-Dev's own accepted hunks make, so the issue counts them). Without a data folder, nothing.
pub fn project_changes(
    agent: &str,
    root: &Path,
    data: Option<&Path>,
    issue: &str,
) -> crate::acp_host::ChangeLog {
    let session = format!("acp:{agent}");
    let root = root.display().to_string();
    let issue = issue.to_string();
    let db = data.map(|d| d.join("board.sqlite3"));
    Arc::new(move |changed| {
        let db = db.as_ref().ok_or("the app has no data folder")?;
        let mut store = ProjectStore::open(db)?;
        let now = crate::board::now_ms();
        for c in changed {
            let n = |v: usize| u32::try_from(v).unwrap_or(u32::MAX);
            let cs = tutor_board::project::NewChangeSet {
                session: session.clone(),
                call: c.call.clone(),
                hunk: c.hunk.clone(),
                path: c.path.clone(),
                start: n(c.start),
                end: n(c.end),
                added: n(c.added),
                removed: n(c.removed),
                decided_by: "human".into(),
                issue_key: Some(issue.clone()),
            };
            store
                .record_change_set(&root, &cs, now)
                .map_err(|e| e.message)?;
        }
        Ok(())
    })
}

/// ADR-0010 G2b: the file claims of a run on `issue` — the same table the Co-Dev's sessions use, under the
/// folder's repository (`root`), so a v2 session and an ACP run never change the same file at once. `at` is the
/// tree the run edits (its paths are relative to it).
pub fn project_claims(
    root: &Path,
    at: &Path,
    data: Option<&Path>,
    issue: &str,
) -> crate::acp_host::ClaimGate {
    let (top, pre) = crate::codev_agent::claim_scope(root);
    // in a worktree the paths are the worktree's, which mirrors the repository from its top
    let pre = if at == root { pre } else { String::new() };
    let issue = issue.to_string();
    let db = data.map(|d| d.join("board.sqlite3"));
    Arc::new(move |run, rel| {
        let db = db.as_ref().ok_or("sem base do Project")?;
        let who = tutor_board::project::claims::Claimant {
            session: &crate::acp_host::claimant(run),
            issue: Some(&issue),
            pid: std::process::id(),
        };
        let path = format!("{pre}{rel}");
        match ProjectStore::open(db)?
            .claim(
                &top,
                &path,
                &who,
                crate::board::now_ms(),
                &crate::codev_agent::claim_abandoned,
            )
            .map_err(|e| e.message)?
        {
            tutor_board::project::claims::Outcome::Claimed { .. } => Ok(()),
            tutor_board::project::claims::Outcome::Held(c) => {
                let by = match &c.issue {
                    Some(k) => format!("pelo Co-Dev da issue {k} (sessão {})", c.session),
                    None => format!("pela sessão Co-Dev {}", c.session),
                };
                Err(format!(
                    "{rel} está reservado {by}: outro Co-Dev não o muda enquanto essa sessão estiver aberta"
                ))
            }
        }
    })
}

/// ADR-0010 G2b: the end of a run on an issue — its claims go back; its `worktree` (if any, and unless kept) is
/// removed when clean and no other open session works there, kept otherwise; the removal is audited.
pub fn project_close(
    agent: &str,
    root: &Path,
    worktree: Option<&Path>,
    data: Option<&Path>,
) -> crate::acp_host::CloseHook {
    let (agent, root) = (agent.to_string(), root.to_path_buf());
    let worktree = worktree.map(Path::to_path_buf);
    let db = data.map(|d| d.join("board.sqlite3"));
    Arc::new(move |run, keep| {
        let Some(db) = db.as_ref() else { return };
        if let Ok(mut st) = ProjectStore::open(db) {
            let top = crate::codev_agent::claim_scope(&root).0;
            let _ = st.release_session_claims(&top, &crate::acp_host::claimant(run));
        }
        let Some(wt) = worktree.as_deref().filter(|_| !keep) else {
            return;
        };
        let _guard = crate::codev_agent::worktree_lock()
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        let mine = crate::codev_agent::worktree_top(wt);
        let shared = crate::codev_agent::live_sessions().iter().any(|o| {
            o.worktree
                .as_deref()
                .is_some_and(|w| crate::codev_agent::worktree_top(Path::new(w)) == mine)
        }) || crate::acp_host::running_in(wt).is_some();
        let (outcome, command, reason) = if shared {
            (
                "kept",
                None,
                Some("outra sessão aberta trabalha nesta worktree".to_string()),
            )
        } else {
            let top = crate::place::git_top(&root).unwrap_or_else(|| root.clone());
            match tutor_eval::gitwork::codev::remove_at(&top, wt) {
                Ok(r) if r.removed => ("removed", Some(r.command), None),
                Ok(r) => (
                    "kept",
                    Some(r.command),
                    Some(format!("alterações por commitar: {}", r.dirty.join(", "))),
                ),
                Err(e) => ("failed", None, Some(e)),
            }
        };
        let board = root.display().to_string();
        let now = crate::board::now_ms();
        let e = AuditEntry {
            at: now,
            session: format!("acp:{agent}"),
            event: "call".into(),
            origin: "chat".into(),
            actor: crate::board::actor(&board),
            mode: "manual".into(),
            tool: Some("git".into()),
            call: Some("worktree".into()),
            path: Some(wt.display().to_string()),
            command,
            outcome: Some(outcome.into()),
            decided_by: Some("policy".into()),
            decided_at: Some(now),
            reason,
            ..AuditEntry::default()
        };
        if let Ok(mut st) = ProjectStore::open(db) {
            let _ = st.record_audit(&board, &e);
        }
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
        let review = |p: &str, lines: Option<String>| {
            Decided::Review(Reviewed::of(p, lines, &d, false).unwrap())
        };
        log(&review("src/a.rs", Some("3-4,9-9".into()))).unwrap();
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
        assert!(none(&review("a", None)).is_err());
    }

    #[test]
    fn g2a_the_accepted_blocks_of_an_issue_are_its_change_sets() {
        let (root, data) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let changes = project_changes("claude-code", root.path(), Some(data.path()), "DX-7");
        let c = crate::acp_host::Changed {
            call: "w1".into(),
            hunk: "w1:1".into(),
            path: "src/a.rs".into(),
            start: 3,
            end: 4,
            added: 2,
            removed: 1,
        };
        changes(std::slice::from_ref(&c)).unwrap();
        let st = ProjectStore::open(&data.path().join("board.sqlite3")).unwrap();
        let groups = st
            .change_sets_since(&root.path().display().to_string(), 0)
            .unwrap();
        assert_eq!(groups.len(), 1, "{groups:?}");
        assert_eq!(groups[0].issue_key.as_deref(), Some("DX-7"));
        let r = &groups[0].rows[0];
        assert_eq!(
            (
                r.session.as_str(),
                r.path.as_str(),
                r.start,
                r.end,
                r.added,
                r.removed,
                r.decided_by.as_str()
            ),
            ("acp:claude-code", "src/a.rs", 3, 4, 2, 1, "human")
        );
        // no data folder: not linked, and the caller says so
        let none = project_changes("claude-code", root.path(), None, "DX-7");
        assert!(none(&[c]).is_err());
    }

    #[test]
    fn g2b_a_run_claims_its_files_and_a_live_session_s_file_is_refused() {
        let (root, data) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let gate = project_claims(root.path(), root.path(), Some(data.path()), "DX-7");
        // free: the run claims it (and again: still its own)
        gate("acp-1", "src/a.rs").unwrap();
        gate("acp-1", "src/a.rs").unwrap();
        // another live session's (another process that runs: pid 1) is refused, naming it
        let top = crate::codev_agent::claim_scope(root.path()).0;
        let db = data.path().join("board.sqlite3");
        let who = tutor_board::project::claims::Claimant {
            session: "codev-9",
            issue: Some("DX-3"),
            pid: 1,
        };
        ProjectStore::open(&db)
            .unwrap()
            .claim(&top, "src/b.rs", &who, 1, &|_| false)
            .unwrap();
        let e = gate("acp-1", "src/b.rs").unwrap_err();
        assert!(
            e.contains("src/b.rs") && e.contains("DX-3") && e.contains("codev-9"),
            "{e}"
        );
        // no data folder: nothing can be claimed, so nothing is changed
        assert!(project_claims(root.path(), root.path(), None, "DX-7")("acp-1", "x").is_err());
    }

    fn git(dir: &Path, args: &[&str]) {
        let o = std::process::Command::new("git")
            .args(args)
            .current_dir(dir)
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@t")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@t")
            .output()
            .unwrap();
        assert!(o.status.success(), "{}", String::from_utf8_lossy(&o.stderr));
    }

    #[test]
    fn g2b_the_end_of_a_run_removes_its_clean_worktree_keeps_a_dirty_one_and_audits_both() {
        if std::process::Command::new("git")
            .arg("--version")
            .output()
            .is_err()
        {
            return;
        }
        let (repo, wts, data) = (
            tempfile::tempdir().unwrap(),
            tempfile::tempdir().unwrap(),
            tempfile::tempdir().unwrap(),
        );
        git(repo.path(), &["init", "-q", "-b", "main"]);
        std::fs::write(repo.path().join("a.txt"), "a\n").unwrap();
        git(repo.path(), &["add", "."]);
        git(repo.path(), &["commit", "-qm", "a"]);
        let (clean, dirty) = (wts.path().join("DX-1"), wts.path().join("DX-2"));
        for (w, b) in [(&clean, "dx-1"), (&dirty, "dx-2")] {
            git(
                repo.path(),
                &["worktree", "add", "-q", "-b", b, w.to_str().unwrap()],
            );
        }
        std::fs::write(dirty.join("a.txt"), "changed\n").unwrap();
        // the claims of the run go back in either case
        let gate = project_claims(repo.path(), &clean, Some(data.path()), "DX-1");
        gate("acp-7", "a.txt").unwrap();
        project_close("claude-code", repo.path(), Some(&clean), Some(data.path()))("acp-7", false);
        assert!(!clean.exists());
        project_close("claude-code", repo.path(), Some(&dirty), Some(data.path()))("acp-8", false);
        assert!(dirty.exists());
        // kept on request: nothing is removed nor audited
        project_close("claude-code", repo.path(), Some(&dirty), Some(data.path()))("acp-9", true);
        let st = ProjectStore::open(&data.path().join("board.sqlite3")).unwrap();
        let top = crate::codev_agent::claim_scope(repo.path()).0;
        assert!(st.claims(&top).unwrap().is_empty());
        let rows = st.audit(&repo.path().display().to_string(), None).unwrap();
        let mut got: Vec<(Option<String>, Option<String>)> = rows
            .iter()
            .filter(|r| r.call.as_deref() == Some("worktree"))
            .map(|r| (r.outcome.clone(), Some(r.session.clone())))
            .collect();
        got.sort();
        assert_eq!(
            got,
            vec![
                (Some("kept".into()), Some("acp:claude-code".into())),
                (Some("removed".into()), Some("acp:claude-code".into()))
            ]
        );
    }

    fn option(name: &str, kind: &str) -> PermissionOption {
        serde_json::from_value(serde_json::json!({ "optionId": "o", "name": name, "kind": kind }))
            .unwrap()
    }

    #[test]
    fn a_permission_says_what_was_asked_and_the_answer() {
        let call = serde_json::json!({ "toolCallId": "t", "kind": "execute", "title": "Run the tests",
            "rawInput": { "command": ["bash", "-lc", "cargo test"] } });
        let once = option("Allow", "allow_once");
        let a = Answered::of(&call, None, None, Some(&once), false);
        assert_eq!(a.command.as_deref(), Some("bash -lc cargo test"));
        assert!(a.allowed);
        // an "always" is said as such; a refusal, a dismissal and a stopped run are all denied
        let always = option("Always", "allow_always");
        assert_eq!(
            Answered::of(&call, None, None, Some(&always), false).option,
            Some("Always (allow_always)".into())
        );
        let no = option("Reject", "reject_once");
        assert!(!Answered::of(&call, None, None, Some(&no), false).allowed);
        let odd = option("Go on", "allow_for_an_hour");
        assert!(Answered::of(&call, None, None, Some(&odd), false).allowed);
        let unknown = option("Go on", "proceed");
        assert!(Answered::of(&call, None, None, Some(&unknown), false).allowed);
        assert!(!Answered::of(&call, None, None, None, true).allowed);
        // a request that only names the call takes the title it was announced with
        let bare = serde_json::json!({ "toolCallId": "t" });
        let b = Answered::of(&bare, Some("Fetch a page".into()), None, None, false);
        assert_eq!(
            (b.kind.as_str(), b.title.as_str()),
            ("other", "Fetch a page")
        );
    }

    #[test]
    fn the_permission_row_has_no_secrets_and_keeps_the_answer_of_a_long_command() {
        let (root, data) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        std::fs::write(
            root.path().join(".env"),
            "DB_PASSWORD=s3cr3t-of-the-folder\n",
        )
        .unwrap();
        let log = project_log("claude-code", root.path(), Some(data.path()));
        // the secret sits across the cut
        let line = format!(
            "psql {} s3cr3t-of-the-folder {}",
            "x".repeat(1920),
            "y".repeat(500)
        );
        let call = serde_json::json!({ "kind": "execute", "title": "Run a query", "rawInput": { "command": line } });
        let once = option("Allow", "allow_once");
        log(&Decided::Permission(Answered::of(
            &call,
            None,
            None,
            Some(&once),
            false,
        )))
        .unwrap();
        let st = ProjectStore::open(&data.path().join("board.sqlite3")).unwrap();
        let rows = st.audit(&root.path().display().to_string(), None).unwrap();
        let r = &rows[0];
        assert_eq!(
            (r.tool.as_deref(), r.call.as_deref(), r.outcome.as_deref()),
            (Some("acp"), Some("permission"), Some("allowed"))
        );
        let c = r.command.as_deref().unwrap();
        assert!(
            c.starts_with("agent claude-code: execute → Allow (allow_once) «Run a query»: psql "),
            "{c}"
        );
        assert!(!c.contains("s3cr3t"), "{c}");
        assert!(c.chars().count() <= 2000);
        assert!(r.decided_by.as_deref().unwrap().starts_with("human:"));
    }
}
