//! The project store: Kanban, Scrum, XP or Scrum + XP over one SQLite base
//! (docs/v2/UI-AUDIT.md, item 5).
//!
//! - One project per workspace root, with its method, iteration length, WIP limits and
//!   Definition of Ready / Done. Every method uses the same five canonical states
//!   (`todo → progress → review → accept → done`); the UI names them per method.
//! - Every change is an [`Op`] applied atomically by [`ProjectStore::apply`], which
//!   enforces the flow rules here, not only in the UI: one step at a time, WIP limits, the
//!   Definition of Ready to start and of Done to finish, blocked issues stay put. A rule can
//!   be overridden only with a reason, which is recorded in the issue's activity.
//! - The activity log is the history the reports are computed from ([`reports`]); nothing
//!   is invented — with little history, reports come back empty.
//! - Co-Dev change sets (accepted hunks, docs/v2/RF-CODEV-STREAM.md §9) and commits that
//!   cite an issue key are linked to the issue.
//! - The integration gate's data (Multi Co-Dev, phase 2): the project's mandatory checks and the
//!   functional approval a person records on an issue ([`Op::ApproveFunctional`]).
//! - The files each Co-Dev session claims (Multi Co-Dev, phase 3, [`claims`]) and the issue branch
//!   a session's worktree checks out ([`branches::branch_name`]).
//! - The reviews of an issue branch and the integration gate (Multi Co-Dev, phase 4,
//!   [`integration`]); an integration is recorded by [`ProjectStore::record_integration`], never
//!   by an [`Op`] (the interface cannot claim one).

pub mod autonomy;
pub mod backlog;
pub mod branches;
pub mod breakpoints;
pub mod claims;
pub mod deploys;
pub mod evidence;
pub mod incidents;
pub mod insights;
pub mod integration;
pub mod legacy;
pub mod methods;
pub mod next;
pub mod plan;
pub mod portable;
pub mod pricing;
pub mod process;
pub mod reports;
pub mod reverse;
pub mod risks;
pub mod runbooks;
pub mod said;
pub mod schema;
pub mod spec;
pub mod team;
pub mod testhist;

use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use said::{Broken, Field, Note, Said};

/// The five canonical states, in flow order.
pub const STATES: [&str; 5] = ["todo", "progress", "review", "accept", "done"];
pub const METHODS: [&str; 4] = ["kanban", "scrum", "xp", "scrumxp"];
const KINDS: [&str; 4] = ["story", "bug", "task", "spike"];
const PRIORITIES: [&str; 3] = ["high", "medium", "low"];
const COS: [&str; 4] = ["expedite", "fixed", "standard", "intangible"];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Criterion {
    pub text: String,
    pub done: bool,
}

/// A check every change must pass before it is integrated (Multi Co-Dev, the integration gate):
/// a name and the exact command, run in the project folder on the current commit (phase 4).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    pub name: String,
    pub command: String,
}

/// The most mandatory checks a project may list.
pub const MAX_CHECKS: usize = 12;

/// The functional approval recorded on an issue: the responsible person confirmed that what was
/// built does what the acceptance criteria ask (who and when are the backend's, like every op).
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FunctionalApproval {
    pub by: String,
    pub at: i64,
    pub note: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub kind: String,
    #[serde(rename = "ref")]
    pub reference: String,
    pub title: String,
    pub at: i64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub key: String,
    pub title: String,
    pub kind: String,
    pub priority: String,
    pub points: Option<u32>,
    pub assignee: String,
    pub pair: String,
    pub epic: String,
    /// The Studio component it implements (ADR-0014 P4a, migration 25); empty: none.
    pub component: String,
    pub cos: String,
    pub blocked: Option<String>,
    pub rank: f64,
    pub state: String,
    pub sprint: Option<String>,
    pub ready: bool,
    pub description: String,
    pub branch: Option<String>,
    pub acceptance: Vec<Criterion>,
    /// One flag per item of the project's Definition of Done.
    pub dod_done: Vec<bool>,
    /// One flag per item of the project's own Definition of Ready (Board B), ticked like the DoD.
    pub dor_done: Vec<bool>,
    pub links: Vec<Link>,
    pub change_sets: u32,
    pub created: i64,
    pub updated: i64,
    /// When the issue entered its current state (from the activity log).
    pub since: i64,
    /// The user story (RF-B01): «As {story_as} I want {story_want} so that {story_so}».
    pub story_as: String,
    pub story_want: String,
    pub story_so: String,
    /// Files and folders Co-Dev may change for this issue (RF-G03): `src/**`, `Cargo.toml`.
    pub scope: Vec<String>,
    /// E2b: the requirements of the specification it implements, linked by hand (`RF-3`; migration 23). The ids its
    /// text names count too: [`issue_requirements`].
    pub requirements: Vec<String>,
    /// Issues that must be Done first.
    pub deps: Vec<String>,
    /// Who approved the Definition of Ready (`ready`).
    pub ready_by: Option<String>,
    /// Test runs that failed after Co-Dev worked on it (RF-B07; 2 = it stops and asks).
    pub attempts: u32,
    /// The table Co-Dev answered at the end (`finish_issue`, RF-B06): criterion → met → proof.
    pub criteria_report: Option<serde_json::Value>,
    /// The prompt template version the last run used (RF-B04).
    pub template_version: Option<String>,
    /// What the issue still lacks to be Ready (RF-B02); empty: Co-Dev may work on it.
    pub missing: Vec<String>,
    /// The issue's Co-Dev budget in dollars (RF-T03); `None`: no limit.
    pub budget_usd: Option<f64>,
    /// What Co-Dev spent on it (real cost of the turns in the audit log, RF-T04).
    pub spent_usd: f64,
    /// The functional approval (the integration gate's third condition); `None`: not recorded.
    pub functional: Option<FunctionalApproval>,
}

/// E2b: the ids a requirement list may hold — each entry one id of the specification that is not a decision
/// (`RF-3`, `RNF-1`, `RN-2`, `RT-4`; lower case is fine), without repeats, in order.
fn requirement_ids(v: &[String]) -> Result<Vec<String>, ProjectError> {
    let mut out: Vec<String> = vec![];
    for raw in v {
        let t = raw.trim().to_uppercase();
        if t.is_empty() {
            continue;
        }
        let ids = spec::ids_in(&t);
        if ids.len() != 1 || ids[0] != t || t.starts_with("ADR-") {
            return Err(err(
                "invalid",
                format!(
                    "«{}» não é um requisito da especificação (RF-n, RNF-n, RN-n ou RT-n)",
                    raw.trim()
                ),
            ));
        }
        if !out.contains(&t) {
            out.push(t);
        }
    }
    Ok(out)
}

/// E2b: the requirements an issue implements — the ones linked by hand, then the ones its text names (title,
/// story, description, criteria), without repeats; never a decision.
pub fn issue_requirements(i: &Issue) -> Vec<String> {
    let mut text = format!(
        "{}\n{} {} {}\n{}",
        i.title, i.story_as, i.story_want, i.story_so, i.description
    );
    for c in &i.acceptance {
        text.push('\n');
        text.push_str(&c.text);
    }
    let mut out = i.requirements.clone();
    for id in spec::ids_in(&text) {
        if !id.starts_with("ADR-") && !out.contains(&id) {
            out.push(id);
        }
    }
    out
}

/// Does a criterion read as Given/When/Then (or Dado/Quando/Então)?
pub fn is_gwt(text: &str) -> bool {
    let t = text.to_lowercase();
    let has = |a: &[&str]| a.iter().any(|w| t.contains(w));
    has(&["given", "dado"]) && has(&["when", "quando"]) && has(&["then", "então", "entao"])
}

/// The prefix of a missing item of the project's own DoR (`DoR: "text"`).
pub const DOR_ITEM: &str = "DoR: ";

/// The items of the project's own Definition of Ready not yet ticked on the issue (`dor_done`,
/// one flag per item, like the DoD).
pub fn dor_open(dor: &[String], done: &[bool]) -> Vec<String> {
    dor.iter()
        .enumerate()
        .filter(|(k, _)| !done.get(*k).copied().unwrap_or(false))
        .map(|(_, t)| format!("{DOR_ITEM}\"{t}\""))
        .collect()
}

