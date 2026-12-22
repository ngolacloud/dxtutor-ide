//! The tests of an issue that enters Testing (the `accept` state) on the Project's board — the use case, independent of
//! Tauri (`board::project_test_issue` is the thin adapter). The project's mandatory checks run — without any, the test
//! command detected in the folder — in the checkout the issue's branch is in, and the issue never stays in Testing
//! without a verdict:
//! - **passed**: it stays, and its activity says so;
//! - **failed**, or **no_tests** (no command, or one that ran no test at all): back to In progress by
//!   [`Op::TestsRun`] (the second time it is blocked until a person helps, RF-B07);
//! - **not_run** (timed out, or the issue's branch is not checked out anywhere: another branch's tests say nothing about
//!   it): back to Review, with why.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::Serialize;
use tutor_agent::ToolCtx;
use tutor_board::project::{Check, Op, Project, ProjectStore};

use crate::board::now_ms;
use crate::place::Place;

/// How long each command may run.
const TIMEOUT: Duration = Duration::from_secs(30 * 60);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    Passed,
    Failed,
    NoTests,
    NotRun,
    /// a person moved the issue out of Testing meanwhile: nothing changed
    Moved,
}

#[derive(Debug, Clone, Serialize)]
pub struct Tested {
    pub outcome: Outcome,
    /// what failed or why nothing ran (masked)
    pub summary: String,
    /// the commands that ran
    pub commands: Vec<String>,
    pub project: Project,
}

/// Where the code of the issue is: the project's folder in the checkout its branch is in. Without a branch (or outside a
/// repository), the project's folder as it is.
fn folder(at: &Place, branch: Option<&str>) -> Result<PathBuf, String> {
    let Some(b) = branch.map(str::trim).filter(|b| !b.is_empty()) else {
        return Ok(at.board_dir().to_path_buf());
    };
    let top = at.git_dir();
    if !crate::place::is_repo(&top) || tutor_eval::git::current_branch(&top).as_deref() == Some(b) {
        return Ok(at.board_dir().to_path_buf());
    }
    tutor_eval::gitx::worktree(&top, &tutor_eval::gitx::WorktreeOp::List)?
        .into_iter()
        .find(|w| w.branch.as_deref() == Some(b) && !w.prunable)
        .map(|w| at.checks_dir(Path::new(&w.path)))
        .ok_or_else(|| {
            format!("o ramo «{b}» da issue não está aberto em nenhuma pasta: muda para ele e volta a movê-la")
        })
}

/// The project's mandatory checks; without any, the test command detected in `dir`.
fn commands(st: &ProjectStore, at: &Place, dir: &Path) -> Result<Vec<Check>, String> {
    let set = st.checks(&at.board).map_err(|e| e.message)?;
    if !set.is_empty() {
        return Ok(set);
    }
    Ok(tutor_agent::workspace::detect(dir)
        .projects
        .into_iter()
        .find(|p| p.path == ".")
        .and_then(|p| p.test)
        .filter(|c| !c.trim().is_empty())
        .map(|command| Check {
            name: "tests".into(),
            command,
        })
        .into_iter()
        .collect())
}

/// Did a test runner of `text` run any test? `None`: it does not say (another kind of check).
fn ran_any(text: &str) -> Option<bool> {
    let mut none = false;
    for l in text.lines() {
        let l = strip_ansi(l);
        let l = l.trim();
        // cargo: one line per binary
        if let Some(n) = l
            .strip_prefix("running ")
            .and_then(|r| r.strip_suffix(" tests").or_else(|| r.strip_suffix(" test")))
            .and_then(|n| n.parse::<u64>().ok())
        {
            if n > 0 {
                return Some(true);
            }
            none = true;
        } else if l.starts_with("ok ") && l.contains("[no test") || l.ends_with("[no test files]") {
            none = true; // go
        } else if l.starts_with("ok  \t") || l.starts_with("--- PASS") {
            return Some(true);
        } else if l.starts_with("Ran 0 tests")
            || l == "NO TESTS RAN"
            || l.contains("no tests ran")
            || l.contains("collected 0 items")
            || l.contains("No test files found")
            || l.contains("No tests found")
            || l.contains("no test specified")
            || l == "0 passing"
        {
            none = true; // unittest, pytest, vitest, jest, npm's own placeholder, mocha
        }
    }
    none.then_some(false)
}

