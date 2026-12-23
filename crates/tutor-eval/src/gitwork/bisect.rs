//! The commit that broke a test (ADR-0018 G4): `git bisect`, driven by the project's own test runner.
//!
//! Everything happens in a detached worktree in a temporary folder: the person's checkout, branch, index and
//! unsaved work are never touched, and `git bisect` keeps its state per worktree, so a bisect the person has in
//! course in their own checkout is not touched either. [`plan`] checks the two ends and gives the exact commands
//! for the approval; [`Session::start`] runs only the approved ones; each [`Session::step`] runs the tests on ONE
//! commit, so the caller can show progress and stop between two commits; dropping the session removes the worktree.
//!
//! Rules:
//! - The ends are tested first. If the test passes on the «bad» commit, or fails on the «good» one, the search would
//!   blame an innocent commit: it stops there and says so.
//! - A commit where the test did not run (it does not build, the test does not exist yet, the runner is missing) is
//!   SKIPPED, never counted as good or bad. When only skipped commits are left, the answer is the list of candidates.
//! - The repository's git hooks do not run (`core.hooksPath`): checking out old commits is not the person's gesture.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::codev::{common_dir, q, setup_preview, trimmed};
use super::setup::{self, Setup, Step};
use crate::gitx::{check_rev, git};
use crate::testrun::{self, RunnerKind, Scope, Status as TestStatus, TestRunReport};

/// How the temporary folder shows in the approval: its real name only exists once it is created.
const FOLDER: &str = "<temporary-folder>";
const NO_HOOKS: [&str; 2] = ["-c", "core.hooksPath=/dev/null"];

/// What the person asked for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    /// a revision where the test passed
    pub good: String,
    /// a revision where it fails (`HEAD`)
    pub bad: String,
    /// a runner of `testrun::detect_runners` (`cargo:.`)
    pub runner: String,
    /// one test, by the name the runner takes; empty = every test
    #[serde(default)]
    pub test: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub sha: String,
    pub short: String,
    pub subject: String,
    pub author: String,
    /// seconds since the epoch
    pub time: i64,
}

/// What the search would run, for the approval.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub good: Commit,
    pub bad: Commit,
    /// commits after `good` up to `bad`: one of them is the answer
    pub commits: usize,
    /// at most this many test runs, the two ends included (more only when commits are skipped)
    pub runs: u32,
    pub commands: Vec<String>,
    pub display: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Verdict {
    Good,
    Bad,
    Skip,
}

/// Which question a test run answers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    CheckBad,
    CheckGood,
    Search,
    Done,
}

/// A commit already tested.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tried {
    pub commit: Commit,
    pub phase: Phase,
    pub verdict: Verdict,
    /// the failure's message, or why the test did not run
    pub note: String,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum OutcomeKind {
    /// `commits[0]` is the first bad commit
    Found,
    /// one of `commits`: the ones left could not be tested
    Candidates,
    /// the test passes on the «bad» commit
    BadPasses,
    /// the test did not run on the «bad» commit
    BadDidNotRun,
    /// the test already fails on the «good» commit
    GoodFails,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub kind: OutcomeKind,
    pub commits: Vec<Commit>,
}

/// Where the search is.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub phase: Phase,
    /// the commit the next step tests
    pub next: Option<Commit>,
    /// commits still suspected
    pub left: usize,
    pub tried: Vec<Tried>,
    pub outcome: Option<Outcome>,
}

const FORMAT: &str = "--format=%H%x1f%h%x1f%s%x1f%an%x1f%ct";

fn commit(root: &Path, rev: &str) -> Result<Commit, String> {
    let t = git(root, &["log", "-1", FORMAT, rev, "--"])?;
    let f: Vec<&str> = t.trim_end().split('\u{1f}').collect();
    let [sha, short, subject, author, time] = f[..] else {
        return Err(format!("{rev}: not a commit"));
    };
    Ok(Commit {
        sha: sha.into(),
        short: short.into(),
        subject: subject.into(),
        author: author.into(),
        time: time.parse().unwrap_or(0),
    })
}

