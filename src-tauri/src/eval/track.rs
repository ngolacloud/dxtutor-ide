//! Did the agent keep its bearings? Counted from the conversation's own events:
//! - `asked`: how many times the person had to answer (approvals and blocks to review);
//! - `repeated`: the same call made again with nothing changed in between;
//! - `written` / `redone`: lines written, and lines the agent took out that it had written itself (rework);
//! - `repairs`, `left_failing`: the final check asked for a fix, or ended with something failing;
//! - `stray`: files changed outside what the task may change.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use serde::Serialize;
use serde_json::Value;
use tutor_agent::hunks::ValidationStatus;
use tutor_agent::AgentEvent;

use super::TaskResult;
use crate::codev_agent::HunkVerdict;

#[derive(Debug, Clone, Default, Serialize)]
pub struct Track {
    pub asked: u32,
    pub repeated: u32,
    pub written: u32,
    pub redone: u32,
    pub repairs: u32,
    pub left_failing: u32,
    pub stray: Vec<String>,
    #[serde(skip)]
    calls: HashSet<String>,
    /// the blocks on their way: hunk → (path, the text it replaces, the new text)
    #[serde(skip)]
    open: HashMap<String, (String, String, String)>,
    /// the lines the agent wrote and that are still there, by path
    #[serde(skip)]
    mine: HashMap<String, HashMap<String, u32>>,
}

/// The lines that count: not the blank ones nor the lone braces, which any change moves around.
fn lines(s: &str) -> impl Iterator<Item = String> + '_ {
    s.lines()
        .map(|l| l.trim().to_string())
        .filter(|l| l.chars().filter(|c| c.is_alphanumeric()).count() > 2)
}

impl Track {
    pub fn on(&mut self, e: &AgentEvent) {
        match e {
            AgentEvent::ToolStart { name, input, .. } => self.call(name, input),
            AgentEvent::HunkReview { .. } => self.asked += 1,
            AgentEvent::HunkStart {
                hunk, path, old, ..
            } => self.start(hunk, path, old),
            AgentEvent::HunkEnd { hunk, text, .. } => self.end(hunk, text),
            AgentEvent::HunkApplied { hunk, .. } => self.applied(hunk),
            AgentEvent::Validation { status, .. } => match status {
                ValidationStatus::Repairing => self.repairs += 1,
                ValidationStatus::Failed => self.left_failing += 1,
                _ => {}
            },
            _ => {}
        }
    }

    fn call(&mut self, name: &str, input: &Value) {
        if !self.calls.insert(format!("{name} {input}")) {
            self.repeated += 1;
        }
    }

    fn start(&mut self, hunk: &str, path: &str, old: &str) {
        self.open
            .insert(hunk.into(), (path.into(), old.into(), String::new()));
    }

    fn end(&mut self, hunk: &str, text: &str) {
        if let Some(h) = self.open.get_mut(hunk) {
            h.2 = text.into();
        }
    }

    fn applied(&mut self, hunk: &str) {
        let Some((path, old, new)) = self.open.remove(hunk) else {
            return;
        };
        // something changed: running the tests or reading the file again is no longer a repetition
        self.calls.clear();
        let mut added: HashMap<String, u32> = HashMap::new();
        for l in lines(&new) {
            *added.entry(l).or_default() += 1;
        }
        let mine = self.mine.entry(path).or_default();
        for l in lines(&old) {
            // a line that is on both sides stayed where it was
            if let Some(n) = added.get_mut(&l).filter(|n| **n > 0) {
                *n -= 1;
            } else if let Some(m) = mine.get_mut(&l).filter(|m| **m > 0) {
                *m -= 1;
                self.redone += 1;
            }
        }
        for (l, n) in added {
            self.written += n;
            *mine.entry(l).or_default() += n;
        }
    }
}

/// The same answer for every block of a review.
pub fn verdicts(hunks: &[String], accept: bool) -> Vec<HunkVerdict> {
    hunks
        .iter()
        .map(|h| HunkVerdict {
            hunk: h.clone(),
            accept,
            reason: (!accept).then(|| super::NO_HUMAN.to_string()),
        })
        .collect()
}

