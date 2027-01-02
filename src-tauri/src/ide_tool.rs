//! H3 (docs/v2/AUDIT-harness.md, decision D4): `ide` — ONE tool through which Co-Dev reaches what the IDE knows,
//! with the action chosen by name and decided here. One definition costs one tool in every request (one per
//! action would be dozens, and would change the request prefix whenever an action is added); the built-in skills
//! say which actions fit which work.
//!
//! Toolset 13 has only READ actions (the board, an issue, git and GitHub, dependencies, the codebase map, the
//! architect's rules, SLOs, the workspace's projects). Toolset 14 (H4, `ops`) adds Platform, SRE and DevOps — each
//! action with its level (read, reviewed, act, human: see [`ops`]). A session keeps the tool of its toolset: the
//! description and the schema of 13 stay byte for byte, so its request prefix never changes. Toolset 20 (E2,
//! `spec`) adds the specification's reads: `spec.check`, `spec.show`, `spec.trace` (`tutor_board::project::spec`).

pub(crate) mod ops;

use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use tutor_agent::{Tool, ToolCtx, ToolOutput};

pub const IDE_TOOL: &str = "ide";
const MAX_OUTPUT: usize = 20_000;

/// The actions, with their arguments, for the description and the error of an unknown one.
pub const ACTIONS: &[(&str, &str)] = &[
    ("workspace.projects", "the projects of this workspace, with their test and lint commands"),
    ("project.board", "the Project board: method, sprints, issues by state (args: project? — a project folder of the workspace)"),
    ("project.issue", "one issue: story, criteria, scope, dependencies, readiness, recent activity (args: key, project?)"),
    ("git.refs", "branches with upstream and ahead/behind, remotes, tags, stashes, worktrees"),
    ("git.log", "recent commits (args: n? ≤ 100, path?)"),
    ("gh.prs", "open pull requests on GitHub (args: filter? open|mine|review)"),
    ("gh.runs", "the CI runs of a commit on GitHub (args: sha? — HEAD by default)"),
    ("deps.report", "the dependencies of the project's manifests: outdated, duplicated, risky (offline)"),
    ("codebase.map", "a map of the codebase for onboarding: entry points, modules, where things live"),
    ("arch.conformance", "the repository against the architect's rules (.dxtutor/architecture.toml)"),
    ("slo.status", "the project's SLOs and error budgets from its Prometheus (.dxtutor/slo.json, metrics.json)"),
];

/// Toolset 20 (E2): the specification in docs/spec and docs/adr — only reads.
pub const SPEC_ACTIONS: &[(&str, &str)] = &[
    ("spec.check", "the specification (docs/spec, docs/adr) against its rules: what is wrong, and the gaps only the human can answer (args: project?)"),
    ("spec.show", "the specification: product context, requirements, rules, quality, constraints and decisions — or one item (args: id?, project?)"),
    ("spec.trace", "what a change touches: the requirements whose code covers a path (or the item named), their rules, the other requirements that follow the same rules, the decisions and the Project issues that name them (args: path or id, project?)"),
];

/// Toolset 21 (E4): the guided gate — tying the conversation to a requirement, or a trivial change; always asks.
pub const WORK_ACTIONS: &[(&str, &str)] = &[
    ("work.bind", "the guided gate: before you change production code without an issue, tie this conversation to a requirement of docs/spec/requirements.md that has criteria (args: requirement — e.g. \"RF-7\") or ask for a trivial change (args: trivial — the reason: a typo, a rename, a comment). Always asks the person and is audited (args: requirement or trivial, project?)"),
];

/// Toolset 26 (2026-12-22, Co-Dev governs the backlog): what to work on next, and starting it with the person's yes.
pub const NEXT_ACTIONS: &[(&str, &str)] = &[
    ("project.next", "work on the next issue of the Project: the one in progress, else the next that can start — it asks the person with its story and, on yes, starts it and gives you its prompt; or it says what waits, or that the project is FINISHED (args: project?)"),
    ("project.start", "start the issue the person names: always asks them, with its story; on yes the card moves to In progress, this conversation works for it, and you get the issue's prompt — only its context (args: key, project?)"),
];

/// What `work.bind` ties the conversation to (E4), as the gate checks it.
#[derive(Debug, Clone, PartialEq)]
pub enum WorkBinding {
    /// A requirement with criteria: production code may change for it for the rest of the conversation.
    Requirement {
        id: String,
        title: String,
        criteria: Vec<String>,
    },
    /// A trivial change, with the reason: only for the request it was approved in.
    Trivial { reason: String },
    /// A Project issue the person accepted (`project.start`, toolset 26): for the rest of the conversation.
    Issue { key: String, summary: String },
}

impl WorkBinding {
    /// What the person is asked (and what the audit log keeps of the decision).
    pub fn question(&self) -> String {
        match self {
            WorkBinding::Requirement {
                id,
                title,
                criteria,
            } => {
                let mut c: Vec<String> = criteria
                    .iter()
                    .take(8)
                    .map(|c| format!("  - {c}"))
                    .collect();
                if criteria.len() > 8 {
                    c.push(format!("  - … (+{})", criteria.len() - 8));
                }
                crate::codev_agent::text::door_requirement(id, title, c.join("\n"))
            }
            WorkBinding::Trivial { reason } => crate::codev_agent::text::door_trivial(reason),
            WorkBinding::Issue { key, summary } => {
                crate::codev_agent::text::door_issue(key, summary)
            }
        }
    }
}

