//! The issue's flow in a Co-Dev session (ADR-0012 B2): the Project of the session's folder, starting the work on
//! an issue, the test-first proof (the red step of TDD) and what a turn leaves for the human (the question that
//! blocks the issue, the suggestions in the Project inbox). Moved from `codev_agent.rs` unchanged; only the
//! visibility of what the session uses widened to `pub(super)`.

use super::*;

/// The project of the session's folder, from the project database.
pub(super) fn project_of(s: &Session) -> Option<tutor_board::project::Project> {
    let db = s.change_log.as_ref()?;
    let st = tutor_board::project::ProjectStore::open(db).ok()?;
    st.load(&s.board_root.display().to_string(), now_ms()).ok()
}

/// Board B: why `key` did not go to Review after `finish_issue` (the store's `held` note), or
/// `None` when it is in Review or past it.
fn held_reason(s: &Session, key: &str) -> Option<String> {
    let p = project_of(s)?;
    let i = p.issues.iter().find(|i| i.key == key)?;
    if matches!(i.state.as_str(), "review" | "accept" | "done") {
        return None;
    }
    let db = s.change_log.as_ref()?;
    let st = tutor_board::project::ProjectStore::open(db).ok()?;
    let d = st.detail(&p.root, key).ok()?;
    Some(
        d.activity
            .iter()
            .find(|a| a.kind == "held")
            .map(|a| a.note.clone())
            .unwrap_or_else(|| text::stays_in(&i.state)),
    )
}

/// Board B: Co-Dev starts work on `key` — the normal move to In progress, by the human who asked
/// (the store checks WIP and readiness; an override is the human's, on the board). `Err`: why not.
pub(super) fn start_work(s: &Session, key: &str, origin: Option<&Origin>) -> Result<(), String> {
    let Some(db) = s.change_log.as_ref() else {
        return Ok(());
    };
    let root = s.board_root.display().to_string();
    let actor = origin
        .map(|o| o.by.clone())
        .filter(|b| !b.is_empty())
        .unwrap_or_else(|| crate::board::actor(&root));
    let op =
        serde_json::from_value(serde_json::json!({"op": "move", "key": key, "to": "progress"}))
            .map_err(|e| e.to_string())?;
    tutor_board::project::ProjectStore::open(db)
        .and_then(|mut st| st.apply(&root, &actor, now_ms(), op).map_err(|e| e.message))
        .map(|_| ())
}

/// ADR-0022 W1: the session works on `key` from now on, here and in its file: a resume is still about it.
pub(super) fn work_on(s: &Session, key: &str) {
    *s.issue_key.lock().unwrap() = Some(key.to_string());
    let saved = crate::board::saved_issue(
        s.change_log.as_deref(),
        &s.board_root.display().to_string(),
        key,
    );
    if let Some(l) = s.log.lock().unwrap().as_mut() {
        // without the Project at hand the id is not known: the one already written is not lost
        if saved.uid.is_empty() && l.issue().is_some_and(|i| i.key == key) {
            return;
        }
        if let Err(e) = l.set_issue(Some(saved)) {
            eprintln!("[codev] the issue of session {} was not saved: {e}", s.id);
        }
    }
}

/// What a session starts with of its issue.
#[derive(Default)]
pub(super) struct Work {
    pub issue: Option<session::SessionIssue>,
    /// On a resume: it was the session's work already (the person started it, or accepted it), so it still is.
    pub bound: Option<crate::ide_tool::WorkBinding>,
    /// What the model is told with the next request.
    pub note: Option<String>,
}

/// The issue of a session that starts: the one asked for, or — on a resume without one — the one it was saved with,
/// found by its id in the Project of now. One that is not there any more is not replaced by whoever has its key.
pub(super) fn resumed_issue(
    spec: &StartSpec,
    meta: &SessionMeta,
    resumed: bool,
) -> Result<Work, String> {
    let db = spec.change_log.as_deref();
    let board = board_root(Path::new(&meta.root), meta.project.as_deref())?
        .display()
        .to_string();
    if let Some(k) = spec.issue_key.as_deref().filter(|k| !k.trim().is_empty()) {
        return Ok(Work {
            issue: Some(crate::board::saved_issue(db, &board, k)),
            ..Work::default()
        });
    }
    let Some(saved) = meta.issue.as_ref().filter(|_| resumed) else {
        return Ok(Work::default());
    };
    // a store that does not open now is not an issue that is gone: the conversation keeps what it was saved with
    let found = crate::board::find_saved(db, &board, saved).unwrap_or_else(|e| {
        eprintln!(
            "[codev] the issue of session {} was not checked: {e}",
            meta.id
        );
        Some(saved.clone())
    });
    let Some(now) = found else {
        return Ok(Work {
            note: Some(format!(
                "[harness] A issue {} desta conversa já não existe no Project: a conversa deixou de trabalhar nela. \
                 Outra issue com a mesma chave não é a mesma.",
                saved.key
            )),
            ..Work::default()
        });
    };
    let note = db
        .and_then(|db| tutor_board::project::ProjectStore::open(db).ok())
        .and_then(|st| crate::board::situation(&st, &board, &now.key));
    Ok(Work {
        bound: Some(crate::ide_tool::WorkBinding::Issue {
            key: now.key.clone(),
            summary: String::new(),
        }),
        issue: Some(now),
        note,
    })
}

