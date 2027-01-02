//! H0 (docs/v2/AUDIT-harness.md): measures the Co-Dev harness on real tasks, headless.
//!
//! A task is a folder of `evals/tasks/` with:
//! - `task.json` — `{id, title, language, category, prompt, check, test?, timeout?}`: `prompt` is the
//!   request as a person would type it, `check` the acceptance command (exit 0 = solved), `test` the
//!   project's own test command the agent gets as `run_tests`;
//! - `repo/` — the project as the agent finds it;
//! - `hidden/` — the acceptance tests, copied in only AFTER the agent finished (over anything the
//!   agent wrote with the same name), so it cannot read or bend them;
//! - `solution/` — a reference solution (files over `repo/`): `verify` proves each task is sound —
//!   `repo + hidden` fails the check and `repo + solution + hidden` passes it — with no model.
//!
//! A run uses the SAME harness as the IDE (`codev_agent::start`/`send`: tools, policy, system prompt,
//! project instructions) in Auto mode, in a fresh git repository per task. Nobody is at the keyboard:
//! the plan is approved, anything the policy still asks about is refused with a reason, and a question
//! (`ask_human`) is answered once with «decide yourself». The result per task: solved or not, turns,
//! requests, tokens (input, output, cache read/write), cost in dollars (when the model is priced),
//! seconds and tool calls; and the totals.
//!
//! A long task (`steps`) goes on after the first request: more messages in the same conversation, some after closing and
//! resuming it. [`track`] measures whether the agent kept its bearings. Edits go through the app's review, and a
//! simulated person accepts the blocks that come to it; in the manual and assist modes that person also approves what is
//! not dangerous and runs in the sandbox.
//!
//! A task with a `project` block ([`project`], ADR-0024) has no `repo/`: it goes from a prompt to a project, in an empty
//! folder, and is judged criterion by criterion.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tutor_agent::provider::StreamEvent;
use tutor_agent::{AgentEvent, DeniedBy, TurnOutcome};

use crate::codev_agent::{self, StartSpec};

pub mod claude_code;
pub mod project;
pub mod track;

use track::Track;

/// One task of the suite.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Task {
    pub id: String,
    pub title: String,
    pub language: String,
    /// `bugfix`, `feature`, `refactor`, `test`, `devops`…
    pub category: String,
    pub prompt: String,
    /// The acceptance command, run in the project after the hidden tests are copied in.
    pub check: String,
    /// The project's own test command (the agent's `run_tests`).
    #[serde(default)]
    pub test: Option<String>,
    /// Seconds the check may take (default 300).
    #[serde(default)]
    pub timeout: Option<u64>,
    /// The task's commit is pushed to a local bare remote (`origin`): what is in it counts as reviewed (H4: a
    /// runbook's checks run without asking).
    #[serde(default)]
    pub pushed: bool,
    /// The messages after `prompt`, in the same conversation (a long task).
    #[serde(default)]
    pub steps: Vec<Step>,
    /// What the task may change (paths, a folder with everything below it): a change outside is counted as stray.
    #[serde(default)]
    pub scope: Vec<String>,
    /// From a prompt to a project: the criteria and the person's script (category [`PROJECT`]).
    #[serde(default)]
    pub project: Option<project::Script>,
    #[serde(skip)]
    pub dir: PathBuf,
}

/// The category of the tasks that go from a prompt to a project. They cost much more than the others: a run has them
/// only when they are asked for by category or id.
pub const PROJECT: &str = "project";

/// One more message of the person.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Step {
    pub prompt: String,
    /// The conversation is closed and resumed before it, as when the person comes back the next day.
    #[serde(default)]
    pub resume: bool,
}

/// The answer to a question the agent asks during an evaluation (there is no human).
pub const NO_HUMAN: &str =
    "No human is available during this evaluation. Decide yourself, choosing the \
most reasonable option, and finish the task.";

