//! Multi Co-Dev, phase 4 — the assisted Co-Dev reviewer and the integration gate (the use case,
//! independent of Tauri; `commands::codev_review` is the thin adapter).
//!
//! - **Request review** (a human starts it, with the approval dialog): the issue branch merged onto
//!   the default branch's tip becomes a candidate commit, checked out in a temporary worktree
//!   (`tutor_eval::gitwork::integrate`); a conflict is reported with its files and nothing else
//!   happens. There the project's mandatory checks run (each command, exit code, masked tail, time)
//!   and the architect's rules read the files the candidate changes. Only when every check passed
//!   and no rule broke does the **Co-Dev reviewer** run: an agent with read-only tools (`read`,
//!   `glob`, `grep`) rooted in that worktree and one tool of its own, `review_verdict` — no other
//!   session's tools or prompt change. It gets the diff, the criteria, the DoD and the check results,
//!   not the repository, and answers criterion by criterion with evidence that is checked against
//!   the candidate before it is kept. Everything is stored with the exact tips, commit and tree.
//! - **Integrate** (a human clicks it, with the approval dialog): the gate
//!   (`tutor_board::project::integration::gate`) is asked again with the facts read right then; only
//!   if all three conditions hold does the default branch fast-forward to exactly the reviewed
//!   commit — after an undo snapshot and the secret scan of what it brings, audited before and with
//!   the result; never a push, never forced. Then the issue moves by the Project's rules and the
//!   issue's Co-Dev worktree goes if it is clean (an open session is closed by the interface, which
//!   releases its claims and its worktree by the phase 3 rules).

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{json, Value};
use tutor_agent::context::ReplyLang;
use tutor_agent::tools::{coding_tools, ToolsetOptions};
use tutor_agent::{
    Agent, AgentConfig, AgentEvent, Decision, DeniedBy, Effort, Message, Provider, SystemBlock,
    Tool, ToolCtx, ToolOutput, Transcript,
};
use tutor_board::project::integration::{
    self as ig, ArchFinding, CheckRun, Evidence, Gate, GateFacts, Review, SecurityScan, Tips,
    Verdict,
};
use tutor_board::project::risks::AcceptedRisk;
use tutor_board::project::{spec, Check, GateData, ProjectStore};
use tutor_eval::gitwork::{codev as wt, integrate as gi};

use crate::board::{actor, ide_audit_entry, now_ms, IdeAudit};
use crate::place::Place;

/// How long one mandatory check may run.
const CHECK_TIMEOUT: Duration = Duration::from_secs(30 * 60);
/// What the reviewer gets of the diff (the rest it reads with its tools).
const DIFF_MAX_CHARS: usize = 40_000;
/// The end of a check's output that is kept (and masked).
const TAIL_LINES: usize = 60;
const TAIL_CHARS: usize = 6_000;
/// Requests the reviewer may make.
const REVIEWER_ITERATIONS: u32 = 24;
/// The reviewer's only tools besides its own (all read-only).
const READ_TOOLS: [&str; 3] = ["read", "glob", "grep"];

fn store(db: &Path) -> Result<ProjectStore, String> {
    ProjectStore::open(db)
}

/* ───── who decided (Multi Co-Dev, phase 5) ───── */

/// Who the audit log says acted for an autonomous step.
pub const AUTONOMY_ACTOR: &str = "Co-Dev (autonomia)";

/// Who decided an action of the review: a human in the approval dialog, or a delegation (phase 5:
/// the backend acts on what a human delegated; every audit row it writes goes to `audit`, for the
/// autonomy's log).
#[derive(Clone, Debug)]
pub enum By {
    Human {
        /// when the human decided (ms)
        decided_at: Option<i64>,
    },
    Delegation {
        id: i64,
        granted_by: String,
        audit: Arc<Mutex<Vec<i64>>>,
    },
}

impl By {
    pub fn human(decided_at: Option<i64>) -> Self {
        By::Human { decided_at }
    }
}

/// One row of the audit log for a review action (origin `ide`, feature `codev`), as `by` decided
/// it; returns its id. A delegation's row says so: mode `autonomous`, decided by `delegation:<id>:
/// <who granted it>`.
#[allow(clippy::too_many_arguments)]
pub(crate) fn audit_as(
    db: &Path,
    at: &Place,
    by: &By,
    key: &str,
    action: &str,
    command: &str,
    scope: &str,
    outcome: &str,
    reason: Option<String>,
) -> Result<i64, String> {
    let redactor = at.redactor();
    let (who, decided_at) = match by {
        By::Human { decided_at } => (actor(&at.board), *decided_at),
        By::Delegation { .. } => (AUTONOMY_ACTOR.to_string(), None),
    };
    let mut e = ide_audit_entry(
        &IdeAudit {
            feature: "codev".into(),
            action: action.into(),
            command: command.into(),
            scope: Some(scope.into()),
            approved: true,
            reason,
            outcome: Some(outcome.into()),
            decided_at,
        },
        &who,
        now_ms(),
        &redactor,
    )
    .map_err(|e| e.message)?;
    e.issue_key = Some(key.to_string());
    if let By::Delegation { id, granted_by, .. } = by {
        e.mode = "autonomous".into();
        e.verdict = Some("delegated".into());
        e.decided_by = Some(format!("delegation:{id}:{granted_by}"));
    }
    let id = store(db)?
        .record_audit_id(&at.board, &e)
        .map_err(|e| e.message)?;
    if let By::Delegation { audit, .. } = by {
        audit.lock().unwrap_or_else(|e| e.into_inner()).push(id);
    }
    Ok(id)
}

/* ───── the reviews running in this app (one per issue) ───── */

fn running() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    static R: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();
    R.get_or_init(Mutex::default)
}

fn job_key(at: &Place, key: &str) -> String {
    format!("{}\n{key}", at.board)
}

/// A review of this issue runs in this app now.
pub fn is_running(at: &Place, key: &str) -> bool {
    running().lock().unwrap().contains_key(&job_key(at, key))
}

/// Asks the running review of the issue to stop (a check is killed, the reviewer stops).
pub fn cancel(at: &Place, key: &str) -> bool {
    match running().lock().unwrap().get(&job_key(at, key)) {
        Some(f) => {
            f.store(true, Ordering::SeqCst);
            true
        }
        None => false,
    }
}

/// Requests and integrations of one app never interleave (the tips are read and used in one go).
pub(crate) fn serial() -> &'static Mutex<()> {
    static L: OnceLock<Mutex<()>> = OnceLock::new();
    L.get_or_init(Mutex::default)
}

/* ───── what the review panel shows ───── */

/// The gate of an issue as the panel shows it, with what each button would run.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewState {
    pub key: String,
    pub title: String,
    /// the newest review
    pub review: Option<Review>,
    pub running: bool,
    /// the tips now (`None`: `tips_error` says why)
    pub tips: Option<Tips>,
    pub tips_error: Option<String>,
    /// commits the issue branch has that the default branch has not
    pub ahead: u32,
    /// the project's mandatory checks now
    pub checks: Vec<Check>,
    pub criteria: Vec<String>,
    pub gate: Gate,
    /// what «Request review» runs (for the approval dialog); `None`: `request_blocked` says why
    pub request: Option<String>,
    pub request_blocked: Option<String>,
    /// what «Integrate» runs, when the gate holds
    pub integrate: Option<String>,
    /// uncommitted changes in the issue's Co-Dev worktree: they are not part of any review
    pub uncommitted: Vec<String>,
    /// the open Co-Dev session working on the issue
    pub session: Option<String>,
    /// S4: the accepted security risks still in force (an accepted finding no longer blocks)
    pub accepted: Vec<AcceptedRisk>,
}