/// What the tools leave behind by running, not what the agent wrote.
const LEFTOVERS: &[&str] = &["__pycache__", "node_modules", "target", ".dxtutor"];

/// The files changed since the task's first commit that `scope` does not cover (an empty scope: anything goes).
pub fn stray(dir: &Path, scope: &[String]) -> Result<Vec<String>, String> {
    if scope.is_empty() {
        return Ok(vec![]);
    }
    let git = |args: &[&str]| {
        let o = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["-c", "core.quotepath=off"])
            .args(args)
            .output()
            .map_err(|e| format!("git: {e}"))?;
        if !o.status.success() {
            return Err(String::from_utf8_lossy(&o.stderr).trim().to_string());
        }
        Ok(String::from_utf8_lossy(&o.stdout).into_owned())
    };
    // the first commit, whatever the agent committed after it
    let first = git(&["rev-list", "--max-parents=0", "HEAD"])?;
    let first = first.lines().next().unwrap_or("HEAD").to_string();
    let changed = git(&["diff", "--name-only", &first])?;
    let new = git(&["ls-files", "--others", "--exclude-standard"])?;
    let covered = |f: &str| {
        scope.iter().any(|s| {
            let s = s.trim_end_matches('/');
            f == s || f.strip_prefix(s).is_some_and(|r| r.starts_with('/'))
        })
    };
    let mut all: Vec<String> = changed
        .lines()
        .chain(new.lines())
        .filter(|f| !f.split('/').any(|part| LEFTOVERS.contains(&part)) && !covered(f))
        .map(str::to_string)
        .collect();
    all.sort();
    all.dedup();
    Ok(all)
}

/// The table of the report.
pub fn markdown(rs: &[TaskResult]) -> String {
    let mut out = String::from(
        "\n## Bearings\n\n| Task | Asked | Repeated calls | Lines written | Redone | Repairs | Left failing | Outside the scope |\n|---|---|---|---|---|---|---|---|\n",
    );
    for r in rs {
        let t = &r.track;
        let share = (t.redone * 100).checked_div(t.written).unwrap_or(0);
        let stray = if t.stray.is_empty() {
            "—".to_string()
        } else {
            t.stray.join(", ")
        };
        out.push_str(&format!(
            "| {} | {} | {} | {} | {} ({share} %) | {} | {} | {stray} |\n",
            r.id, t.asked, t.repeated, t.written, t.redone, t.repairs, t.left_failing
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn hunk(t: &mut Track, path: &str, old: &str, new: &str) {
        t.start("h", path, old);
        t.end("h", new);
        t.applied("h");
    }

    #[test]
    fn rework_is_the_agent_s_own_lines_taken_out() {
        let mut t = Track::default();
        hunk(&mut t, "a.py", "theirs = 1\n", "alpha = 1\nbeta = 2\n");
        // the project's own line is not rework
        assert_eq!((t.written, t.redone), (2, 0));
        // one line stays, one is replaced
        hunk(
            &mut t,
            "a.py",
            "alpha = 1\nbeta = 2\n",
            "alpha = 1\nbeta = 3\n}\n",
        );
        assert_eq!((t.written, t.redone), (3, 1));
        // the same text in another file was never the agent's
        hunk(&mut t, "b.py", "alpha = 1\n", "");
        assert_eq!(t.redone, 1);
        // a block that was never applied counts for nothing
        t.start("x", "a.py", "alpha = 1\n");
        t.end("x", "gamma = 9\n");
        assert_eq!((t.written, t.redone), (3, 1));
    }

    #[test]
    fn a_call_is_repeated_only_when_nothing_changed_since() {
        let mut t = Track::default();
        t.call("run_tests", &json!({}));
        t.call("read", &json!({"path": "a"}));
        assert_eq!(t.repeated, 0);
        t.call("run_tests", &json!({}));
        assert_eq!(t.repeated, 1);
        hunk(&mut t, "a", "", "new line\n");
        t.call("run_tests", &json!({}));
        assert_eq!(t.repeated, 1);
    }
}