/// Reads every `<dir>/*/task.json`, sorted by id. A task without `repo/` or `hidden/` is an error.
pub fn load_tasks(dir: &Path) -> Result<Vec<Task>, String> {
    let rd = std::fs::read_dir(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let mut out = vec![];
    for e in rd.flatten() {
        let p = e.path();
        let f = p.join("task.json");
        if !f.is_file() {
            continue;
        }
        let text = std::fs::read_to_string(&f).map_err(|e| format!("{}: {e}", f.display()))?;
        let mut t: Task =
            serde_json::from_str(&text).map_err(|e| format!("{}: {e}", f.display()))?;
        if p.file_name().and_then(|n| n.to_str()) != Some(t.id.as_str()) {
            return Err(format!("{}: the id must be the folder's name", f.display()));
        }
        if (t.category == PROJECT) != t.project.is_some() {
            return Err(format!(
                "{}: the category {PROJECT} and the `project` block go together",
                f.display()
            ));
        }
        if let Some(s) = &t.project {
            s.check().map_err(|e| format!("{}: {e}", f.display()))?;
            if p.join("repo").exists() || t.pushed || !t.steps.is_empty() {
                return Err(format!(
                    "{}: a project starts from an empty folder and one prompt",
                    f.display()
                ));
            }
        }
        for sub in ["repo", "hidden"] {
            if !p.join(sub).is_dir() && !(sub == "repo" && t.project.is_some()) {
                return Err(format!("{}: no {sub}/", p.display()));
            }
        }
        if t.prompt.trim().is_empty()
            || t.check.trim().is_empty()
            || t.steps.iter().any(|s| s.prompt.trim().is_empty())
        {
            return Err(format!("{}: prompt and check are required", f.display()));
        }
        t.dir = p;
        out.push(t);
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}

fn copy_tree(from: &Path, to: &Path) -> Result<(), String> {
    for e in std::fs::read_dir(from)
        .map_err(|e| format!("{}: {e}", from.display()))?
        .flatten()
    {
        let src = e.path();
        let dst = to.join(e.file_name());
        if src.is_dir() {
            std::fs::create_dir_all(&dst).map_err(|e| e.to_string())?;
            copy_tree(&src, &dst)?;
        } else {
            std::fs::copy(&src, &dst).map_err(|e| format!("{}: {e}", src.display()))?;
        }
    }
    Ok(())
}

fn git(dir: &Path, args: &[&str]) -> bool {
    crate::shellenv::command("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_AUTHOR_NAME", "dxtutor-eval")
        .env("GIT_AUTHOR_EMAIL", "eval@dxtutor.invalid")
        .env("GIT_COMMITTER_NAME", "dxtutor-eval")
        .env("GIT_COMMITTER_EMAIL", "eval@dxtutor.invalid")
        .output()
        .is_ok_and(|o| o.status.success())
}

/// A fresh project for a task: `repo/` (and `solution/` over it), a git repository with one commit
/// (checkpoints need git) and the eval author as its user. A project starts as the app leaves a new folder: the brief
/// with the request, committed.
pub fn prepare(t: &Task, into: &Path, with_solution: bool) -> Result<PathBuf, String> {
    let dir = into.join(&t.id);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    if t.project.is_none() {
        copy_tree(&t.dir.join("repo"), &dir)?;
    }
    if with_solution {
        let s = t.dir.join("solution");
        if !s.is_dir() {
            return Err(format!("{}: no solution/", t.id));
        }
        copy_tree(&s, &dir)?;
    }
    if t.project.is_some() {
        crate::codev_project::write_brief(&dir, &t.prompt)?;
    }
    let ok = git(&dir, &["init", "-q", "--initial-branch=main"])
        && git(&dir, &["config", "user.name", "dxtutor-eval"])
        && git(&dir, &["config", "user.email", "eval@dxtutor.invalid"])
        && git(&dir, &["add", "-A"])
        && git(&dir, &["commit", "-q", "-m", "task"]);
    if !ok {
        return Err(format!("{}: git init failed", t.id));
    }
    if t.pushed {
        let remote = into.join(format!("{}.remote.git", t.id));
        let r = remote.display().to_string();
        let ok = git(into, &["init", "-q", "--bare", &r])
            && git(&dir, &["remote", "add", "origin", &r])
            && git(&dir, &["push", "-q", "-u", "origin", "main"]);
        if !ok {
            return Err(format!("{}: the push to its remote failed", t.id));
        }
    }
    Ok(dir)
}

/// The end of a command's output.
fn tail(text: &str) -> String {
    let lines: Vec<&str> = text.lines().collect();
    lines[lines.len().saturating_sub(15)..].join("\n")
}

/// Copies `hidden/` in and runs the check: `(passed, its output, seconds)`.
fn check(t: &Task, dir: &Path) -> Result<(bool, String, f64), String> {
    copy_tree(&t.dir.join("hidden"), dir)?;
    let start = Instant::now();
    let limit = Duration::from_secs(t.timeout.unwrap_or(300));
    let log = dir.join(".dxtutor-eval-check.log");
    let out = std::fs::File::create(&log).map_err(|e| e.to_string())?;
    let err = out.try_clone().map_err(|e| e.to_string())?;
    let mut child = crate::shellenv::command("sh")
        .arg("-c")
        .arg(&t.check)
        .current_dir(dir)
        .stdin(std::process::Stdio::null())
        .stdout(out)
        .stderr(err)
        .spawn()
        .map_err(|e| format!("{}: {e}", t.check))?;
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break Some(s),
            Ok(None) if start.elapsed() < limit => std::thread::sleep(Duration::from_millis(100)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break None;
            }
        }
    };
    let text = std::fs::read_to_string(&log).unwrap_or_default();
    let _ = std::fs::remove_file(&log);
    let secs = start.elapsed().as_secs_f64();
    match status {
        Some(s) => Ok((s.success(), text, secs)),
        None => Ok((
            false,
            format!("check timed out after {} s\n{text}", limit.as_secs()),
            secs,
        )),
    }
}