/// The open session working on `key` of the Project of `root` (the same key may exist in another
/// Project of the workspace).
pub(crate) fn session_of(root: &str, key: &str) -> Option<String> {
    let here = std::fs::canonicalize(root).unwrap_or_else(|_| PathBuf::from(root));
    crate::codev_agent::live_sessions()
        .into_iter()
        .find(|s| {
            s.issue.as_deref() == Some(key)
                && std::fs::canonicalize(&s.board).unwrap_or_else(|_| PathBuf::from(&s.board))
                    == here
        })
        .map(|s| s.id)
}

pub(crate) struct Facts {
    pub data: GateData,
    pub review: Option<Review>,
    pub tips: Result<gi::Tips, String>,
    pub candidate_ok: bool,
    /// S4: the accepted security risks of the project still in force (read now)
    pub accepted: Vec<AcceptedRisk>,
}

/// S4: the accepted security risks of the project still in force.
fn accepted_security(st: &ProjectStore, at: &Place) -> Vec<AcceptedRisk> {
    st.accepted_risks(&at.board, now_ms())
        .unwrap_or_default()
        .into_iter()
        .filter(|r| r.kind == "security")
        .collect()
}

pub(crate) fn board_tips(t: &gi::Tips) -> Tips {
    Tips {
        target: t.target.clone(),
        base: t.base.clone(),
        branch: t.branch.clone(),
        head: t.head.clone(),
    }
}

pub(crate) fn facts(db: &Path, at: &Place, key: &str) -> Result<Facts, String> {
    let st = store(db)?;
    let data = st.gate_facts(&at.board, key).map_err(|e| e.message)?;
    let review = st.review_latest(&at.board, key).map_err(|e| e.message)?;
    let branch = data
        .branch
        .clone()
        .or_else(|| review.as_ref().map(|r| r.tips.branch.clone()));
    let tips = match branch {
        Some(b) => gi::tips(&at.git_dir(), &b),
        None => Err(format!(
            "{key} has no branch yet: start it with Co-Dev, or create its branch"
        )),
    };
    let candidate_ok = review.as_ref().is_some_and(|r| {
        !r.candidate.is_empty()
            // kept under the issue's name: a review of before covered only the folder that was open
            && gi::kept(&at.git_dir(), &at.git_name(key)).as_deref() == Some(r.candidate.as_str())
            && gi::verify(
                &at.git_dir(),
                &r.candidate,
                &r.tree,
                &r.tips.base,
                &r.tips.head,
            )
    });
    let accepted = accepted_security(&st, at);
    Ok(Facts {
        data,
        review,
        tips,
        candidate_ok,
        accepted,
    })
}

pub(crate) fn gate_of(f: &Facts, running: bool) -> Gate {
    let now = f.tips.as_ref().map(board_tips);
    let accepted: Vec<String> = f.accepted.iter().map(|r| r.key.clone()).collect();
    ig::gate(&GateFacts {
        review: f.review.as_ref(),
        running,
        now: now.as_ref().map_err(|e| e.as_str()),
        candidate_ok: f.candidate_ok,
        checks: &f.data.checks,
        criteria: &f.data.criteria,
        functional: f.data.functional.as_ref(),
        functional_criteria: f.data.functional_criteria.as_deref(),
        accepted: &accepted,
    })
}

fn pairs(checks: &[Check]) -> Vec<(String, String)> {
    checks
        .iter()
        .map(|c| (c.name.clone(), c.command.clone()))
        .collect()
}

/// Why «Request review» cannot run now, or the exact text of what it runs.
fn request_plan(
    ibase: &Path,
    at: &Place,
    key: &str,
    f: &Facts,
    ahead: u32,
    account: Option<&account::Account>,
) -> Result<String, String> {
    let t = f.tips.as_ref().map_err(|e| e.clone())?;
    if f.data.checks.is_empty() {
        return Err(
            "the project has no mandatory checks: set them in the Project's settings".into(),
        );
    }
    if f.data.criteria.is_empty() {
        return Err(format!(
            "{key} has no acceptance criteria: the reviewer confirms them"
        ));
    }
    if ahead == 0 {
        return Err(format!(
            "{} has no commit that {} does not have: nothing to review",
            t.branch, t.target
        ));
    }
    let plan = gi::request_command(
        &at.git_dir(),
        ibase,
        &at.git_name(key),
        t,
        &pairs(&f.data.checks),
        &at.in_repo(),
    )?;
    // ADR-0010 G2c: the reviewer on an agent of the account is approved with its exact command
    Ok(match account {
        Some(a) => format!("{plan}\n{}", account::plan_line(a)),
        None => plan,
    })
}

/// What a Co-Dev worktree of the issue leaves after the integration (its name, and the line the approval
/// shows) when there is one to remove. Never one an open session works in, and only the one on the reviewed
/// branch.
fn worktree_removal(
    db: &Path,
    wbase: &Path,
    at: &Place,
    key: &str,
    branch: &str,
    session: &Option<String>,
) -> Option<wt::Removal> {
    let name = crate::codev_worktree::worktree_name(db, wbase, at, key);
    let w = wt::find(&at.git_dir(), wbase, &name).ok()??;
    if session.is_some()
        || crate::codev_worktree::session_in(&w.path).is_some()
        || w.branch.as_deref() != Some(branch)
    {
        return None;
    }
    wt::remove_plan(&at.git_dir(), wbase, &name).ok()
}

fn integrate_plan(
    db: &Path,
    wbase: &Path,
    at: &Place,
    key: &str,
    r: &Review,
    session: &Option<String>,
) -> String {
    let mut s = gi::integrate_command(&at.git_dir(), &r.candidate);
    if let Some(rm) = worktree_removal(db, wbase, at, key, &r.tips.branch, session) {
        s.push('\n');
        s.push_str(&rm.command);
        s.push_str("   # the issue's Co-Dev worktree, only if it has no uncommitted changes");
    }
    s
}

/// The issue's review panel: the gate now and what each button would run. Read-only.
pub fn state(
    db: &Path,
    ibase: &Path,
    wbase: &Path,
    at: &Place,
    key: &str,
) -> Result<ReviewState, String> {
    state_for(db, ibase, wbase, at, key, None)
}

/// [`state`], with the request planned for the reviewer on an agent of the account (ADR-0010 G2c).
pub fn state_for(
    db: &Path,
    ibase: &Path,
    wbase: &Path,
    at: &Place,
    key: &str,
    account: Option<&account::Account>,
) -> Result<ReviewState, String> {
    let f = facts(db, at, key)?;
    let run = is_running(at, key);
    let gate = gate_of(&f, run);
    let ahead = f
        .tips
        .as_ref()
        .ok()
        .and_then(|t| gi::ahead(&at.git_dir(), t).ok())
        .unwrap_or(0);
    let (request, request_blocked) = if run {
        (None, Some("a review of this issue is running".to_string()))
    } else {
        match request_plan(ibase, at, key, &f, ahead, account) {
            Ok(c) => (Some(c), None),
            Err(e) => (None, Some(e)),
        }
    };
    let session = session_of(&at.board, key);
    let integrate = match (&f.review, gate.ok) {
        (Some(r), true) => Some(integrate_plan(db, wbase, at, key, r, &session)),
        _ => None,
    };
    // the issue's worktree, on the issue's branch
    let branch = f.tips.as_ref().ok().map(|t| t.branch.clone());
    let name = crate::codev_worktree::worktree_name(db, wbase, at, key);
    let uncommitted = wt::find(&at.git_dir(), wbase, &name)
        .ok()
        .flatten()
        .filter(|w| w.branch.is_some() && w.branch == branch)
        .map(|w| w.dirty)
        .unwrap_or_default();
    Ok(ReviewState {
        key: key.to_string(),
        title: f.data.title.clone(),
        review: f.review.clone(),
        running: run,
        tips_error: f.tips.as_ref().err().cloned(),
        tips: f.tips.as_ref().ok().map(board_tips),
        ahead,
        checks: f.data.checks,
        criteria: f.data.criteria,
        gate,
        request,
        request_blocked,
        integrate,
        uncommitted,
        session,
        accepted: f.accepted,
    })
}