/// What an issue still lacks to be Ready (RF-B02, docs/v2/RF-DELONIX-PLANO.md F4.2): criteria
/// in Given/When/Then, the user story (for stories), a file scope, its dependencies Done, no
/// open question, the project's own DoR items ticked (`dor`) — and, last, a human's approval
/// (`ready`). `states`: every issue's state.
pub fn readiness(i: &Issue, states: &HashMap<String, String>, dor: &[String]) -> Vec<String> {
    let mut m = vec![];
    if i.acceptance.is_empty() {
        m.push("critérios de aceitação".to_string());
    } else if let Some(c) = i.acceptance.iter().find(|c| !is_gwt(&c.text)) {
        m.push(format!("critério em Dado/Quando/Então: «{}»", c.text));
    }
    if i.kind == "story"
        && (i.story_as.trim().is_empty()
            || i.story_want.trim().is_empty()
            || i.story_so.trim().is_empty())
    {
        m.push("Como / Quero / Para".to_string());
    }
    if i.scope.iter().all(|s| s.trim().is_empty()) {
        m.push("âmbito de ficheiros".to_string());
    }
    for d in &i.deps {
        match states.get(d).map(String::as_str) {
            Some("done") => {}
            Some(_) => m.push(format!("dependência {d} em Done")),
            None => m.push(format!("dependência {d} não existe")),
        }
    }
    if let Some(b) = &i.blocked {
        m.push(format!("bloqueio em aberto: {b}"));
    }
    m.extend(dor_open(dor, &i.dor_done));
    if !i.ready {
        m.push("aprovação humana (Ready)".to_string());
    }
    m
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Sprint {
    pub id: String,
    pub name: String,
    pub goal: String,
    pub start: i64,
    pub end: i64,
    /// `planned | active | closed`.
    pub state: String,
    pub capacity: Option<u32>,
    /// The sprint's Co-Dev budget in dollars (RF-T03); `None`: no limit.
    pub budget_usd: Option<f64>,
    /// What Co-Dev spent on the sprint's issues (real cost of the turns, audit log).
    pub spent_usd: f64,
    /// How many Co-Devs work the sprint at the same time (Multi Co-Dev); `None`: not set.
    pub codevs: Option<u32>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Release {
    pub version: String,
    pub date: i64,
    pub goal: String,
    pub epic: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RetroNote {
    pub id: i64,
    pub sprint: Option<String>,
    /// `good | improve | action`.
    pub kind: String,
    pub text: String,
    pub at: i64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InboxItem {
    pub id: i64,
    pub title: String,
    pub kind: String,
    pub points: Option<u32>,
    pub source: String,
    pub detail: String,
    pub created: i64,
}

/// Everything the Project views draw, for one workspace.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub root: String,
    pub key_prefix: String,
    pub method: String,
    pub iter_days: u32,
    pub wip: BTreeMap<String, u32>,
    pub dor: Vec<String>,
    pub dod: Vec<String>,
    /// The mandatory checks (the integration gate); empty: not set — the detected test command.
    pub checks: Vec<Check>,
    /// E4: the guided gate — Co-Dev changes production code only for an issue or a requirement (on by default).
    pub guided: bool,
    pub issues: Vec<Issue>,
    pub sprints: Vec<Sprint>,
    pub releases: Vec<Release>,
    pub retro: Vec<RetroNote>,
    pub inbox: Vec<InboxItem>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Activity {
    pub at: i64,
    pub actor: String,
    pub kind: String,
    pub from: Option<String>,
    pub to: Option<String>,
    /// In the interface's language when the row says it by code; as it was written otherwise.
    pub note: String,
    /// What the row says by code, for the code that decides (the page only shows the note).
    #[serde(skip)]
    pub said: Vec<Said>,
}

impl Activity {
    /// Why the tests failed (`None`: this is not a failed test run).
    pub fn failed_tests(&self) -> Option<String> {
        (self.kind == "tests")
            .then(|| said::failed_tests(&self.said, &self.note))
            .flatten()
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChangeSetRow {
    pub session: String,
    pub call: String,
    pub hunk: String,
    pub path: String,
    pub start: u32,
    pub end: u32,
    pub added: u32,
    pub removed: u32,
    pub decided_by: String,
    pub decided_at: i64,
}

/// The issue panel's extra data: its history and the Co-Dev changes linked to it.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IssueDetail {
    pub activity: Vec<Activity>,
    pub change_sets: Vec<ChangeSetRow>,
    /// Reports of the Co-Dev turns that worked on the issue (HARNESS-07).
    pub reports: Vec<Artifact>,
    /// What Co-Dev used on the issue, summed from the turns in the audit log (RF-B08/T04).
    pub usage: IssueUsage,
}

/// The sum of the Co-Dev turns of one issue (the `turn` rows of the audit log).
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IssueUsage {
    pub turns: u32,
    pub sessions: u32,
    /// The real model ids the provider reported, in the order they were first used.
    pub models: Vec<String>,
    pub tokens_in: i64,
    pub tokens_out: i64,
    /// The real cost of the priced turns, in dollars.
    pub cost_usd: f64,
    /// Turns with no price (a model not in the table): their cost is not in `cost_usd`.
    pub unpriced: u32,
}

/// The Co-Dev change sets of one issue (`issue_key: None`: of turns that came from the chat
/// or the editor), for the Source Control pane (RF-E08). Newest first.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChangeSetGroup {
    pub issue_key: Option<String>,
    /// In the sets of a whole workspace ([`ProjectStore::change_sets_of`]): the project its issue is in, relative
    /// to the workspace (the same key in another project is another issue). `None`: the workspace's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    /// The issue's title (empty without an issue, or when the issue was deleted).
    pub title: String,
    pub rows: Vec<ChangeSetRow>,
}

/// The report of a Co-Dev turn.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Artifact {
    pub id: i64,
    pub session: String,
    pub at: i64,
    pub title: String,
    pub markdown: String,
}

/// A change set to record (one accepted hunk), from the Co-Dev host.
/// One row of the Co-Dev audit log (RF-T01). `event`: `call` (a decision on a tool call),
/// `mode` (the human changed the mode) or `turn` (a turn ended: model and tokens).
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AuditEntry {
    #[serde(default)]
    pub id: i64,
    pub at: i64,
    pub session: String,
    pub event: String,
    /// `chat`, `editor`, `issue`, or `none` (an action with no human request: blocked).
    pub origin: String,
    pub issue_key: Option<String>,
    /// Who made the request.
    pub actor: String,
    /// `manual`, `assist` or `auto`.
    pub mode: String,
    pub tool: Option<String>,
    pub call: Option<String>,
    pub path: Option<String>,
    /// `40-52`, or the hunks' ranges.
    pub lines: Option<String>,
    pub command: Option<String>,
    /// What the policy said: `allow`, `ask` or `deny`.
    pub verdict: Option<String>,
    /// What happened: `allowed`, `denied` or `blocked`.
    pub outcome: Option<String>,
    /// `policy` (the mode or a rule decided), `human:<name>`, `validation`, `cancel`.
    pub decided_by: Option<String>,
    pub decided_at: Option<i64>,
    pub reason: Option<String>,
    pub model: Option<String>,
    pub tokens_in: Option<i64>,
    pub tokens_out: Option<i64>,
    /// Who was driving in a PairCode session (RF-P04; empty outside one).
    pub driver: Option<String>,
    /// The turn's cost in dollars from the provider's real tokens (RF-T04; `None`: model not
    /// priced, or not a turn).
    #[serde(default)]
    pub cost_usd: Option<f64>,
    /// In a log that joins several Projects ([`ProjectStore::audit_of`]): the folder of the row's Project,
    /// relative to the exported one (the same key in another Project is another issue). `None`: the
    /// exported folder's own. Never stored.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
}

/// One test run on a commit (r23 F3, UI-SCM-09).
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TestResult {
    pub sha: String,
    /// the working tree had uncommitted changes when it ran
    pub dirty: bool,
    pub at: i64,
    pub runner: String,
    pub command: String,
    pub passed: i64,
    pub failed: i64,
    pub ignored: i64,
    pub ok: bool,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NewChangeSet {
    pub session: String,
    pub call: String,
    pub hunk: String,
    pub path: String,
    pub start: u32,
    pub end: u32,
    pub added: u32,
    pub removed: u32,
    /// `human` (Manual/Assist) or `validation` (Auto, after the checks passed).
    pub decided_by: String,
    pub issue_key: Option<String>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub hash: String,
    pub subject: String,
    pub at: i64,
    /// The branch the commit was made on (Q3 phase 2): its name may cite the key (`feature/DXT-12-…`), or
    /// be the branch recorded on an issue. Without it, only the subject links.
    #[serde(default)]
    pub branch: Option<String>,
}

/// `None` → leave as is; `Some(None)` → clear; `Some(Some(v))` → set.
fn double<'de, D, T>(d: D) -> Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(d).map(Some)
}

/// One change to a project. Applied atomically, with the rules checked in Rust.
#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "op", rename_all = "snake_case")]
// one `Op` is deserialized per command and applied at once: its size does not matter
#[allow(clippy::large_enum_variant)]
pub enum Op {
    Settings {
        #[serde(default)]
        method: Option<String>,
        #[serde(default)]
        iter_days: Option<u32>,
        #[serde(default)]
        wip: Option<BTreeMap<String, u32>>,
        #[serde(default)]
        dor: Option<Vec<String>>,
        #[serde(default)]
        dod: Option<Vec<String>>,
        #[serde(default)]
        key_prefix: Option<String>,
        /// The language of the method's DoR/DoD suggestions (`pt`, else English).
        #[serde(default)]
        lang: Option<String>,
        /// The mandatory checks (empty: back to the detected test command).
        #[serde(default)]
        checks: Option<Vec<Check>>,
        /// E4: the guided gate on or off.
        #[serde(default)]
        guided: Option<bool>,
    },
    CreateIssue {
        title: String,
        #[serde(default = "story")]
        kind: String,
        #[serde(default = "medium")]
        priority: String,
        #[serde(default)]
        points: Option<u32>,
        #[serde(default)]
        epic: String,
        #[serde(default)]
        description: String,
        #[serde(default)]
        acceptance: Vec<String>,
        #[serde(default)]
        sprint: Option<String>,
        /// Overrides the sprint capacity (Scrum/XP); recorded.
        #[serde(default)]
        reason: Option<String>,
    },
    UpdateIssue {
        key: String,
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        kind: Option<String>,
        #[serde(default)]
        priority: Option<String>,
        #[serde(default, deserialize_with = "double")]
        points: Option<Option<u32>>,
        #[serde(default)]
        assignee: Option<String>,
        #[serde(default)]
        pair: Option<String>,
        #[serde(default)]
        epic: Option<String>,
        /// The Studio component it implements; empty: none.
        #[serde(default)]
        component: Option<String>,
        #[serde(default)]
        cos: Option<String>,
        #[serde(default, deserialize_with = "double")]
        blocked: Option<Option<String>>,
        #[serde(default)]
        ready: Option<bool>,
        #[serde(default)]
        description: Option<String>,
        #[serde(default, deserialize_with = "double")]
        branch: Option<Option<String>>,
        #[serde(default)]
        dod_done: Option<Vec<bool>>,
        /// One flag per item of the project's own DoR.
        #[serde(default)]
        dor_done: Option<Vec<bool>>,
        #[serde(default)]
        story_as: Option<String>,
        #[serde(default)]
        story_want: Option<String>,
        #[serde(default)]
        story_so: Option<String>,
        #[serde(default)]
        scope: Option<Vec<String>>,
        /// E2b: the specification's requirements it implements (`RF-3`, `RNF-1`), replacing the list.
        #[serde(default)]
        requirements: Option<Vec<String>>,
        #[serde(default)]
        deps: Option<Vec<String>>,
        /// RF-T03: the issue's budget in dollars (`null` removes it).
        #[serde(default, deserialize_with = "double")]
        budget_usd: Option<Option<f64>>,
        /// Overrides the sprint capacity when the estimate changes (Scrum/XP); recorded.
        #[serde(default)]
        reason: Option<String>,
    },
    /// RF-T03: the sprint's Co-Dev budget in dollars (`null` removes it).
    SetSprintBudget {
        id: String,
        #[serde(default)]
        budget_usd: Option<f64>,
    },
    /// Multi Co-Dev: how many Co-Devs work the sprint at the same time (1…8; `null` unsets it).
    SetSprintCodevs {
        id: String,
        #[serde(default)]
        codevs: Option<u32>,
    },
    /// Co-Dev answered every acceptance criterion (`finish_issue`, RF-B06) — and, from toolset 10,
    /// every DoD item: the table and the template version are kept on the issue, which goes to
    /// Review by the normal move (WIP, one step, the test-first proof); when a rule refuses it, it
    /// stays where it is and the activity says why. Done stays human.
    CodevFinished {
        key: String,
        report: serde_json::Value,
        #[serde(default)]
        template_version: Option<String>,
    },
    /// The project's tests after Co-Dev worked on the issue (RF-B07): a failure sends it back
    /// to In progress with the error; the second failure blocks it until a human helps.
    TestsRun {
        key: String,
        passed: bool,
        #[serde(default)]
        summary: String,
    },
    SetAcceptance {
        key: String,
        items: Vec<Criterion>,
    },
    Move {
        key: String,
        to: String,
        /// Overrides a rule (WIP, DoR, DoD, skipping states, blocked); recorded.
        #[serde(default)]
        reason: Option<String>,
    },
    /// Puts `key` just before `before` in the order (at the end when `None`).
    Rank {
        key: String,
        #[serde(default)]
        before: Option<String>,
    },
    DeleteIssue {
        key: String,
    },
    Comment {
        key: String,
        text: String,
    },
    CreateSprint {
        name: String,
        #[serde(default)]
        goal: String,
        start: i64,
        end: i64,
        #[serde(default)]
        capacity: Option<u32>,
    },
    StartSprint {
        id: String,
    },
    /// Closes the sprint; unfinished issues go to `carry_to` (another sprint) or back to
    /// the backlog.
    CloseSprint {
        id: String,
        #[serde(default)]
        carry_to: Option<String>,
    },
    PlanIssue {
        key: String,
        #[serde(default)]
        sprint: Option<String>,
        /// Overrides the sprint capacity (Scrum/XP); recorded.
        #[serde(default)]
        reason: Option<String>,
    },
    CreateRelease {
        version: String,
        date: i64,
        #[serde(default)]
        goal: String,
        #[serde(default)]
        epic: String,
    },
    DeleteRelease {
        version: String,
    },
    RetroAdd {
        kind: String,
        text: String,
        #[serde(default)]
        sprint: Option<String>,
    },
    RetroDelete {
        id: i64,
    },
    /// A proposal (from the Architecture Studio, the Learning Track, a retro action…) waits
    /// in the inbox until a human accepts or dismisses it.
    Propose {
        title: String,
        #[serde(default = "story")]
        kind: String,
        #[serde(default)]
        points: Option<u32>,
        source: String,
        #[serde(default)]
        detail: String,
    },
    AcceptProposal {
        id: i64,
    },
    DismissProposal {
        id: i64,
    },
    /// Commits whose subject cites issue keys (read from `git log`) are linked to them, and a commit
    /// made on a branch to the issue its name cites or that has it recorded (Q3 phase 2).
    LinkCommits {
        commits: Vec<Commit>,
    },
    /// The responsible person records that the issue does what its acceptance criteria ask (the
    /// integration gate's third condition). Only with criteria; who and when are the actor's and
    /// the store's clock; audited. Who may do it is checked by the command (`roles`).
    ApproveFunctional {
        key: String,
        #[serde(default)]
        note: Option<String>,
    },
    /// Withdraws the functional approval, with a reason (audited).
    RevokeFunctional {
        key: String,
        reason: String,
    },
}

fn story() -> String {
    "story".into()
}
fn medium() -> String {
    "medium".into()
}

/// A refused change: `code` says which rule, so the UI can offer an override with reason.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectError {
    /// `not_found | invalid | step | wip | dor | dod | blocked | capacity | tdd | role | db`.
    pub code: String,
    pub message: String,
    /// The rule may be overridden with a reason (`reason` of `move`, `plan_issue`, `update_issue`,
    /// `create_issue`).
    pub overridable: bool,
}

impl std::fmt::Display for ProjectError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for ProjectError {}

fn err(code: &str, message: impl Into<String>) -> ProjectError {
    ProjectError {
        code: code.into(),
        message: message.into(),
        overridable: false,
    }
}
fn rule(code: &str, message: impl Into<String>) -> ProjectError {
    ProjectError {
        code: code.into(),
        message: message.into(),
        overridable: true,
    }
}
impl From<rusqlite::Error> for ProjectError {
    fn from(e: rusqlite::Error) -> Self {
        err("db", e.to_string())
    }
}

/// Default key prefix from the folder name: its first letters, upper case (`dxtutor` → `DXT`).
pub fn default_prefix(root: &str) -> String {
    let name = Path::new(root.trim_end_matches(['/', '\\']))
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let p: String = name
        .chars()
        .filter(|c| c.is_ascii_alphabetic())
        .take(3)
        .collect::<String>()
        .to_uppercase();
    if p.len() < 2 {
        "DX".into()
    } else {
        p
    }
}

const DAY_MS: i64 = 86_400_000;

/// What the integration gate reads from the project about one issue ([`ProjectStore::gate_facts`]).
#[derive(Debug, Clone, PartialEq)]
pub struct GateData {
    pub checks: Vec<Check>,
    pub criteria: Vec<String>,
    pub functional: Option<FunctionalApproval>,
    pub functional_criteria: Option<Vec<String>>,
    /// the branch recorded on the issue
    pub branch: Option<String>,
    pub title: String,
    /// the project's Definition of Done
    pub dod: Vec<String>,
    /// E4b: the issue's description (the requirements it implements are named there or in the title)
    pub description: String,
    /// E4b: the project's guided gate is on (the review then asks that the specification followed the change)
    pub guided: bool,
    /// E2b: the requirements linked to the issue by hand (the ones its text names are not here)
    pub requirements: Vec<String>,
}

pub struct ProjectStore {
    conn: Connection,
}

/// The files already migrated by this process.
static MIGRATED: std::sync::OnceLock<
    std::sync::Mutex<std::collections::HashSet<std::path::PathBuf>>,
> = std::sync::OnceLock::new();

/// How the IDE's SQLite files are opened (measured: in the default rollback journal every commit made two
/// `fsync`s, on the UI thread when the command was synchronous — under disk load the window stopped responding):
/// WAL with `synchronous=NORMAL` (a commit writes the log without `fsync`; durable at the checkpoint — a crash
/// can lose the last commits, never corrupt the base), and a 5 s `busy_timeout` (two writers wait their turn
/// instead of failing with `SQLITE_BUSY`). `journal_mode=WAL` is kept in the file.
///
/// The connection comes out still waiting [`OPEN_WAIT`]: once the schema is there, the opener calls [`opened`].
pub fn tune(conn: &Connection) -> Result<(), String> {
    conn.busy_timeout(OPEN_WAIT).map_err(|e| e.to_string())?;
    let mode = switch_to_wal(conn).map_err(|e| e.to_string())?;
    if !mode.eq_ignore_ascii_case("wal") && !mode.eq_ignore_ascii_case("memory") {
        return Err(format!(
            "SQLite would not switch to WAL (journal_mode={mode})"
        ));
    }
    conn.pragma_update(None, "synchronous", "NORMAL")
        .map_err(|e| e.to_string())
}

/// How long a connection waits for another one's write.
const BUSY_WAIT: std::time::Duration = std::time::Duration::from_secs(5);

/// How long a connection waits while it OPENS the base. SQLite syncs to disk with the whole file held in two places
/// (measured with a slow `fsync`, ADR-0012 B8): the switch of a new file to WAL (4 `fsync`s) and the close of the
/// last connection (2). On a saturated disk each takes seconds, more than a write should ever wait; both only stop
/// who is opening, never a connection already open.
const OPEN_WAIT: std::time::Duration = std::time::Duration::from_secs(60);

/// The base is open and has its schema: from here on a write waits its turn for [`BUSY_WAIT`].
pub(crate) fn opened(conn: &Connection) -> rusqlite::Result<()> {
    conn.busy_timeout(BUSY_WAIT)
}

/// The switch of a NEW file to WAL is the one step SQLite refuses at once, without the `busy_timeout`, while
/// another connection is on the file (the app's start: several commands open the base together). It is tried
/// again for as long as an open waits; once the file is in WAL it needs no lock.
fn switch_to_wal(conn: &Connection) -> rusqlite::Result<String> {
    let until = std::time::Instant::now() + OPEN_WAIT;
    loop {
        match conn.query_row("PRAGMA journal_mode=WAL", [], |r| r.get(0)) {
            Err(e)
                if e.sqlite_error_code() == Some(rusqlite::ErrorCode::DatabaseBusy)
                    && std::time::Instant::now() < until =>
            {
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
            r => return r,
        }
    }
}

impl ProjectStore {
    /// Opens the base in a file: tuned for an editor (see [`tune`]) and migrated once per process and path
    /// (every command opens its own short connection; checking the schema each time was I/O on every call).
    pub fn open(path: &Path) -> Result<Self, String> {
        let mut conn = Connection::open(path).map_err(|e| e.to_string())?;
        tune(&conn)?;
        conn.pragma_update(None, "foreign_keys", "ON")
            .map_err(|e| e.to_string())?;
        let key = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        let done = MIGRATED.get_or_init(Default::default);
        if !done.lock().map(|d| d.contains(&key)).unwrap_or(false) {
            schema::migrate(&mut conn)?;
            if let Ok(mut d) = done.lock() {
                d.insert(key);
            }
        } else {
            // migrated by this process already: only refuse a base another (newer) app migrated since
            schema::refuse_newer(&conn)?;
        }
        opened(&conn).map_err(|e| e.to_string())?;
        Ok(Self { conn })
    }

    pub fn in_memory() -> Result<Self, String> {
        Self::from_conn(Connection::open_in_memory().map_err(|e| e.to_string())?)
    }

    fn from_conn(mut conn: Connection) -> Result<Self, String> {
        conn.pragma_update(None, "foreign_keys", "ON")
            .map_err(|e| e.to_string())?;
        schema::migrate(&mut conn)?;
        Ok(Self { conn })
    }

    /// The raw connection (tests and the legacy import).
    pub fn conn(&self) -> &Connection {
        &self.conn
    }

    /// Creates the project of `root` on first use: empty, with the method's defaults.
    fn ensure(conn: &Connection, root: &str, now: i64) -> Result<(), ProjectError> {
        conn.execute(
            "INSERT OR IGNORE INTO projects (root, key_prefix, seq, method, iter_days, wip, dor, dod, created, updated, history_since)
             VALUES (?1, ?2, 0, 'kanban', 14, ?3, '[]', '[]', ?4, ?4, ?4)",
            params![root, default_prefix(root), r#"{"progress":3,"review":2,"accept":2}"#, now],
        )?;
        Ok(())
    }

    /// What choosing `method` would change in the settings of `root`, and what stays because the
    /// user set it (Board B). Nothing is written: the Settings op applies the same change.
    pub fn method_preview(
        &self,
        root: &str,
        method: &str,
        lang: &str,
        now: i64,
    ) -> Result<methods::MethodChange, ProjectError> {
        one_of(method, &METHODS, "método")?;
        Self::ensure(&self.conn, root, now)?;
        Ok(methods::change(
            &current_settings(&self.conn, root)?,
            method,
            lang,
        ))
    }

    /// The whole project of `root` (created empty on first use).
    pub fn load(&self, root: &str, now: i64) -> Result<Project, ProjectError> {
        Self::ensure(&self.conn, root, now)?;
        read_project(&self.conn, root)
    }

    /// Applies one change atomically and returns the project after it.
    pub fn apply(
        &mut self,
        root: &str,
        actor: &str,
        now: i64,
        op: Op,
    ) -> Result<Project, ProjectError> {
        let tx = self.conn.transaction()?;
        Self::ensure(&tx, root, now)?;
        apply_op(&tx, root, actor, now, op)?;
        tx.execute(
            "UPDATE projects SET updated = ?2 WHERE root = ?1",
            params![root, now],
        )?;
        tx.commit()?;
        read_project(&self.conn, root)
    }

    /// Multi Co-Dev (phase 3): claims `path` for a Co-Dev session, in one immediate transaction (two
    /// sessions asking at once never both get it). See [`claims::claim`].
    pub fn claim(
        &mut self,
        root: &str,
        path: &str,
        who: &claims::Claimant,
        now: i64,
        abandoned: &dyn Fn(&claims::Claim) -> bool,
    ) -> Result<claims::Outcome, ProjectError> {
        let tx = self
            .conn
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let o = claims::claim(&tx, root, path, who, now, abandoned)?;
        tx.commit()?;
        Ok(o)
    }

    /// Gives back one path a session claimed (its write did not happen).
    pub fn release_claim(
        &mut self,
        root: &str,
        session: &str,
        path: &str,
    ) -> Result<bool, ProjectError> {
        claims::release(&self.conn, root, session, path)
    }

    /// Gives back every path of a session (it closed).
    pub fn release_session_claims(
        &mut self,
        root: &str,
        session: &str,
    ) -> Result<usize, ProjectError> {
        claims::release_session(&self.conn, root, session)
    }

    /// Drops the claims whose holder is gone.
    pub fn release_abandoned_claims(
        &mut self,
        root: &str,
        abandoned: &dyn Fn(&claims::Claim) -> bool,
    ) -> Result<usize, ProjectError> {
        let tx = self
            .conn
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let n = claims::release_abandoned(&tx, root, abandoned)?;
        tx.commit()?;
        Ok(n)
    }

    /// Every file claim of the project, by path.
    pub fn claims(&self, root: &str) -> Result<Vec<claims::Claim>, ProjectError> {
        claims::list(&self.conn, root)
    }

    /// Multi Co-Dev (phase 4): records a new review of an issue branch; returns its id.
    pub fn review_insert(
        &mut self,
        root: &str,
        r: &integration::Review,
    ) -> Result<i64, ProjectError> {
        integration::insert(&self.conn, root, r)
    }

    /// Writes back what a review learned (checks, findings, verdict, state).
    pub fn review_update(
        &mut self,
        root: &str,
        r: &integration::Review,
        now: i64,
    ) -> Result<(), ProjectError> {
        integration::update(&self.conn, root, r, now)
    }

    /// The newest review of issue `key`.
    pub fn review_latest(
        &self,
        root: &str,
        key: &str,
    ) -> Result<Option<integration::Review>, ProjectError> {
        integration::latest(&self.conn, root, key)
    }

    /// One review by id.
    pub fn review(&self, root: &str, id: i64) -> Result<Option<integration::Review>, ProjectError> {
        integration::get(&self.conn, root, id)
    }

    /// What the gate reads from the project about issue `key`, in one read: the mandatory checks,
    /// the acceptance criteria, the functional approval and the criteria it was given for, the
    /// issue's branch, title and the project's DoD.
    pub fn gate_facts(&self, root: &str, key: &str) -> Result<GateData, ProjectError> {
        let (title, branch, description, requirements): (String, Option<String>, String, String) = self
            .conn
            .query_row(
                "SELECT title, branch, description, requirements FROM issues WHERE root = ?1 AND key = ?2",
                params![root, key],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()?
            .ok_or_else(|| err("not_found", format!("a issue {key} não existe")))?;
        let (.., dod) = settings(&self.conn, root)?;
        Ok(GateData {
            checks: self.checks(root)?,
            criteria: criteria_texts(&self.conn, root, key)?,
            functional: functional_of(&self.conn, root, key)?,
            functional_criteria: functional_criteria(&self.conn, root, key)?,
            branch: branch
                .map(|b| b.trim().to_string())
                .filter(|b| !b.is_empty()),
            title,
            dod,
            description,
            guided: guided_of(&self.conn, root)?,
            requirements: serde_json::from_str(&requirements).unwrap_or_default(),
        })
    }

    /// Multi Co-Dev (phase 4): issue `key` was integrated — review `review` landed as `commit` on
    /// `target`. In one transaction: the review is marked, the commit is linked to the issue, the
    /// activity says it, and the issue walks towards Done one step at a time by the normal move rules
    /// (WIP, test-first, the DoD — never overridden); where a rule refuses, it stays and a `held`
    /// entry says why. Returns where the issue ended. Called by the backend after the merge, never
    /// from an [`Op`].
    pub fn record_integration(
        &mut self,
        root: &str,
        actor: &str,
        now: i64,
        key: &str,
        review: i64,
        commit: &str,
        target: &str,
    ) -> Result<String, ProjectError> {
        let tx = self.conn.transaction()?;
        let n = tx.execute(
            "UPDATE integration_reviews SET state = 'integrated', updated = ?4 WHERE root = ?1 AND id = ?2 AND key = ?3 AND state = 'reviewed'",
            params![root, review, key, now],
        )?;
        if n == 0 {
            return Err(err(
                "invalid",
                format!("a revisão {review} de {key} não está revista"),
            ));
        }
        tx.execute(
            "INSERT OR IGNORE INTO issue_links (root, key, kind, ref, title, at) VALUES (?1, ?2, 'commit', ?3, ?4, ?5)",
            params![root, key, commit, format!("merge → {target}"), now],
        )?;
        log(
            &tx,
            root,
            key,
            now,
            actor,
            "integrated",
            None,
            None,
            Said::Integrated {
                target: target.into(),
                commit: commit.into(),
            },
        )?;
        let mut state = issue_row(&tx, root, key)?.state;
        while let Some(next) = STATES
            .iter()
            .position(|s| *s == state)
            .and_then(|i| STATES.get(i + 1))
        {
            let m = move_check(&tx, root, key, next)?;
            if !m.broken.is_empty() {
                log(
                    &tx,
                    root,
                    key,
                    now,
                    actor,
                    "held",
                    None,
                    None,
                    Said::StaysIn {
                        state: state.clone(),
                        why: m.broken.into_iter().map(|b| b.said).collect(),
                    },
                )?;
                break;
            }
            let mut note = vec![Said::IntegratedIn {
                target: target.into(),
            }];
            note.extend(m.notes);
            do_move(&tx, root, actor, now, key, &state, next, "moved", note)?;
            state = next.to_string();
        }
        tx.execute(
            "UPDATE projects SET updated = ?2 WHERE root = ?1",
            params![root, now],
        )?;
        tx.commit()?;
        Ok(state)
    }

    /// E4: whether the guided gate is on for `root` — on when the project has no row yet (the default).
    pub fn guided(&self, root: &str) -> Result<bool, ProjectError> {
        guided_of(&self.conn, root)
    }

    /// The project's mandatory checks (the integration gate, Multi Co-Dev phases 2 and 4); empty
    /// when none was set — then the detected test command is the one.
    pub fn checks(&self, root: &str) -> Result<Vec<Check>, ProjectError> {
        let v: Option<String> = self
            .conn
            .query_row(
                "SELECT checks FROM projects WHERE root = ?1",
                params![root],
                |r| r.get(0),
            )
            .optional()?
            .flatten();
        Ok(v.and_then(|c| serde_json::from_str(&c).ok())
            .unwrap_or_default())
    }

    pub fn detail(&self, root: &str, key: &str) -> Result<IssueDetail, ProjectError> {
        let mut st = self.conn.prepare(
            "SELECT at, actor, kind, from_state, to_state, note, said FROM activity WHERE root = ?1 AND key = ?2 ORDER BY at DESC, id DESC LIMIT 200",
        )?;
        let activity = st
            .query_map(params![root, key], |r| {
                let said = said::read(r.get::<_, Option<String>>(6)?.as_deref());
                Ok(Activity {
                    at: r.get(0)?,
                    actor: r.get(1)?,
                    kind: r.get(2)?,
                    from: r.get(3)?,
                    to: r.get(4)?,
                    note: said::shown(&said, r.get(5)?),
                    said,
                })
            })?
            .collect::<Result<_, _>>()?;
        let mut cs = self.conn.prepare(
            "SELECT session, call, hunk, path, start, end_line, added, removed, decided_by, decided_at
             FROM change_sets WHERE root = ?1 AND issue_key = ?2 ORDER BY decided_at DESC, id DESC",
        )?;
        let change_sets = cs
            .query_map(params![root, key], |r| {
                Ok(ChangeSetRow {
                    session: r.get(0)?,
                    call: r.get(1)?,
                    hunk: r.get(2)?,
                    path: r.get(3)?,
                    start: r.get(4)?,
                    end: r.get(5)?,
                    added: r.get(6)?,
                    removed: r.get(7)?,
                    decided_by: r.get(8)?,
                    decided_at: r.get(9)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        let mut ar = self.conn.prepare(
            "SELECT id, session, at, title, markdown FROM artifacts WHERE root = ?1 AND issue_key = ?2 ORDER BY at DESC, id DESC LIMIT 50",
        )?;
        let reports = ar
            .query_map(params![root, key], |r| {
                Ok(Artifact {
                    id: r.get(0)?,
                    session: r.get(1)?,
                    at: r.get(2)?,
                    title: r.get(3)?,
                    markdown: r.get(4)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        Ok(IssueDetail {
            activity,
            change_sets,
            reports,
            usage: self.usage(root, key)?,
        })
    }

    /// The sum of the issue's Co-Dev turns (RF-B08/T04).
    fn usage(&self, root: &str, key: &str) -> Result<IssueUsage, ProjectError> {
        let mut u = self.conn.query_row(
            "SELECT COUNT(*), COUNT(DISTINCT session), COALESCE(SUM(tokens_in), 0), COALESCE(SUM(tokens_out), 0),
                    COALESCE(SUM(cost_usd), 0), SUM(CASE WHEN cost_usd IS NULL THEN 1 ELSE 0 END)
             FROM audit WHERE root = ?1 AND issue_key = ?2 AND event = 'turn'",
            params![root, key],
            |r| {
                Ok(IssueUsage {
                    turns: r.get(0)?,
                    sessions: r.get(1)?,
                    models: Vec::new(),
                    tokens_in: r.get(2)?,
                    tokens_out: r.get(3)?,
                    cost_usd: r.get(4)?,
                    unpriced: r.get::<_, Option<u32>>(5)?.unwrap_or(0),
                })
            },
        )?;
        let mut st = self.conn.prepare(
            "SELECT model FROM audit WHERE root = ?1 AND issue_key = ?2 AND event = 'turn' AND model IS NOT NULL AND model <> ''
             GROUP BY model ORDER BY MIN(at), MIN(id)",
        )?;
        u.models = st
            .query_map(params![root, key], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        Ok(u)
    }

    /// The Co-Dev change sets decided at or after `since` (ms), grouped by issue, the most
    /// recent group first (RF-E08). The Source Control pane passes the time of the last commit:
    /// what was accepted before it is, as a rule, already committed.
    pub fn change_sets_since(
        &self,
        root: &str,
        since: i64,
    ) -> Result<Vec<ChangeSetGroup>, ProjectError> {
        let mut st = self.conn.prepare(
            "SELECT c.session, c.call, c.hunk, c.path, c.start, c.end_line, c.added, c.removed, c.decided_by, c.decided_at,
                    c.issue_key, COALESCE(i.title, '')
             FROM change_sets c LEFT JOIN issues i ON i.root = c.root AND i.key = c.issue_key
             WHERE c.root = ?1 AND c.decided_at >= ?2
             ORDER BY c.decided_at DESC, c.id DESC LIMIT 2000",
        )?;
        let mut groups: Vec<ChangeSetGroup> = Vec::new();
        for r in st.query_map(params![root, since], |r| {
            Ok((
                ChangeSetRow {
                    session: r.get(0)?,
                    call: r.get(1)?,
                    hunk: r.get(2)?,
                    path: r.get(3)?,
                    start: r.get(4)?,
                    end: r.get(5)?,
                    added: r.get(6)?,
                    removed: r.get(7)?,
                    decided_by: r.get(8)?,
                    decided_at: r.get(9)?,
                },
                r.get::<_, Option<String>>(10)?,
                r.get::<_, String>(11)?,
            ))
        })? {
            let (row, key, title) = r?;
            match groups.iter_mut().find(|g| g.issue_key == key) {
                Some(g) => g.rows.push(row),
                None => groups.push(ChangeSetGroup {
                    issue_key: key,
                    project: None,
                    title,
                    rows: vec![row],
                }),
            }
        }
        Ok(groups)
    }

    /// [`Self::change_sets_since`] of `roots` (the workspace `dir` and its projects) in one, the most recent
    /// first: a session in a project records under that project, and the group of its issue says which one.
    pub fn change_sets_of(
        &self,
        dir: &str,
        roots: &[String],
        since: i64,
    ) -> Result<Vec<ChangeSetGroup>, ProjectError> {
        let mut groups: Vec<ChangeSetGroup> = Vec::new();
        for r in roots {
            let project = project_in(dir, r);
            for mut g in self.change_sets_since(r, since)? {
                g.project = project.clone().filter(|_| g.issue_key.is_some());
                let same = |x: &&mut ChangeSetGroup| {
                    (&x.issue_key, &x.project) == (&g.issue_key, &g.project)
                };
                match groups.iter_mut().find(same) {
                    Some(x) => x.rows.append(&mut g.rows),
                    None => groups.push(g),
                }
            }
        }
        for g in &mut groups {
            g.rows.sort_by_key(|r| std::cmp::Reverse(r.decided_at));
        }
        groups.sort_by_key(|g| std::cmp::Reverse(g.rows.first().map(|r| r.decided_at)));
        Ok(groups)
    }

    /// Records the report of a Co-Dev turn, linked to its issue when it has one.
    pub fn record_artifact(
        &mut self,
        root: &str,
        session: &str,
        issue_key: Option<&str>,
        title: &str,
        markdown: &str,
        now: i64,
    ) -> Result<(), ProjectError> {
        self.conn.execute(
            "INSERT INTO artifacts (root, session, issue_key, at, title, markdown) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![root, session, issue_key, now, title, markdown],
        )?;
        Ok(())
    }

    /// Records one accepted hunk; linked to its issue when the turn came from one.
    pub fn record_change_set(
        &mut self,
        root: &str,
        cs: &NewChangeSet,
        now: i64,
    ) -> Result<(), ProjectError> {
        let tx = self.conn.transaction()?;
        tx.execute(
            "INSERT INTO change_sets (root, session, call, hunk, path, start, end_line, added, removed, decided_by, decided_at, issue_key)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![root, cs.session, cs.call, cs.hunk, cs.path, cs.start, cs.end, cs.added, cs.removed, cs.decided_by, now, cs.issue_key],
        )?;
        if let Some(k) = &cs.issue_key {
            log(
                &tx,
                root,
                k,
                now,
                "Co-Dev",
                "change_set",
                None,
                None,
                format!("{} +{} −{}", cs.path, cs.added, cs.removed).as_str(),
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Appends one row to the audit log (the caller masks secrets first).
    pub fn record_audit(&mut self, root: &str, e: &AuditEntry) -> Result<(), ProjectError> {
        audit_insert(&self.conn, root, e).map(|_| ())
    }

    /// [`Self::record_audit`], returning the row's id (Multi Co-Dev phase 5: the autonomy's log
    /// links each of its steps to the audit rows it wrote).
    pub fn record_audit_id(&mut self, root: &str, e: &AuditEntry) -> Result<i64, ProjectError> {
        audit_insert(&self.conn, root, e)
    }

    /// Records one test run on a commit (r23 F3, UI-SCM-09).
    pub fn record_test_result(&mut self, root: &str, r: &TestResult) -> Result<(), ProjectError> {
        self.conn.execute(
            "INSERT INTO test_results (root, sha, dirty, at, runner, command, passed, failed, ignored, ok)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![root, r.sha, r.dirty, r.at, r.runner, r.command, r.passed, r.failed, r.ignored, r.ok],
        )?;
        Ok(())
    }

    /// The test runs on these commits (full hashes or prefixes of 7+), newest first.
    pub fn test_results_for(
        &self,
        root: &str,
        shas: &[String],
    ) -> Result<Vec<TestResult>, ProjectError> {
        let mut out = Vec::new();
        let mut st = self.conn.prepare(
            "SELECT sha, dirty, at, runner, command, passed, failed, ignored, ok FROM test_results
             WHERE root = ?1 AND sha LIKE ?2 || '%' ORDER BY at DESC, id DESC LIMIT 20",
        )?;
        for sha in shas
            .iter()
            .filter(|s| s.len() >= 7 && s.chars().all(|c| c.is_ascii_hexdigit()))
        {
            let rows = st.query_map(params![root, sha], |r| {
                Ok(TestResult {
                    sha: r.get(0)?,
                    dirty: r.get(1)?,
                    at: r.get(2)?,
                    runner: r.get(3)?,
                    command: r.get(4)?,
                    passed: r.get(5)?,
                    failed: r.get(6)?,
                    ignored: r.get(7)?,
                    ok: r.get(8)?,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        }
        Ok(out)
    }

    /// The test files of each `tdd`/`red` row of the audit log for `key` (the proof of test-first: a `run_tests`
    /// that failed while only tests had changed), oldest first.
    pub fn tdd_reds(&self, root: &str, key: &str) -> Result<Vec<Vec<String>>, ProjectError> {
        let mut st = self.conn.prepare(
            "SELECT path FROM audit WHERE root = ?1 AND issue_key = ?2 AND event = 'tdd' AND outcome = 'red' ORDER BY id",
        )?;
        let rows = st.query_map(params![root, key], |r| r.get::<_, Option<String>>(0))?;
        let mut out = vec![];
        for p in rows {
            let files: Vec<String> = p?
                .unwrap_or_default()
                .split('\n')
                .map(str::trim)
                .filter(|f| !f.is_empty())
                .map(str::to_string)
                .collect();
            out.push(files);
        }
        Ok(out)
    }

    /// The folders at or under `dir` that have a Project or an audit log. Which of them are the workspace's
    /// projects is the caller's to say (it may have another repository's folder inside).
    pub fn roots_under(&self, dir: &str) -> Result<Vec<String>, ProjectError> {
        let mut st = self.conn.prepare(
            "SELECT root FROM projects UNION SELECT DISTINCT root FROM audit ORDER BY root",
        )?;
        let rows = st.query_map([], |r| r.get::<_, String>(0))?;
        let mut v = vec![];
        for r in rows {
            let r = r?;
            if std::path::Path::new(&r).starts_with(dir) {
                v.push(r);
            }
        }
        Ok(v)
    }

    /// Q3 phase 2: links `commits` to their issues only when `root` already has a Project — a commit in a
    /// folder without one never creates it. `None` when there is no Project.
    pub fn link_commits_if_project(
        &mut self,
        root: &str,
        actor: &str,
        now: i64,
        commits: Vec<Commit>,
    ) -> Result<Option<Project>, ProjectError> {
        if self.read(root)?.is_none() {
            return Ok(None);
        }
        self.apply(root, actor, now, Op::LinkCommits { commits })
            .map(Some)
    }

    /// The Project of `root` if it has one; unlike [`Self::load`], never creates it.
    pub fn read(&self, root: &str) -> Result<Option<Project>, ProjectError> {
        let has: bool = self.conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM projects WHERE root = ?1)",
            params![root],
            |r| r.get(0),
        )?;
        has.then(|| read_project(&self.conn, root)).transpose()
    }

    /// ADR-0014 P5: the Project of `root` as the text of `.dxtutor/board.json` (`None`: the folder has none).
    pub fn export_board(&self, root: &str) -> Result<Option<String>, ProjectError> {
        portable::export(&self.conn, root)
    }

    /// What importing `text` into `root` would change. Nothing is written.
    pub fn preview_board(
        &self,
        root: &str,
        text: &str,
    ) -> Result<portable::ImportPreview, ProjectError> {
        portable::preview(&self.conn, root, &portable::parse(&self.conn, text)?)
    }

    /// Replaces the Project of `root` by the one in `text`, in one transaction. `keep` gets what was there, as the
    /// same file, before it is lost: when it fails nothing changes.
    pub fn import_board(
        &mut self,
        root: &str,
        text: &str,
        keep: &dyn Fn(&str) -> Result<(), String>,
    ) -> Result<Project, ProjectError> {
        let board = portable::parse(&self.conn, text)?;
        let tx = self
            .conn
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        if let Some(before) = portable::import(&tx, root, &board)? {
            keep(&before).map_err(|e| err("backup", e))?;
        }
        tx.commit()?;
        read_project(&self.conn, root)
    }

    /// The folders whose log has the row of a Co-Dev worktree made at `path` (`worktree.create`, done), the
    /// most recent first: the first is the Project whose issue it was made for.
    pub fn worktree_owners(&self, path: &str) -> Result<Vec<String>, ProjectError> {
        let scope = format!("worktree {path} · branch ");
        let mut st = self.conn.prepare(
            "SELECT root FROM audit WHERE tool = 'codev' AND call = 'worktree.create' AND outcome = 'ok'
               AND substr(path, 1, length(?1)) = ?1 ORDER BY at DESC, id DESC",
        )?;
        let rows = st.query_map(params![scope], |r| r.get(0))?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    /// The audit logs of `roots` (the workspace `dir` and its projects) in one, oldest first: a Co-Dev
    /// session in a project records in that project's log. Each row of a project says which one.
    pub fn audit_of(&self, dir: &str, roots: &[String]) -> Result<Vec<AuditEntry>, ProjectError> {
        let mut v = vec![];
        for r in roots {
            let project = project_in(dir, r);
            v.extend(self.audit(r, None)?.into_iter().map(|e| AuditEntry {
                project: project.clone(),
                ..e
            }));
        }
        v.sort_by_key(|e| (e.at, e.id));
        Ok(v)
    }

    /// The audit log of a folder, oldest first: of one issue (`Some`) or all of it.
    pub fn audit(
        &self,
        root: &str,
        issue_key: Option<&str>,
    ) -> Result<Vec<AuditEntry>, ProjectError> {
        let mut st = self.conn.prepare(
            "SELECT id, at, session, event, origin, issue_key, actor, mode, tool, call, path, lines, command,
                    verdict, outcome, decided_by, decided_at, reason, model, tokens_in, tokens_out, driver, cost_usd
             FROM audit WHERE root = ?1 AND (?2 IS NULL OR issue_key = ?2) ORDER BY at, id",
        )?;
        let rows = st
            .query_map(params![root, issue_key], |r| {
                Ok(AuditEntry {
                    id: r.get(0)?,
                    at: r.get(1)?,
                    session: r.get(2)?,
                    event: r.get(3)?,
                    origin: r.get(4)?,
                    issue_key: r.get(5)?,
                    actor: r.get(6)?,
                    mode: r.get(7)?,
                    tool: r.get(8)?,
                    call: r.get(9)?,
                    path: r.get(10)?,
                    lines: r.get(11)?,
                    command: r.get(12)?,
                    verdict: r.get(13)?,
                    outcome: r.get(14)?,
                    decided_by: r.get(15)?,
                    decided_at: r.get(16)?,
                    reason: r.get(17)?,
                    model: r.get(18)?,
                    tokens_in: r.get(19)?,
                    tokens_out: r.get(20)?,
                    driver: r.get(21)?,
                    cost_usd: r.get(22)?,
                    project: None,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    /// Records a runbook step that ran or was decided (r23 F5a).
    pub fn record_runbook_step(
        &mut self,
        root: &str,
        r: &runbooks::RunbookStepRun,
    ) -> Result<i64, ProjectError> {
        runbooks::record(&self.conn, root, r)
    }

    /// The person's judgement of a step's result.
    pub fn judge_runbook_step(
        &mut self,
        root: &str,
        id: i64,
        matched: bool,
        note: &str,
    ) -> Result<bool, ProjectError> {
        runbooks::judge(&self.conn, root, id, matched, note)
    }

    /// The runbook steps run between `from` and `to` (ms), of one runbook or all.
    pub fn runbook_runs(
        &self,
        root: &str,
        path: Option<&str>,
        from: i64,
        to: i64,
    ) -> Result<Vec<runbooks::RunbookStepRun>, ProjectError> {
        runbooks::list(&self.conn, root, path, from, to)
    }

    /// Records a rollout of the guided deploy (r23 F4c2).
    pub fn record_deploy(
        &mut self,
        root: &str,
        r: &deploys::DeployRecord,
    ) -> Result<i64, ProjectError> {
        deploys::record(&self.conn, root, r)
    }

    /// The deploys of these commits (or all of them), newest first.
    pub fn deploys(
        &self,
        root: &str,
        shas: Option<&[String]>,
    ) -> Result<Vec<deploys::DeployRecord>, ProjectError> {
        deploys::list(&self.conn, root, shas)
    }

    /// Accepts an IaC finding or a drift with a reason, for at most 30 days (r23 F4b).
    #[allow(clippy::too_many_arguments)]
    pub fn accept_risk(
        &mut self,
        root: &str,
        key: &str,
        kind: &str,
        label: &str,
        reason: &str,
        actor: &str,
        now: i64,
        days: i64,
    ) -> Result<risks::AcceptedRisk, ProjectError> {
        risks::accept(&self.conn, root, key, kind, label, reason, actor, now, days)
    }

    /// The accepted IaC risks still in force.
    pub fn accepted_risks(
        &self,
        root: &str,
        now: i64,
    ) -> Result<Vec<risks::AcceptedRisk>, ProjectError> {
        risks::active(&self.conn, root, now)
    }

    /// Ends an accepted risk now.
    pub fn revoke_risk(
        &mut self,
        root: &str,
        id: i64,
        now: i64,
    ) -> Result<Option<risks::AcceptedRisk>, ProjectError> {
        risks::revoke(&self.conn, root, id, now)
    }

    /// The gutter's breakpoints of the project (DBG-03).
    pub fn breakpoints(&self, root: &str) -> Result<Vec<breakpoints::Breakpoint>, ProjectError> {
        breakpoints::load(&self.conn, root)
    }

    /// Replaces the breakpoints of one file of the project.
    pub fn save_breakpoints(
        &mut self,
        root: &str,
        file: &str,
        list: &[breakpoints::Breakpoint],
    ) -> Result<(), ProjectError> {
        breakpoints::save_file(&mut self.conn, root, file, list)
    }

    /// Keeps a test run with its per-test results (TEST-03).
    pub fn record_test_run(
        &mut self,
        root: &str,
        run: &testhist::NewRun,
        now: i64,
    ) -> Result<i64, ProjectError> {
        let tx = self.conn.transaction()?;
        let id = testhist::record(&tx, root, run, now)?;
        tx.commit()?;
        Ok(id)
    }

    /// The recent runs and each test's recent results, flips and flakiness.
    pub fn test_history(
        &self,
        root: &str,
        limit: usize,
    ) -> Result<testhist::TestHistory, ProjectError> {
        testhist::history(&self.conn, root, limit)
    }

    /// The running sprint of `root` in one line (the status bar). Never creates a Project.
    pub fn sprint_now(
        &self,
        root: &str,
        now: i64,
    ) -> Result<Option<team::SprintNow>, ProjectError> {
        Ok(self.read(root)?.and_then(|p| team::sprint_now(&p, now)))
    }

    /// What each person did since `since`, what they have now, and who pairs with whom ([`team`]). Never creates a
    /// Project.
    pub fn team(
        &self,
        root: &str,
        since: i64,
        now: i64,
    ) -> Result<Option<team::Team>, ProjectError> {
        self.read(root)?
            .map(|p| team::compute(&self.conn, &p, since, now))
            .transpose()
    }

    pub fn reports(&self, root: &str, now: i64) -> Result<reports::Reports, ProjectError> {
        Self::ensure(&self.conn, root, now)?;
        reports::compute(&self.conn, root, now)
    }
}

/// One row of the audit log; returns its id.
pub(crate) fn audit_insert(
    c: &Connection,
    root: &str,
    e: &AuditEntry,
) -> Result<i64, ProjectError> {
    c.execute(
        "INSERT INTO audit (root, at, session, event, origin, issue_key, actor, mode, tool, call, path, lines, command,
                            verdict, outcome, decided_by, decided_at, reason, model, tokens_in, tokens_out, driver, cost_usd)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23)",
        params![
            root, e.at, e.session, e.event, e.origin, e.issue_key, e.actor, e.mode, e.tool, e.call, e.path,
            e.lines, e.command, e.verdict, e.outcome, e.decided_by, e.decided_at, e.reason, e.model,
            e.tokens_in, e.tokens_out, e.driver, e.cost_usd
        ],
    )?;
    Ok(c.last_insert_rowid())
}

#[allow(clippy::too_many_arguments)]
fn log(
    c: &Connection,
    root: &str,
    key: &str,
    at: i64,
    actor: &str,
    kind: &str,
    from: Option<&str>,
    to: Option<&str>,
    note: impl Into<Note>,
) -> rusqlite::Result<()> {
    let (note, said) = note.into().columns();
    c.execute(
        "INSERT INTO activity (root, key, at, actor, kind, from_state, to_state, note, said) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![root, key, at, actor, kind, from, to, note, said],
    )?;
    Ok(())
}

fn json<T: Serialize>(v: &T) -> String {
    serde_json::to_string(v).unwrap_or_else(|_| "null".into())
}

fn one_of(v: &str, set: &[&str], what: &str) -> Result<(), ProjectError> {
    if set.contains(&v) {
        Ok(())
    } else {
        Err(err(
            "invalid",
            format!("{what} desconhecido: {v} (válidos: {})", set.join(", ")),
        ))
    }
}

struct IssueRow {
    state: String,
    ready: bool,
    blocked: Option<String>,
    dod_done: Vec<bool>,
    dor_done: Vec<bool>,
    cos: String,
    sprint: Option<String>,
    points: Option<u32>,
}

fn issue_row(c: &Connection, root: &str, key: &str) -> Result<IssueRow, ProjectError> {
    c.query_row(
        "SELECT state, ready, blocked, dod_done, dor_done, cos, sprint, points FROM issues WHERE root = ?1 AND key = ?2",
        params![root, key],
        |r| {
            let dod: String = r.get(3)?;
            let dor: String = r.get(4)?;
            Ok(IssueRow {
                state: r.get(0)?,
                ready: r.get(1)?,
                blocked: r.get(2)?,
                dod_done: serde_json::from_str(&dod).unwrap_or_default(),
                dor_done: serde_json::from_str(&dor).unwrap_or_default(),
                cos: r.get(5)?,
                sprint: r.get(6)?,
                points: r.get(7)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| err("not_found", format!("a issue {key} não existe")))
}

/// method, WIP limits, DoR, DoD.
type Settings = (String, BTreeMap<String, u32>, Vec<String>, Vec<String>);

/// The mandatory checks as they are kept: trimmed, each with a name and a command, no name twice,
/// at most [`MAX_CHECKS`].
fn valid_checks(v: Vec<Check>) -> Result<Vec<Check>, ProjectError> {
    let mut out: Vec<Check> = Vec::new();
    for ch in v {
        let name = ch.name.trim().to_string();
        let command = ch.command.trim().to_string();
        if name.is_empty() && command.is_empty() {
            continue;
        }
        if name.is_empty() || command.is_empty() {
            return Err(err(
                "invalid",
                "cada verificação obrigatória tem um nome e um comando",
            ));
        }
        if name.chars().count() > 60 || command.chars().count() > 500 || command.contains('\n') {
            return Err(err(
                "invalid",
                "o nome de uma verificação tem até 60 caracteres e o comando é uma linha até 500",
            ));
        }
        if out.iter().any(|c| c.name.eq_ignore_ascii_case(&name)) {
            return Err(err(
                "invalid",
                format!("há duas verificações com o nome «{name}»"),
            ));
        }
        out.push(Check { name, command });
    }
    if out.len() > MAX_CHECKS {
        return Err(err(
            "invalid",
            format!("no máximo {MAX_CHECKS} verificações obrigatórias"),
        ));
    }
    Ok(out)
}

/// The issue's acceptance criteria, in order (their text only).
fn criteria_texts(c: &Connection, root: &str, key: &str) -> rusqlite::Result<Vec<String>> {
    let mut st =
        c.prepare("SELECT text FROM acceptance WHERE root = ?1 AND key = ?2 ORDER BY ord")?;
    let v = st
        .query_map(params![root, key], |r| r.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    Ok(v)
}

fn functional_of(
    c: &Connection,
    root: &str,
    key: &str,
) -> rusqlite::Result<Option<FunctionalApproval>> {
    c.query_row(
        "SELECT functional_by, functional_at, functional_note FROM issues WHERE root = ?1 AND key = ?2",
        params![root, key],
        |r| {
            Ok(match (r.get::<_, Option<String>>(0)?, r.get::<_, Option<i64>>(1)?) {
                (Some(by), Some(at)) => Some(FunctionalApproval {
                    by,
                    at,
                    note: r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                }),
                _ => None,
            })
        },
    )
}

/// Records (or drops) the functional approval, with the criteria it was given for (Multi Co-Dev,
/// phase 4: the gate checks that they are still the issue's).
fn set_functional(
    c: &Connection,
    root: &str,
    key: &str,
    a: Option<&FunctionalApproval>,
    now: i64,
) -> rusqlite::Result<()> {
    let criteria = match a {
        Some(_) => Some(serde_json::to_string(&criteria_texts(c, root, key)?).unwrap_or_default()),
        None => None,
    };
    c.execute(
        "UPDATE issues SET functional_by = ?3, functional_at = ?4, functional_note = ?5, functional_criteria = ?6, updated = ?7 WHERE root = ?1 AND key = ?2",
        params![root, key, a.map(|a| &a.by), a.map(|a| a.at), a.map(|a| &a.note), criteria, now],
    )?;
    Ok(())
}

/// The criteria the functional approval of `key` was given for (`None`: no approval, or one whose
/// criteria were not recorded).
fn functional_criteria(
    c: &Connection,
    root: &str,
    key: &str,
) -> rusqlite::Result<Option<Vec<String>>> {
    let v: Option<String> = c
        .query_row(
            "SELECT functional_criteria FROM issues WHERE root = ?1 AND key = ?2 AND functional_by IS NOT NULL",
            params![root, key],
            |r| r.get(0),
        )
        .optional()?
        .flatten();
    Ok(v.and_then(|s| serde_json::from_str(&s).ok()))
}

/// The functional approval (or its withdrawal) in the audit log, in the same transaction: origin
/// `ide`, tool `project`, the actor as the one who decided.
fn audit_functional(
    c: &Connection,
    root: &str,
    key: &str,
    actor: &str,
    now: i64,
    call: &str,
    note: &str,
) -> rusqlite::Result<()> {
    let verb = if call.ends_with("revoke") {
        "revoke"
    } else {
        "approve"
    };
    c.execute(
        "INSERT INTO audit (root, at, session, event, origin, issue_key, actor, mode, tool, call, path, command,
                            verdict, outcome, decided_by, decided_at, reason)
         VALUES (?1, ?2, 'ide', 'approval', 'ide', ?3, ?4, 'manual', 'project', ?5, ?3, ?6, 'ask', 'ok', ?7, ?2, ?8)",
        params![
            root,
            now,
            key,
            actor,
            call,
            format!("functional {verb} {key}"),
            format!("human:{actor}"),
            (!note.is_empty()).then_some(note)
        ],
    )?;
    Ok(())
}

fn settings(c: &Connection, root: &str) -> Result<Settings, ProjectError> {
    Ok(c.query_row(
        "SELECT method, wip, dor, dod FROM projects WHERE root = ?1",
        params![root],
        |r| {
            let wip: String = r.get(1)?;
            let dor: String = r.get(2)?;
            let dod: String = r.get(3)?;
            Ok((
                r.get(0)?,
                serde_json::from_str(&wip).unwrap_or_default(),
                serde_json::from_str(&dor).unwrap_or_default(),
                serde_json::from_str(&dod).unwrap_or_default(),
            ))
        },
    )?)
}

/// The settings a method change reads and writes.
fn current_settings(c: &Connection, root: &str) -> Result<methods::Current, ProjectError> {
    let iter_days: u32 = c.query_row(
        "SELECT iter_days FROM projects WHERE root = ?1",
        params![root],
        |r| r.get(0),
    )?;
    let (method, wip, dor, dod) = settings(c, root)?;
    Ok(methods::Current {
        method,
        iter_days,
        wip,
        dor,
        dod,
    })
}

/// Board B: the sprint capacity (Scrum, XP, Scrum + XP) when `key` puts `points` in `sprint`
/// (`before`: what it counted there before the change). Refused only when the change adds points
/// and the sprint would pass its capacity; a closed sprint, a sprint without a capacity and Kanban
/// have no rule.
fn capacity_rule(
    c: &Connection,
    root: &str,
    sprint: &str,
    key: &str,
    before: u32,
    points: Option<u32>,
) -> Result<Option<Broken>, ProjectError> {
    let (method, ..) = settings(c, root)?;
    if !methods::uses_capacity(&method) {
        return Ok(None);
    }
    let Some((name, state, cap)): Option<(String, String, Option<u32>)> = c
        .query_row(
            "SELECT name, state, capacity FROM sprints WHERE root = ?1 AND id = ?2",
            params![root, sprint],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
    else {
        return Ok(None);
    };
    let Some(cap) = cap.filter(|_| state != "closed") else {
        return Ok(None);
    };
    let others: u32 = c.query_row(
        "SELECT COALESCE(SUM(points), 0) FROM issues WHERE root = ?1 AND sprint = ?2 AND key <> ?3",
        params![root, sprint, key],
        |r| r.get(0),
    )?;
    let total = others + points.unwrap_or(0);
    if total > cap && total > others + before {
        return Ok(Some(Broken {
            code: "capacity",
            said: Said::OverCapacity {
                sprint: name,
                capacity: cap,
                total,
            },
        }));
    }
    Ok(None)
}

/// A rule broken by a change that is not a move: with a reason it goes on (the note for the
/// `override` activity), without one it is refused.
fn need_reason(b: Broken, reason: Option<&str>) -> Result<Said, ProjectError> {
    match reason.map(str::trim).filter(|r| !r.is_empty()) {
        Some(r) => Ok(Said::Exception {
            rules: vec![b.code.into()],
            reason: r.into(),
        }),
        None => Err(b.error()),
    }
}

fn next_rank(c: &Connection, root: &str) -> rusqlite::Result<f64> {
    let m: Option<f64> = c.query_row(
        "SELECT MAX(rank) FROM issues WHERE root = ?1",
        params![root],
        |r| r.get(0),
    )?;
    Ok(m.map_or(0.0, |x| x + 1.0))
}

fn new_key(c: &Connection, root: &str) -> rusqlite::Result<String> {
    c.execute(
        "UPDATE projects SET seq = seq + 1 WHERE root = ?1",
        params![root],
    )?;
    let (p, n): (String, i64) = c.query_row(
        "SELECT key_prefix, seq FROM projects WHERE root = ?1",
        params![root],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    Ok(format!("{p}-{n}"))
}

#[allow(clippy::too_many_arguments)]
fn insert_issue(
    c: &Connection,
    root: &str,
    actor: &str,
    now: i64,
    title: &str,
    kind: &str,
    priority: &str,
    points: Option<u32>,
    epic: &str,
    description: &str,
    acceptance: &[String],
    sprint: Option<&str>,
    origin: impl Into<Note>,
) -> Result<String, ProjectError> {
    if title.trim().is_empty() {
        return Err(err("invalid", "a issue precisa de um título"));
    }
    one_of(kind, &KINDS, "tipo")?;
    one_of(priority, &PRIORITIES, "prioridade")?;
    let key = new_key(c, root)?;
    let rank = next_rank(c, root)?;
    c.execute(
        "INSERT INTO issues (root, key, title, kind, priority, points, epic, rank, state, sprint, ready, description, created, updated)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'todo', ?9, 0, ?10, ?11, ?11)",
        params![root, key, title.trim(), kind, priority, points, epic, rank, sprint, description, now],
    )?;
    for (i, t) in acceptance
        .iter()
        .filter(|t| !t.trim().is_empty())
        .enumerate()
    {
        c.execute(
            "INSERT INTO acceptance (root, key, ord, text, done) VALUES (?1, ?2, ?3, ?4, 0)",
            params![root, key, i as i64, t.trim()],
        )?;
    }
    log(
        c,
        root,
        &key,
        now,
        actor,
        "created",
        None,
        Some("todo"),
        origin,
    )?;
    Ok(key)
}

fn apply_op(c: &Connection, root: &str, actor: &str, now: i64, op: Op) -> Result<(), ProjectError> {
    match op {
        Op::Settings {
            method,
            iter_days,
            wip,
            dor,
            dod,
            key_prefix,
            lang,
            checks,
            guided,
        } => {
            if let Some(g) = guided {
                c.execute(
                    "UPDATE projects SET guided = ?2 WHERE root = ?1",
                    params![root, g],
                )?;
            }
            if let Some(v) = checks {
                let v = valid_checks(v)?;
                c.execute(
                    "UPDATE projects SET checks = ?2 WHERE root = ?1",
                    params![root, (!v.is_empty()).then(|| json(&v))],
                )?;
            }
            if let Some(m) = &method {
                one_of(m, &METHODS, "método")?;
                // Board B: the method's defaults where the user has not set their own (the same
                // change `method_preview` shows); the fields of this op, if any, win after it
                let cur = current_settings(c, root)?;
                let next = methods::apply(
                    &cur,
                    &methods::change(&cur, m, lang.as_deref().unwrap_or("pt")),
                );
                c.execute(
                    "UPDATE projects SET method = ?2, iter_days = ?3, wip = ?4, dor = ?5, dod = ?6 WHERE root = ?1",
                    params![root, m, next.iter_days, json(&next.wip), json(&next.dor), json(&next.dod)],
                )?;
            }
            if let Some(d) = iter_days {
                if !(1..=60).contains(&d) {
                    return Err(err("invalid", "a iteração tem de ter entre 1 e 60 dias"));
                }
                c.execute(
                    "UPDATE projects SET iter_days = ?2 WHERE root = ?1",
                    params![root, d],
                )?;
            }
            if let Some(w) = &wip {
                if let Some(k) = w.keys().find(|k| !STATES.contains(&k.as_str())) {
                    return Err(err("invalid", format!("estado desconhecido no WIP: {k}")));
                }
                c.execute(
                    "UPDATE projects SET wip = ?2 WHERE root = ?1",
                    params![root, json(w)],
                )?;
            }
            if let Some(v) = &dor {
                c.execute(
                    "UPDATE projects SET dor = ?2 WHERE root = ?1",
                    params![root, json(v)],
                )?;
            }
            if let Some(v) = &dod {
                c.execute(
                    "UPDATE projects SET dod = ?2 WHERE root = ?1",
                    params![root, json(v)],
                )?;
            }
            if let Some(p) = &key_prefix {
                let p = p.trim().to_uppercase();
                if p.is_empty() || p.len() > 8 || !p.chars().all(|ch| ch.is_ascii_alphanumeric()) {
                    return Err(err(
                        "invalid",
                        "o prefixo das chaves tem de ter 1 a 8 letras ou dígitos",
                    ));
                }
                c.execute(
                    "UPDATE projects SET key_prefix = ?2 WHERE root = ?1",
                    params![root, p],
                )?;
            }
        }
        Op::CreateIssue {
            title,
            kind,
            priority,
            points,
            epic,
            description,
            acceptance,
            sprint,
            reason,
        } => {
            let mut overridden = None;
            if let Some(s) = &sprint {
                sprint_exists(c, root, s)?;
                if let Some(e) = capacity_rule(c, root, s, "", 0, points)? {
                    overridden = Some(need_reason(e, reason.as_deref())?);
                }
            }
            let key = insert_issue(
                c,
                root,
                actor,
                now,
                &title,
                &kind,
                &priority,
                points,
                &epic,
                &description,
                &acceptance,
                sprint.as_deref(),
                "",
            )?;
            if let Some(note) = overridden {
                log(c, root, &key, now, actor, "override", None, None, note)?;
            }
            if let Some(s) = &sprint {
                record_scope(c, root, s, &key, now, "added", points, "created", actor)?;
            }
        }
        Op::UpdateIssue {
            key,
            title,
            kind,
            priority,
            points,
            assignee,
            pair,
            epic,
            component,
            cos,
            blocked,
            ready,
            description,
            branch,
            dod_done,
            story_as,
            story_want,
            story_so,
            scope,
            requirements,
            deps,
            budget_usd,
            dor_done,
            reason,
        } => {
            let row = issue_row(c, root, &key)?;
            // Board B: a bigger estimate may not pass the sprint's capacity (Scrum/XP)
            let mut overridden = None;
            if let (Some(p), Some(s)) = (&points, &row.sprint) {
                if let Some(e) = capacity_rule(c, root, s, &key, row.points.unwrap_or(0), *p)? {
                    overridden = Some(need_reason(e, reason.as_deref())?);
                }
            }
            if let Some(note) = &overridden {
                log(
                    c,
                    root,
                    &key,
                    now,
                    actor,
                    "override",
                    None,
                    None,
                    note.clone(),
                )?;
            }
            if let Some(b) = &budget_usd {
                if b.is_some_and(|v| v.is_nan() || v < 0.0) {
                    return Err(err(
                        "invalid",
                        "o orçamento é um valor em dólares, 0 ou mais",
                    ));
                }
            }
            let mut changed: Vec<Field> = vec![];
            let set = |col: &str, v: &dyn rusqlite::ToSql| -> Result<(), ProjectError> {
                c.execute(
                    &format!(
                        "UPDATE issues SET {col} = ?3, updated = ?4 WHERE root = ?1 AND key = ?2"
                    ),
                    params![root, key, v, now],
                )?;
                Ok(())
            };
            if let Some(t) = &title {
                if t.trim().is_empty() {
                    return Err(err("invalid", "a issue precisa de um título"));
                }
                set("title", &t.trim())?;
                changed.push(Field::Title);
            }
            if let Some(k) = &kind {
                one_of(k, &KINDS, "tipo")?;
                set("kind", k)?;
                changed.push(Field::Kind);
            }
            if let Some(p) = &priority {
                one_of(p, &PRIORITIES, "prioridade")?;
                set("priority", p)?;
                changed.push(Field::Priority);
            }
            if let Some(p) = &points {
                let (old, sprint): (Option<u32>, Option<String>) = c.query_row(
                    "SELECT points, sprint FROM issues WHERE root = ?1 AND key = ?2",
                    params![root, key],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )?;
                set("points", p)?;
                if old != *p {
                    // the metrics read the estimate as it was on each day (Board A)
                    c.execute(
                        "INSERT INTO estimate_changes (root, key, at, old_points, new_points, sprint, actor) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                        params![root, key, now, old, p, sprint, actor],
                    )?;
                }
                changed.push(Field::Estimate { from: old, to: *p });
            }
            if let Some(a) = &assignee {
                set("assignee", a)?;
                changed.push(Field::Assignee);
            }
            if let Some(p) = &pair {
                set("pair", p)?;
                changed.push(Field::Pair);
            }
            if let Some(e) = &epic {
                set("epic", e)?;
                changed.push(Field::Epic);
            }
            if let Some(v) = &component {
                set("component", &v.trim())?;
                changed.push(Field::Component);
            }
            if let Some(v) = &cos {
                one_of(v, &COS, "classe de serviço")?;
                set("cos", v)?;
                changed.push(Field::Cos);
            }
            if let Some(b) = &blocked {
                set("blocked", b)?;
                log(
                    c,
                    root,
                    &key,
                    now,
                    actor,
                    if b.is_some() { "blocked" } else { "unblocked" },
                    None,
                    None,
                    b.as_deref().unwrap_or(""),
                )?;
            }
            for (col, v, label) in [
                ("story_as", &story_as, Field::StoryAs),
                ("story_want", &story_want, Field::StoryWant),
                ("story_so", &story_so, Field::StorySo),
            ] {
                if let Some(v) = v {
                    set(col, &v.trim())?;
                    changed.push(label);
                }
            }
            let clean = |v: &Vec<String>| -> Vec<String> {
                v.iter()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect()
            };
            if let Some(v) = &scope {
                set("scope", &json(&clean(v)))?;
                changed.push(Field::Scope);
            }
            if let Some(v) = &requirements {
                set("requirements", &json(&requirement_ids(v)?))?;
                changed.push(Field::Requirements);
            }
            if let Some(b) = &budget_usd {
                set("budget_usd", b)?;
                changed.push(Field::Budget);
            }
            if let Some(v) = &deps {
                let v = clean(v);
                if v.contains(&key) {
                    return Err(err("invalid", "uma issue não depende de si própria"));
                }
                set("deps", &json(&v))?;
                changed.push(Field::Deps);
            }
            // before `ready`: ticking the DoR items and approving it may come in one change
            if let Some(d) = &dor_done {
                set("dor_done", &json(d))?;
                changed.push(Field::Dor);
            }
            if let Some(r) = ready {
                // RF-B02: Ready only with the rest of the Definition of Ready complete
                if r {
                    let p = read_project(c, root)?;
                    let states: HashMap<String, String> = p
                        .issues
                        .iter()
                        .map(|i| (i.key.clone(), i.state.clone()))
                        .collect();
                    if let Some(i) = p.issues.iter().find(|i| i.key == key) {
                        let missing: Vec<String> = readiness(i, &states, &p.dor)
                            .into_iter()
                            .filter(|m| m != "aprovação humana (Ready)")
                            .collect();
                        if !missing.is_empty() {
                            return Err(err(
                                "dor",
                                format!("ainda não está Ready — falta: {}", missing.join("; ")),
                            ));
                        }
                    }
                }
                set("ready", &r)?;
                set("ready_by", &r.then(|| actor.to_string()))?;
                changed.push(if r { Field::Ready } else { Field::NotReady });
            }
            if let Some(d) = &description {
                set("description", d)?;
                changed.push(Field::Description);
            }
            if let Some(b) = &branch {
                set("branch", b)?;
                log(
                    c,
                    root,
                    &key,
                    now,
                    actor,
                    "branch",
                    None,
                    None,
                    b.as_deref().unwrap_or(""),
                )?;
            }
            if let Some(d) = &dod_done {
                set("dod_done", &json(d))?;
                changed.push(Field::Dod);
            }
            if !changed.is_empty() {
                log(
                    c,
                    root,
                    &key,
                    now,
                    actor,
                    "edited",
                    None,
                    None,
                    Said::Edited { fields: changed },
                )?;
            }
        }
        Op::SetSprintBudget { id, budget_usd } => {
            sprint_exists(c, root, &id)?;
            if budget_usd.is_some_and(|v| v.is_nan() || v < 0.0) {
                return Err(err(
                    "invalid",
                    "o orçamento é um valor em dólares, 0 ou mais",
                ));
            }
            c.execute(
                "UPDATE sprints SET budget_usd = ?3 WHERE root = ?1 AND id = ?2",
                params![root, id, budget_usd],
            )?;
        }
        Op::SetSprintCodevs { id, codevs } => {
            sprint_exists(c, root, &id)?;
            if codevs.is_some_and(|n| n == 0 || n > plan::MAX_CODEVS) {
                return Err(err(
                    "invalid",
                    format!("uma sprint tem de 1 a {} Co-Devs", plan::MAX_CODEVS),
                ));
            }
            c.execute(
                "UPDATE sprints SET codevs = ?3 WHERE root = ?1 AND id = ?2",
                params![root, id, codevs],
            )?;
        }
        Op::CodevFinished {
            key,
            report,
            template_version,
        } => {
            let row = issue_row(c, root, &key)?;
            let (.., dod) = settings(c, root)?;
            let dod_gap = unanswered_dod(&report, &dod);
            c.execute(
                "UPDATE issues SET criteria_report = ?3, template_version = COALESCE(?4, template_version), updated = ?5 WHERE root = ?1 AND key = ?2",
                params![root, key, json(&report), template_version, now],
            )?;
            log(
                c,
                root,
                &key,
                now,
                actor,
                "criteria",
                None,
                None,
                Said::CriteriaAnswered,
            )?;
            // Board B: to Review by the normal move — WIP, one step, the test-first proof; a rule
            // that refuses keeps the issue where it is (the human moves it, with a reason if needed)
            if row.state != "review" && row.state != "accept" && row.state != "done" {
                let m = move_check(c, root, &key, "review")?;
                let mut why: Vec<Said> = m.broken.into_iter().map(|b| b.said).collect();
                if let Some(g) = dod_gap {
                    why.insert(0, g);
                }
                if why.is_empty() {
                    let mut note = vec![Said::CriteriaDone];
                    note.extend(m.notes);
                    do_move(
                        c, root, actor, now, &key, &row.state, "review", "moved", note,
                    )?;
                } else {
                    log(
                        c,
                        root,
                        &key,
                        now,
                        actor,
                        "held",
                        None,
                        None,
                        Said::StaysIn {
                            state: row.state,
                            why,
                        },
                    )?;
                }
            }
        }
        Op::TestsRun {
            key,
            passed,
            summary,
        } => {
            let row = issue_row(c, root, &key)?;
            if passed {
                c.execute(
                    "UPDATE issues SET attempts = 0, updated = ?3 WHERE root = ?1 AND key = ?2",
                    params![root, key, now],
                )?;
                log(
                    c,
                    root,
                    &key,
                    now,
                    actor,
                    "tests",
                    None,
                    None,
                    Said::TestsPassed,
                )?;
            } else {
                let attempts: u32 = c.query_row(
                    "SELECT attempts FROM issues WHERE root = ?1 AND key = ?2",
                    params![root, key],
                    |r| r.get(0),
                )?;
                let attempts = attempts + 1;
                let blocked = (attempts >= 2).then(|| Said::NeedsHelp {
                    attempts,
                    summary: summary.clone(),
                });
                c.execute(
                    "UPDATE issues SET attempts = ?3, state = 'progress', blocked = COALESCE(?4, blocked), updated = ?5 WHERE root = ?1 AND key = ?2",
                    params![root, key, attempts, blocked.as_ref().map(Said::text), now],
                )?;
                log(
                    c,
                    root,
                    &key,
                    now,
                    actor,
                    "tests",
                    None,
                    None,
                    Said::TestsFailed { summary },
                )?;
                if row.state != "progress" {
                    log(
                        c,
                        root,
                        &key,
                        now,
                        actor,
                        "moved",
                        Some(&row.state),
                        Some("progress"),
                        Said::TestsSentBack,
                    )?;
                }
                if let (None, Some(b)) = (&row.blocked, blocked) {
                    // when it became blocked: the reports measure blocked time from this entry
                    log(c, root, &key, now, actor, "blocked", None, None, b)?;
                }
            }
        }
        Op::SetAcceptance { key, items } => {
            issue_row(c, root, &key)?;
            let before: Vec<String> = criteria_texts(c, root, &key)?;
            c.execute(
                "DELETE FROM acceptance WHERE root = ?1 AND key = ?2",
                params![root, key],
            )?;
            for (i, it) in items
                .iter()
                .filter(|i| !i.text.trim().is_empty())
                .enumerate()
            {
                c.execute(
                    "INSERT INTO acceptance (root, key, ord, text, done) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![root, key, i as i64, it.text.trim(), it.done],
                )?;
            }
            c.execute(
                "UPDATE issues SET updated = ?3 WHERE root = ?1 AND key = ?2",
                params![root, key, now],
            )?;
            log(
                c,
                root,
                &key,
                now,
                actor,
                "edited",
                None,
                None,
                Said::Edited {
                    fields: vec![Field::Acceptance],
                },
            )?;
            // the approval was given against the criteria: other criteria, another approval
            if criteria_texts(c, root, &key)? != before && functional_of(c, root, &key)?.is_some() {
                set_functional(c, root, &key, None, now)?;
                log(
                    c,
                    root,
                    &key,
                    now,
                    actor,
                    "functional_reset",
                    None,
                    None,
                    Said::ApprovalFell,
                )?;
            }
        }
        Op::ApproveFunctional { key, note } => {
            issue_row(c, root, &key)?;
            if criteria_texts(c, root, &key)?.is_empty() {
                return Err(err(
                    "invalid",
                    format!(
                        "{key} não tem critérios de aceitação: a aprovação funcional confirma-os"
                    ),
                ));
            }
            if let Some(a) = functional_of(c, root, &key)? {
                return Err(err(
                    "invalid",
                    format!("{key} já tem a aprovação funcional de {}", a.by),
                ));
            }
            let note: String = note.unwrap_or_default().trim().chars().take(2000).collect();
            set_functional(
                c,
                root,
                &key,
                Some(&FunctionalApproval {
                    by: actor.to_string(),
                    at: now,
                    note: note.clone(),
                }),
                now,
            )?;
            log(
                c,
                root,
                &key,
                now,
                actor,
                "functional",
                None,
                None,
                note.as_str(),
            )?;
            audit_functional(c, root, &key, actor, now, "functional.approve", &note)?;
        }
        Op::RevokeFunctional { key, reason } => {
            issue_row(c, root, &key)?;
            let reason: String = reason.trim().chars().take(2000).collect();
            if reason.is_empty() {
                return Err(err(
                    "invalid",
                    "retirar a aprovação funcional pede um motivo",
                ));
            }
            if functional_of(c, root, &key)?.is_none() {
                return Err(err("invalid", format!("{key} não tem aprovação funcional")));
            }
            set_functional(c, root, &key, None, now)?;
            log(
                c,
                root,
                &key,
                now,
                actor,
                "functional_revoked",
                None,
                None,
                reason.as_str(),
            )?;
            audit_functional(c, root, &key, actor, now, "functional.revoke", &reason)?;
        }
        Op::Move { key, to, reason } => {
            move_issue(c, root, actor, now, &key, &to, reason.as_deref())?
        }
        Op::Rank { key, before } => {
            issue_row(c, root, &key)?;
            let r = match &before {
                None => next_rank(c, root)?,
                Some(b) => {
                    let rb: f64 = c
                        .query_row(
                            "SELECT rank FROM issues WHERE root = ?1 AND key = ?2",
                            params![root, b],
                            |r| r.get(0),
                        )
                        .optional()?
                        .ok_or_else(|| err("not_found", format!("a issue {b} não existe")))?;
                    let prev: Option<f64> = c.query_row(
                        "SELECT MAX(rank) FROM issues WHERE root = ?1 AND rank < ?2 AND key <> ?3",
                        params![root, rb, key],
                        |r| r.get(0),
                    )?;
                    match prev {
                        Some(p) => (p + rb) / 2.0,
                        None => rb - 1.0,
                    }
                }
            };
            c.execute(
                "UPDATE issues SET rank = ?3 WHERE root = ?1 AND key = ?2",
                params![root, key, r],
            )?;
        }
        Op::DeleteIssue { key } => {
            issue_row(c, root, &key)?;
            let (sprint, points): (Option<String>, Option<u32>) = c.query_row(
                "SELECT sprint, points FROM issues WHERE root = ?1 AND key = ?2",
                params![root, key],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            if let Some(s) = &sprint {
                record_scope(c, root, s, &key, now, "removed", points, "deleted", actor)?;
            }
            for t in ["issues", "acceptance", "issue_links"] {
                c.execute(
                    &format!("DELETE FROM {t} WHERE root = ?1 AND key = ?2"),
                    params![root, key],
                )?;
            }
            log(c, root, &key, now, actor, "deleted", None, None, "")?;
        }
        Op::Comment { key, text } => {
            issue_row(c, root, &key)?;
            if text.trim().is_empty() {
                return Err(err("invalid", "comentário vazio"));
            }
            log(
                c,
                root,
                &key,
                now,
                actor,
                "comment",
                None,
                None,
                text.trim(),
            )?;
        }
        Op::CreateSprint {
            name,
            goal,
            start,
            end,
            capacity,
        } => {
            if name.trim().is_empty() || end <= start {
                return Err(err(
                    "invalid",
                    "a sprint precisa de nome e de um fim depois do início",
                ));
            }
            let n: i64 = c.query_row(
                "SELECT COUNT(*) FROM sprints WHERE root = ?1",
                params![root],
                |r| r.get(0),
            )?;
            let id = format!("S{}", n + 1);
            c.execute(
                "INSERT INTO sprints (root, id, name, goal, start, end, state, capacity) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'planned', ?7)",
                params![root, id, name.trim(), goal, start, end, capacity],
            )?;
        }
        Op::StartSprint { id } => {
            sprint_exists(c, root, &id)?;
            let active: Option<String> = c
                .query_row(
                    "SELECT id FROM sprints WHERE root = ?1 AND state = 'active'",
                    params![root],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(a) = active {
                return Err(err(
                    "invalid",
                    format!("a sprint {a} ainda está activa: fecha-a primeiro"),
                ));
            }
            c.execute(
                "UPDATE sprints SET state = 'active', started_at = ?3, closed_at = NULL WHERE root = ?1 AND id = ?2",
                params![root, id, now],
            )?;
            // what the sprint commits to: kept after it closes, so «committed vs done» survives the carry-over
            snapshot_sprint(c, root, &id, "start", now)?;
        }
        Op::CloseSprint { id, carry_to } => {
            sprint_exists(c, root, &id)?;
            if let Some(t) = &carry_to {
                sprint_exists(c, root, t)?;
            }
            // what the sprint held when it closed, before the carry-over empties it
            snapshot_sprint(c, root, &id, "close", now)?;
            let open: Vec<(String, Option<u32>)> = {
                let mut st = c.prepare(
                    "SELECT key, points FROM issues WHERE root = ?1 AND sprint = ?2 AND state <> 'done'",
                )?;
                let v = st
                    .query_map(params![root, id], |r| Ok((r.get(0)?, r.get(1)?)))?
                    .collect::<Result<_, _>>()?;
                v
            };
            for (k, points) in &open {
                c.execute(
                    "UPDATE issues SET sprint = ?3 WHERE root = ?1 AND key = ?2",
                    params![root, k, carry_to],
                )?;
                record_scope(c, root, &id, k, now, "removed", *points, "carried", actor)?;
                if let Some(t) = &carry_to {
                    record_scope(c, root, t, k, now, "added", *points, "carried", actor)?;
                }
                log(
                    c,
                    root,
                    k,
                    now,
                    actor,
                    "planned",
                    None,
                    None,
                    Said::CarriedOver {
                        from: id.clone(),
                        to: carry_to.clone(),
                    },
                )?;
            }
            c.execute(
                "UPDATE sprints SET state = 'closed', closed_at = ?3 WHERE root = ?1 AND id = ?2",
                params![root, id, now],
            )?;
        }
        Op::PlanIssue {
            key,
            sprint,
            reason,
        } => {
            let row = issue_row(c, root, &key)?;
            // Board B: the sprint's capacity (Scrum/XP); an override is recorded after the plan
            let mut overridden = None;
            if let Some(s) = &sprint {
                sprint_exists(c, root, s)?;
                if row.sprint.as_deref() != Some(s.as_str()) {
                    if let Some(e) = capacity_rule(c, root, s, &key, 0, row.points)? {
                        overridden = Some(need_reason(e, reason.as_deref())?);
                    }
                }
            }
            record_replan(c, root, &key, sprint.as_deref(), now, actor)?;
            c.execute(
                "UPDATE issues SET sprint = ?3, updated = ?4 WHERE root = ?1 AND key = ?2",
                params![root, key, sprint, now],
            )?;
            log(
                c,
                root,
                &key,
                now,
                actor,
                "planned",
                None,
                None,
                sprint.as_deref().unwrap_or("backlog"),
            )?;
            if let Some(note) = overridden {
                log(c, root, &key, now, actor, "override", None, None, note)?;
            }
        }
        Op::CreateRelease {
            version,
            date,
            goal,
            epic,
        } => {
            if version.trim().is_empty() {
                return Err(err("invalid", "a release precisa de uma versão"));
            }
            c.execute(
                "INSERT INTO releases (root, version, date, goal, epic) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![root, version.trim(), date, goal, epic],
            )
            .map_err(|_| err("invalid", format!("a release {version} já existe")))?;
        }
        Op::DeleteRelease { version } => {
            c.execute(
                "DELETE FROM releases WHERE root = ?1 AND version = ?2",
                params![root, version],
            )?;
        }
        Op::RetroAdd { kind, text, sprint } => {
            one_of(&kind, &["good", "improve", "action"], "tipo de nota")?;
            if text.trim().is_empty() {
                return Err(err("invalid", "nota vazia"));
            }
            c.execute(
                "INSERT INTO retro (root, sprint, kind, text, at) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![root, sprint, kind, text.trim(), now],
            )?;
        }
        Op::RetroDelete { id } => {
            c.execute(
                "DELETE FROM retro WHERE root = ?1 AND id = ?2",
                params![root, id],
            )?;
        }
        Op::Propose {
            title,
            kind,
            points,
            source,
            detail,
        } => {
            if title.trim().is_empty() {
                return Err(err("invalid", "a proposta precisa de um título"));
            }
            one_of(&kind, &KINDS, "tipo")?;
            c.execute(
                "INSERT INTO inbox (root, title, kind, points, source, detail, state, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'pending', ?7)",
                params![root, title.trim(), kind, points, source, detail, now],
            )?;
        }
        Op::AcceptProposal { id } => {
            let (title, kind, points, source, detail): (String, String, Option<u32>, String, String) = c
                .query_row(
                    "SELECT title, kind, points, source, detail FROM inbox WHERE root = ?1 AND id = ?2 AND state = 'pending'",
                    params![root, id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                )
                .optional()?
                .ok_or_else(|| err("not_found", "a proposta já não está na caixa de entrada"))?;
            insert_issue(
                c,
                root,
                actor,
                now,
                &title,
                &kind,
                "medium",
                points,
                "",
                &detail,
                &[],
                None,
                Said::FromInbox { source },
            )?;
            c.execute(
                "UPDATE inbox SET state = 'accepted' WHERE root = ?1 AND id = ?2",
                params![root, id],
            )?;
        }
        Op::DismissProposal { id } => {
            c.execute("UPDATE inbox SET state = 'dismissed' WHERE root = ?1 AND id = ?2 AND state = 'pending'", params![root, id])?;
        }
        Op::LinkCommits { commits } => {
            let prefix: String = c.query_row(
                "SELECT key_prefix FROM projects WHERE root = ?1",
                params![root],
                |r| r.get(0),
            )?;
            let re = regex_lite(&prefix);
            for cm in commits {
                let mut keys = re(&cm.subject);
                if let Some(b) = cm
                    .branch
                    .as_deref()
                    .map(str::trim)
                    .filter(|b| !b.is_empty())
                {
                    keys.extend(re(b));
                    let mut q =
                        c.prepare("SELECT key FROM issues WHERE root = ?1 AND branch = ?2")?;
                    let recorded = q.query_map(params![root, b], |r| r.get::<_, String>(0))?;
                    for k in recorded {
                        keys.push(k?);
                    }
                }
                let mut seen = std::collections::HashSet::new();
                keys.retain(|k| seen.insert(k.clone()));
                for key in keys {
                    let exists: bool = c
                        .query_row(
                            "SELECT 1 FROM issues WHERE root = ?1 AND key = ?2",
                            params![root, key],
                            |_| Ok(true),
                        )
                        .optional()?
                        .is_some();
                    if !exists {
                        continue;
                    }
                    let n = c.execute(
                        "INSERT OR IGNORE INTO issue_links (root, key, kind, ref, title, at) VALUES (?1, ?2, 'commit', ?3, ?4, ?5)",
                        params![root, key, cm.hash, cm.subject, cm.at],
                    )?;
                    if n > 0 {
                        log(
                            c,
                            root,
                            &key,
                            cm.at,
                            "git",
                            "commit",
                            None,
                            None,
                            format!("{} {}", &cm.hash[..cm.hash.len().min(7)], cm.subject).as_str(),
                        )?;
                    }
                }
            }
        }
    }
    Ok(())
}

/// Keys `PREFIX-123` cited in a commit subject (case-insensitive prefix, whole words).
fn regex_lite(prefix: &str) -> impl Fn(&str) -> Vec<String> + '_ {
    move |s: &str| {
        let up = s.to_uppercase();
        let p = prefix.to_uppercase();
        let b = up.as_bytes();
        let mut out = vec![];
        let mut i = 0;
        while let Some(off) = up[i..].find(&format!("{p}-")) {
            let at = i + off;
            let before_ok = at == 0 || !b[at - 1].is_ascii_alphanumeric();
            let digits: String = up[at + p.len() + 1..]
                .chars()
                .take_while(|ch| ch.is_ascii_digit())
                .collect();
            if before_ok && !digits.is_empty() {
                let key = format!("{p}-{digits}");
                if !out.contains(&key) {
                    out.push(key);
                }
            }
            i = at + p.len() + 1;
        }
        out
    }
}

fn sprint_exists(c: &Connection, root: &str, id: &str) -> Result<(), ProjectError> {
    c.query_row(
        "SELECT 1 FROM sprints WHERE root = ?1 AND id = ?2",
        params![root, id],
        |_| Ok(()),
    )
    .optional()?
    .ok_or_else(|| err("not_found", format!("a sprint {id} não existe")))
}

/// One issue joined (`added`) or left (`removed`) a sprint, with its estimate at that moment
/// (Board A: the burndown reads the scope as it was each day, not as it is today).
#[allow(clippy::too_many_arguments)]
fn record_scope(
    c: &Connection,
    root: &str,
    sprint: &str,
    key: &str,
    at: i64,
    change: &str,
    points: Option<u32>,
    reason: &str,
    actor: &str,
) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO sprint_scope (root, sprint, key, at, change, points, reason, actor) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![root, sprint, key, at, change, points, reason, actor],
    )?;
    Ok(())
}

/// `PlanIssue` moves an issue between sprints (or the backlog): it leaves the old sprint and
/// joins the new one; nothing is recorded when the sprint does not change.
fn record_replan(
    c: &Connection,
    root: &str,
    key: &str,
    to: Option<&str>,
    at: i64,
    actor: &str,
) -> rusqlite::Result<()> {
    let (from, points): (Option<String>, Option<u32>) = c.query_row(
        "SELECT sprint, points FROM issues WHERE root = ?1 AND key = ?2",
        params![root, key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if from.as_deref() == to {
        return Ok(());
    }
    if let Some(f) = &from {
        record_scope(c, root, f, key, at, "removed", points, "planned", actor)?;
    }
    if let Some(t) = to {
        record_scope(c, root, t, key, at, "added", points, "planned", actor)?;
    }
    Ok(())
}

/// What a sprint holds at `kind` (`start`: its commitment; `close`: what it ended with), with
/// each issue's estimate and state at that moment.
fn snapshot_sprint(
    c: &Connection,
    root: &str,
    sprint: &str,
    kind: &str,
    at: i64,
) -> rusqlite::Result<()> {
    c.execute(
        "DELETE FROM sprint_snapshots WHERE root = ?1 AND sprint = ?2 AND kind = ?3",
        params![root, sprint, kind],
    )?;
    c.execute(
        "INSERT INTO sprint_snapshots (root, sprint, kind, key, points, state, at)
         SELECT root, sprint, ?3, key, points, state, ?4 FROM issues WHERE root = ?1 AND sprint = ?2",
        params![root, sprint, kind, at],
    )?;
    Ok(())
}

/// The rules a move breaks (PROJ-02/03 and Board B), before it happens; `notes` say what the
/// activity records about an exception the method allows (an expedite past the WIP limit).
struct MoveCheck {
    from: String,
    broken: Vec<Broken>,
    notes: Vec<Said>,
}

fn move_check(c: &Connection, root: &str, key: &str, to: &str) -> Result<MoveCheck, ProjectError> {
    let row = issue_row(c, root, key)?;
    let mut m = MoveCheck {
        from: row.state.clone(),
        broken: vec![],
        notes: vec![],
    };
    if row.state == to {
        return Ok(m);
    }
    let (method, wip, dor, dod) = settings(c, root)?;
    let from_i = STATES.iter().position(|s| *s == row.state).unwrap_or(0);
    let to_i = STATES.iter().position(|s| *s == to).unwrap_or(0);
    let forward = to_i > from_i;
    if from_i.abs_diff(to_i) > 1 {
        m.broken.push(Broken {
            code: "step",
            said: Said::OneStep {
                key: key.into(),
                from: row.state.clone(),
                to: to.into(),
            },
        });
    }
    if forward {
        if let Some(b) = &row.blocked {
            m.broken.push(Broken {
                code: "blocked",
                said: Said::BlockedBy {
                    key: key.into(),
                    why: b.clone(),
                },
            });
        }
        if let Some(limit) = wip.get(to) {
            let n: u32 = c.query_row(
                "SELECT COUNT(*) FROM issues WHERE root = ?1 AND state = ?2 AND key <> ?3",
                params![root, to, key],
                |r| r.get(0),
            )?;
            if n >= *limit {
                // Kanban: an expedite may pass the limit — at most one over it per column
                if methods::expedite_passes_wip(&method) && row.cos == "expedite" && n == *limit {
                    m.notes.push(Said::Expedite {
                        state: to.into(),
                        limit: *limit,
                        count: n + 1,
                    });
                } else {
                    m.broken.push(Broken {
                        code: "wip",
                        said: Said::WipFull {
                            state: to.into(),
                            limit: *limit,
                            count: n,
                        },
                    });
                }
            }
        }
        if row.state == "todo" && methods::checks_dor_on_move(&method) {
            let open = dor_open(&dor, &row.dor_done);
            if !row.ready || !open.is_empty() {
                m.broken.push(Broken {
                    code: "dor",
                    said: Said::NotReady {
                        key: key.into(),
                        missing: open,
                    },
                });
            }
        }
        if to == "done" {
            let open: u32 = c.query_row(
                "SELECT COUNT(*) FROM acceptance WHERE root = ?1 AND key = ?2 AND done = 0",
                params![root, key],
                |r| r.get(0),
            )?;
            let dod_missing = (0..dod.len())
                .filter(|i| !row.dod_done.get(*i).copied().unwrap_or(false))
                .count();
            if open > 0 || dod_missing > 0 {
                m.broken.push(Broken {
                    code: "dod",
                    said: Said::NotDone {
                        key: key.into(),
                        criteria: open,
                        items: dod_missing as u32,
                    },
                });
            }
        }
        if to == "review" && row.state == "progress" && methods::test_first(&method) {
            if let Some(said) = tdd_gap(c, root, key)? {
                m.broken.push(Broken { code: "tdd", said });
            }
        }
    }
    Ok(m)
}

/// XP / Scrum + XP (Board B): the proof that Co-Dev's work on `key` was test-first. It applies to
/// issues with Co-Dev change sets (the data the IDE has; a human's own work is not seen). The
/// proof is a `tdd`/`red` row of the audit log — a `run_tests` that FAILED while the issue's
/// session had changed tests and nothing else yet (the Co-Dev host records it) — whose test files
/// are among the issue's accepted change sets (a test the human rejected proves nothing).
/// `None`: proven, or not applicable; `Some(why)` otherwise.
fn tdd_gap(c: &Connection, root: &str, key: &str) -> Result<Option<Said>, ProjectError> {
    let paths: std::collections::BTreeSet<String> = {
        let mut st =
            c.prepare("SELECT DISTINCT path FROM change_sets WHERE root = ?1 AND issue_key = ?2")?;
        let v = st
            .query_map(params![root, key], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        v
    };
    if paths.is_empty() {
        return Ok(None);
    }
    let reds: Vec<Option<String>> = {
        let mut st = c.prepare(
            "SELECT path FROM audit WHERE root = ?1 AND issue_key = ?2 AND event = 'tdd' AND outcome = 'red'",
        )?;
        let v = st
            .query_map(params![root, key], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        v
    };
    let proven = reds.iter().flatten().any(|p| {
        p.split('\n')
            .map(str::trim)
            .any(|f| !f.is_empty() && paths.contains(f))
    });
    Ok((!proven).then(|| Said::NoTestFirst {
        key: key.into(),
        red: !reds.is_empty(),
    }))
}

/// The DoD items a `finish_issue` report (toolset 10: `dod: [{index, item, met, evidence}]`)
/// left unanswered; `None` when all are answered, or when the report has no `dod` (a session of
/// an older toolset). An item answered for another text (the DoD changed) counts as unanswered.
fn unanswered_dod(report: &serde_json::Value, dod: &[String]) -> Option<Said> {
    let answers = report.get("dod")?.as_array().cloned().unwrap_or_default();
    let missing: Vec<String> = dod
        .iter()
        .enumerate()
        .filter(|(k, item)| {
            !answers.iter().any(|a| {
                a["index"].as_u64() == Some(*k as u64 + 1)
                    && a["item"].as_str().is_none_or(|t| t.trim() == item.trim())
                    && a["evidence"].as_str().is_some_and(|e| !e.trim().is_empty())
            })
        })
        .map(|(k, item)| format!("{} \"{item}\"", k + 1))
        .collect();
    (!missing.is_empty()).then_some(Said::DodUnanswered { items: missing })
}

/// Moves `key` and records it (`kind`: `moved` or `override`).
#[allow(clippy::too_many_arguments)]
fn do_move(
    c: &Connection,
    root: &str,
    actor: &str,
    now: i64,
    key: &str,
    from: &str,
    to: &str,
    kind: &str,
    note: Vec<Said>,
) -> Result<(), ProjectError> {
    c.execute(
        "UPDATE issues SET state = ?3, updated = ?4 WHERE root = ?1 AND key = ?2",
        params![root, key, to, now],
    )?;
    log(c, root, key, now, actor, kind, Some(from), Some(to), note)?;
    Ok(())
}

/// The flow rules (PROJ-02/03, Board B), checked before a move; `reason` overrides them.
fn move_issue(
    c: &Connection,
    root: &str,
    actor: &str,
    now: i64,
    key: &str,
    to: &str,
    reason: Option<&str>,
) -> Result<(), ProjectError> {
    one_of(to, &STATES, "estado")?;
    let m = move_check(c, root, key, to)?;
    if m.from == to {
        return Ok(());
    }
    let reason = reason.map(str::trim).filter(|r| !r.is_empty());
    if let Some(first) = m.broken.first() {
        if reason.is_none() {
            return Err(first.error());
        }
    }
    let mut note = match (m.broken.is_empty(), reason) {
        (false, Some(r)) => vec![Said::Exception {
            rules: m.broken.iter().map(|b| b.code.to_string()).collect(),
            reason: r.into(),
        }],
        _ => vec![],
    };
    note.extend(m.notes);
    let kind = if m.broken.is_empty() {
        "moved"
    } else {
        "override"
    };
    do_move(c, root, actor, now, key, &m.from, to, kind, note)
}

/// The project folder `root` relative to the workspace `dir` (`None`: `dir` itself).
fn project_in(dir: &str, root: &str) -> Option<String> {
    let p = std::path::Path::new(root)
        .strip_prefix(dir)
        .map(|p| p.display().to_string())
        .unwrap_or_else(|_| root.to_string());
    (!p.is_empty()).then_some(p)
}

fn guided_of(c: &Connection, root: &str) -> Result<bool, ProjectError> {
    Ok(c.query_row(
        "SELECT guided FROM projects WHERE root = ?1",
        params![root],
        |r| r.get::<_, bool>(0),
    )
    .optional()?
    .unwrap_or(true))
}

fn read_project(c: &Connection, root: &str) -> Result<Project, ProjectError> {
    #[allow(clippy::type_complexity)]
    let (key_prefix, method, iter_days, wip, dor, dod, checks): (
        String,
        String,
        u32,
        String,
        String,
        String,
        Option<String>,
    ) = c.query_row(
        "SELECT key_prefix, method, iter_days, wip, dor, dod, checks FROM projects WHERE root = ?1",
        params![root],
        |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
            ))
        },
    )?;
    let mut acc: BTreeMap<String, Vec<Criterion>> = BTreeMap::new();
    {
        let mut st =
            c.prepare("SELECT key, text, done FROM acceptance WHERE root = ?1 ORDER BY key, ord")?;
        for r in st.query_map(params![root], |r| {
            Ok((
                r.get::<_, String>(0)?,
                Criterion {
                    text: r.get(1)?,
                    done: r.get(2)?,
                },
            ))
        })? {
            let (k, cr) = r?;
            acc.entry(k).or_default().push(cr);
        }
    }
    let mut links: BTreeMap<String, Vec<Link>> = BTreeMap::new();
    {
        let mut st = c.prepare(
            "SELECT key, kind, ref, title, at FROM issue_links WHERE root = ?1 ORDER BY at DESC",
        )?;
        for r in st.query_map(params![root], |r| {
            Ok((
                r.get::<_, String>(0)?,
                Link {
                    kind: r.get(1)?,
                    reference: r.get(2)?,
                    title: r.get(3)?,
                    at: r.get(4)?,
                },
            ))
        })? {
            let (k, l) = r?;
            links.entry(k).or_default().push(l);
        }
    }
    let mut cs: BTreeMap<String, u32> = BTreeMap::new();
    {
        let mut st = c.prepare("SELECT issue_key, COUNT(*) FROM change_sets WHERE root = ?1 AND issue_key IS NOT NULL GROUP BY issue_key")?;
        for r in st.query_map(params![root], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
        })? {
            let (k, n) = r?;
            cs.insert(k, n);
        }
    }
    let mut since: BTreeMap<String, i64> = BTreeMap::new();
    {
        let mut st = c.prepare("SELECT key, MAX(at) FROM activity WHERE root = ?1 AND to_state IS NOT NULL GROUP BY key")?;
        for r in st.query_map(params![root], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
        })? {
            let (k, t) = r?;
            since.insert(k, t);
        }
    }
    let mut st = c.prepare(
        "SELECT key, title, kind, priority, points, assignee, pair, epic, cos, blocked, rank, state, sprint, ready, description, branch, dod_done, created, updated,
                story_as, story_want, story_so, scope, deps, ready_by, attempts, criteria_report, template_version, budget_usd,
                functional_by, functional_at, functional_note, dor_done, requirements, component
         FROM issues WHERE root = ?1 ORDER BY rank, key",
    )?;
    let issues = st
        .query_map(params![root], |r| {
            let key: String = r.get(0)?;
            let dod_done: String = r.get(16)?;
            let created: i64 = r.get(17)?;
            Ok(Issue {
                title: r.get(1)?,
                kind: r.get(2)?,
                priority: r.get(3)?,
                points: r.get(4)?,
                assignee: r.get(5)?,
                pair: r.get(6)?,
                epic: r.get(7)?,
                component: r.get(34)?,
                cos: r.get(8)?,
                blocked: r.get(9)?,
                rank: r.get(10)?,
                state: r.get(11)?,
                sprint: r.get(12)?,
                ready: r.get(13)?,
                description: r.get(14)?,
                branch: r.get(15)?,
                acceptance: acc.get(&key).cloned().unwrap_or_default(),
                dod_done: serde_json::from_str(&dod_done).unwrap_or_default(),
                dor_done: serde_json::from_str(&r.get::<_, String>(32)?).unwrap_or_default(),
                links: links.get(&key).cloned().unwrap_or_default(),
                change_sets: cs.get(&key).copied().unwrap_or(0),
                created,
                updated: r.get(18)?,
                since: since.get(&key).copied().unwrap_or(created),
                story_as: r.get(19)?,
                story_want: r.get(20)?,
                story_so: r.get(21)?,
                scope: serde_json::from_str(&r.get::<_, String>(22)?).unwrap_or_default(),
                requirements: serde_json::from_str(&r.get::<_, String>(33)?).unwrap_or_default(),
                deps: serde_json::from_str(&r.get::<_, String>(23)?).unwrap_or_default(),
                ready_by: r.get(24)?,
                attempts: r.get(25)?,
                criteria_report: r
                    .get::<_, Option<String>>(26)?
                    .and_then(|s| serde_json::from_str(&s).ok()),
                template_version: r.get(27)?,
                missing: vec![],
                budget_usd: r.get(28)?,
                spent_usd: 0.0,
                functional: match (
                    r.get::<_, Option<String>>(29)?,
                    r.get::<_, Option<i64>>(30)?,
                ) {
                    (Some(by), Some(at)) => Some(FunctionalApproval {
                        by,
                        at,
                        note: r.get::<_, Option<String>>(31)?.unwrap_or_default(),
                    }),
                    _ => None,
                },
                key,
            })
        })?
        .collect::<Result<Vec<Issue>, _>>()?;
    let states: HashMap<String, String> = issues
        .iter()
        .map(|i| (i.key.clone(), i.state.clone()))
        .collect();
    // RF-T03/T04: what Co-Dev spent on each issue — the real cost of its turns
    let mut spent: HashMap<String, f64> = HashMap::new();
    {
        let mut st = c.prepare(
            "SELECT issue_key, SUM(cost_usd) FROM audit WHERE root = ?1 AND issue_key IS NOT NULL AND cost_usd IS NOT NULL GROUP BY issue_key",
        )?;
        for r in st.query_map(params![root], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, f64>(1)?))
        })? {
            let (k, v) = r?;
            spent.insert(k, v);
        }
    }
    let dor_list: Vec<String> = serde_json::from_str(&dor).unwrap_or_default();
    let issues: Vec<Issue> = issues
        .into_iter()
        .map(|mut i| {
            i.missing = readiness(&i, &states, &dor_list);
            i.spent_usd = spent.get(&i.key).copied().unwrap_or(0.0);
            i
        })
        .collect();
    let sprints = {
        let mut st = c.prepare("SELECT id, name, goal, start, end, state, capacity, budget_usd, codevs FROM sprints WHERE root = ?1 ORDER BY start, id")?;
        let v = st
            .query_map(params![root], |r| {
                Ok(Sprint {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    goal: r.get(2)?,
                    start: r.get(3)?,
                    end: r.get(4)?,
                    state: r.get(5)?,
                    capacity: r.get(6)?,
                    budget_usd: r.get(7)?,
                    spent_usd: 0.0,
                    codevs: r.get(8)?,
                })
            })?
            .collect::<Result<Vec<Sprint>, _>>()?;
        v
    };
    let sprints: Vec<Sprint> = sprints
        .into_iter()
        .map(|mut sp: Sprint| {
            sp.spent_usd = issues
                .iter()
                .filter(|i| i.sprint.as_deref() == Some(sp.id.as_str()))
                .map(|i| i.spent_usd)
                .sum();
            sp
        })
        .collect();
    let releases = {
        let mut st = c.prepare(
            "SELECT version, date, goal, epic FROM releases WHERE root = ?1 ORDER BY date",
        )?;
        let v = st
            .query_map(params![root], |r| {
                Ok(Release {
                    version: r.get(0)?,
                    date: r.get(1)?,
                    goal: r.get(2)?,
                    epic: r.get(3)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        v
    };
    let retro = {
        let mut st = c.prepare(
            "SELECT id, sprint, kind, text, at FROM retro WHERE root = ?1 ORDER BY at, id",
        )?;
        let v = st
            .query_map(params![root], |r| {
                Ok(RetroNote {
                    id: r.get(0)?,
                    sprint: r.get(1)?,
                    kind: r.get(2)?,
                    text: r.get(3)?,
                    at: r.get(4)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        v
    };
    let inbox = {
        let mut st = c.prepare("SELECT id, title, kind, points, source, detail, created FROM inbox WHERE root = ?1 AND state = 'pending' ORDER BY created, id")?;
        let v = st
            .query_map(params![root], |r| {
                Ok(InboxItem {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    kind: r.get(2)?,
                    points: r.get(3)?,
                    source: r.get(4)?,
                    detail: r.get(5)?,
                    created: r.get(6)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        v
    };
    Ok(Project {
        root: root.to_string(),
        key_prefix,
        method,
        iter_days,
        wip: serde_json::from_str(&wip).unwrap_or_default(),
        dor: serde_json::from_str(&dor).unwrap_or_default(),
        dod: serde_json::from_str(&dod).unwrap_or_default(),
        checks: checks
            .and_then(|c| serde_json::from_str(&c).ok())
            .unwrap_or_default(),
        guided: guided_of(c, root)?,
        issues,
        sprints,
        releases,
        retro,
        inbox,
    })
}

/// Milliseconds → whole days (UTC), for the reports.
pub fn day_of(ms: i64) -> i64 {
    ms.div_euclid(DAY_MS)
}

#[cfg(test)]
mod portable_tests;
#[cfg(test)]
mod tests;
