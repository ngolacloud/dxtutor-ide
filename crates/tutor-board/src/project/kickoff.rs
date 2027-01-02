//! ADR-0024 N5: the start of a project born from a request, between its Project and its first production issue. Five
//! conditions, in order ([`missing`], pure, from the [`Facts`] the host read); while one is missing, no issue leaves To
//! do — only the skeleton's, which is what makes the second one true. Nobody skips it with a reason: without checks and
//! a commit the integration gate would never open.
//!
//! The row is made by the host ([`ProjectStore::kickoff_arm`]) only for a project born this way: the others have none and
//! are as they were. Once the five hold, it is over for good ([`Kickoff::done`]): a check that fails later is the
//! integration gate's.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::integration::CheckRun;
use super::{err, json, text, Check, ProjectError, ProjectStore};

/// The conditions, in the order they are met. The names are stored: never renamed.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Step {
    /// A person accepted an ADR as the project's stack.
    Stack,
    /// There is a skeleton (a build manifest).
    Skeleton,
    /// The mandatory checks are saved in the Project.
    Checks,
    /// The branch the folder is on has a commit with the skeleton and the decision.
    Commit,
    /// Those checks passed on that commit, in a worktree made from it.
    Passed,
}

impl Step {
    pub const ALL: [Step; 5] = [
        Step::Stack,
        Step::Skeleton,
        Step::Checks,
        Step::Commit,
        Step::Passed,
    ];

    fn text(self) -> String {
        match self {
            Step::Stack => text::start_stack(),
            Step::Skeleton => text::start_skeleton(),
            Step::Checks => text::start_checks(),
            Step::Commit => text::start_commit(),
            Step::Passed => text::start_passed(),
        }
    }
}

/// What the host read of the project, a condition each.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Facts {
    pub stack: bool,
    pub skeleton: bool,
    pub checks: bool,
    pub commit: bool,
    pub passed: bool,
}

/// The conditions that do not hold, in order.
pub fn missing(f: &Facts) -> Vec<Step> {
    Step::ALL
        .into_iter()
        .filter(|s| !match s {
            Step::Stack => f.stack,
            Step::Skeleton => f.skeleton,
            Step::Checks => f.checks,
            Step::Commit => f.commit,
            Step::Passed => f.passed,
        })
        .collect()
}

/// The decision a person accepted as the stack: the file, and its text then (another text is another decision).
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Stack {
    pub path: String,
    pub hash: String,
    pub by: String,
    pub at: i64,
}

/// The last run of the mandatory checks on a commit.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Run {
    pub commit: String,
    /// The checks it ran for: others saved since are not proven by it.
    pub required: Vec<Check>,
    pub checks: Vec<CheckRun>,
}

impl Run {
    pub fn passed(&self) -> bool {
        !self.required.is_empty()
            && self.checks.len() == self.required.len()
            && self.checks.iter().all(|c| c.passed)
    }
}

/// The start of one project, as it is stored.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Kickoff {
    pub stack: Option<Stack>,
    /// The key of the skeleton's issue: the only one that may start.
    pub skeleton: Option<String>,
    /// What was missing when it was last read.
    pub missing: Vec<Step>,
    pub run: Option<Run>,
    pub done: Option<i64>,
}

impl Kickoff {
    fn holds(&self, key: &str) -> bool {
        self.done.is_none() && self.skeleton.as_deref() != Some(key)
    }

    fn list(&self) -> String {
        let v: Vec<String> = self.missing.iter().map(|s| s.text()).collect();
        v.join("; ")
    }

    /// Why `key` does not start yet (`None`: it may).
    pub fn refuses(&self, key: &str) -> Option<String> {
        self.holds(key).then(|| text::start_first(key, self.list()))
    }

    /// What holds the project's issues (`None`: the start is over).
    pub(super) fn hold(self) -> Option<super::StartHold> {
        self.done.is_none().then(|| super::StartHold {
            why: text::start_hold(self.list()),
            skeleton: self.skeleton,
        })
    }
}