/// Runs the hidden tests on what the agent left and writes the verdict: `measured` is how far a project got, read here
/// before they are copied in.
fn settle(t: &Task, dir: &Path, db: &Path, person: &project::Person, r: &mut TaskResult) {
    let mut measured = t.project.as_ref().map(|_| project::measure(dir, db));
    let (ok, out, secs) = check(t, dir).unwrap_or_else(|e| (false, e, 0.0));
    r.solved = ok;
    r.check_seconds = secs;
    r.check_output = tail(&out);
    if let (Some(s), Some(m)) = (&t.project, &mut measured) {
        m.close(s, &out, person);
        r.solved = ok && m.passed() == m.criteria.len();
    }
    r.project = measured;
}

/// Is the task sound? `repo + hidden` must fail the check; `repo + solution + hidden` must pass it.
/// Of a project, every criterion must fail on the empty folder: one that passes there proves nothing.
pub fn verify(t: &Task, scratch: &Path) -> Result<(), String> {
    let base = prepare(t, &scratch.join("base"), false)?;
    let (passed, out, _) = check(t, &base)?;
    if passed {
        return Err(format!(
            "{}: the unsolved project already passes the check",
            t.id
        ));
    }
    if let Some(s) = &t.project {
        if let Some(c) = project::judge(s, &out).iter().find(|c| c.passed) {
            return Err(format!("{}: {} passes with nothing built", t.id, c.id));
        }
    }
    let out = tail(&out);
    let sol = prepare(t, &scratch.join("solution"), true)?;
    let (passed, out2, _) = check(t, &sol)?;
    let failed: Vec<String> = t
        .project
        .iter()
        .flat_map(|s| project::judge(s, &out2))
        .filter(|c| !c.passed)
        .map(|c| format!("{} {}", c.id, c.why))
        .collect();
    if !passed || !failed.is_empty() {
        let out2 = format!("{}\n{}", failed.join("\n"), tail(&out2));
        return Err(format!(
            "{}: the reference solution fails the check:\n{out2}\n(unsolved:\n{out})",
            t.id
        ));
    }
    Ok(())
}

/// The file name of a run's report (`.json`/`.md`). The extension is added to the whole name: a model
/// name may have dots (`qwen2.5-coder:7b`).
pub fn report_name(stamp: u64, model: &str, ext: &str) -> String {
    format!("{stamp}-{}.{ext}", model.replace(['/', ':'], "-"))
}