/* ───── the issue's process (requirements → … → review), read-only ───── */

/// The process of issue `key`: each step with its state, read now from what the IDE recorded — the specification
/// of the issue's project folder, the Co-Dev change sets, the `tdd`/`red` rows, the test runs on the linked commits,
/// the newest review and the gate (asked only when the issue has a branch or a review: it reads the tips from git).
/// The rules are [`tutor_board::project::process::process`]'s. Read-only: nothing is created.
pub fn process(
    db: &Path,
    at: &Place,
    key: &str,
) -> Result<tutor_board::project::process::Process, String> {
    use tutor_board::project::{methods, process as pr};
    let st = store(db)?;
    let p = st.load(&at.board, now_ms()).map_err(|e| e.message)?;
    let issue = p
        .issues
        .iter()
        .find(|i| i.key == key)
        .ok_or_else(|| format!("the issue {key} does not exist"))?;
    let detail = st.detail(&at.board, key).map_err(|e| e.message)?;
    let changed: Vec<String> = detail.change_sets.iter().map(|c| c.path.clone()).collect();
    let reds = st.tdd_reds(&at.board, key).map_err(|e| e.message)?;
    let shas: Vec<String> = issue
        .links
        .iter()
        .filter(|l| l.kind == "commit")
        .map(|l| l.reference.clone())
        .collect();
    let mut runs = st
        .test_results_for(&at.board, &shas)
        .map_err(|e| e.message)?;
    runs.sort_by_key(|r| std::cmp::Reverse(r.at));
    drop(st);
    let spec = spec::load(at.board_dir());
    let running = is_running(at, key);
    let f = facts(db, at, key)?;
    let gate = (f.tips.is_ok() || f.review.is_some()).then(|| gate_of(&f, running));
    let project = at.project();
    Ok(pr::process(&pr::Facts {
        issue,
        spec: &spec,
        changed: &changed,
        project: &project,
        test_first: methods::test_first(&p.method),
        reds: &reds,
        runs: &runs,
        review: f.review.as_ref(),
        gate: gate.as_ref(),
        running,
    }))
}

/* ───── S4: accepting a security risk ───── */

/// Who may accept a security risk: with people in a `team.json`, a Tech Lead, an Architect or a Product
/// Owner (never the developer alone); without people, whoever is at the keyboard (nothing to go by).
pub const RISK_ROLES: [&str; 3] = ["tech_lead", "architect", "product_owner"];

/// Accepts a finding of the newest review of issue `key` (by its key — only one the analysis found),
/// with a reason, for `days` (1–30). A person's act only (the autonomy has no path here), audited BEFORE
/// it is kept (no audit, no acceptance) and with the result. The gate reads it at its next ask.
pub fn accept_risk(
    db: &Path,
    at: &Place,
    key: &str,
    finding: &str,
    reason: &str,
    days: i64,
    decided_at: Option<i64>,
) -> Result<AcceptedRisk, String> {
    crate::roles::require_on_issue(at, &RISK_ROLES, "aceitar um risco de segurança")?;
    let reason = reason.trim();
    if reason.chars().count() < 3 {
        return Err("accepting a security risk needs a reason".into());
    }
    let mut st = store(db)?;
    let review = st
        .review_latest(&at.board, key)
        .map_err(|e| e.message)?
        .ok_or_else(|| format!("{key} has no review"))?;
    let f = review
        .security
        .as_ref()
        .and_then(|s| s.findings.iter().find(|f| f.key == finding))
        .cloned()
        .ok_or_else(|| format!("the newest review of {key} has no security finding {finding}"))?;
    let label = format!("{} — {}", f.label(), f.message);
    let days = days.clamp(1, tutor_board::project::risks::MAX_DAYS);
    let by = By::human(decided_at);
    let what = format!("accept {} for {days} day(s)", f.label());
    audit_as(
        db,
        at,
        &by,
        key,
        "review.risk.accept",
        &what,
        &f.key,
        "sent",
        Some(reason.to_string()),
    )?;
    let kept = st.accept_risk(
        &at.board,
        &f.key,
        "security",
        &label,
        reason,
        &actor(&at.board),
        now_ms(),
        days,
    );
    let _ = audit_as(
        db,
        at,
        &by,
        key,
        "review.risk.accept",
        &what,
        &f.key,
        if kept.is_ok() { "ok" } else { "failed" },
        kept.as_ref().err().map(|e| e.message.clone()),
    );
    kept.map_err(|e| e.message)
}

/// Ends an accepted security risk now (it blocks again at the gate's next ask). Audited.
pub fn revoke_risk(
    db: &Path,
    at: &Place,
    key: &str,
    id: i64,
    decided_at: Option<i64>,
) -> Result<bool, String> {
    let mut st = store(db)?;
    let Some(r) = accepted_security(&st, at).into_iter().find(|r| r.id == id) else {
        return Ok(false);
    };
    let by = By::human(decided_at);
    let what = format!("revoke the accepted risk #{id}");
    audit_as(
        db,
        at,
        &by,
        key,
        "review.risk.revoke",
        &what,
        &r.key,
        "sent",
        None,
    )?;
    let done = st
        .revoke_risk(&at.board, id, now_ms())
        .map_err(|e| e.message)?
        .is_some();
    let _ = audit_as(
        db,
        at,
        &by,
        key,
        "review.risk.revoke",
        &what,
        &r.key,
        if done { "ok" } else { "failed" },
        None,
    );
    Ok(done)
}

/* ───── request review ───── */

/// Builds the reviewer when it is needed (after the checks passed): the model's provider and name.
pub type MakeReviewer = Box<dyn FnOnce() -> Result<(Arc<dyn Provider>, String), String> + Send>;
/// A step of a running review, for the interface (`{stage, …}`).
pub type Emit = Arc<dyn Fn(Value) + Send + Sync>;

/// What a request started: the review's id and, when it did not conflict, the work left to do —
/// the checks, the architect's rules and the reviewer — which the caller runs on a thread.
pub struct Started {
    pub id: i64,
    pub job: Option<Job>,
}

/// The rest of a review: the checks, the rules, the scan and the reviewer, in the temporary worktree.
pub struct Job {
    db: PathBuf,
    ibase: PathBuf,
    at: Place,
    review: Review,
    dir: PathBuf,
    cancel: Arc<AtomicBool>,
    reviewer: Option<MakeReviewer>,
    /// ADR-0010 G2c: the reviewer runs on this agent of the account instead (`reviewer` is not built)
    account: Option<account::Account>,
    lang: ReplyLang,
    dod: Vec<String>,
    title: String,
    env: Option<HashMap<String, String>>,
    by: By,
    command: String,
    /// E4b: the project's guided gate is on — the review asks that the specification followed the change
    guided: bool,
    /// E4b: the ids the issue names (its title, description and criteria)
    requirements: Vec<String>,
    /// E4b: the specification's requirements the change touches, for the reviewer's brief
    spec_note: String,
}

/// A job that ends (or is dropped without running) is no longer running.
impl Drop for Job {
    fn drop(&mut self) {
        self.unmark();
    }
}

/// Starts a review of issue `key` with the approved `command` (as [`ReviewState::request`] showed
/// it): audited first (a request that cannot be recorded does not run), then the candidate is made.
/// A conflict is recorded and ends it. `env`: the environment the checks run with (`None`: this
/// process's).
#[allow(clippy::too_many_arguments)]
pub fn request(
    db: &Path,
    ibase: &Path,
    at: &Place,
    key: &str,
    command: &str,
    decided_at: Option<i64>,
    reviewer: MakeReviewer,
    lang: ReplyLang,
    env: Option<HashMap<String, String>>,
) -> Result<Started, String> {
    request_as(
        db,
        ibase,
        at,
        key,
        command,
        By::human(decided_at),
        reviewer,
        lang,
        env,
    )
}