/// The binding `args` ask for, checked against the specification in `dir`: a requirement must exist (an `RF-n` of
/// requirements.md) and have criteria; a trivial change must give its reason. The gate and the action both use it.
pub fn work_binding(dir: &Path, args: &Value) -> Result<WorkBinding, String> {
    use tutor_board::project::spec;
    let trivial = args["trivial"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let wanted = args["requirement"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    match (wanted, trivial) {
        (Some(_), Some(_)) => {
            Err("work.bind: give a requirement or a trivial reason, not both".into())
        }
        (None, None) => Err(
            "work.bind needs `requirement` (an RF id with criteria) or `trivial` (the reason)"
                .into(),
        ),
        (None, Some(reason)) => Ok(WorkBinding::Trivial {
            reason: reason.chars().take(300).collect(),
        }),
        (Some(r), None) => {
            let id = spec::ids_in(&r.to_uppercase())
                .into_iter()
                .next()
                .filter(|i| i.starts_with("RF-"))
                .ok_or_else(|| format!("«{r}» is not a requirement id (RF-n)"))?;
            let s = spec::load(dir);
            let it = s.requirements.iter().find(|i| i.id == id).ok_or_else(|| {
                format!(
                    "{id} is not in docs/spec/requirements.md: ask the person what is wanted (ask_human), write the \
                     requirement there (## {id} — title, Critérios: in Dado/Quando/Então), then bind it"
                )
            })?;
            if it.criteria.is_empty() {
                return Err(format!(
                    "{id} has no criteria: write them (Critérios:, Dado/Quando/Então) with the person before binding it"
                ));
            }
            Ok(WorkBinding::Requirement {
                id,
                title: it.title.clone(),
                criteria: it.criteria.clone(),
            })
        }
    }
}

/// `ide`, for one session: `root` is the folder that is open (the workspace), `board` the folder of the session's
/// Project (H2: a project of the workspace; known once the session starts — unset: `root`), `db` the Project
/// store, `ops` the actions of toolset 14 (false: exactly the tool of toolset 13).
pub struct IdeTool {
    pub root: PathBuf,
    pub board: std::sync::Arc<std::sync::OnceLock<PathBuf>>,
    pub db: Option<PathBuf>,
    pub ops: bool,
    /// Toolset 20: + the `spec.*` actions (needs `ops`: 20 comes after 14).
    pub spec: bool,
    /// Toolset 21: + `work.bind` (the guided gate, E4; needs `spec`).
    pub work: bool,
    /// Toolset 26: + `project.next` and `project.start` (Co-Dev governs the backlog; needs `work`).
    pub next: bool,
}

const DESCRIPTION_13: &str = "Read what the IDE knows about this project, by action: workspace.projects, project.board, project.issue, \
     git.refs, git.log, gh.prs, gh.runs, deps.report, codebase.map, arch.conformance, slo.status. Every action \
     here only reads. The built-in skills say which actions fit which work; load one with `skill` first.";

const DESCRIPTION_14: &str = "What the IDE knows and does for this project, by action (the built-in skills say which \
     actions fit which work: load one with `skill` first). Most actions only read and run at once. These always ask \
     the person and are audited: incident.open, incident.add, incident.metrics, iac.plan, deploy.plan; runbook.check \
     asks too when the runbook is not the reviewed one (committed, unchanged, pushed). Never yours — say the exact \
     command or the place in the IDE: runbook action steps, mitigating or resolving an incident, applying IaC, \
     rolling out, approving a PR, Vault secrets, changing a cluster.";

const DESCRIPTION_20: &str = "What the IDE knows and does for this project, by action (the built-in skills say which \
     actions fit which work: load one with `skill` first). Most actions only read and run at once — spec.check, \
     spec.show and spec.trace read the specification (docs/spec, docs/adr): check it before and after you change it, \
     and trace a file before you change code. These always ask the person and are audited: incident.open, \
     incident.add, incident.metrics, iac.plan, deploy.plan; runbook.check asks too when the runbook is not the \
     reviewed one (committed, unchanged, pushed). Never yours — say the exact command or the place in the IDE: \
     runbook action steps, mitigating or resolving an incident, applying IaC, rolling out, approving a PR, Vault \
     secrets, changing a cluster.";

const DESCRIPTION_21: &str = "What the IDE knows and does for this project, by action (the built-in skills say which \
     actions fit which work: load one with `skill` first). Most actions only read and run at once — spec.check, \
     spec.show and spec.trace read the specification (docs/spec, docs/adr): check it before and after you change it, \
     and trace a file before you change code. With the project's guided gate on, production code changes only for \
     an issue or a requirement: without an issue, work.bind ties the conversation to a requirement with criteria (or a \
     trivial change, with its reason) — it asks the person. These always ask the person and are audited: work.bind, \
     incident.open, incident.add, incident.metrics, iac.plan, deploy.plan; runbook.check asks too when the runbook is \
     not the reviewed one (committed, unchanged, pushed). Never yours — say the exact command or the place in the \
     IDE: runbook action steps, mitigating or resolving an incident, applying IaC, rolling out, approving a PR, Vault \
     secrets, changing a cluster.";

const DESCRIPTION_26: &str = "What the IDE knows and does for this project, by action (the built-in skills say which \
     actions fit which work: load one with `skill` first). The Project's backlog leads the work: when the person asks \
     to continue or work on the project without naming the task, call project.next first. With an issue to start or \
     continue, it asks the person itself (with the story) and, on yes, starts it and gives you the issue's own prompt: \
     work test-first from it (a failing test, then the code) and call finish_issue when its criteria hold. Otherwise \
     it says what waits on the person, or that the project is FINISHED (then say so, sum up what was delivered and \
     stop: never invent work; new work starts with /backlog). project.start starts an issue the person names. No Project yet: the backlog comes first (/backlog, then /project). Most actions only read and \
     run at once — spec.check, spec.show and spec.trace read the specification (docs/spec, docs/adr): check it \
     before and after you change it, and trace a file before you change code. With the project's guided gate on, \
     production code changes only for an issue or a requirement: without an issue, work.bind ties the conversation \
     to a requirement with criteria (or a trivial change, with its reason) — it asks the person. These always ask \
     the person and are audited: project.start, work.bind, incident.open, incident.add, incident.metrics, iac.plan, \
     deploy.plan; runbook.check asks too when the runbook is not the reviewed one (committed, unchanged, pushed). \
     Never yours — say the exact command or the place in the IDE: runbook action steps, mitigating or resolving an \
     incident, applying IaC, rolling out, approving a PR, Vault secrets, changing a cluster.";

fn clip(s: String) -> String {
    if s.len() <= MAX_OUTPUT {
        return s;
    }
    let mut cut = MAX_OUTPUT;
    while !s.is_char_boundary(cut) {
        cut -= 1;
    }
    format!("{}\n… (cut at {MAX_OUTPUT} characters: ask for less — e.g. one issue, one project, fewer commits)", &s[..cut])
}

fn pretty<T: serde::Serialize>(v: &T) -> Result<String, String> {
    serde_json::to_string_pretty(v).map_err(|e| e.to_string())
}

fn project_dir(root: &Path, args: &Value) -> Result<PathBuf, String> {
    match args["project"]
        .as_str()
        .map(|p| p.trim().trim_start_matches("./").trim_end_matches('/'))
    {
        None | Some("") | Some(".") => Ok(root.to_path_buf()),
        Some(p) if p.starts_with('/') || p.split('/').any(|s| s == "..") => {
            Err(format!("«{p}» is not a project folder of this workspace"))
        }
        Some(p) => Ok(root.join(p)),
    }
}

impl IdeTool {
    /// The folder whose Project the call is about: the `project` it names, or the session's own.
    fn board_dir(&self, args: &Value) -> Result<PathBuf, String> {
        match args["project"].as_str().map(str::trim) {
            None | Some("") => Ok(self.board.get().unwrap_or(&self.root).clone()),
            Some(_) => project_dir(&self.root, args),
        }
    }

    /// The actions of this session's toolset, with their arguments.
    fn actions(&self) -> Vec<(&'static str, &'static str)> {
        let mut v = ACTIONS.to_vec();
        if self.spec {
            v.extend(SPEC_ACTIONS);
        }
        if self.work {
            v.extend(WORK_ACTIONS);
        }
        if self.next {
            v.extend(NEXT_ACTIONS);
        }
        if self.ops {
            v.extend(ops::ACTIONS.iter().map(|(a, _, d)| (*a, *d)));
        }
        v
    }

    /// The Project of `dir`, if it has one — never created by a read.
    fn project(&self, dir: &Path) -> Result<tutor_board::project::Project, String> {
        let db = self
            .db
            .as_ref()
            .ok_or("the Project store is not available in this session")?;
        let store = tutor_board::project::ProjectStore::open(db)?;
        let key = dir.display().to_string();
        let exists: bool = store
            .conn()
            .query_row("SELECT 1 FROM projects WHERE root = ?1", [&key], |_| {
                Ok(true)
            })
            .unwrap_or(false);
        if !exists {
            return Err(format!("{key} has no Project yet (the human opens it in the Project tab, or /project creates one)"));
        }
        store.load(&key, 0).map_err(|e| e.message)
    }

    fn board(&self, args: &Value) -> Result<String, String> {
        let p = self.project(&self.board_dir(args)?)?;
        let issues: Vec<Value> = p
            .issues
            .iter()
            .take(300)
            .map(|i| {
                json!({
                    "key": i.key, "title": i.title, "kind": i.kind, "state": i.state, "priority": i.priority,
                    "points": i.points, "sprint": i.sprint, "assignee": i.assignee, "blocked": i.blocked,
                    "ready": i.ready, "missing": i.missing.iter().take(3).map(|m| m.to_string()).collect::<Vec<_>>(), "deps": i.deps,
                })
            })
            .collect();
        let sprints: Vec<Value> = p
            .sprints
            .iter()
            .map(|s| json!({"id": s.id, "name": s.name, "state": s.state, "goal": s.goal, "capacity": s.capacity}))
            .collect();
        pretty(&json!({
            "method": p.method, "keyPrefix": p.key_prefix, "wip": p.wip, "dor": p.dor, "dod": p.dod,
            "sprints": sprints, "issues": issues, "inbox": p.inbox.len(),
        }))
    }

    /// Toolset 26: what to work on next ([`tutor_board::project::next`]).
    fn next_issue(&self, args: &Value) -> Result<String, String> {
        use tutor_board::project::next::{next, summary, Next};
        let dir = self.board_dir(args)?;
        let p = match self.project(&dir) {
            Ok(p) => p,
            Err(_) => {
                return Ok("NO PROJECT: this folder has no Project yet. The backlog comes first: tell the person to \
                           run /backlog <context> (the product backlog, every issue estimated), then /project."
                    .into())
            }
        };
        Ok(match next(&p) {
            Next::Empty => "NO ISSUES: the Project is empty. The backlog comes first: /backlog <context>, then /project.".into(),
            Next::Finished { done } => format!(
                "PROJECT FINISHED: all {done} issues are Done. Tell the person the project is complete and sum up what \
                 was delivered, then stop — do not start or invent more work. New work starts with /backlog."
            ),
            // the person said yes to it (the host asked, with the story): start it and give the issue's prompt
            Next::Resume(i) | Next::Start(i) => {
                let key = i.key.clone();
                let mut a = args.clone();
                a["key"] = json!(key);
                return self.start_issue(&a).map(|r| format!("The person accepted {key}. {r}"));
            }
            Next::Waiting { human, held } => {
                let mut s = String::from("NOTHING CAN START NOW.");
                if !human.is_empty() {
                    s.push_str("\nWaiting on the person (Review/Acceptance — theirs to check and move): ");
                    s.push_str(&human.iter().map(|i| format!("{} {}", i.key, i.title)).collect::<Vec<_>>().join("; "));
                }
                if !held.is_empty() {
                    s.push_str("\nHeld back:");
                    for (i, why) in held.iter().take(10) {
                        s.push_str(&format!("\n- {} {}: {why}", i.key, i.title));
                    }
                }
                s.push_str(
                    "\nTell the person, in a short list, what waits and on whom, and what they can do now (e.g. review \
                     an issue on the board, or complete what an issue lacks), then stop.",
                );
                s
            }
        })
    }

    /// Toolset 26: the person accepted `key` — it moves to In progress (by the board's normal move: WIP and
    /// readiness) and the issue's own prompt comes back, its context only.
    fn start_issue(&self, args: &Value) -> Result<String, String> {
        let key = args["key"]
            .as_str()
            .map(str::trim)
            .filter(|k| !k.is_empty())
            .ok_or("project.start needs `key`")?;
        let dir = self.board_dir(args)?;
        let p = self.project(&dir)?;
        let i = p
            .issues
            .iter()
            .find(|i| i.key == key)
            .ok_or_else(|| format!("{key} is not an issue of this Project"))?;
        let db = self
            .db
            .as_ref()
            .ok_or("the Project store is not available")?;
        let root = dir.display().to_string();
        crate::codev_project::kickoff::allow(db, &root, key)
            .map_err(|e| format!("{e} — tell the person, and do not build it meanwhile"))?;
        let mut st = tutor_board::project::ProjectStore::open(db)?;
        if i.state == "todo" && !i.ready {
            // the person's yes to this call (the host asked it, with the story) is their Ready approval; the store
            // still checks the rest of the Definition of Ready
            let op =
                serde_json::from_value(json!({"op": "update_issue", "key": key, "ready": true}))
                    .map_err(|e| e.to_string())?;
            st.apply(
                &root,
                &crate::board::actor(&root),
                crate::board::now_ms(),
                op,
            )
            .map_err(|e| {
                format!(
                    "{key} is not Ready: {} — tell the person what it lacks",
                    e.message
                )
            })?;
        }
        if i.state == "todo" {
            let op = serde_json::from_value(json!({"op": "move", "key": key, "to": "progress"}))
                .map_err(|e| e.to_string())?;
            st.apply(&root, &crate::board::actor(&root), crate::board::now_ms(), op)
                .map_err(|e| format!("{key} did not move to In progress: {} — tell the person (they move it on the board)", e.message))?;
        } else if i.state != "progress" {
            return Err(format!(
                "{key} is in «{}», not To do: call project.next",
                i.state
            ));
        }
        let r =
            crate::board::issue_prompt_from(&st, &root, &dir, key, None).map_err(|e| e.message)?;
        Ok(format!(
            "{key} is In progress and this conversation works on it. Its prompt (≈{} tokens) — work from it, \
             test-first, and call finish_issue when its criteria hold:\n\n{}",
            r.tokens, r.text
        ))
    }

    fn issue(&self, args: &Value) -> Result<String, String> {
        let key = args["key"]
            .as_str()
            .map(str::trim)
            .filter(|k| !k.is_empty())
            .ok_or("project.issue needs `key`")?;
        let dir = self.board_dir(args)?;
        let p = self.project(&dir)?;
        let i = p
            .issues
            .iter()
            .find(|i| i.key == key)
            .ok_or_else(|| format!("{key} is not an issue of this Project"))?;
        let db = self
            .db
            .as_ref()
            .ok_or("the Project store is not available")?;
        let detail = tutor_board::project::ProjectStore::open(db)?
            .detail(&dir.display().to_string(), key)
            .map_err(|e| e.message)?;
        let activity: Vec<Value> = detail
            .activity
            .iter()
            .take(10)
            .map(|a| json!({"at": a.at, "actor": a.actor, "kind": a.kind, "from": a.from, "to": a.to, "note": a.note}))
            .collect();
        pretty(&json!({"issue": i, "activity": activity, "changeSets": detail.change_sets.len()}))
    }
}

impl IdeTool {
    /// The folder of the specification: the project's (`project`, or the session's own) inside the tree the session
    /// works in — a worktree in Multi Co-Dev, where the spec may be changing with the code.
    fn spec_dir(&self, args: &Value, work: &Path) -> Result<PathBuf, String> {
        let dir = self.board_dir(args)?;
        Ok(match dir.strip_prefix(&self.root) {
            Ok(rel) => work.join(rel),
            Err(_) => dir,
        })
    }

    fn spec_action(&self, action: &str, args: &Value, work: &Path) -> Result<String, String> {
        use tutor_board::project::spec;
        let dir = self.spec_dir(args, work)?;
        let s = spec::load(&dir);
        match action {
            "spec.check" => {
                let problems = s.check();
                let errors = problems.iter().filter(|p| p.severity == "error").count();
                pretty(&json!({
                    "errors": errors,
                    "gaps": problems.len() - errors,
                    "requirements": s.requirements.len(), "rules": s.rules.len(), "quality": s.quality.len(),
                    "constraints": s.constraints.len(), "adrs": s.adrs.len(),
                    "problems": problems,
                }))
            }
            "spec.show" => match args["id"].as_str().map(str::trim).filter(|i| !i.is_empty()) {
                Some(id) => match (s.item(id), s.adr(id)) {
                    (Some(it), _) => pretty(it),
                    (None, Some(a)) => pretty(a),
                    _ => Err(format!(
                        "{id} is not in the specification (spec.show without `id` lists them)"
                    )),
                },
                None => {
                    let list = |v: &[spec::Item]| -> Vec<Value> {
                        v.iter().map(|i| json!({"id": i.id, "title": i.title, "code": i.code, "refs": i.refs})).collect()
                    };
                    pretty(&json!({
                        "exists": s.exists, "title": s.title, "context": s.context,
                        "requirements": list(&s.requirements), "rules": list(&s.rules),
                        "quality": list(&s.quality), "constraints": list(&s.constraints),
                        "adrs": s.adrs.iter().map(|a| json!({"id": a.id, "title": a.title, "status": a.status, "file": a.file})).collect::<Vec<_>>(),
                    }))
                }
            },
            _ => {
                let of = args["path"]
                    .as_str()
                    .or(args["id"].as_str())
                    .map(str::trim)
                    .filter(|p| !p.is_empty())
                    .ok_or("spec.trace needs `path` (relative to the project) or `id`")?;
                if of.starts_with('/') || of.split('/').any(|x| x == "..") {
                    return Err(format!("«{of}» is not a path inside the project"));
                }
                let t = spec::trace(&s, of);
                let ids: std::collections::HashSet<String> = t
                    .direct
                    .iter()
                    .chain(&t.related)
                    .map(|h| h.id.clone())
                    .collect();
                // the Project's issues that name them (in their title, story, criteria or description)
                let issues: Vec<Value> = self
                    .project(&self.board_dir(args)?)
                    .map(|p| {
                        p.issues
                            .iter()
                            .filter_map(|i| {
                                let text = serde_json::to_string(i).unwrap_or_default();
                                let named: Vec<String> =
                                    spec::ids_in(&text).into_iter().filter(|x| ids.contains(x)).collect();
                                (!named.is_empty()).then(|| {
                                    json!({"key": i.key, "title": i.title, "state": i.state, "names": named})
                                })
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                let note = if !s.exists {
                    "no docs/spec in this project: nothing to trace (/spec drafts one)"
                } else if t.direct.is_empty() {
                    "no requirement covers this: a change here is outside the specification — say so, and add the requirement (or its `Código:`) first"
                } else {
                    "check each related requirement's code and criteria too: a change here may break them"
                };
                pretty(&json!({"trace": t, "issues": issues, "note": note}))
            }
        }
    }
}

fn git_log(root: &Path, args: &Value) -> Result<String, String> {
    let n = args["n"].as_u64().unwrap_or(20).clamp(1, 100).to_string();
    let mut c = crate::shellenv::command("git");
    c.arg("-C")
        .arg(root)
        .args(["log", "--date=short", "--format=%h %ad %an %s", "-n", &n]);
    if let Some(p) = args["path"].as_str().filter(|p| !p.trim().is_empty()) {
        if p.starts_with('/') || p.split('/').any(|s| s == "..") {
            return Err(format!("«{p}» is not inside the project"));
        }
        c.args(["--", p]);
    }
    let o = c.output().map_err(|e| format!("git: {e}"))?;
    if !o.status.success() {
        return Err(String::from_utf8_lossy(&o.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&o.stdout).into_owned())
}

fn head(root: &Path) -> Result<String, String> {
    let o = crate::shellenv::command("git")
        .arg("-C")
        .arg(root)
        .args(["rev-parse", "HEAD"])
        .output()
        .map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&o.stdout).trim().to_string())
}

impl Tool for IdeTool {
    fn name(&self) -> &str {
        IDE_TOOL
    }
    fn description(&self) -> &str {
        if self.next {
            DESCRIPTION_26
        } else if self.work {
            DESCRIPTION_21
        } else if self.spec {
            DESCRIPTION_20
        } else if self.ops {
            DESCRIPTION_14
        } else {
            DESCRIPTION_13
        }
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "action": {"type": "string", "enum": self.actions().iter().map(|a| a.0).collect::<Vec<_>>()},
                "args": {"type": "object", "description": "the action's arguments (see the skill), e.g. {\"key\": \"SHOP-12\"}"}
            },
            "required": ["action"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        !self.ops
    }
    fn read_only_for(&self, input: &Value) -> bool {
        if self.work && input["action"].as_str() == Some("work.bind") {
            return false; // the person decides it
        }
        if self.next && input["action"].as_str() == Some("project.start") {
            return false; // the person decides it, and the card moves
        }
        !self.ops
            || ops::read_only_for(
                self,
                input["action"].as_str().unwrap_or_default(),
                input.get("args").unwrap_or(&Value::Null),
            )
    }
    fn mutates_files(&self) -> bool {
        false // records of the project store, never the project's files
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        let action = input["action"].as_str().unwrap_or_default();
        let args = input.get("args").cloned().unwrap_or_else(|| json!({}));
        let work = &ctx.root; // the folder the session works in (a worktree in Multi Co-Dev)
        let r: Result<String, String> = match action {
            "workspace.projects" => pretty(&tutor_agent::workspace::detect(&self.root)),
            "project.board" => self.board(&args),
            "project.issue" => self.issue(&args),
            "project.next" if self.next => self.next_issue(&args),
            // the person said yes (the host bound the conversation to the issue then): move the card, give the prompt
            "project.start" if self.next => self.start_issue(&args),
            "git.refs" => tutor_eval::gitwork::refs(work).and_then(|r| pretty(&r)),
            "git.log" => git_log(work, &args),
            "gh.prs" => {
                let f = match args["filter"].as_str().unwrap_or("open") {
                    "mine" => tutor_eval::gh::PrFilter::Mine,
                    "review" => tutor_eval::gh::PrFilter::Review,
                    _ => tutor_eval::gh::PrFilter::Open,
                };
                tutor_eval::gh::prs(work, f).and_then(|p| pretty(&p))
            }
            "gh.runs" => {
                let sha = match args["sha"].as_str().filter(|s| !s.trim().is_empty()) {
                    Some(s) => Ok(s.trim().to_string()),
                    None => head(work),
                };
                sha.and_then(|s| tutor_eval::gh::runs_for(work, &s))
                    .and_then(|r| pretty(&r))
            }
            "deps.report" => pretty(&tutor_eval::deps::report(work, false)),
            "codebase.map" => pretty(&tutor_eval::onboard::map(work)),
            "arch.conformance" => match tutor_agent::conformance::scan(work) {
                Ok(None) => Ok("no architect's rules here (.dxtutor/architecture.toml)".into()),
                Ok(Some(v)) if v.is_empty() => {
                    Ok("the repository follows the architect's rules: no violations".into())
                }
                Ok(Some(v)) => pretty(&v),
                Err(e) => Err(e),
            },
            "slo.status" => pretty(&tutor_platform::metrics::overview(
                crate::commands::metrics::store(),
                &self.root,
            )),
            "spec.check" | "spec.show" | "spec.trace" if self.spec => {
                self.spec_action(action, &args, work)
            }
            // the person approved it (the host recorded the binding then): say what it allows
            "work.bind" if self.work => self
                .spec_dir(&args, work)
                .and_then(|d| work_binding(&d, &args))
                .map(|b| match b {
                    WorkBinding::Requirement { id, title, .. } => format!(
                        "This conversation implements {id} — {title}. Production code may change for it; keep its \
                         criteria and its `Código:` in step with the change, and run spec.check at the end."
                    ),
                    WorkBinding::Trivial { reason } => format!(
                        "Trivial change approved for this request only ({reason}). A change that grows past that needs \
                         a requirement."
                    ),
                    WorkBinding::Issue { key, .. } => format!("This conversation works on {key}."),
                }),
            other => match self.ops.then(|| self.run_ops(other, &args, ctx)).flatten() {
                Some(r) => r,
                None => Err(format!(
                    "unknown action «{other}». Actions:\n{}",
                    self.actions()
                        .iter()
                        .map(|(a, d)| format!("- {a}: {d}"))
                        .collect::<Vec<_>>()
                        .join("\n")
                )),
            },
        };
        match r {
            Ok(s) => ToolOutput::ok(clip(s)),
            Err(e) => ToolOutput::err(e),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tutor_board::project::{Op, ProjectStore};

    fn ctx(root: &Path) -> ToolCtx {
        ToolCtx {
            root: root.to_path_buf(),
            cancel: Default::default(),
        }
    }

    #[test]
    fn toolset_26_says_what_is_next_starts_it_and_says_when_the_project_is_finished() {
        let d = tempfile::tempdir().unwrap();
        let db = d.path().join("board.sqlite3");
        let root = d.path().join("ping");
        std::fs::create_dir_all(&root).unwrap();
        crate::codev_project::write_brief(&root, "um ping para duas ilhas").unwrap();
        let key = root.display().to_string();
        let tool = |next: bool| IdeTool {
            root: root.clone(),
            board: Default::default(),
            db: Some(db.clone()),
            ops: true,
            spec: true,
            work: true,
            next,
        };
        // only from 26: the action and its description
        assert!(!tool(false)
            .input_schema()
            .to_string()
            .contains("project.next"));
        assert!(tool(true)
            .input_schema()
            .to_string()
            .contains("project.start"));
        assert!(tool(true).description().contains("FINISHED"));
        assert!(
            !tool(true).read_only_for(&json!({"action": "project.start", "args": {"key": "X"}}))
        );
        // no Project: the backlog comes first
        let out = tool(true).run(&json!({"action": "project.next"}), &ctx(&root));
        assert!(out.content.starts_with("NO PROJECT"), "{}", out.content);
        let mut st = ProjectStore::open(&db).unwrap();
        for (title, priority) in [("Ping a host", "medium"), ("Count option", "high")] {
            st.apply(
                &key,
                "ana",
                1,
                Op::CreateIssue {
                    title: title.into(),
                    kind: "story".into(),
                    priority: priority.into(),
                    points: Some(3),
                    epic: String::new(),
                    description: String::new(),
                    acceptance: vec!["Given a host, when I ping it, then I see the time".into()],
                    sprint: None,
                    reason: None,
                },
            )
            .unwrap();
        }
        // the Definition of Ready (RF-B02) but the human's approval: the story, criteria in Given/When/Then, a scope
        for i in st.load(&key, 2).unwrap().issues {
            for o in [
                json!({"op": "update_issue", "key": i.key, "story_as": "admin", "story_want": "ping", "story_so": "know", "scope": ["src/**"]}),
                json!({"op": "set_acceptance", "key": i.key, "items": [{"text": "Dado um host, quando o pingo, então vejo o tempo", "done": false}]}),
            ] {
                st.apply(&key, "ana", 2, serde_json::from_value(o).unwrap())
                    .unwrap();
            }
        }
        let p = st.load(&key, 2).unwrap();
        let high = p
            .issues
            .iter()
            .find(|i| i.title == "Count option")
            .unwrap()
            .key
            .clone();
        // ADR-0024 N5: it was born from a request (it has a brief): nothing starts before the project's start is over
        let out = tool(true).run(&json!({"action": "project.next"}), &ctx(&root));
        assert!(
            out.content.contains("a skeleton that builds") && !out.content.contains("In progress"),
            "{}",
            out.content
        );
        let states = st.load(&key, 2).unwrap().issues;
        assert!(states.iter().all(|i| i.state == "todo" && !i.ready));
        st.kickoff_read(&key, &[], 2).unwrap();
        // project.next runs once the person said yes (the host asks): the next issue (high priority first) starts,
        // the card moves to In progress and the issue's own prompt comes back
        let out = tool(true).run(&json!({"action": "project.next"}), &ctx(&root));
        assert!(!out.is_error, "{}", out.content);
        assert!(
            out.content
                .starts_with(&format!("The person accepted {high}."))
                && out.content.contains("is In progress")
                && out.content.contains("Count option"),
            "{}",
            out.content
        );
        // ADR-0024 N2: the brief in it is the one the prompt carries on any other engine (`project_issue_prompt`)
        let other_engine =
            crate::board::issue_prompt_from(&st, &key, Path::new(&root), &high, None)
                .unwrap()
                .text;
        let brief = |t: &str| {
            let b = t.split("# Brief do projecto").nth(1).map(str::to_string);
            b.and_then(|b| b.split("\n\n# ").next().map(str::to_string))
        };
        let ours = brief(&out.content).expect("the issue's prompt has no brief");
        assert!(ours.contains("> um ping para duas ilhas"), "{ours}");
        assert_eq!(Some(ours), brief(&other_engine));
        let p = st.load(&key, 3).unwrap();
        let started = p.issues.iter().find(|i| i.key == high).unwrap();
        assert_eq!(started.state, "progress");
        assert!(started.ready, "the person's yes approved it Ready");
        // the one the person names starts the same way
        let other = p.issues.iter().find(|i| i.key != high).unwrap().key.clone();
        let out = tool(true).run(
            &json!({"action": "project.start", "args": {"key": other}}),
            &ctx(&root),
        );
        assert!(out.content.contains("is In progress"), "{}", out.content);
        // (every issue Done → «PROJECT FINISHED»: tutor_board::project::next's tests)
    }

    #[test]
    fn the_board_and_an_issue_are_read_and_a_folder_without_a_project_is_not_created() {
        let d = tempfile::tempdir().unwrap();
        let db = d.path().join("board.sqlite3");
        let root = d.path().join("shop");
        std::fs::create_dir_all(root.join("services/orders")).unwrap();
        let key = root.display().to_string();
        let mut st = ProjectStore::open(&db).unwrap();
        st.apply(
            &key,
            "ana",
            1,
            Op::CreateIssue {
                title: "Pay an order".into(),
                kind: "story".into(),
                priority: "high".into(),
                points: Some(3),
                epic: "Checkout".into(),
                description: String::new(),
                acceptance: vec!["Given a cart, when I pay, then it is saved".into()],
                sprint: None,
                reason: None,
            },
        )
        .unwrap();
        let tool = IdeTool {
            root: root.clone(),
            board: Default::default(),
            db: Some(db.clone()),
            ops: false,
            spec: false,
            work: false,
            next: false,
        };
        assert!(tool.read_only());
        // H2: in a project of the workspace, the Project is that one's; `.` names the workspace's
        let in_web = IdeTool {
            root: root.clone(),
            board: std::sync::Arc::new(std::sync::OnceLock::from(root.join("apps/web"))),
            db: Some(db.clone()),
            ops: false,
            spec: false,
            work: false,
            next: false,
        };
        let out = in_web.run(&json!({"action": "project.board"}), &ctx(&root));
        assert!(
            out.is_error && out.content.contains("apps/web has no Project"),
            "{}",
            out.content
        );
        let out = in_web.run(
            &json!({"action": "project.board", "args": {"project": "."}}),
            &ctx(&root),
        );
        assert!(!out.is_error, "{}", out.content);
        let out = tool.run(&json!({"action": "project.board"}), &ctx(&root));
        assert!(!out.is_error, "{}", out.content);
        let v: Value = serde_json::from_str(&out.content).unwrap();
        assert_eq!(v["issues"][0]["title"], "Pay an order");
        assert_eq!(v["method"], "kanban");
        let key0 = v["issues"][0]["key"].as_str().unwrap().to_string();
        let out = tool.run(
            &json!({"action": "project.issue", "args": {"key": key0}}),
            &ctx(&root),
        );
        assert!(
            out.content.contains("Given a cart") && out.content.contains("\"activity\""),
            "{}",
            out.content
        );
        // another project of the workspace with no Project: said, and nothing is created
        let out = tool.run(
            &json!({"action": "project.board", "args": {"project": "services/orders"}}),
            &ctx(&root),
        );
        assert!(
            out.is_error && out.content.contains("has no Project yet"),
            "{}",
            out.content
        );
        let n: i64 = ProjectStore::open(&db)
            .unwrap()
            .conn()
            .query_row("SELECT COUNT(*) FROM projects", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);
        let out = tool.run(
            &json!({"action": "project.board", "args": {"project": "../x"}}),
            &ctx(&root),
        );
        assert!(out.is_error);
    }

    #[test]
    fn toolset_21_binds_a_requirement_with_criteria_or_a_trivial_change_and_always_asks() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("shop");
        let w = |rel: &str, text: &str| {
            let p = root.join(rel);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, text).unwrap();
        };
        w(
            "docs/spec/requirements.md",
            "## RF-1 — Registar produto\nCritérios:\n- Dado um produto, quando o registo, então fica na lista\n\n## RF-2 — Vender\nPrioridade: Must\n",
        );
        let tool = |work: bool| IdeTool {
            root: root.clone(),
            board: Default::default(),
            db: None,
            ops: true,
            spec: true,
            work,
            next: false,
        };
        // 20's tool stays byte for byte
        let t20 = tool(false);
        assert_eq!(t20.description(), DESCRIPTION_20);
        assert!(!t20.input_schema().to_string().contains("work.bind"));
        let t = tool(true);
        assert_eq!(t.description(), DESCRIPTION_21);
        assert!(t.input_schema().to_string().contains("work.bind"));
        let bind = |args: Value| json!({"action": "work.bind", "args": args});
        assert!(
            !t.read_only_for(&bind(json!({"requirement": "RF-1"}))),
            "the person decides"
        );
        assert!(t.read_only_for(&json!({"action": "spec.check"})));
        // the rules, shared with the gate
        let b = work_binding(&root, &json!({"requirement": "rf-1"})).unwrap();
        assert!(
            matches!(&b, WorkBinding::Requirement { id, criteria, .. } if id == "RF-1" && criteria.len() == 1)
        );
        assert!(
            b.question().contains("RF-1 — Registar produto")
                && b.question().contains("Dado um produto")
        );
        let no_criteria = work_binding(&root, &json!({"requirement": "RF-2"})).unwrap_err();
        assert!(no_criteria.contains("no criteria"), "{no_criteria}");
        let missing = work_binding(&root, &json!({"requirement": "RF-9"})).unwrap_err();
        assert!(missing.contains("ask_human"), "{missing}");
        assert!(work_binding(&root, &json!({"requirement": "RN-1"})).is_err());
        assert!(work_binding(&root, &json!({})).is_err());
        assert!(work_binding(&root, &json!({"requirement": "RF-1", "trivial": "x"})).is_err());
        let tr = work_binding(&root, &json!({"trivial": " typo in a message "})).unwrap();
        assert_eq!(
            tr,
            WorkBinding::Trivial {
                reason: "typo in a message".into()
            }
        );
        let out = t.run(&bind(json!({"requirement": "RF-1"})), &ctx(&root));
        assert!(
            !out.is_error && out.content.contains("implements RF-1"),
            "{}",
            out.content
        );
    }

    #[test]
    fn toolset_20_reads_the_specification_and_traces_a_file_to_the_issues_that_name_it() {
        let d = tempfile::tempdir().unwrap();
        let db = d.path().join("board.sqlite3");
        let root = d.path().join("shop");
        let w = |rel: &str, text: &str| {
            let p = root.join(rel);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, text).unwrap();
        };
        w("src/products.rs", "");
        w(
            "docs/spec/requirements.md",
            "## RF-1 — Registar produto\nPrioridade: Must\nRegras: RN-1\nCódigo: src/products.rs\nCritérios:\n- Dado um produto, quando o registo, então fica na lista\n\n## RF-2 — Vender\nPrioridade: Must\nSegue RN-1.\nCódigo: src/sales.rs\nCritérios:\n- funciona\n",
        );
        w("docs/spec/business-rules.md", "## RN-1 — Preço com IVA\n");
        let key = root.display().to_string();
        let mut st = ProjectStore::open(&db).unwrap();
        st.apply(
            &key,
            "ana",
            1,
            Op::CreateIssue {
                title: "Vender com IVA (RF-2)".into(),
                kind: "story".into(),
                priority: "high".into(),
                points: Some(3),
                epic: String::new(),
                description: String::new(),
                acceptance: vec![],
                sprint: None,
                reason: None,
            },
        )
        .unwrap();
        let tool = |spec: bool| IdeTool {
            root: root.clone(),
            board: Default::default(),
            db: Some(db.clone()),
            ops: true,
            spec,
            work: false,
            next: false,
        };
        // 14's tool stays byte for byte: no spec action in its schema
        let t14 = tool(false);
        let enum14 = t14.input_schema()["properties"]["action"]["enum"].to_string();
        assert!(!enum14.contains("spec."));
        assert_eq!(t14.description(), DESCRIPTION_14);
        assert!(
            t14.run(&json!({"action": "spec.check"}), &ctx(&root))
                .is_error
        );
        let t = tool(true);
        assert!(t.input_schema()["properties"]["action"]["enum"]
            .to_string()
            .contains("spec.trace"));
        assert!(t.read_only_for(&json!({"action": "spec.check"})));
        let out = t.run(&json!({"action": "spec.check"}), &ctx(&root));
        assert!(!out.is_error, "{}", out.content);
        let v: Value = serde_json::from_str(&out.content).unwrap();
        assert_eq!(v["requirements"], 2);
        assert!(
            out.content.contains("CRITERION_NOT_GWT") && out.content.contains("CONTEXT_GAP"),
            "{}",
            out.content
        );
        let one = t.run(
            &json!({"action": "spec.show", "args": {"id": "rf-1"}}),
            &ctx(&root),
        );
        assert!(one.content.contains("Registar produto"), "{}", one.content);
        let tr = t.run(
            &json!({"action": "spec.trace", "args": {"path": "src/products.rs"}}),
            &ctx(&root),
        );
        let v: Value = serde_json::from_str(&tr.content).unwrap();
        assert_eq!(v["trace"]["direct"][0]["id"], "RF-1");
        assert!(tr.content.contains("\"shares-rule\""), "{}", tr.content);
        assert_eq!(v["issues"][0]["names"][0], "RF-2", "{}", tr.content);
        let none = t.run(
            &json!({"action": "spec.trace", "args": {"path": "src/other.rs"}}),
            &ctx(&root),
        );
        assert!(
            none.content.contains("outside the specification"),
            "{}",
            none.content
        );
        assert!(
            t.run(
                &json!({"action": "spec.trace", "args": {"path": "../x"}}),
                &ctx(&root)
            )
            .is_error
        );
        // a worktree session reads the spec of the tree it works in
        let wt = d.path().join("wt");
        std::fs::create_dir_all(wt.join("docs/spec")).unwrap();
        std::fs::write(
            wt.join("docs/spec/business-rules.md"),
            "## RN-1 — a\n## RN-2 — b\n",
        )
        .unwrap();
        let out = t.run(&json!({"action": "spec.check"}), &ctx(&wt));
        let v: Value = serde_json::from_str(&out.content).unwrap();
        assert_eq!(
            (v["rules"].as_u64(), v["requirements"].as_u64()),
            (Some(2), Some(0))
        );
    }

    #[test]
    fn git_and_the_workspace_are_read_and_an_unknown_action_lists_the_others() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        let git = |a: &[&str]| {
            std::process::Command::new("git")
                .arg("-C")
                .arg(r)
                .args(a)
                .env("GIT_AUTHOR_NAME", "t")
                .env("GIT_AUTHOR_EMAIL", "t@e")
                .env("GIT_COMMITTER_NAME", "t")
                .env("GIT_COMMITTER_EMAIL", "t@e")
                .output()
                .unwrap()
        };
        git(&["init", "-q", "--initial-branch=main"]);
        std::fs::write(r.join("Cargo.toml"), "[package]\nname = \"x\"\n").unwrap();
        git(&["add", "-A"]);
        git(&["commit", "-q", "-m", "first commit"]);
        let tool = IdeTool {
            root: r.to_path_buf(),
            board: Default::default(),
            db: None,
            ops: false,
            spec: false,
            work: false,
            next: false,
        };
        let log = tool.run(&json!({"action": "git.log", "args": {"n": 5}}), &ctx(r));
        assert!(log.content.contains("first commit"), "{}", log.content);
        let refs = tool.run(&json!({"action": "git.refs"}), &ctx(r));
        assert!(
            !refs.is_error && refs.content.contains("main"),
            "{}",
            refs.content
        );
        let ws = tool.run(&json!({"action": "workspace.projects"}), &ctx(r));
        assert!(
            ws.content.contains("\"language\": \"rust\""),
            "{}",
            ws.content
        );
        let bad = tool.run(&json!({"action": "deploy.now"}), &ctx(r));
        assert!(
            bad.is_error && bad.content.contains("- project.board:"),
            "{}",
            bad.content
        );
        let none = tool.run(&json!({"action": "project.board"}), &ctx(r));
        assert!(none.is_error && none.content.contains("not available"));
    }
}