fn strip_ansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        if c == '\u{1b}' && it.peek() == Some(&'[') {
            it.next();
            for x in it.by_ref() {
                if x.is_ascii_alphabetic() {
                    break;
                }
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn last_line(text: &str) -> String {
    let l = text.lines().rev().map(str::trim).find(|l| !l.is_empty());
    strip_ansi(l.unwrap_or("")).chars().take(200).collect()
}

/// Runs `checks` in `dir`, all of them: the verdict and why.
fn run(
    checks: &[Check],
    dir: &Path,
    env: Option<&HashMap<String, String>>,
    timeout: Duration,
) -> (Outcome, String) {
    if checks.is_empty() {
        return (
            Outcome::NoTests,
            "o projecto não tem testes: nenhum comando de testes detectado nem verificação obrigatória".into(),
        );
    }
    let (mut failed, mut unfinished) = (vec![], vec![]);
    let (mut any, mut none) = (false, false);
    for c in checks {
        let mut cmd = tutor_agent::tools::shell(c.command.trim());
        if let Some(env) = env {
            cmd.env_clear().envs(env.iter());
        }
        for v in [
            "GIT_DIR",
            "GIT_WORK_TREE",
            "GIT_INDEX_FILE",
            "GIT_COMMON_DIR",
        ] {
            cmd.env_remove(v);
        }
        let ctx = ToolCtx {
            root: dir.to_path_buf(),
            cancel: Default::default(),
        };
        let o = tutor_agent::tools::run_process(cmd, dir, timeout, &ctx);
        let text = format!("{}\n{}", o.stdout, o.stderr);
        match ran_any(&text) {
            Some(true) => any = true,
            Some(false) => none = true,
            None => {}
        }
        if o.timed_out || o.cancelled {
            unfinished.push(format!("`{}`: passou o tempo limite", c.command));
        } else if !o.ok() {
            let code = o.code.map_or("terminado".into(), |n| format!("exit {n}"));
            failed.push(format!("`{}`: {code}: {}", c.command, last_line(&text)));
        }
    }
    if none && !any {
        return (
            Outcome::NoTests,
            format!("nenhum teste correu (`{}`)", checks[0].command),
        );
    }
    if !failed.is_empty() {
        return (Outcome::Failed, failed.join("; "));
    }
    if !unfinished.is_empty() {
        return (Outcome::NotRun, unfinished.join("; "));
    }
    (Outcome::Passed, String::new())
}

fn running() -> &'static Mutex<HashSet<(String, String)>> {
    static R: OnceLock<Mutex<HashSet<(String, String)>>> = OnceLock::new();
    R.get_or_init(Default::default)
}

/// Takes the issue's place in [`running`]; gives it back when dropped, however the run ends.
struct Running((String, String));
impl Running {
    fn take(at: &Place, key: &str) -> Option<Self> {
        let k = (at.board.clone(), key.to_string());
        running()
            .lock()
            .unwrap()
            .insert(k.clone())
            .then(|| Running(k))
    }
}
impl Drop for Running {
    fn drop(&mut self) {
        running().lock().unwrap().remove(&self.0);
    }
}

/// Runs the tests of `key`, which just entered Testing, and gives it its verdict (see the module).
pub fn test_issue(
    db: &Path,
    at: &Place,
    key: &str,
    actor: &str,
    env: Option<&HashMap<String, String>>,
) -> Result<Tested, String> {
    test_issue_within(db, at, key, actor, env, TIMEOUT)
}

fn test_issue_within(
    db: &Path,
    at: &Place,
    key: &str,
    actor: &str,
    env: Option<&HashMap<String, String>>,
    timeout: Duration,
) -> Result<Tested, String> {
    let _mine =
        Running::take(at, key).ok_or_else(|| format!("os testes de {key} já estão a correr"))?;
    let open = || ProjectStore::open(db);
    let issue = |p: &Project| {
        p.issues
            .iter()
            .find(|i| i.key == key)
            .map(|i| (i.state.clone(), i.branch.clone()))
            .ok_or_else(|| format!("a issue {key} não existe"))
    };
    let mut st = open()?;
    let (state, branch) = issue(&st.load(&at.board, now_ms()).map_err(|e| e.message)?)?;
    if state != "accept" {
        return Err(format!("{key} não está em Testing"));
    }
    let (outcome, summary, commands) = match folder(at, branch.as_deref()) {
        Err(why) => (Outcome::NotRun, why, vec![]),
        Ok(dir) => {
            let checks = commands(&st, at, &dir)?;
            drop(st); // the run may take minutes: the store is not held open
            let (o, s) = run(&checks, &dir, env, timeout);
            st = open()?;
            (o, s, checks.into_iter().map(|c| c.command).collect())
        }
    };
    let summary = at.redactor().mask(&summary);
    // who moved it out of Testing meanwhile keeps it where they put it — except Done, which needs the tests
    let now = st.load(&at.board, now_ms()).map_err(|e| e.message)?;
    let (state, _) = issue(&now)?;
    let done = |outcome, project| {
        Ok(Tested {
            outcome,
            summary: summary.clone(),
            commands: commands.clone(),
            project,
        })
    };
    if state != "accept" && !(state == "done" && outcome != Outcome::NotRun) {
        return done(Outcome::Moved, now);
    }
    let op = match outcome {
        Outcome::NotRun => Op::Move {
            key: key.into(),
            to: "review".into(),
            reason: None,
        },
        _ => Op::TestsRun {
            key: key.into(),
            passed: outcome == Outcome::Passed,
            summary: summary.clone(),
        },
    };
    let p = st
        .apply(&at.board, actor, now_ms(), op)
        .map_err(|e| e.message)?;
    done(outcome, p)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct W {
        _d: tempfile::TempDir,
        db: PathBuf,
        at: Place,
        key: String,
    }
    fn git(dir: &Path, args: &[&str]) {
        let o = std::process::Command::new("git")
            .args([
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "-c",
                "commit.gpgsign=false",
            ])
            .args(args)
            .current_dir(dir)
            .output()
            .unwrap();
        assert!(o.status.success(), "{args:?}: {o:?}");
    }
    /// A folder with one issue in Testing; `check`: the project's mandatory check.
    fn world(check: Option<&str>, branch: Option<&str>) -> W {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("proj");
        std::fs::create_dir_all(&root).unwrap();
        let (db, at) = (
            d.path().join("b.sqlite3"),
            Place::workspace(&root.display().to_string()),
        );
        let mut w = W {
            _d: d,
            db,
            at,
            key: String::new(),
        };
        w.apply(serde_json::json!({"op": "settings", "method": "kanban", "dor": [], "dod": []}));
        if let Some(c) = check {
            w.apply(
                serde_json::json!({"op": "settings", "checks": [{"name": "tests", "command": c}]}),
            );
        }
        let p = w.apply(serde_json::json!({"op": "create_issue", "title": "sum"}));
        w.key = p.issues[0].key.clone();
        if let Some(b) = branch {
            w.apply(serde_json::json!({"op": "update_issue", "key": w.key, "branch": b}));
        }
        w.to_testing();
        w
    }
    impl W {
        fn apply(&self, op: serde_json::Value) -> Project {
            ProjectStore::open(&self.db)
                .unwrap()
                .apply(
                    &self.at.board,
                    "ana",
                    now_ms(),
                    serde_json::from_value(op.clone()).unwrap(),
                )
                .unwrap_or_else(|e| panic!("{op}: {}", e.message))
        }
        fn to_testing(&self) {
            for to in ["progress", "review", "accept"] {
                self.apply(
                    serde_json::json!({"op": "move", "key": self.key, "to": to, "reason": "test"}),
                );
            }
        }
        fn test(&self) -> (Outcome, String, String, Option<String>) {
            let t = test_issue_within(
                &self.db,
                &self.at,
                &self.key,
                "ana",
                None,
                Duration::from_secs(20),
            )
            .unwrap();
            let i = &t.project.issues[0];
            (t.outcome, t.summary, i.state.clone(), i.blocked.clone())
        }
    }

    #[test]
    fn passing_tests_keep_the_issue_in_testing_and_are_recorded() {
        let w = world(Some("echo running 2 tests"), None);
        let (o, s, state, _) = w.test();
        assert_eq!(
            (o, s.as_str(), state.as_str()),
            (Outcome::Passed, "", "accept")
        );
        let d = ProjectStore::open(&w.db)
            .unwrap()
            .detail(&w.at.board, &w.key)
            .unwrap();
        assert!(d
            .activity
            .iter()
            .any(|a| a.kind == "tests" && a.note.contains("passaram")));
    }

    #[test]
    fn failing_tests_send_it_back_and_the_second_time_block_it() {
        let w = world(Some("echo 'soma: 3 != 4'; exit 1"), None);
        let (o, s, state, blocked) = w.test();
        assert_eq!(
            (o, state.as_str(), blocked),
            (Outcome::Failed, "progress", None)
        );
        assert!(s.contains("exit 1: soma: 3 != 4"), "{s}");
        w.to_testing();
        let (_, _, state, blocked) = w.test();
        assert_eq!(state, "progress");
        assert!(blocked.unwrap().contains("falharam 2 vezes"));
    }

    #[test]
    fn a_project_without_tests_or_whose_command_runs_none_sends_it_back() {
        let (o, s, state, _) = world(None, None).test();
        assert_eq!((o, state.as_str()), (Outcome::NoTests, "progress"));
        assert!(s.contains("não tem testes"), "{s}");
        let (o, _, state, _) = world(Some("echo running 0 tests"), None).test();
        assert_eq!((o, state.as_str()), (Outcome::NoTests, "progress"));
    }

    #[test]
    fn without_checks_the_detected_command_runs() {
        let w = world(None, None);
        let dir = w.at.board_dir();
        std::fs::write(
            dir.join("package.json"),
            r#"{"name":"p","scripts":{"test":"echo hi"}}"#,
        )
        .unwrap();
        let st = ProjectStore::open(&w.db).unwrap();
        let c = commands(&st, &w.at, dir).unwrap();
        assert_eq!(c.len(), 1);
        assert!(c[0].command.contains("test"), "{c:?}");
    }

    #[test]
    fn the_tests_run_where_the_issues_branch_is_checked_out() {
        let w = world(Some("test -f only-on-branch"), Some("feature/x"));
        let top = w.at.board_dir().to_path_buf();
        git(&top, &["init", "-q", "-b", "develop"]);
        git(&top, &["commit", "-q", "--allow-empty", "-m", "i"]);
        git(&top, &["branch", "feature/x"]);
        // nowhere: another branch's tests say nothing — back to Review
        let (o, s, state, _) = w.test();
        assert_eq!((o, state.as_str()), (Outcome::NotRun, "review"));
        assert!(s.contains("feature/x"), "{s}");
        // in a worktree: there
        let wt = w._d.path().join("wt");
        git(
            &top,
            &["worktree", "add", "-q", wt.to_str().unwrap(), "feature/x"],
        );
        std::fs::write(wt.join("only-on-branch"), "").unwrap();
        w.apply(serde_json::json!({"op": "move", "key": w.key, "to": "accept"}));
        assert_eq!(w.test().0, Outcome::Passed);
    }

    #[test]
    fn a_run_past_its_time_says_nothing_about_the_tests() {
        let w = world(Some("sleep 20"), None);
        let t = test_issue_within(
            &w.db,
            &w.at,
            &w.key,
            "ana",
            None,
            Duration::from_millis(300),
        )
        .unwrap();
        assert_eq!(
            (t.outcome, t.project.issues[0].state.as_str()),
            (Outcome::NotRun, "review")
        );
    }

    #[test]
    fn who_moved_it_meanwhile_keeps_it_but_done_needs_the_tests() {
        for (to, outcome, end) in [
            ("review", Outcome::Moved, "review"),
            ("done", Outcome::Failed, "progress"),
        ] {
            let w = world(Some("sleep 1; exit 1"), None);
            std::thread::scope(|s| {
                let h = s.spawn(|| w.test());
                std::thread::sleep(Duration::from_millis(400));
                w.apply(serde_json::json!({"op": "move", "key": w.key, "to": to, "reason": "x"}));
                let (o, _, state, _) = h.join().unwrap();
                assert_eq!((o, state.as_str()), (outcome, end));
            });
        }
    }

    #[test]
    fn an_issue_outside_testing_is_not_tested() {
        let w = world(Some("true"), None);
        w.apply(serde_json::json!({"op": "move", "key": w.key, "to": "review"}));
        assert!(test_issue(&w.db, &w.at, &w.key, "ana", None).is_err());
    }

    #[test]
    fn a_runner_that_ran_nothing_is_told_from_one_that_did() {
        for (text, want) in [
            ("running 0 tests\nrunning 3 tests", Some(true)),
            ("running 0 tests\ntest result: ok.", Some(false)),
            (
                "ok  \tdemo\t0.1s\n?   \tdemo/x\t[no test files]",
                Some(true),
            ),
            ("?   \tdemo\t[no test files]", Some(false)),
            ("ok  \tdemo\t0.1s [no tests to run]", Some(false)),
            ("Ran 0 tests in 0.000s", Some(false)),
            ("Ran 10 tests in 0.1s\nOK", None),
            (
                "\u{1b}[31mNo test files found, exiting with code 1\u{1b}[0m",
                Some(false),
            ),
            ("lint clean", None),
        ] {
            assert_eq!(ran_any(text), want, "{text}");
        }
    }
}