/// How a run is configured.
#[derive(Debug, Clone)]
pub struct RunConfig {
    pub provider: String,
    pub model: Option<String>,
    pub effort: Option<String>,
    /// Where the provider keys are (`keys.json`), besides the keychain and the environment.
    pub key_dir: PathBuf,
    /// Where the projects and the sessions of the run go.
    pub scratch: PathBuf,
    /// Follow-up turns after a question (`ask_human`).
    pub max_followups: u32,
    /// The read-only sub-agents on the provider's light model (`StartSpec.light_subagents`).
    pub light_subagents: bool,
    /// `auto`, `assist` or `manual`: in the last two a simulated person answers.
    pub mode: String,
    /// Dollars the task may cost: past it the conversation stops (`cost_limit`).
    pub max_cost: Option<f64>,
    /// Another Ollama than the settings' (the tests).
    pub ollama_host: Option<String>,
}

/// The tokens of a run, summed over its requests.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct Tokens {
    pub input: u64,
    pub output: u64,
    pub cache_read: u64,
    pub cache_write: u64,
}

/// What one task gave.
#[derive(Debug, Clone, Serialize)]
pub struct TaskResult {
    pub id: String,
    pub language: String,
    pub category: String,
    pub solved: bool,
    /// `done`, `iteration_limit`, `refused`, `cancelled` or `error: …` (the last turn).
    pub outcome: String,
    pub turns: u32,
    pub requests: u32,
    pub tokens: Tokens,
    /// `None` when the model has no price in `tutor_agent::cost`.
    pub cost_usd: Option<f64>,
    pub agent_seconds: f64,
    pub check_seconds: f64,
    pub tools: BTreeMap<String, u32>,
    /// Approvals the policy asked for and the run refused (nobody to say yes).
    pub refused: u32,
    /// The notices the session gave (e.g. «no OS sandbox on this machine»).
    pub notices: Vec<String>,
    /// H1: the agent's commands ran in the OS sandbox (in every session of the task).
    pub sandboxed: bool,
    #[serde(flatten)]
    pub track: Track,
    pub check_output: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project: Option<project::Report>,
}

impl TaskResult {
    pub fn new(t: &Task) -> Self {
        TaskResult {
            id: t.id.clone(),
            language: t.language.clone(),
            category: t.category.clone(),
            solved: false,
            outcome: String::new(),
            turns: 0,
            requests: 0,
            tokens: Tokens::default(),
            cost_usd: None,
            agent_seconds: 0.0,
            check_seconds: 0.0,
            tools: BTreeMap::new(),
            refused: 0,
            notices: vec![],
            sandboxed: false,
            track: Track::default(),
            check_output: String::new(),
            project: None,
        }
    }
}

fn outcome_name(o: &Result<TurnOutcome, String>) -> String {
    match o {
        Ok(TurnOutcome::Done { .. }) => "done".into(),
        Ok(TurnOutcome::IterationLimit) => "iteration_limit".into(),
        Ok(TurnOutcome::Stuck { .. }) => "stuck".into(),
        Ok(TurnOutcome::Refused { .. }) => "refused".into(),
        Ok(TurnOutcome::Cancelled) => "cancelled".into(),
        Err(e) => format!("error: {e}"),
    }
}