/// Toolset 26: the session works on `key` from now on (the person accepted it after `project.start`): the flow
/// tools (`finish_issue`, the criteria, the DoD) and the guided gate are about it, as for a request made for it.
pub(super) fn adopt_issue(s: &Session, key: &str) {
    work_on(s, key);
    if let Some(p) = project_of(s) {
        if let Some(i) = p.issues.iter().find(|i| i.key == key) {
            *s.flow.criteria.lock().unwrap() =
                i.acceptance.iter().map(|c| c.text.clone()).collect();
            *s.flow.dod.lock().unwrap() = p.dod.clone();
        }
    }
}

/// Board B (XP test-first): what a session changed for its issue until the first failing test
/// run. A failing `run_tests` while only tests were changed is the red step of TDD.
#[derive(Default)]
pub(super) struct TddTrace {
    issue: Option<String>,
    /// the test files changed so far (test hunks: by the file or by the text, `is_test_change`)
    tests: std::collections::BTreeSet<String>,
    /// a non-test hunk was applied
    implementation: bool,
    /// the red step was already recorded
    recorded: bool,
}

/// A `run_tests` result that ran and failed (an exit code other than 0). A refused, cancelled or
/// timed-out call is not a test run.
pub fn is_red_run(name: &str, is_error: bool, content: &str) -> bool {
    name == "run_tests"
        && is_error
        && content.starts_with("$ ")
        && content
            .lines()
            .nth(1)
            .is_some_and(|l| l.starts_with("exit ") && l.trim() != "exit 0")
}

/// Follows the session's hunks and test runs for the test-first proof; returns the test files
/// of the red step the first time a failing `run_tests` comes with only tests changed.
pub(super) fn tdd_observe(
    s: &Session,
    e: &AgentEvent,
    path_text: Option<(&str, &str)>,
) -> Option<String> {
    let issue = s.issue_key.lock().unwrap().clone()?;
    let mut t = s.tdd.lock().unwrap();
    if t.issue.as_deref() != Some(issue.as_str()) {
        *t = TddTrace {
            issue: Some(issue),
            ..TddTrace::default()
        };
    }
    match e {
        AgentEvent::HunkApplied { .. } => {
            let (path, text) = path_text?;
            if tutor_board::project::methods::is_test_change(path, text) {
                t.tests.insert(path.to_string());
            } else {
                t.implementation = true;
            }
            None
        }
        AgentEvent::ToolResult {
            name,
            is_error,
            content,
            ..
        } if is_red_run(name, *is_error, content) => {
            if t.recorded || t.implementation || t.tests.is_empty() {
                return None;
            }
            t.recorded = true;
            Some(t.tests.iter().cloned().collect::<Vec<_>>().join("\n"))
        }
        _ => None,
    }
}

/// `verified`: the project's checks, when the end of the turn already ran them all (they are not run again).
/// After a turn: the question the agent asked goes to the human (and blocks the turn's issue,
/// RF-G06); the suggestions go to the Project inbox (RF-G02/B05). Both are in the audit log.
/// The longest a project check may run at the end of an issue's turn: a check that hangs (a test that waits
/// for something that never comes) does not hold the person for the 10 minutes a tool may take.
pub(super) const ISSUE_CHECKS_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(300);