/// [`request`] as `by` decided it (a human, or a delegation of phase 5): the same plan, the same
/// checks, the same audit rows — only who decided differs.
#[allow(clippy::too_many_arguments)]
pub fn request_as(
    db: &Path,
    ibase: &Path,
    at: &Place,
    key: &str,
    command: &str,
    by: By,
    reviewer: MakeReviewer,
    lang: ReplyLang,
    env: Option<HashMap<String, String>>,
) -> Result<Started, String> {
    request_inner(db, ibase, at, key, command, by, reviewer, None, lang, env)
}

/// ADR-0010 G2c: [`request`] by a person with the reviewer on an agent of the account (`account`), approved with
/// the plan [`state_for`] gave for it.
#[allow(clippy::too_many_arguments)]
pub fn request_on_account(
    db: &Path,
    ibase: &Path,
    at: &Place,
    key: &str,
    command: &str,
    decided_at: Option<i64>,
    account: account::Account,
    lang: ReplyLang,
    env: Option<HashMap<String, String>>,
) -> Result<Started, String> {
    let never: MakeReviewer = Box::new(|| Err("the reviewer is an agent of the account".into()));
    request_inner(
        db,
        ibase,
        at,
        key,
        command,
        By::human(decided_at),
        never,
        Some(account),
        lang,
        env,
    )
}

#[allow(clippy::too_many_arguments)]
fn request_inner(
    db: &Path,
    ibase: &Path,
    at: &Place,
    key: &str,
    command: &str,
    by: By,
    reviewer: MakeReviewer,
    account: Option<account::Account>,
    lang: ReplyLang,
    env: Option<HashMap<String, String>>,
) -> Result<Started, String> {
    let _serial = serial().lock().unwrap_or_else(|e| e.into_inner());
    if is_running(at, key) {
        return Err("a review of this issue is already running".into());
    }
    let f = facts(db, at, key)?;
    let tips = f.tips.clone()?;
    at.learn(); // the diff that goes to the reviewer covers the whole repository
    let ahead = gi::ahead(&at.git_dir(), &tips)?;
    let plan = request_plan(ibase, at, key, &f, ahead, account.as_ref())?;
    if plan != command.trim() {
        // nothing runs, so nothing to record: the human approves the new plan instead
        return Err(format!(
            "the repository or the checks changed since the approval: the request is now\n{plan}"
        ));
    }
    let scope = format!("review {key} · {} onto {}", tips.branch, tips.target);
    audit_as(
        db,
        at,
        &by,
        key,
        "review.request",
        command,
        &scope,
        "sent",
        None,
    )
    .map_err(|e| format!("not done: the audit log did not record it ({e})"))?;
    let message = format!(
        "Merge {} into {} ({key}: {})",
        tips.branch,
        tips.target,
        f.data.title.chars().take(120).collect::<String>()
    );
    let now = now_ms();
    let mut review = Review {
        id: 0,
        key: key.to_string(),
        tips: board_tips(&tips),
        candidate: String::new(),
        tree: String::new(),
        criteria: f.data.criteria.clone(),
        required: f.data.checks.clone(),
        checks: vec![],
        arch_rules: false,
        arch: vec![],
        spec: vec![],
        security: None,
        conflicts: vec![],
        scan: None,
        verdict: None,
        reviewer: None,
        tokens_in: 0,
        tokens_out: 0,
        state: "checking".into(),
        error: None,
        actor: actor(&at.board),
        created: now,
        updated: now,
    };
    let prepared = gi::prepare(&at.git_dir(), ibase, &at.git_name(key), &tips, &message);
    let c = match prepared {
        Err(e) => {
            let _ = audit_as(
                db,
                at,
                &by,
                key,
                "review.request",
                command,
                &scope,
                "failed",
                Some(e.clone()),
            );
            return Err(e);
        }
        Ok(gi::Prepared::Conflict(files)) => {
            review.state = "conflict".into();
            review.conflicts = files.clone();
            let saved = store(db)
                .and_then(|mut s| s.review_insert(&at.board, &review).map_err(|e| e.message));
            let id = match saved {
                Ok(id) => id,
                Err(e) => {
                    let _ = audit_as(
                        db,
                        at,
                        &by,
                        key,
                        "review.request",
                        command,
                        &scope,
                        "failed",
                        Some(e.clone()),
                    );
                    return Err(e);
                }
            };
            let _ = audit_as(
                db,
                at,
                &by,
                key,
                "review.request",
                command,
                &scope,
                "failed",
                Some(format!("conflict: {}", files.join(", "))),
            );
            return Ok(Started { id, job: None });
        }
        Ok(gi::Prepared::Ready(c)) => c,
    };
    review.candidate = c.commit.clone();
    review.tree = c.tree.clone();
    // running before its row says `checking`: the panel never sees it as interrupted
    let cancel = Arc::new(AtomicBool::new(false));
    running()
        .lock()
        .unwrap()
        .insert(job_key(at, key), cancel.clone());
    let id = match store(db)
        .and_then(|mut s| s.review_insert(&at.board, &review).map_err(|e| e.message))
    {
        Ok(id) => id,
        Err(e) => {
            running().lock().unwrap().remove(&job_key(at, key));
            let _ = gi::discard(&at.git_dir(), ibase, &at.git_name(key));
            let _ = audit_as(
                db,
                at,
                &by,
                key,
                "review.request",
                command,
                &scope,
                "failed",
                Some(e.clone()),
            );
            return Err(e);
        }
    };
    review.id = id;
    Ok(Started {
        id,
        job: Some(Job {
            db: db.to_path_buf(),
            ibase: ibase.to_path_buf(),
            at: at.clone(),
            review,
            dir: PathBuf::from(&c.dir),
            cancel,
            reviewer: Some(reviewer),
            account,
            lang,
            dod: f.data.dod.clone(),
            title: f.data.title.clone(),
            env,
            by,
            command: command.to_string(),
            guided: f.data.guided,
            requirements: {
                // E2b: the ones linked by hand, then the ones its text names
                let mut ids = f.data.requirements.clone();
                for id in spec::ids_in(&format!(
                    "{}\n{}\n{}",
                    f.data.title,
                    f.data.description,
                    f.data.criteria.join("\n")
                )) {
                    if !ids.contains(&id) {
                        ids.push(id);
                    }
                }
                ids
            },
            spec_note: String::new(),
        }),
    })
}

fn tail(text: &str) -> String {
    let lines: Vec<&str> = text.lines().collect();
    let from = lines.len().saturating_sub(TAIL_LINES);
    let t = lines[from..].join("\n");
    let n = t.chars().count();
    if n > TAIL_CHARS {
        t.chars().skip(n - TAIL_CHARS).collect()
    } else {
        t
    }
}

impl Job {
    fn unmark(&self) {
        running()
            .lock()
            .unwrap()
            .remove(&job_key(&self.at, &self.review.key));
    }

    fn save(&mut self) {
        if let Ok(mut st) = store(&self.db) {
            let _ = st.review_update(&self.at.board, &self.review, now_ms());
        }
    }

    fn emit(&self, emit: &Emit, v: Value) {
        let mut v = v;
        v["root"] = json!(self.at.root);
        v["project"] = json!(self.at.project());
        v["key"] = json!(self.review.key);
        v["review"] = json!(self.review.id);
        emit(v);
    }

    /// Runs one mandatory check in the candidate's worktree (in the issue's project of it).
    fn run_check(&self, c: &Check) -> CheckRun {
        let dir = self.at.checks_dir(&self.dir);
        let mut cmd = tutor_agent::tools::shell(c.command.trim());
        if let Some(env) = &self.env {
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
            root: dir.clone(),
            cancel: self.cancel.clone(),
        };
        let t0 = Instant::now();
        let o = tutor_agent::tools::run_process(cmd, &dir, CHECK_TIMEOUT, &ctx);
        let mut text = o.stdout.trim_end().to_string();
        if !o.stderr.trim().is_empty() {
            if !text.is_empty() {
                text.push('\n');
            }
            text.push_str(o.stderr.trim_end());
        }
        let redactor = self.at.redactor();
        CheckRun {
            name: c.name.clone(),
            command: c.command.clone(),
            exit: if o.timed_out || o.cancelled {
                None
            } else {
                o.code
            },
            passed: o.ok(),
            tail: redactor.mask(&tail(&text)),
            ms: t0.elapsed().as_millis() as u64,
            timed_out: o.timed_out,
        }
    }