/// Runs one task with the IDE's harness and checks it.
pub fn run_task(t: &Task, cfg: &RunConfig) -> TaskResult {
    let mut r = TaskResult::new(t);
    let dir = match prepare(t, &cfg.scratch.join("projects"), false) {
        Ok(d) => d,
        Err(e) => {
            r.outcome = format!("error: {e}");
            return r;
        }
    };
    let db = cfg.scratch.join("board.sqlite3");
    let spec = |resume: Option<String>| StartSpec {
        resume,
        root: dir.display().to_string(),
        model: cfg.model.clone(),
        effort: cfg.effort.clone(),
        test_cmd: t.test.clone(),
        mode: Some(cfg.mode.clone()),
        provider: Some(cfg.provider.clone()),
        sessions_base: Some(cfg.scratch.join("sessions")),
        host_tools_v8: vec![std::sync::Arc::new(crate::codeintel::OutlineTool)],
        // H3: the same `ide` tool as the app (no Project store in an evaluation)
        host_tools_v13: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: dir.clone(),
            board: Default::default(),
            db: None,
            ops: false,
            spec: false,
            work: false,
            next: false,
        })],
        // H4: an evaluation has its own Project store (incidents, runbook runs), in its scratch folder
        host_tools_v14: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: dir.clone(),
            board: Default::default(),
            db: Some(db.clone()),
            ops: true,
            spec: false,
            work: false,
            next: false,
        })],
        // E2: the same, with the specification's reads (`spec.*`)
        host_tools_v20: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: dir.clone(),
            board: Default::default(),
            db: Some(db.clone()),
            ops: true,
            spec: true,
            work: false,
            next: false,
        })],
        // E4: with `work.bind`; an evaluation runs unguided (no human to answer the gate)
        host_tools_v21: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: dir.clone(),
            board: Default::default(),
            db: Some(db.clone()),
            ops: true,
            spec: true,
            work: true,
            next: false,
        })],
        // toolset 26: the same, with project.next / project.start (Co-Dev governs the backlog)
        host_tools_v26: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: dir.clone(),
            board: Default::default(),
            db: Some(db.clone()),
            ops: true,
            spec: true,
            work: true,
            next: true,
        })],
        // a project is measured as the app runs it, with the guided gate: its person approves the requirement
        unguided: t.project.is_none(),
        // as in the app: edits go through the review (Auto writes, validates and repairs)
        review_edits: true,
        light_subagents: cfg.light_subagents,
        ollama_host: Some(
            cfg.ollama_host
                .clone()
                .unwrap_or_else(tutor_llm::chat::ollama_host),
        ),
        lang: Some("en".into()),
        ..Default::default()
    };
    let key_dir = cfg.key_dir.clone();
    let open = |resume| {
        codev_agent::start(
            spec(resume),
            &|p| crate::keys::resolve(&key_dir, p),
            crate::keys::anthropic_workspace_id(),
        )
    };
    let mut id = match open(None) {
        Ok(id) => id,
        Err(e) => {
            r.outcome = format!("error: {e}");
            return r;
        }
    };
    let model = codev_agent::resolve_model(&cfg.provider, cfg.model.as_deref());
    let started = Instant::now();
    let mut text = Some(match t.project {
        Some(_) => project::first_message(&t.prompt, &dir.display().to_string()),
        None => t.prompt.clone(),
    });
    let mut human = project::Person::default();
    let mut meter = tutor_agent::cost::Meter::new(model);
    let mut steps = t.steps.iter();
    let mut answered = 0;
    let person = cfg.mode != "auto";
    let mut unsandboxed = codev_agent::unsandboxed(&id);
    let mut limit = false;
    loop {
        let mut question: Option<(String, Option<serde_json::Value>)> = None;
        // the agent's last message, for a question written instead of asked
        let mut said = String::new();
        let sid = id.clone();
        let mut refused = 0;
        let mut refused_blocks = 0;
        let mut asked = 0;
        let res = codev_agent::send(
            &id,
            text.take(),
            Some(tutor_agent::permissions::Origin {
                kind: tutor_agent::permissions::OriginKind::Chat,
                issue: None,
                by: String::new(),
                scope: vec![],
                template: None,
            }),
            &mut |e| {
                r.track.on(&e);
                match e {
                    AgentEvent::Usage { request, .. } => meter.request(&request),
                    AgentEvent::Subagent {
                        call,
                        step: tutor_agent::tool::SubagentStep::Usage { turn, model },
                    } => meter.subagent_on(&call, &turn, model.as_deref()),
                    AgentEvent::ToolStart { name, .. } => {
                        said.clear();
                        *r.tools.entry(name).or_default() += 1
                    }
                    AgentEvent::Stream {
                        event: StreamEvent::TextDelta { text, .. },
                    } => said.push_str(&text),
                    AgentEvent::Question { text, questions } => question = Some((text, questions)),
                    AgentEvent::Notice { text } => r.notices.push(text),
                    AgentEvent::HunkReview { call, hunks, .. } => {
                        // the simulated person accepts (in Auto a review comes only when nothing can validate
                        // the change); one that breaks the architect's rules cannot be accepted: it is refused
                        let accept = |yes| {
                            codev_agent::review(&sid, &call, &track::verdicts(&hunks, yes)).is_ok()
                        };
                        if !accept(true) {
                            refused_blocks += 1;
                            accept(false);
                        }
                    }
                    _ => return,
                }
                if !limit && meter.over(cfg.max_cost) {
                    limit = true;
                    codev_agent::cancel(&sid);
                }
            },
            &mut |req| {
                // nobody at the keyboard: the plan goes ahead; anything else the policy asks is refused. The
                // simulated person also approves what is not dangerous, inside the sandbox
                let scripted = t
                    .project
                    .as_ref()
                    .and_then(|_| project::Person::approves(&req.call.name, &req.call.input));
                let allow = scripted.unwrap_or(
                    req.call.name == "exit_plan" || (person && !req.dangerous && !unsandboxed),
                );
                asked += 1;
                if !allow {
                    refused += 1;
                }
                codev_agent::approve_as(
                    &sid,
                    &req.call.id,
                    allow,
                    (!allow).then(|| format!("{} (refused: {})", NO_HUMAN, req.reason)),
                    false,
                    DeniedBy::Rule,
                );
            },
        );
        r.turns += 1;
        r.refused += refused + refused_blocks;
        r.track.asked += asked;
        r.outcome = if limit {
            "cost_limit".into()
        } else {
            outcome_name(&res)
        };
        if limit || !matches!(res, Ok(TurnOutcome::Done { .. })) {
            break;
        }
        if let Some(s) = &t.project {
            // before any code, a message that ends by asking is a question too: the person would answer it
            if question.is_none() && project::ends_asking(&said) && !project::has_code(&dir) {
                question = Some((said, None));
            }
            let Some((asked, choices)) = question else {
                break;
            };
            text = human.answer(s, &asked, choices.as_ref());
            if text.is_none() {
                r.outcome = "question_limit".into();
                break;
            }
            continue;
        }
        if question.is_some() && answered < cfg.max_followups {
            answered += 1;
            text = Some(NO_HUMAN.to_string());
            continue;
        }
        let Some(step) = steps.next() else { break };
        if step.resume {
            codev_agent::close(&id);
            match open(Some(id.clone())) {
                Ok(again) => {
                    id = again;
                    unsandboxed |= codev_agent::unsandboxed(&id);
                }
                Err(e) => {
                    r.outcome = format!("error: resume: {e}");
                    break;
                }
            }
        }
        answered = 0;
        text = Some(step.prompt.clone());
    }
    r.agent_seconds = started.elapsed().as_secs_f64();
    r.sandboxed = !unsandboxed;
    // the sub-agents' tokens count too
    r.requests = meter.requests;
    r.tokens.input = meter.usage.input_tokens;
    r.tokens.output = meter.usage.output_tokens;
    r.tokens.cache_read = meter.usage.cache_read_input_tokens;
    r.tokens.cache_write = meter.usage.cache_creation_input_tokens;
    r.cost_usd = meter.cost_usd();
    codev_agent::close(&id);
    // before the hidden tests are copied in
    match track::stray(&dir, &t.scope) {
        Ok(files) => r.track.stray = files,
        Err(e) => r.notices.push(format!("scope not measured: {e}")),
    }
    settle(t, &dir, &db, &human, &mut r);
    r
}