pub(super) fn settle_flow(s: &Session, verified: &[Check], emit: &dyn Fn(AgentEvent)) {
    let root = s.board_root.display().to_string();
    let store = || {
        s.change_log
            .as_ref()
            .and_then(|db| tutor_board::project::ProjectStore::open(db).ok())
    };
    let apply = |op: serde_json::Value| -> Result<(), String> {
        let op = serde_json::from_value(op).map_err(|e| e.to_string())?;
        match store() {
            Some(mut st) => st
                .apply(&root, "Co-Dev", now_ms(), op)
                .map(|_| ())
                .map_err(|e| e.message),
            None => Ok(()),
        }
    };
    let question = s.flow.question.lock().unwrap().clone();
    if let Some(q) = question {
        notify_hooks(s, text::asked(&q));
        emit(AgentEvent::Question {
            text: q.clone(),
            questions: s.flow.questions.lock().unwrap().clone(),
        });
        let issue = s.issue_key.lock().unwrap().clone();
        if let Some(k) = &issue {
            let blocked = format!("dúvida: {q}");
            if let Err(e) =
                apply(serde_json::json!({"op": "update_issue", "key": k, "blocked": blocked}))
            {
                emit(AgentEvent::Notice {
                    text: text::block_failed(k, e),
                });
            }
        }
        let mut e = audit_entry(s, "question");
        e.reason = Some(q);
        e.outcome = Some(if issue.is_some() { "blocked" } else { "asked" }.into());
        audit(s, e);
    }
    // RF-B06/B07: the criteria table sends the issue to Review; then the project's tests run
    let finished = s.flow.finished.lock().unwrap().clone();
    let issue = s.issue_key.lock().unwrap().clone();
    if let (Some(report), Some(k)) = (finished, &issue) {
        let template = s
            .origin
            .lock()
            .unwrap()
            .as_ref()
            .and_then(|o| o.template.clone());
        let r = apply(
            serde_json::json!({"op": "codev_finished", "key": k, "report": report, "template_version": template}),
        );
        // Board B: the store moved it by the normal move — or kept it, and said why
        let held = r.is_ok().then(|| held_reason(s, k)).flatten();
        let mut e = audit_entry(s, "finish");
        e.outcome = Some(
            match (&r, &held) {
                (Err(_), _) => "failed",
                (Ok(_), Some(_)) => "held",
                _ => "review",
            }
            .into(),
        );
        e.reason = r.err().or_else(|| held.clone());
        audit(s, e);
        let place = match &held {
            Some(why) => text::not_in_review(why),
            None => text::in_review(),
        };
        if !s.checks.is_empty() {
            let checks = if verified.len() == s.checks.len() {
                verified.to_vec()
            } else {
                hunks::run_checks_within(
                    &s.checks,
                    &s.agent.ctx,
                    s.sandbox.as_deref(),
                    ISSUE_CHECKS_TIMEOUT,
                )
            };
            let passed = checks.iter().all(|c| c.ok);
            // a check that was cancelled or timed out says nothing about the tests: the issue stays where
            // the criteria put it, and the person is told to run them. Only a check that ran and failed
            // sends it back
            let failed = checks.iter().any(|c| !c.ok && !c.unfinished);
            let summary = checks
                .iter()
                .filter(|c| !c.ok)
                .map(|c| format!("`{}`: {}", c.command, c.summary))
                .collect::<Vec<_>>()
                .join("; ");
            if passed || failed {
                let _ = apply(
                    serde_json::json!({"op": "tests_run", "key": k, "passed": passed, "summary": summary}),
                );
            }
            emit(AgentEvent::Notice {
                text: if passed {
                    text::issue_green(k, place)
                } else if failed {
                    text::issue_red(k, &summary)
                } else {
                    text::issue_unfinished(k, &summary, place)
                },
            });
            let mut e = audit_entry(s, "tests");
            e.outcome = Some(
                if passed {
                    "passed"
                } else if failed {
                    "failed"
                } else {
                    "unfinished"
                }
                .into(),
            );
            e.reason = (!passed).then_some(summary);
            audit(s, e);
        } else {
            emit(AgentEvent::Notice {
                text: text::issue_untested(k, place),
            });
        }
        // Multi Co-Dev, phase 5: with `review` delegated, the backend requests the review of the
        // issue now in Review (nothing happens without a delegation)
        if held.is_none() && s.change_log.is_some() {
            let at = crate::place::Place {
                root: s.project_root.display().to_string(),
                board: root.clone(),
            };
            crate::codev_autonomy::session_finished(&at, k);
        }
    }
    let suggestions = std::mem::take(&mut *s.flow.suggestions.lock().unwrap());
    let n = suggestions.len();
    for (title, why) in suggestions {
        let r = apply(serde_json::json!({
            "op": "propose", "title": title, "kind": "story", "source": "Co-Dev", "detail": why
        }));
        let mut e = audit_entry(s, "suggest");
        e.reason = Some(title);
        e.outcome = Some(if r.is_ok() { "inbox" } else { "failed" }.into());
        audit(s, e);
    }
    if n > 0 && s.change_log.is_some() {
        emit(AgentEvent::Notice {
            text: text::suggestions(n),
        });
    }
}