fn resolve(root: &Path, rev: &str) -> Result<Commit, String> {
    let rev = check_rev(rev)?;
    let sha = trimmed(
        root,
        &[
            "rev-parse",
            "--verify",
            "--quiet",
            &format!("{rev}^{{commit}}"),
        ],
    )
    .ok_or_else(|| format!("{rev}: no such commit"))?;
    commit(root, &sha)
}

fn check_test(name: &str) -> Result<&str, String> {
    let n = name.trim();
    if n.starts_with('-') || n.chars().any(char::is_control) {
        return Err(format!("not a test name: {n:?}"));
    }
    Ok(n)
}

/// The setup a worktree of this repository gets (chosen by the person), plus the `node_modules` a JavaScript
/// runner lives in: without it no commit could be tested.
fn with_modules(root: &Path, runner: &testrun::Runner, s: &Setup) -> Setup {
    let mut s = s.clone();
    if matches!(runner.kind, RunnerKind::Vitest | RunnerKind::Jest) {
        let pre = trimmed(root, &["rev-parse", "--show-prefix"]).unwrap_or_default();
        let dir = if runner.dir == "." {
            String::new()
        } else {
            format!("{}/", runner.dir)
        };
        let p = format!("{pre}{dir}node_modules");
        if !s.link.contains(&p) {
            s.link.push(p);
        }
    }
    s
}

struct Ready {
    plan: Plan,
    top: PathBuf,
    common: PathBuf,
    steps: Vec<Step>,
}

fn prepare(root: &Path, setup: &Setup, r: &Request) -> Result<Ready, String> {
    let (good, bad) = (resolve(root, &r.good)?, resolve(root, &r.bad)?);
    let test = check_test(&r.test)?;
    if good.sha == bad.sha {
        return Err("the good and the bad commit are the same".into());
    }
    git(root, &["merge-base", "--is-ancestor", &good.sha, &bad.sha]).map_err(|_| {
        format!(
            "{} is not in the history of {}: pick an earlier commit of the same line",
            good.short, bad.short
        )
    })?;
    let runner = testrun::detect_runners(root)
        .into_iter()
        .find(|x| x.id == r.runner)
        .ok_or_else(|| format!("no test runner {} in this folder", r.runner))?;
    if !runner.available {
        return Err(runner.reason);
    }
    let commits = trimmed(
        root,
        &["rev-list", "--count", &format!("{}..{}", good.sha, bad.sha)],
    )
    .and_then(|n| n.parse::<usize>().ok())
    .unwrap_or(0);
    let common = common_dir(root)?;
    let (top, steps, _) = setup_preview(root, &with_modules(root, &runner, setup))?;
    let what = if test.is_empty() {
        String::new()
    } else {
        format!("  # only the test {}", q(test))
    };
    let mut commands = vec![format!("git worktree add --detach -- {FOLDER} {}", bad.sha)];
    commands.extend(setup::shown(&top, &common, Path::new(FOLDER), &steps));
    commands.push(format!("git bisect start {} {}", bad.sha, good.sha));
    commands.push(format!(
        "{}{what}  # once per commit, in {FOLDER}{}",
        runner.command,
        if runner.dir == "." {
            String::new()
        } else {
            format!("/{}", runner.dir)
        }
    ));
    commands.push(format!("rm -r -- {FOLDER}  # at the end, or when you stop"));
    Ok(Ready {
        plan: Plan {
            runs: 2 + usize::BITS - commits.saturating_sub(1).leading_zeros(),
            good,
            bad,
            commits,
            display: commands.join("\n"),
            commands,
        },
        top,
        common,
        steps,
    })
}

/// What the search would run. Read-only.
pub fn plan(root: &Path, setup: &Setup, r: &Request) -> Result<Plan, String> {
    prepare(root, setup, r).map(|x| x.plan)
}