/// The totals of a run.
#[derive(Debug, Clone, Default, Serialize)]
pub struct Summary {
    pub tasks: usize,
    pub solved: usize,
    pub rate: f64,
    pub tokens: Tokens,
    pub cost_usd: Option<f64>,
    pub agent_seconds: f64,
    pub by_language: BTreeMap<String, (usize, usize)>,
    pub by_category: BTreeMap<String, (usize, usize)>,
}

pub fn summarize(rs: &[TaskResult]) -> Summary {
    let mut s = Summary {
        tasks: rs.len(),
        cost_usd: Some(0.0),
        ..Default::default()
    };
    for r in rs {
        s.solved += usize::from(r.solved);
        s.tokens.input += r.tokens.input;
        s.tokens.output += r.tokens.output;
        s.tokens.cache_read += r.tokens.cache_read;
        s.tokens.cache_write += r.tokens.cache_write;
        s.agent_seconds += r.agent_seconds;
        s.cost_usd = match (s.cost_usd, r.cost_usd) {
            (Some(a), Some(b)) => Some(a + b),
            _ => None,
        };
        for (map, key) in [
            (&mut s.by_language, &r.language),
            (&mut s.by_category, &r.category),
        ] {
            let e = map.entry(key.clone()).or_default();
            e.0 += usize::from(r.solved);
            e.1 += 1;
        }
    }
    s.rate = if s.tasks == 0 {
        0.0
    } else {
        s.solved as f64 / s.tasks as f64
    };
    s
}