    /// The architect's rules (`.dxtutor/architecture.toml`) of every folder in force — from the repository's
    /// top down to the project's — on every file the candidate changes under it, as the candidate has it;
    /// what no accepted ADR of that folder excuses.
    fn arch_rules(&self) -> Result<(bool, Vec<ArchFinding>), String> {
        let top = self.at.git_dir();
        let changed = gi::changed(&top, &self.review.tips.base, &self.review.candidate)?;
        let (mut any, mut out) = (false, vec![]);
        for folder in self.at.governing() {
            // a repository inside this one holds none of the candidate's files
            let Ok(sub) = folder.strip_prefix(&top) else {
                continue; // outside the repository
            };
            let Some(rules) = tutor_agent::conformance::Rules::load(&folder)
                .map_err(|e| format!("{}: {e}", folder.display()))?
            else {
                continue;
            };
            any = true;
            let mut found = vec![];
            for path in &changed {
                let Ok(rel) = Path::new(path).strip_prefix(sub) else {
                    continue;
                };
                let rel = rel.display().to_string();
                let Ok(text) = std::fs::read_to_string(self.dir.join(path)) else {
                    continue; // deleted (or not text): nothing to check
                };
                found.extend(tutor_agent::conformance::check(&rules, &rel, &text));
            }
            out.extend(
                tutor_agent::conformance::unexcused(&rules, &folder, found)
                    .into_iter()
                    .map(|v| ArchFinding {
                        rule: v.rule,
                        message: v.message,
                        path: sub.join(&v.path).display().to_string(),
                        line: v.line,
                    }),
            );
        }
        Ok((any, out))
    }

    /// E4b: with the guided gate on, did the specification follow the change? The project's folder as the
    /// candidate has it, the files it changes there and the ids the issue names ([`spec::follow`]); and the
    /// requirements it touches, for the reviewer.
    fn spec_follow(&self) -> Result<(Vec<spec::Follow>, String), String> {
        if !self.guided {
            return Ok((vec![], String::new()));
        }
        let changed = gi::changed(
            &self.at.git_dir(),
            &self.review.tips.base,
            &self.review.candidate,
        )?;
        let sub = self.at.in_repo();
        let rel: Vec<String> = changed
            .iter()
            .filter_map(|p| {
                if sub.is_empty() {
                    Some(p.clone())
                } else {
                    Path::new(p)
                        .strip_prefix(&sub)
                        .ok()
                        .map(|r| r.display().to_string())
                }
            })
            .collect();
        let s = spec::load(&self.at.checks_dir(&self.dir));
        let found = spec::follow(&s, &rel, &self.requirements);
        Ok((found, spec_note(&s, &rel, &self.requirements)))
    }

    /// S4: [`tutor_eval::secscan::scan`] on the candidate, with the tools of the login shell's environment
    /// (the one the checks run with).
    fn security_scan(&self) -> SecurityScan {
        let r = crate::codev_security::scan_env(
            &self.at.git_dir(),
            &self.dir,
            &self.review.tips.base,
            &self.review.candidate,
            self.env.clone(),
            true,
        );
        // the same shape on both sides (tutor-board does not depend on tutor-eval)
        serde_json::to_value(&r)
            .ok()
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default()
    }

    fn finish(&mut self, emit: &Emit, outcome: &str, reason: Option<String>) {
        self.save();
        let _ = gi::discard(
            &self.at.git_dir(),
            &self.ibase,
            &self.at.git_name(&self.review.key),
        );
        let scope = format!(
            "review {} · {} onto {}",
            self.review.key, self.review.tips.branch, self.review.tips.target
        );
        let _ = audit_as(
            &self.db,
            &self.at,
            &self.by,
            &self.review.key,
            "review.request",
            &self.command,
            &scope,
            outcome,
            reason,
        );
        let state = self.review.state.clone();
        // not running any more before the interface hears it is done (it reads the gate then)
        self.unmark();
        self.emit(emit, json!({"stage": "done", "state": state}));
    }

    /// The checks, the rules, the scan and — when they all pass — the reviewer. Always ends with the
    /// review saved, the temporary worktree removed and the request's outcome audited.
    pub fn run(mut self, emit: Emit) {
        let required = self.review.required.clone();
        for (i, c) in required.iter().enumerate() {
            self.emit(&emit, json!({"stage": "check", "index": i, "name": c.name}));
            // every check runs, even after one fails: the panel shows them all
            let r = self.run_check(c);
            self.emit(
                &emit,
                json!({"stage": "checked", "index": i, "name": c.name, "passed": r.passed}),
            );
            self.review.checks.push(r);
            self.save();
            if self.cancel.load(Ordering::SeqCst) {
                self.review.state = "cancelled".into();
                return self.finish(&emit, "failed", Some("cancelled".into()));
            }
        }
        self.emit(&emit, json!({"stage": "rules"}));
        match self.arch_rules() {
            Ok((exists, found)) => {
                self.review.arch_rules = exists;
                self.review.arch = found;
            }
            Err(e) => {
                self.review.state = "failed".into();
                self.review.error = Some(format!("the architect's rules could not be read: {e}"));
                let why = self.review.error.clone();
                return self.finish(&emit, "failed", why);
            }
        }
        match self.spec_follow() {
            Ok((found, note)) => {
                self.review.spec = found;
                self.spec_note = note;
            }
            Err(e) => {
                self.review.state = "failed".into();
                self.review.error = Some(format!("the specification could not be read: {e}"));
                let why = self.review.error.clone();
                return self.finish(&emit, "failed", why);
            }
        }
        // the secret scan of what the candidate brings: shown now, enforced when it is integrated
        self.review.scan = tutor_protect::scan::scan(
            self.at.dir(),
            &tutor_protect::scan::Scope::Between(&self.review.tips.base, &self.review.candidate),
        )
        .ok()
        .and_then(|r| serde_json::to_value(r).ok());
        // S4: the security analysis of what the candidate adds (our rules, the installed tools, the new
        // packages' known vulnerabilities); a high finding no accepted risk covers stops it here
        self.emit(&emit, json!({"stage": "security"}));
        self.review.security = Some(self.security_scan());
        self.save();
        let accepted: Vec<String> = store(&self.db)
            .map(|st| accepted_security(&st, &self.at))
            .unwrap_or_default()
            .into_iter()
            .map(|r| r.key)
            .collect();
        let blocking: Vec<String> = self
            .review
            .security
            .as_ref()
            .map(|s| s.blocking(&accepted).iter().map(|f| f.label()).collect())
            .unwrap_or_default();
        let failed: Vec<String> = self
            .review
            .checks
            .iter()
            .filter(|c| !c.passed)
            .map(|c| c.name.clone())
            .collect();
        if !failed.is_empty()
            || !self.review.arch.is_empty()
            || !self.review.spec.is_empty()
            || !blocking.is_empty()
        {
            self.review.state = "checked".into();
            let why = if !failed.is_empty() {
                format!("checks failed: {}", failed.join(", "))
            } else if !self.review.arch.is_empty() {
                format!("{} architecture rule(s) broken", self.review.arch.len())
            } else if !blocking.is_empty() {
                format!("security: {}", blocking.join(", "))
            } else {
                format!(
                    "the specification did not follow the change: {}",
                    self.review
                        .spec
                        .iter()
                        .map(|s| format!("{} {}", s.subject, s.code))
                        .collect::<Vec<_>>()
                        .join(", ")
                )
            };
            return self.finish(&emit, "failed", Some(why));
        }
        self.review.state = "reviewing".into();
        self.save();
        self.emit(&emit, json!({"stage": "reviewer"}));
        if let Some(a) = self.account.clone() {
            return self.review_on_account(&a, &emit);
        }
        let made = match self.reviewer.take() {
            Some(make) => make(),
            None => Err("no reviewer".into()),
        };
        let outcome = made.and_then(|(provider, model)| {
            self.review.reviewer = Some(model.clone());
            let mut brief = brief(&self.review, &self.title, &self.dod, &self.at)?;
            brief.push_str(&self.spec_note);
            let em = emit.clone();
            let (at, key, id) = (self.at.clone(), self.review.key.clone(), self.review.id);
            run_reviewer(
                provider,
                &model,
                self.lang,
                &self.dir,
                &self.at.git_dir().display().to_string(),
                &self.review,
                &brief,
                self.cancel.clone(),
                &move |step| {
                    let mut v = step;
                    v["root"] = json!(at.root);
                    v["project"] = json!(at.project());
                    v["key"] = json!(key);
                    v["review"] = json!(id);
                    em(v)
                },
            )
        });
        self.reviewed(&emit, outcome);
    }