/// What a test run says about its commit, and why.
fn verdict(r: &TestRunReport, one: bool) -> (Verdict, String) {
    let line = |s: &str| {
        s.lines()
            .map(str::trim)
            .find(|l| !l.is_empty())
            .unwrap_or("")
            .chars()
            .take(300)
            .collect::<String>()
    };
    if !r.ran || r.results.is_empty() {
        return (Verdict::Skip, line(&r.note));
    }
    if let Some(f) = r.results.iter().find(|c| c.status == TestStatus::Failed) {
        let m = line(f.message.as_deref().unwrap_or(""));
        let n = if m.is_empty() {
            f.name.clone()
        } else {
            format!("{}: {m}", f.name)
        };
        return (Verdict::Bad, n);
    }
    if !r.results.iter().any(|c| c.status == TestStatus::Passed) {
        return (Verdict::Skip, "the test did not run on this commit".into());
    }
    // one test asked for and passed: another target that does not build says nothing about it
    if r.ok || one {
        return (Verdict::Good, String::new());
    }
    (
        Verdict::Skip,
        "the runner failed without a failing test".into(),
    )
}

/// A search in course: owns the temporary worktree.
pub struct Session {
    root: PathBuf,
    /// removed when the session is dropped
    folder: tempfile::TempDir,
    /// the project inside the worktree (the project may be a folder of the repository)
    dir: PathBuf,
    request: Request,
    plan: Plan,
    phase: Phase,
    tried: Vec<Tried>,
    outcome: Option<Outcome>,
}

impl Drop for Session {
    fn drop(&mut self) {
        // git forgets the worktree once its folder is gone (its `refs/bisect` go with it)
        let _ = std::fs::remove_dir_all(self.folder.path());
        let _ = git(&self.root, &["worktree", "prune"]);
    }
}

impl Session {
    /// Creates the worktree, only if the commands are still the ones approved.
    pub fn start(
        root: &Path,
        setup: &Setup,
        r: &Request,
        expected: &str,
    ) -> Result<Session, String> {
        let ready = prepare(root, setup, r)?;
        if ready.plan.display != expected {
            return Err("the repository changed since the approval: look at the plan again".into());
        }
        let folder = tempfile::Builder::new()
            .prefix("dxtutor-bisect-")
            .tempdir()
            .map_err(|e| format!("could not create a temporary folder: {e}"))?;
        let top = super::codev::canon(folder.path());
        let pre = trimmed(root, &["rev-parse", "--show-prefix"]).unwrap_or_default();
        let s = Session {
            root: root.to_path_buf(),
            dir: top.join(pre),
            folder,
            request: r.clone(),
            plan: ready.plan,
            phase: Phase::CheckBad,
            tried: vec![],
            outcome: None,
        };
        let at = top.display().to_string();
        let mut a = NO_HOOKS.to_vec();
        a.extend(["worktree", "add", "--detach", "--", &at, &s.plan.bad.sha]);
        git(root, &a)?;
        if let Some(d) = setup::apply(&ready.top, &ready.common, &top, &ready.steps)
            .into_iter()
            .find(|d| d.outcome == "failed")
        {
            return Err(format!("{}: {}", d.path, d.error.unwrap_or_default()));
        }
        Ok(s)
    }

    fn wt(&self, args: &[&str]) -> Result<String, String> {
        let mut a = NO_HOOKS.to_vec();
        a.extend(args);
        git(self.folder.path(), &a)
    }

    pub fn state(&self) -> State {
        let next = (self.phase != Phase::Done)
            .then(|| commit(self.folder.path(), "HEAD").ok())
            .flatten();
        State {
            phase: self.phase,
            next,
            left: match self.phase {
                Phase::CheckBad | Phase::CheckGood => self.plan.commits,
                Phase::Search => self.suspects().len(),
                Phase::Done => self.outcome.as_ref().map_or(0, |o| o.commits.len()),
            },
            tried: self.tried.clone(),
            outcome: self.outcome.clone(),
        }
    }

    /// The commits git still suspects (the skipped ones included).
    fn suspects(&self) -> Vec<String> {
        self.wt(&[
            "rev-list",
            "refs/bisect/bad",
            "--not",
            "--glob=refs/bisect/good-*",
        ])
        .map(|t| t.lines().map(String::from).collect())
        .unwrap_or_default()
    }