pub(super) fn of(c: &Connection, root: &str) -> Result<Option<Kickoff>, ProjectError> {
    let json = |s: Option<String>| s.unwrap_or_default();
    Ok(c.query_row(
        "SELECT stack, skeleton, missing, run, done FROM kickoffs WHERE root = ?1",
        params![root],
        |r| {
            Ok(Kickoff {
                stack: serde_json::from_str(&json(r.get(0)?)).ok(),
                skeleton: r.get(1)?,
                // what does not read holds the start: every condition is checked again
                missing: serde_json::from_str(&json(r.get(2)?))
                    .unwrap_or_else(|_| Step::ALL.to_vec()),
                run: serde_json::from_str(&json(r.get(3)?)).ok(),
                done: r.get(4)?,
            })
        },
    )
    .optional()?)
}

/// Refuses `key` leaving To do while the start is not over. Not a rule a reason overrides.
pub(super) fn guard(c: &Connection, root: &str, key: &str) -> Result<(), ProjectError> {
    match of(c, root)?.and_then(|k| k.refuses(key)) {
        Some(why) => Err(err("kickoff", why)),
        None => Ok(()),
    }
}

impl ProjectStore {
    /// The start of the project in `root` (`None`: it has none, its issues start as always).
    pub fn kickoff(&self, root: &str) -> Result<Option<Kickoff>, ProjectError> {
        of(&self.conn, root)
    }

    /// The project in `root` was born from a request: it has a start to go through. Once.
    pub fn kickoff_arm(&self, root: &str, now: i64) -> Result<(), ProjectError> {
        self.conn.execute(
            "INSERT OR IGNORE INTO kickoffs (root, at, missing) VALUES (?1, ?2, ?3)",
            params![root, now, json(&Step::ALL)],
        )?;
        Ok(())
    }

    /// What is missing now; with nothing missing, the start is over.
    pub fn kickoff_read(&self, root: &str, missing: &[Step], now: i64) -> Result<(), ProjectError> {
        self.conn.execute(
            "UPDATE kickoffs SET missing = ?2, done = CASE WHEN ?3 THEN ?4 END WHERE root = ?1 AND done IS NULL",
            params![root, json(&missing), missing.is_empty(), now],
        )?;
        Ok(())
    }

    pub fn kickoff_stack(&self, root: &str, stack: &Stack) -> Result<(), ProjectError> {
        self.conn.execute(
            "UPDATE kickoffs SET stack = ?2 WHERE root = ?1 AND done IS NULL",
            params![root, json(stack)],
        )?;
        Ok(())
    }

    pub fn kickoff_run(&self, root: &str, run: &Run) -> Result<(), ProjectError> {
        self.conn.execute(
            "UPDATE kickoffs SET run = ?2 WHERE root = ?1 AND done IS NULL",
            params![root, json(run)],
        )?;
        Ok(())
    }

    /// The skeleton's issue, made once, first in the order and Ready: the person's click is the approval. Its key.
    pub fn kickoff_skeleton(
        &mut self,
        root: &str,
        actor: &str,
        now: i64,
    ) -> Result<String, ProjectError> {
        let tx = self
            .conn
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let k = of(&tx, root)?.ok_or_else(|| err("not_found", text::start_none()))?;
        if let Some(key) = k.skeleton {
            if super::issue_row(&tx, root, &key).is_ok() {
                return Ok(key);
            }
        }
        let criteria = [text::skeleton_builds(), text::skeleton_tests()];
        let key = super::insert_issue(
            &tx,
            root,
            actor,
            now,
            &text::skeleton_title(),
            "task",
            "high",
            Some(1),
            "",
            &text::skeleton_what(),
            &criteria,
            None,
            "",
        )?;
        tx.execute(
            "UPDATE issues SET scope = ?3, rank = (SELECT MIN(rank) - 1 FROM issues WHERE root = ?1)
             WHERE root = ?1 AND key = ?2",
            params![root, key, json(&["**"])],
        )?;
        let dor = super::read_project(&tx, root)?.dor.len();
        super::backlog::mark_ready(&tx, root, &key, actor, now, dor)?;
        tx.execute(
            "UPDATE kickoffs SET skeleton = ?2 WHERE root = ?1",
            params![root, key],
        )?;
        tx.commit()?;
        Ok(key)
    }
}