    /// What the reviewer gave (or why not), kept and said.
    fn reviewed(&mut self, emit: &Emit, outcome: Result<ReviewerOutcome, String>) {
        match outcome {
            Ok(r) => {
                self.review.tokens_in = r.tokens.0;
                self.review.tokens_out = r.tokens.1;
                let overall = r.verdict.overall.clone();
                self.review.verdict = Some(r.verdict);
                self.review.state = "reviewed".into();
                self.finish(emit, "ok", Some(format!("reviewer: {overall}")));
            }
            Err(e) => {
                self.review.state = if self.cancel.load(Ordering::SeqCst) {
                    "cancelled".into()
                } else {
                    "failed".into()
                };
                self.review.error = Some(e.clone());
                self.finish(emit, "failed", Some(e));
            }
        }
    }
}

impl Job {
    /// ADR-0010 G2c: the reviewer step on an agent of the account (the same brief, the same checked verdict).
    fn review_on_account(&mut self, a: &account::Account, emit: &Emit) {
        self.review.reviewer = Some(a.label());
        let outcome = brief(&self.review, &self.title, &self.dod, &self.at).and_then(|mut b| {
            b.push_str(&self.spec_note);
            let (em, at, key, id) = (
                emit.clone(),
                self.at.clone(),
                self.review.key.clone(),
                self.review.id,
            );
            let progress: Emit = Arc::new(move |step| {
                let mut v = step;
                v["root"] = json!(at.root);
                v["project"] = json!(at.project());
                v["key"] = json!(key);
                v["review"] = json!(id);
                em(v)
            });
            account::run_account_reviewer(
                a,
                &self.dir,
                Path::new(&self.at.board),
                self.db.parent(),
                &self.at.git_dir().display().to_string(),
                &self.review,
                &b,
                self.lang,
                self.cancel.clone(),
                progress,
            )
        });
        self.reviewed(emit, outcome);
    }
}

/* ───── the Co-Dev reviewer ───── */

const REVIEWER_BRIEF: &str = "You are the Co-Dev reviewer of the dxtutor IDE. You review one change \
before it is integrated into the default branch. You are given the issue's acceptance criteria, the \
project's Definition of Done, the results of the mandatory checks (they ran on this exact tree and \
passed) and the diff against the default branch. Decide, criterion by criterion, whether the change \
meets it: met, not_met or unclear, with evidence — files and lines of this tree (`file`), tests that \
exercise it (`test`, by name) and check output (`output`, by the check's name, quoting it). When the \
diff is not enough, read the code with read, grep and glob: you are in a checkout of exactly the tree \
that would land, and you cannot change anything. Never invent evidence: what you cannot show is \
unclear. Judge only the criteria — not style, not other work — and security. When the brief lists the \
specification's requirements the change touches, a criterion the change meets by contradicting one of them \
(the specification not updated with it) is not_met: say which requirement in its note. Security: read every \
line the diff adds against the OWASP Top 10:2025 — A01 broken access control and SSRF (a missing \
authorisation check, a path or URL from the user not confined), A02 misconfiguration, A03 supply chain (a new \
or unpinned dependency, code fetched at run time), A04 cryptographic failures (weak hashing of passwords, \
non-cryptographic randomness for tokens, disabled certificate checks, keys in code), A05 injection (SQL, shell \
commands, HTML, paths, templates or prompts built from input), A06 insecure design (no limits or timeouts), A07 \
authentication failures, A08 integrity (untrusted deserialization), A09 secrets or personal data in logs, A10 \
errors that fail open or leak internals. Report each weakness in `security` with the file and lines of this \
tree: `high` only when it can be exploited as written (it blocks the integration), `medium` and `low` \
otherwise; never invent one, and `security` is `[]` when you found none. When you are done, call \
review_verdict once with every criterion and the security list; if it reports problems, fix them and call \
it again; then end your turn.";

/// At most this many requirements in the reviewer's brief.
const SPEC_NOTE_MAX: usize = 10;

/// E4b: the reviewer's section on the specification — the requirements the issue names and those whose code
/// the change touches, with their criteria as the candidate has them (empty: none).
fn spec_note(s: &spec::Spec, changed: &[String], issue: &[String]) -> String {
    let mut ids: Vec<String> = vec![];
    for i in issue {
        let i = i.to_uppercase();
        if i.starts_with("RF-") && s.requirements.iter().any(|r| r.id == i) && !ids.contains(&i) {
            ids.push(i);
        }
    }
    for p in changed {
        for h in spec::trace(s, p).direct {
            if h.id.starts_with("RF-") && !ids.contains(&h.id) {
                ids.push(h.id);
            }
        }
    }
    if ids.is_empty() {
        return String::new();
    }
    let mut out = String::from(
        "\nThe specification's requirements this change touches (docs/spec, as this tree has it):\n",
    );
    for id in ids.iter().take(SPEC_NOTE_MAX) {
        let Some(r) = s.requirements.iter().find(|r| &r.id == id) else {
            continue;
        };
        out.push_str(&format!(
            "- {} — {} ({}:{})\n",
            r.id, r.title, r.file, r.line
        ));
        for c in &r.criteria {
            out.push_str(&format!("    - {c}\n"));
        }
    }
    out
}

/// The reviewer's first message: the issue, the criteria, the DoD, the checks and the diff — never
/// the whole repository.
fn brief(r: &Review, title: &str, dod: &[String], at: &Place) -> Result<String, String> {
    let mut s = format!(
        "Issue {}: {title}\n\nAcceptance criteria (answer each by its number):\n",
        r.key
    );
    for (i, c) in r.criteria.iter().enumerate() {
        s.push_str(&format!("{}. {c}\n", i + 1));
    }
    if !dod.is_empty() {
        s.push_str("\nDefinition of Done (context for your judgement):\n");
        for d in dod {
            s.push_str(&format!("- {d}\n"));
        }
    }
    let project = at.in_repo();
    if !project.is_empty() {
        s.push_str(&format!(
            "\nThe issue is of the project `{project}/` of this workspace: its checks ran in that folder; \
             the paths, here and in your evidence, are from the top of the workspace.\n"
        ));
    }
    s.push_str("\nMandatory checks, run on this exact tree:\n");
    for c in &r.checks {
        let last: Vec<&str> = c
            .tail
            .lines()
            .rev()
            .take(15)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect();
        s.push_str(&format!(
            "- {} (`{}`): exit {} in {:.1} s\n{}\n",
            c.name,
            c.command,
            c.exit.map(|e| e.to_string()).unwrap_or_else(|| "?".into()),
            c.ms as f64 / 1000.0,
            last.iter()
                .map(|l| format!("    {l}"))
                .collect::<Vec<_>>()
                .join("\n")
        ));
    }
    let files = gi::changed(&at.git_dir(), &r.tips.base, &r.candidate)?;
    s.push_str(&format!(
        "\nFiles the change touches ({}): {}\n",
        files.len(),
        files.join(", ")
    ));
    let (diff, cut) = gi::diff(&at.git_dir(), &r.tips.base, &r.candidate, DIFF_MAX_CHARS)?;
    s.push_str(&format!(
        "\nThe diff of {} against {}{}:\n```diff\n{diff}\n```\n",
        r.tips.branch,
        r.tips.target,
        if cut {
            " (cut: read the files for the rest)"
        } else {
            ""
        }
    ));
    Ok(s)
}