    fn skipped(&self) -> Vec<String> {
        self.wt(&[
            "for-each-ref",
            "--format=%(objectname)",
            "refs/bisect/skip-*",
        ])
        .map(|t| t.lines().map(String::from).collect())
        .unwrap_or_default()
    }

    fn end(&mut self, kind: OutcomeKind, commits: Vec<Commit>) {
        self.phase = Phase::Done;
        self.outcome = Some(Outcome { kind, commits });
    }

    /// Marks the commit checked out, and reads where git goes next.
    fn mark(&mut self, args: &[&str]) -> Result<(), String> {
        // git's words change between versions («first bad commit», «first 'bad' commit») and with only skipped
        // commits left it exits 2: its refs say where the search is
        let r = self.wt(args);
        let left = self.suspects();
        if left.is_empty() {
            return Err(r
                .err()
                .unwrap_or_else(|| "git bisect has no commit left".into()));
        }
        let skipped = self.skipped();
        let (kind, over) = if left.len() == 1 {
            (OutcomeKind::Found, true)
        } else {
            let bad = self.wt(&["rev-parse", "--verify", "refs/bisect/bad"])?;
            (
                OutcomeKind::Candidates,
                left.iter().all(|s| s == bad.trim() || skipped.contains(s)),
            )
        };
        if over {
            let c = left
                .iter()
                .map(|s| commit(self.folder.path(), s))
                .collect::<Result<Vec<_>, _>>()?;
            self.end(kind, c);
            return Ok(());
        }
        r.map(|_| ())
    }

    /// Tests the commit checked out and moves to the next one. Takes as long as the project's tests.
    pub fn step(&mut self) -> Result<State, String> {
        if self.phase == Phase::Done {
            return Ok(self.state());
        }
        let here = commit(self.folder.path(), "HEAD")?;
        let test = self.request.test.trim().to_string();
        let (v, note, duration_ms) = match testrun::detect_runners(&self.dir)
            .into_iter()
            .find(|x| x.id == self.request.runner)
        {
            None => (
                Verdict::Skip,
                "this commit does not have that test runner".to_string(),
                0,
            ),
            Some(r) => {
                let scope = if test.is_empty() {
                    Scope::All
                } else {
                    Scope::Case { name: test.clone() }
                };
                let rep = testrun::run(&self.dir, &r, &scope);
                let (v, n) = verdict(&rep, !test.is_empty());
                (v, n, rep.duration_ms)
            }
        };
        let phase = self.phase;
        self.tried.push(Tried {
            commit: here,
            phase,
            verdict: v,
            note,
            duration_ms,
        });
        // what the tests wrote in tracked files must not stop the next checkout (this folder is ours)
        self.wt(&["reset", "-q", "--hard"])?;
        let (good, bad) = (self.plan.good.sha.clone(), self.plan.bad.sha.clone());
        match (phase, v) {
            (Phase::CheckBad, Verdict::Good) => self.end(OutcomeKind::BadPasses, vec![]),
            (Phase::CheckBad, Verdict::Skip) => self.end(OutcomeKind::BadDidNotRun, vec![]),
            (Phase::CheckBad, Verdict::Bad) => {
                self.wt(&["checkout", "-q", "--detach", &good, "--"])?;
                self.phase = Phase::CheckGood;
            }
            (Phase::CheckGood, Verdict::Bad) => self.end(OutcomeKind::GoodFails, vec![]),
            // a good end that cannot run stays the person's word: `tried` shows it was not confirmed
            (Phase::CheckGood, _) => {
                self.phase = Phase::Search;
                self.mark(&["bisect", "start", &bad, &good])?;
            }
            (_, Verdict::Good) => self.mark(&["bisect", "good"])?,
            (_, Verdict::Bad) => self.mark(&["bisect", "bad"])?,
            (_, Verdict::Skip) => self.mark(&["bisect", "skip"])?,
        }
        Ok(self.state())
    }
}

#[cfg(test)]
mod tests;