#[cfg(test)]
mod tests {
    use super::super::Op;
    use super::*;

    fn op(v: serde_json::Value) -> Op {
        serde_json::from_value(v).unwrap()
    }

    /// A project born from a request with one issue, Ready.
    fn born() -> (ProjectStore, String) {
        let mut s = ProjectStore::in_memory().unwrap();
        s.apply("/w", "ana", 1, op(serde_json::json!({"op": "create_issue", "title": "Sell", "acceptance": ["Given a, When b, Then c"]})))
            .unwrap();
        let key = s.read("/w").unwrap().unwrap().issues[0].key.clone();
        s.kickoff_arm("/w", 1).unwrap();
        (s, key)
    }

    #[test]
    fn the_conditions_are_missing_in_order() {
        assert_eq!(missing(&Facts::default()), Step::ALL);
        let all = Facts {
            stack: true,
            skeleton: true,
            checks: true,
            commit: true,
            passed: true,
        };
        assert_eq!(missing(&all), []);
        assert_eq!(
            missing(&Facts {
                checks: false,
                passed: false,
                ..all
            }),
            [Step::Checks, Step::Passed]
        );
    }

    #[test]
    fn no_issue_leaves_to_do_until_the_start_is_over_not_even_with_a_reason() {
        let (mut s, key) = born();
        let go = |s: &mut ProjectStore, key: &str| {
            s.apply("/w", "ana", 2, op(serde_json::json!({"op": "move", "key": key, "to": "progress", "reason": "I know"})))
        };
        let e = go(&mut s, &key).unwrap_err();
        assert_eq!((e.code.as_str(), e.overridable), ("kickoff", false));
        assert!(e.message.contains("a skeleton that builds"), "{e}");
        // a test run that failed would send it to In progress
        let failed =
            op(serde_json::json!({"op": "tests_run", "key": key, "passed": false, "summary": "x"}));
        assert_eq!(s.apply("/w", "ana", 2, failed).unwrap_err().code, "kickoff");
        s.kickoff_read("/w", &[Step::Passed], 3).unwrap();
        let e = go(&mut s, &key).unwrap_err();
        assert!(
            !e.message.contains("a skeleton") && e.message.contains("checks passing"),
            "{e}"
        );
        assert!(s.read("/w").unwrap().unwrap().start.is_some());
        s.kickoff_read("/w", &[], 4).unwrap();
        // over for good: a later reading does not bring it back
        s.kickoff_read("/w", &Step::ALL, 5).unwrap();
        s.kickoff_arm("/w", 6).unwrap();
        assert!(s.read("/w").unwrap().unwrap().start.is_none());
        go(&mut s, &key).unwrap();
    }

    #[test]
    fn a_project_without_a_start_is_as_it_was() {
        let mut s = ProjectStore::in_memory().unwrap();
        s.apply(
            "/old",
            "ana",
            1,
            op(serde_json::json!({"op": "create_issue", "title": "Sell"})),
        )
        .unwrap();
        assert_eq!(s.kickoff("/old").unwrap(), None);
        // what the host reads of a project that was not born this way is not kept
        s.kickoff_read("/old", &Step::ALL, 2).unwrap();
        assert_eq!(s.kickoff("/old").unwrap(), None);
    }

    #[test]
    fn the_skeleton_is_the_one_issue_that_starts() {
        let (mut s, key) = born();
        let sk = s.kickoff_skeleton("/w", "ana", 2).unwrap();
        assert_eq!(s.kickoff_skeleton("/w", "ana", 3).unwrap(), sk, "made once");
        let p = s.read("/w").unwrap().unwrap();
        let i = p.issues.iter().find(|i| i.key == sk).unwrap();
        assert!(i.ready && i.missing.is_empty(), "{:?}", i.missing);
        match super::super::next::next(&p) {
            super::super::next::Next::Start(issue) => assert_eq!(issue.key, sk),
            other => panic!("{other:?}"),
        }
        s.apply(
            "/w",
            "ana",
            4,
            op(serde_json::json!({"op": "move", "key": sk, "to": "progress"})),
        )
        .unwrap();
        assert!(s.kickoff("/w").unwrap().unwrap().refuses(&key).is_some());
    }
}