/// `review_verdict`: the reviewer's answer. Checked before it is kept: every criterion once, a
/// known status, real evidence (a file and lines of the candidate, a test it contains, a check that
/// ran), and the overall verdict consistent with the criteria.
/// Says whether a piece of evidence is real (`Err`: why not).
type EvidenceCheck = Box<dyn Fn(&Evidence) -> Result<(), String> + Send + Sync>;

pub struct ReviewVerdictTool {
    criteria: Vec<String>,
    evidence_ok: EvidenceCheck,
    pub verdict: Arc<Mutex<Option<Verdict>>>,
}

impl ReviewVerdictTool {
    /// For review `r`, checking evidence against its candidate in `root`'s repository.
    pub fn for_review(root: &str, r: &Review) -> Self {
        let (root, commit) = (PathBuf::from(root), r.candidate.clone());
        let checks: Vec<(String, String)> = r
            .checks
            .iter()
            .map(|c| (c.name.clone(), c.tail.clone()))
            .collect();
        ReviewVerdictTool {
            criteria: r.criteria.clone(),
            verdict: Arc::default(),
            evidence_ok: Box::new(move |e: &Evidence| match e.kind.as_str() {
                "file" => {
                    let n = gi::file_lines(&root, &commit, &e.reference)
                        .ok_or_else(|| format!("{} is not a file of this tree", e.reference))?;
                    if let Some(l) = &e.lines {
                        let end = l
                            .split('-')
                            .next_back()
                            .and_then(|x| x.trim().parse::<usize>().ok())
                            .unwrap_or(0);
                        if end > n {
                            return Err(format!("{} has {n} lines, not {end}", e.reference));
                        }
                    }
                    Ok(())
                }
                "test" => {
                    let name = e.reference.trim();
                    let last = name
                        .rsplit([':', '.', '/', ' ', '#'])
                        .find(|s| !s.is_empty())
                        .unwrap_or(name);
                    if gi::mentions(&root, &commit, last)
                        || checks.iter().any(|(_, t)| t.contains(last))
                    {
                        Ok(())
                    } else {
                        Err(format!(
                            "no test named {name} in this tree or in the checks' output"
                        ))
                    }
                }
                "output" => {
                    if checks.iter().any(|(n, _)| n == e.reference.trim()) {
                        Ok(())
                    } else {
                        Err(format!(
                            "{} is not one of the checks that ran ({})",
                            e.reference,
                            checks
                                .iter()
                                .map(|(n, _)| n.as_str())
                                .collect::<Vec<_>>()
                                .join(", ")
                        ))
                    }
                }
                k => Err(format!("unknown evidence kind {k}")),
            }),
        }
    }
}

impl Tool for ReviewVerdictTool {
    fn name(&self) -> &str {
        "review_verdict"
    }
    fn description(&self) -> &str {
        "Records your verdict on the change: for every acceptance criterion (by its number) met, \
         not_met or unclear, with evidence — `file` (a path of this tree, `lines` like 12 or 12-30), \
         `test` (a test's name) or `output` (a check's name, quoting it in `detail`) — and a `note` \
         when it is not met or unclear. `overall` is met only when every criterion is met, not_met \
         when one is not, unclear otherwise. `security` lists the weaknesses you found in the diff \
         (OWASP Top 10:2025, `category` A01–A10, `severity` high only when exploitable as written), `[]` \
         when none. The evidence is checked: fix what it reports and call it again."
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "overall": {"enum": ["met", "not_met", "unclear"]},
                "summary": {"type": "string", "description": "two or three sentences for the human"},
                "criteria": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "index": {"type": "integer", "minimum": 1},
                            "status": {"enum": ["met", "not_met", "unclear"]},
                            "evidence": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "kind": {"enum": ["file", "test", "output"]},
                                        "ref": {"type": "string"},
                                        "lines": {"type": "string"},
                                        "detail": {"type": "string"}
                                    },
                                    "required": ["kind", "ref"],
                                    "additionalProperties": false
                                }
                            },
                            "note": {"type": "string"}
                        },
                        "required": ["index", "status", "evidence"],
                        "additionalProperties": false
                    }
                },
                "security": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "severity": {"enum": ["high", "medium", "low"]},
                            "category": {"enum": ["A01", "A02", "A03", "A04", "A05", "A06", "A07", "A08", "A09", "A10"]},
                            "file": {"type": "string"},
                            "lines": {"type": "string"},
                            "issue": {"type": "string"},
                            "fix": {"type": "string"}
                        },
                        "required": ["severity", "category", "file", "lines", "issue"],
                        "additionalProperties": false
                    }
                }
            },
            "required": ["overall", "summary", "criteria", "security"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true // it only records the answer
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        match ig::validate_verdict(input, &self.criteria, &*self.evidence_ok) {
            Ok(v) => {
                *self.verdict.lock().unwrap() = Some(v);
                ToolOutput::ok("Verdict recorded. End your turn now.")
            }
            Err(problems) => ToolOutput::err(format!(
                "The verdict was not recorded:\n- {}\nFix these and call review_verdict again.",
                problems.join("\n- ")
            )),
        }
    }
}

/// What the reviewer gave.
pub struct ReviewerOutcome {
    pub verdict: Verdict,
    /// input (with cache reads) and output tokens
    pub tokens: (u64, u64),
}

/// Runs the Co-Dev reviewer on review `r` (its candidate checked out in `dir`): read-only tools
/// rooted there and `review_verdict`. When it ends its turn without a verdict it is asked once
/// more; still none is an error.
#[allow(clippy::too_many_arguments)]
pub fn run_reviewer(
    provider: Arc<dyn Provider>,
    model: &str,
    lang: ReplyLang,
    dir: &Path,
    root: &str,
    r: &Review,
    brief: &str,
    cancel: Arc<AtomicBool>,
    progress: &dyn Fn(Value),
) -> Result<ReviewerOutcome, String> {
    let verdict_tool = ReviewVerdictTool::for_review(root, r);
    let slot = verdict_tool.verdict.clone();
    let mut tools: Vec<Arc<dyn Tool>> = coding_tools(&ToolsetOptions::default())
        .into_iter()
        .filter(|t| t.read_only() && READ_TOOLS.contains(&t.name()))
        .collect();
    tools.push(Arc::new(verdict_tool));
    let allowed: Vec<String> = tools.iter().map(|t| t.name().to_string()).collect();
    let mut cfg = AgentConfig::new(model.to_string());
    cfg.effort = Effort::Medium;
    cfg.max_iterations = REVIEWER_ITERATIONS;
    cfg.system = vec![SystemBlock {
        text: format!("{REVIEWER_BRIEF} {}", lang.reply_rule()),
        cache: true,
    }];
    let agent = Agent::new(
        provider,
        tools,
        cfg,
        ToolCtx {
            root: dir.to_path_buf(),
            cancel: cancel.clone(),
        },
    );
    let mut t = Transcript::new();
    let mut tokens = (0u64, 0u64);
    let mut first = Some(Message::user_text(brief));
    for _ in 0..2 {
        let msg = match first.take() {
            Some(m) => m,
            None => Message::user_text(
                "You ended without a verdict. Call review_verdict now, with every criterion.",
            ),
        };
        // `turn` is the running total of this run: the last one counts
        let mut used = (0u64, 0u64);
        let res = agent.run_turn(
            &mut t,
            Some(msg),
            &mut |e| match e {
                AgentEvent::Usage { turn, .. } => {
                    used = (
                        turn.input_tokens + turn.cache_read_input_tokens,
                        turn.output_tokens,
                    );
                }
                AgentEvent::ToolStart { name, .. } => {
                    progress(json!({"stage": "reviewer-tool", "tool": name}))
                }
                _ => {}
            },
            // only the read-only tools and the verdict exist; anything else is refused
            &mut |call| {
                if allowed.iter().any(|n| n == &call.name) {
                    Decision::Allow
                } else {
                    Decision::Deny(DeniedBy::Rule, "the reviewer only reads".into())
                }
            },
        );
        tokens = (tokens.0 + used.0, tokens.1 + used.1);
        if cancel.load(Ordering::SeqCst) {
            return Err("cancelled".into());
        }
        match res {
            Err(e) => return Err(format!("the reviewer failed: {e}")),
            Ok(tutor_agent::TurnOutcome::Refused { .. }) => {
                return Err("the model refused to review".into())
            }
            Ok(_) => {}
        }
        if let Some(v) = slot.lock().unwrap().take() {
            return Ok(ReviewerOutcome { verdict: v, tokens });
        }
    }
    Err("the reviewer ended without a verdict".into())
}