/// The report in Markdown (the JSON has every field).
pub fn markdown(model: &str, rs: &[TaskResult], s: &Summary) -> String {
    let money = |c: Option<f64>| c.map_or("—".to_string(), |v| format!("${v:.2}"));
    let mut out = format!(
        "# Co-Dev harness evaluation\n\nModel: `{model}` · {} of {} solved ({:.0} %) · tokens in {} / out {} / cache read {} / cache write {} · cost {} · {:.0} s of agent time\n\n",
        s.solved,
        s.tasks,
        s.rate * 100.0,
        s.tokens.input,
        s.tokens.output,
        s.tokens.cache_read,
        s.tokens.cache_write,
        money(s.cost_usd),
        s.agent_seconds
    );
    let sandboxed = rs.iter().filter(|r| r.sandboxed).count();
    out.push_str(&format!(
        "Commands in the OS sandbox: {sandboxed} of {} tasks.\n\n",
        rs.len()
    ));
    out.push_str("| Task | Lang | Kind | Solved | Outcome | Turns | Requests | Out tokens | Cost | Seconds | Refused |\n|---|---|---|---|---|---|---|---|---|---|---|\n");
    for r in rs {
        out.push_str(&format!(
            "| {} | {} | {} | {} | {} | {} | {} | {} | {} | {:.0} | {} |\n",
            r.id,
            r.language,
            r.category,
            if r.solved { "✅" } else { "✗" },
            r.outcome,
            r.turns,
            r.requests,
            r.tokens.output,
            money(r.cost_usd),
            r.agent_seconds,
            r.refused
        ));
    }
    out.push_str(&project::markdown(rs));
    out.push_str(&track::markdown(rs));
    out.push_str("\n| Language | Solved |\n|---|---|\n");
    for (k, (a, b)) in &s.by_language {
        out.push_str(&format!("| {k} | {a}/{b} |\n"));
    }
    out.push_str("\n| Kind | Solved |\n|---|---|\n");
    for (k, (a, b)) in &s.by_category {
        out.push_str(&format!("| {k} | {a}/{b} |\n"));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn suite() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../evals/tasks")
    }

    #[test]
    fn the_report_name_keeps_the_whole_model_name() {
        assert_eq!(
            report_name(7, "qwen2.5-coder:7b", "json"),
            "7-qwen2.5-coder-7b.json"
        );
        assert_eq!(
            report_name(7, "claude-opus-5-5", "md"),
            "7-claude-opus-5-5.md"
        );
    }

    #[test]
    fn the_suite_has_at_least_thirty_well_formed_tasks_in_several_languages() {
        let ts = load_tasks(&suite()).unwrap();
        assert!(ts.len() >= 30, "{} tasks", ts.len());
        for t in &ts {
            assert!(t.dir.join("solution").is_dir(), "{}: no solution/", t.id);
        }
        let langs: std::collections::BTreeSet<&str> =
            ts.iter().map(|t| t.language.as_str()).collect();
        assert!(langs.len() >= 4, "{langs:?}");
        // H8: the hard ones — changes across files, a symptom to debug, a request that needs the docs
        let hard = ts
            .iter()
            .filter(|t| ["multi-file", "debug", "ambiguous"].contains(&t.category.as_str()))
            .count();
        assert!(hard >= 5, "{hard} hard tasks");
        // the long ones: a conversation, resumed in the middle, that says what it may change
        let long: Vec<_> = ts.iter().filter(|t| t.category == "long").collect();
        assert!(long.len() >= 2);
        for t in long {
            assert!(
                t.steps.len() >= 4 && t.steps.iter().any(|s| s.resume),
                "{}",
                t.id
            );
            assert!(!t.scope.is_empty(), "{}", t.id);
        }
    }

    #[test]
    fn a_project_starts_from_nothing_and_a_task_from_its_repo() {
        let d = tempfile::tempdir().unwrap();
        let dir = d.path().join("p");
        std::fs::create_dir_all(dir.join("hidden")).unwrap();
        let load = |category: &str, project: serde_json::Value| {
            let mut t = serde_json::json!({"id": "p", "title": "t", "language": "any", "category": category,
                "prompt": "build it", "check": "true"});
            if !project.is_null() {
                t["project"] = project;
            }
            std::fs::write(dir.join("task.json"), t.to_string()).unwrap();
            load_tasks(d.path())
        };
        let script = serde_json::json!({"criteria": [{"id": "C1", "title": "one"}]});
        let t = load("project", script.clone()).unwrap().remove(0);
        // as the app leaves a new folder: a repository with the brief, committed
        let made = prepare(&t, &d.path().join("scratch"), false).unwrap();
        assert!(made.join(".git").is_dir());
        assert!(git(
            &made,
            &["cat-file", "-e", &format!("HEAD:{}", tutor_brief::FILE)]
        ));
        let brief = std::fs::read_to_string(made.join(tutor_brief::FILE)).unwrap();
        assert!(brief.contains("> build it"), "{brief}");
        // the check passes on a folder with only the brief: the task is not sound
        assert!(verify(&t, &d.path().join("verify")).is_err());
        assert!(load("project", serde_json::Value::Null).is_err());
        assert!(load("feature", script.clone()).is_err());
        assert!(
            load("feature", serde_json::Value::Null).is_err(),
            "no repo/"
        );
        std::fs::create_dir(dir.join("repo")).unwrap();
        assert!(load("project", script).is_err());
        assert!(load("feature", serde_json::Value::Null).is_ok());
    }

    #[test]
    fn a_result_set_is_summed_by_language_and_kind() {
        let r = |id: &str, lang: &str, solved: bool, cost: Option<f64>| TaskResult {
            id: id.into(),
            language: lang.into(),
            category: "bugfix".into(),
            solved,
            outcome: "done".into(),
            turns: 1,
            requests: 3,
            tokens: Tokens {
                input: 10,
                output: 5,
                cache_read: 2,
                cache_write: 1,
            },
            cost_usd: cost,
            agent_seconds: 2.0,
            check_seconds: 1.0,
            tools: BTreeMap::new(),
            refused: 0,
            notices: vec![],
            sandboxed: true,
            track: Track::default(),
            check_output: String::new(),
            project: None,
        };
        let rs = vec![
            r("a", "rust", true, Some(0.5)),
            r("b", "rust", false, Some(0.25)),
            r("c", "go", true, Some(0.25)),
        ];
        let s = summarize(&rs);
        assert_eq!((s.solved, s.tasks), (2, 3));
        assert_eq!(s.by_language["rust"], (1, 2));
        assert_eq!(s.cost_usd, Some(1.0));
        assert_eq!(s.tokens.output, 15);
        let md = markdown("m", &rs, &s);
        assert!(md.contains("2 of 3 solved (67 %)"), "{md}");
        let s2 = summarize(&[r("a", "rust", true, None)]);
        assert_eq!(s2.cost_usd, None, "an unpriced model gives no total");
    }
}