/* ───── integrate ───── */

/// What an integration did.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Integrated {
    pub key: String,
    pub target: String,
    /// the commit the default branch is at now (the reviewed candidate)
    pub commit: String,
    /// the undo snapshot taken before
    pub snapshot: u32,
    /// where the issue ended (the Project's move rules)
    pub state: String,
    /// the open Co-Dev session of the issue: the interface closes it (phase 3 releases)
    pub session: Option<String>,
    /// the issue's Co-Dev worktree: removed, or kept with these uncommitted files
    pub worktree_removed: bool,
    pub worktree_kept: Vec<String>,
}

pub(crate) fn gate_text(g: &Gate) -> String {
    [
        ("checks", &g.checks),
        ("reviewer", &g.reviewer),
        ("functional", &g.functional),
    ]
    .iter()
    .filter(|(_, c)| !c.ok)
    .map(|(n, c)| {
        if c.items.is_empty() {
            format!("{n}: {}", c.code)
        } else {
            format!("{n}: {} ({})", c.code, c.items.join(", "))
        }
    })
    .collect::<Vec<_>>()
    .join("; ")
}

/// Integrates issue `key` with the approved `command` (as [`ReviewState::integrate`] showed it):
/// the gate is asked again with the facts as they are now, and nothing happens unless all three
/// conditions hold. Audited before (a refusal to record stops it) and with the result.
pub fn integrate(
    db: &Path,
    wbase: &Path,
    at: &Place,
    key: &str,
    command: &str,
    decided_at: Option<i64>,
) -> Result<Integrated, String> {
    integrate_as(db, wbase, at, key, command, By::human(decided_at))
}

/// [`integrate`] as `by` decided it. A delegation (phase 5) goes the same way — the gate asked
/// again, the undo snapshot, the audit before and with the result, the Project's move rules without
/// overrides — except the secret scan: a finding always stops it ([`tutor_protect::scan::guard_strict`]:
/// a human's override is never taken), and a human integrates it by hand.
pub fn integrate_as(
    db: &Path,
    wbase: &Path,
    at: &Place,
    key: &str,
    command: &str,
    by: By,
) -> Result<Integrated, String> {
    let _serial = serial().lock().unwrap_or_else(|e| e.into_inner());
    let f = facts(db, at, key)?;
    let gate = gate_of(&f, is_running(at, key));
    let review = match (&f.review, gate.ok) {
        (Some(r), true) => r.clone(),
        _ => return Err(format!("the gate does not hold: {}", gate_text(&gate))),
    };
    let tips = f.tips.clone()?;
    at.learn();
    let session = session_of(&at.board, key);
    let plan = integrate_plan(db, wbase, at, key, &review, &session);
    if plan != command.trim() {
        return Err(format!(
            "the integration changed since the approval: it is now\n{plan}"
        ));
    }
    let scope = format!(
        "integrate {key} · {} into {} ({})",
        tips.branch, tips.target, review.candidate
    );
    audit_as(
        db,
        at,
        &by,
        key,
        "review.integrate",
        command,
        &scope,
        "sent",
        None,
    )
    .map_err(|e| format!("not done: the audit log did not record it ({e})"))?;
    let fail = |e: String| {
        let _ = audit_as(
            db,
            at,
            &by,
            key,
            "review.integrate",
            command,
            &scope,
            "failed",
            Some(tutor_protect::scan::summary(&e)),
        );
        e
    };
    let top = at.git_dir();
    let dir = top.as_path();
    let snap =
        tutor_eval::gitwork::undo_snapshot(dir, &format!("integrate {key} into {}", tips.target))
            .map_err(|e| fail(format!("no undo snapshot, nothing done: {e}")))?;
    let scan_scope = tutor_protect::scan::Scope::Between(&review.tips.base, &review.candidate);
    match &by {
        By::Human { .. } => {
            tutor_protect::scan::guard_commit_as(dir, at.dir(), &scan_scope).map(|_| ())
        }
        By::Delegation { .. } => tutor_protect::scan::guard_strict(dir, &scan_scope),
    }
    .map_err(fail)?;
    let gtips = gi::Tips {
        target: review.tips.target.clone(),
        base: review.tips.base.clone(),
        branch: review.tips.branch.clone(),
        head: review.tips.head.clone(),
    };
    let commit = gi::integrate(dir, &at.git_name(key), &gtips, &review.candidate).map_err(fail)?;
    let _ = audit_as(
        db,
        at,
        &by,
        key,
        "review.integrate",
        command,
        &scope,
        "ok",
        None,
    );
    let who = match &by {
        By::Human { .. } => actor(&at.board),
        By::Delegation { id, granted_by, .. } => {
            format!("{AUTONOMY_ACTOR} — delegação #{id} de {granted_by}")
        }
    };
    let state = store(db)?
        .record_integration(
            &at.board,
            &who,
            now_ms(),
            key,
            review.id,
            &commit,
            &tips.target,
        )
        .map_err(|e| {
            format!(
                "integrated as {commit}, but the Project did not record it: {}",
                e.message
            )
        })?;
    // phase 3: the issue's Co-Dev worktree goes if it is clean (an open session closes it itself)
    let (mut removed, mut kept) = (false, vec![]);
    if session.is_none() {
        // the reviewed branch's, as in the approved command (another one is the gate's `stale_branch`)
        if let Some(rm) = worktree_removal(db, wbase, at, key, &review.tips.branch, &session) {
            let wscope = format!("worktree of {key}");
            if audit_as(
                db,
                at,
                &by,
                key,
                "worktree.remove",
                &rm.command,
                &wscope,
                "sent",
                None,
            )
            .is_ok()
            {
                let r = wt::remove(dir, wbase, &rm.key, Some(&rm.command));
                let (outcome, reason) = match &r {
                    Ok(x) if x.removed => ("ok", None),
                    Ok(x) => (
                        "failed",
                        Some(format!(
                            "kept: uncommitted changes ({})",
                            x.dirty.join(", ")
                        )),
                    ),
                    Err(e) => ("failed", Some(e.clone())),
                };
                let _ = audit_as(
                    db,
                    at,
                    &by,
                    key,
                    "worktree.remove",
                    &rm.command,
                    &wscope,
                    outcome,
                    reason,
                );
                if let Ok(x) = r {
                    removed = x.removed;
                    kept = x.dirty;
                }
            }
        }
    }
    Ok(Integrated {
        key: key.to_string(),
        target: tips.target,
        commit,
        snapshot: snap.id,
        state,
        session,
        worktree_removed: removed,
        worktree_kept: kept,
    })
}

pub mod account;

#[cfg(test)]
pub(crate) mod tests;
