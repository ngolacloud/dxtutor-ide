//! W4 (docs/v2/AUDIT-harness-2.md F5): an external agent over the Agent Client Protocol, writing THROUGH
//! the editor. The client is [`tutor_agent::acp`]; this is the host side of the IDE:
//!
//! - **Only the catalogue's ACP entry points run** ([`crate::agents::AcpSpec`]), found on the login shell's
//!   PATH, in the folder the person opened (never a worktree: the Dev follows the hunks in the editor of
//!   that folder). The UI names the agent; the program and its arguments are decided here.
//! - **Each `fs/write_text_file` is a review:** the change becomes hunks (the same events as a Co-Dev write,
//!   on `acp://event` with the run), waits for the person's decision per block ([`review`]) and only the
//!   accepted blocks reach the disk. Nothing outside the folder is read or written for the agent.
//! - **An edit the agent writes itself** (Claude Code's adapter never calls `fs/write_text_file`): the
//!   session asks before each edit ([`tutor_agent::acp::asking_mode`]) and the permission of an edit with
//!   its `diff` is the same review of hunks — every block accepted allows it, one rejected refuses it whole
//!   — and when the call ends the file is checked against what was accepted (a `notice` when it differs, or
//!   when an edit ended that nobody was asked about).
//! - **Every decision about blocks is audited** ([`crate::acp_audit`], ADR-0010 A2b) before anything reaches the
//!   disk; a change whose row cannot be written is refused.
//! - **Other permissions** (`session/request_permission`) go to the person ([`permission`]); the run never
//!   answers "always" by itself. Stopping a run refuses whatever was still waiting.
//! - **What the agent's own shell writes** (the client offers no terminal: the agent runs its commands itself)
//!   is reviewed after the fact (2026-12-22, the same idea as [`tutor_agent::bash_review`] for the Co-Dev's own
//!   `bash`): the working tree is captured when an `execute` call is announced or asks permission, and when the
//!   call ends every text file it changed is put back and proposed as hunks; only the accepted blocks stay. The
//!   agent learns it at the start of its next prompt ([`RunHost::take_notes`]). Not covered: a folder that is not
//!   a git repository, ignored files, and a command that runs before dxtutor hears of it — the UI says so. The
//!   command itself still runs outside dxtutor's sandbox, as the vendor's program with the person's credentials.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, LazyLock, Mutex};

use serde::Serialize;
use serde_json::{json, Value};
use tutor_agent::acp::{
    agent_commands, config_options, edit_of, is_command, option_for, takes_images, AgentCommand,
    Client, ConfigOption, EditReview, EditorWrites, Host, PendingEdit, PermissionOption, Prose,
    AUTH_REQUIRED_PREFIX,
};
use tutor_agent::agent::{AgentEvent, Decision, DeniedBy};
use tutor_agent::bash_review::{self, Before, Kept};
use tutor_agent::hunks::RejectedBy;
use tutor_agent::mcp::elicit::{self, Answer, Elicitor};
use tutor_agent::session::HistoryItem;
use tutor_agent::types::Image;

use crate::acp_audit::{Answered, Decided, DecisionLog, Reviewed};
use crate::acp_sessions::{Replay, REQUEST};
use crate::acp_tools::{Gate, Toolbox};
use crate::acp_turn::Turns;
use crate::acp_verify::{Commands, Next, Verifier};
use crate::agent_turns::{AcpUsage, Tally, TurnLog};
use crate::codev_agent::verify::Work;
use crate::codev_agent::HunkVerdict;

/// Where a run's events go (the app emits them on `acp://event`; the tests collect them).
pub type Emit = Arc<dyn Fn(Value) + Send + Sync>;

/// One accepted block of an ACP agent, as the Project links it to an issue (ADR-0010 G2a).
#[derive(Debug, Clone, PartialEq)]
pub struct Changed {
    pub call: String,
    pub hunk: String,
    /// relative to the folder
    pub path: String,
    pub start: usize,
    pub end: usize,
    pub added: usize,
    pub removed: usize,
}

/// Where the accepted blocks of a run that works on an issue go (the Project's change sets). `Err`: not linked —
/// a notice, never a refusal: the change itself was decided and audited.
pub type ChangeLog = Arc<dyn Fn(&[Changed]) -> Result<(), String> + Send + Sync>;

/// ADR-0010 G2b: before the blocks of a file are shown, the run claims the file (`run`, the path relative to
/// the folder it works in). `Err`: another open session holds it (or the claim could not be made) — the edit
/// is refused with that text.
pub type ClaimGate = Arc<dyn Fn(&str, &str) -> Result<(), String> + Send + Sync>;

/// ADR-0010 G2b: what happens when a run ends (`run`, and whether its worktree stays): its claims go back and a
/// clean worktree is removed, audited.
pub type CloseHook = Arc<dyn Fn(&str, bool) + Send + Sync>;

/// What a run tells the IDE: its events, the audit of what the person decided about the agent and, when it
/// works on an issue, the accepted blocks linked to it, the files it claims, the worktree it works in and what
/// its end does.
pub struct Wires {
    pub emit: Emit,
    pub log: DecisionLog,
    pub changes: Option<ChangeLog>,
    pub claims: Option<ClaimGate>,
    /// the worktree the run works in (ADR-0010 G2b; `None`: the folder itself)
    pub worktree: Option<PathBuf>,
    pub on_close: Option<CloseHook>,
    /// ADR-0010 G2c: the run only reads (the independent reviewer) — every write and every permission is refused
    /// by the host itself, audited, without asking anyone
    pub read_only: bool,
    /// ADR-0010 C1: what the person chose for this agent (its model…), applied to the new session
    pub options: BTreeMap<String, String>,
    /// where the agent's questions are shown (`codev-agent://elicit`); `None`: nobody to ask, the agent is told so
    pub asks: Option<crate::codev_elicit::Show>,
    /// the folder the person opened (`None`: the one the agent works in)
    pub folder: Option<PathBuf>,
    /// ADR-0010 A7: the agent's session to take up again (`None`: a new one)
    pub resume: Option<String>,
    /// ADR-0010 A7: the conversation is kept in the list of the ones that can be taken up again
    pub keep: bool,
    /// ADR-0010 A9: the dxtutor tools of this conversation (`None`: a plain one)
    pub tools: Option<Toolbox>,
    /// where the cost and the outcome of each turn are kept (`None`: nowhere)
    pub turns: Option<TurnLog>,
    /// ADR-0022: the workflow the person turned on, and the issue the run works on
    pub workflow: Option<(crate::workflows::Teller, Option<String>)>,
}

impl Wires {
    /// The wires of a run with only its events and its audit (the tests).
    #[cfg(test)]
    pub fn plain(emit: Emit, log: DecisionLog) -> Self {
        Wires {
            emit,
            log,
            changes: None,
            claims: None,
            worktree: None,
            on_close: None,
            read_only: false,
            options: BTreeMap::new(),
            asks: None,
            folder: None,
            resume: None,
            keep: false,
            tools: None,
            turns: None,
            workflow: None,
        }
    }
}

/// A write waiting for the person: its blocks and where the decision goes.
type Waiting = (Vec<String>, mpsc::Sender<Decision>);

/// The host of one run: the files side, the decisions it waits for and the agent's prose.
pub struct RunHost {
    run: String,
    label: String,
    writes: EditorWrites,
    emit: Emit,
    log: DecisionLog,
    changes: Option<ChangeLog>,
    claims: Option<ClaimGate>,
    read_only: bool,
    /// plan mode (`/plan`) of the turn that is running: a command that is not known to only read is refused
    planning: AtomicBool,
    /// the agent's questions to the person, on the same path as an MCP server's form
    elicitor: Option<Elicitor>,
    /// block → what the Project keeps of it, until the review it belongs to is decided (only with `changes`)
    metas: Mutex<HashMap<String, Changed>>,
    /// block → its lines, until the review it belongs to is decided
    ranges: Mutex<HashMap<String, String>>,
    /// call → (its hunks, where the decision goes)
    hunks: Mutex<HashMap<String, Waiting>>,
    /// permission request id → where the chosen option goes
    perms: Mutex<HashMap<String, mpsc::Sender<Option<String>>>>,
    prose: Mutex<Prose>,
    seq: AtomicU64,
    /// tool call → an accepted edit the agent has yet to write
    edits: Mutex<HashMap<String, PendingEdit>>,
    /// the tool calls the person was asked about
    asked: Mutex<HashSet<String>>,
    /// tool call → the file of an edit the agent announced
    edit_calls: Mutex<HashMap<String, String>>,
    /// tool call → what an announced edit said of itself, until it ends: a permission request is an update of that
    /// call and may leave out what was already said (Codex puts the `diff` only in the announcement)
    announced: Mutex<HashMap<String, Value>>,
    /// tool call → the title it was announced with, until it ends
    titles: Mutex<HashMap<String, String>>,
    /// `execute` call → the working tree before it ran (what its shell writes is reviewed when it ends)
    shells: Mutex<HashMap<String, Before>>,
    /// what the agent must hear at the start of its next prompt (what dxtutor did with its shell's writes)
    notes: Mutex<Vec<String>>,
    /// «this folder's shell writes cannot be reviewed» was said
    unreviewable: AtomicBool,
    /// what each turn changed (ADR-0010 A2e)
    turns: Turns,
    /// what the session lets the person choose now (the `session/new` answer, kept up to date)
    offered: Mutex<Value>,
    /// the commands the agent announced last
    commands: Mutex<Vec<AgentCommand>>,
    /// ADR-0010 A7: the conversation the agent replays while it loads its session: past turns, never reviewed again
    replay: Mutex<Option<Replay>>,
    /// what this turn changed with the person's yes, for its final check
    work: Mutex<Work>,
    /// block → its file (the check asks which files the accepted ones are of)
    files: Mutex<HashMap<String, String>>,
    /// what this turn did and what the agent says it used, for its row in «Cost & quality»
    tally: Mutex<Tally>,
    usage: Mutex<AcpUsage>,
}

impl RunHost {
    pub fn new(run: &str, label: &str, root: &Path, wires: Wires) -> Self {
        let elicitor = wires.asks.filter(|_| !wires.read_only).map(|show| {
            let session = Arc::new(std::sync::OnceLock::from(crate::codev_elicit::acp_session(
                run,
            )));
            crate::codev_elicit::elicitor(show, session, crate::codev_elicit::WAIT_AGENT)
        });
        RunHost {
            elicitor,
            run: run.into(),
            label: label.into(),
            writes: EditorWrites::new(root),
            emit: wires.emit,
            log: wires.log,
            changes: wires.changes,
            claims: wires.claims,
            read_only: wires.read_only,
            planning: AtomicBool::new(false),
            metas: Mutex::new(HashMap::new()),
            ranges: Mutex::new(HashMap::new()),
            hunks: Mutex::new(HashMap::new()),
            perms: Mutex::new(HashMap::new()),
            prose: Mutex::new(Prose::default()),
            seq: AtomicU64::new(0),
            edits: Mutex::new(HashMap::new()),
            asked: Mutex::new(HashSet::new()),
            edit_calls: Mutex::new(HashMap::new()),
            announced: Mutex::new(HashMap::new()),
            titles: Mutex::new(HashMap::new()),
            shells: Mutex::new(HashMap::new()),
            notes: Mutex::new(vec![]),
            unreviewable: AtomicBool::new(false),
            turns: Turns::new(run, root),
            offered: Mutex::new(Value::Null),
            commands: Mutex::new(vec![]),
            replay: Mutex::new(None),
            work: Mutex::new(Work::default()),
            files: Mutex::new(HashMap::new()),
            tally: Mutex::new(Tally::default()),
            usage: Mutex::new(AcpUsage::new(wires.resume.is_some())),
        }
    }

    /// The folder the agent works in.
    pub fn root(&self) -> &Path {
        self.writes.root()
    }

    /// What this turn did ([`Work`]).
    pub fn work<T>(&self, f: impl FnOnce(&mut Work) -> T) -> T {
        f(&mut self.work.lock().unwrap())
    }

    /// Something the agent hears before its next prompt.
    pub fn note(&self, text: String) {
        self.notes.lock().unwrap().push(format!("[dxtutor] {text}"));
    }

    /// An event of dxtutor itself in this conversation (its final check), not of the agent.
    pub fn engine(&self, e: &AgentEvent) {
        self.tally.lock().unwrap().observe(e, "");
        self.send("engine", json!({ "event": e }));
    }

    pub fn next_id(&self, what: &str) -> String {
        format!("{what}-{}", self.seq.fetch_add(1, Ordering::Relaxed) + 1)
    }

    /// May dxtutor run `command`, a check of the project? With `ask` the person answers (the reason is shown); without,
    /// the rules of the mode allowed it. Recorded before it runs: without the row it does not. `Err`: why not.
    pub fn own_check(
        &self,
        id: &str,
        tool: &str,
        command: &str,
        ask: Option<&str>,
    ) -> Result<(), String> {
        let what = format!("dxtutor's final check ({tool})");
        self.own(id, tool, command, ask, what)
    }

    /// ADR-0010 A9: may the agent call `tool`, one of dxtutor's own ([`crate::acp_tools`])? As [`RunHost::own_check`].
    pub fn own_call(
        &self,
        id: &str,
        tool: &str,
        shown: &str,
        ask: Option<&str>,
    ) -> Result<(), String> {
        let what = format!("dxtutor's tool ({tool})");
        self.own(id, tool, shown, ask, what)
    }

    fn own(
        &self,
        id: &str,
        tool: &str,
        command: &str,
        ask: Option<&str>,
        what: String,
    ) -> Result<(), String> {
        let option = |id: &str, name: &str, kind: &str| PermissionOption {
            option_id: id.into(),
            name: name.into(),
            kind: kind.into(),
        };
        let options = [
            option("y", "Allow", "allow_once"),
            option("n", "Reject", "reject_once"),
        ];
        let call = json!({ "toolCallId": id, "kind": tool, "title": command });
        let answer = match ask {
            None => Ok(Some("y".to_string())),
            Some(reason) => {
                let (tx, rx) = mpsc::channel();
                self.perms.lock().unwrap().insert(id.to_string(), tx);
                self.send(
                    "permission",
                    json!({ "request": id, "toolCall": call, "options": options, "own": reason }),
                );
                rx.recv()
            }
        };
        let chosen = options
            .iter()
            .find(|o| matches!(&answer, Ok(Some(a)) if a == &o.option_id));
        let mut row = Answered::of(&call, None, None, chosen, answer.is_err());
        row.kind = what;
        row.by_rule = ask.is_none();
        let allowed = row.allowed;
        let logged = (self.log)(&Decided::Permission(row));
        match logged {
            _ if !allowed => Err(crate::agents::text::refused()),
            Err(e) => Err(crate::board::text::audit_failed(&e)),
            Ok(()) => Ok(()),
        }
    }

    /// What the person may choose in this session now, and the agent's commands.
    fn offer(&self) -> Offer {
        Offer {
            options: config_options(&self.offered.lock().unwrap()),
            commands: self.commands.lock().unwrap().clone(),
            refused: vec![],
        }
    }

    /// Keeps what an update says of the options and of the commands, and tells the UI.
    fn offers(&self, update: &Value) {
        if let Some(c) = agent_commands(update) {
            *self.commands.lock().unwrap() = c;
        } else if update["sessionUpdate"] == "config_option_update"
            && update["configOptions"].is_array()
        {
            let mut o = self.offered.lock().unwrap();
            if !o.is_object() {
                *o = json!({});
            }
            o["configOptions"] = update["configOptions"].clone();
        } else {
            return;
        }
        self.send("offer", json!({ "offer": self.offer() }));
    }

    /// `path` relative to the folder (as the review says it).
    fn rel(&self, path: &str) -> String {
        path.strip_prefix(&*self.writes.root().to_string_lossy())
            .map(|r| r.trim_start_matches('/'))
            .unwrap_or(path)
            .to_string()
    }

    /// Announces the review of `call`'s blocks, waits for the person ([`RunHost::review`]) and records what was
    /// decided: without the row the change is refused. `whole`: the agent writes the edit itself, all or nothing.
    fn wait_review(
        &self,
        call: &str,
        hunks: Vec<String>,
        rel: &str,
        why: Option<String>,
        whole: bool,
        reason: String,
    ) -> Decision {
        let lines: Vec<String> = {
            let mut ranges = self.ranges.lock().unwrap();
            hunks.iter().filter_map(|h| ranges.remove(h)).collect()
        };
        // ADR-0010 G2b: a file another open session claimed is not changed here (the row says why)
        if let Some(claim) = &self.claims {
            if let Err(why) = claim(&self.run, rel) {
                {
                    let mut m = self.metas.lock().unwrap();
                    for h in &hunks {
                        m.remove(h);
                    }
                }
                let row = Reviewed {
                    path: rel.into(),
                    lines: (!lines.is_empty()).then(|| lines.join(",")),
                    accepted: 0,
                    rejected: hunks.len(),
                    outcome: "denied",
                    reason: Some(why.clone()),
                    cancelled: false,
                };
                let _ = (self.log)(&Decided::Review(row));
                self.send(
                    "notice",
                    json!({ "code": "claim_held", "path": rel, "error": why }),
                );
                return Decision::Deny(DeniedBy::Rule, why);
            }
        }
        // G2c: a run that only reads has nobody to review: what its own shell changed is refused, never waited on
        if self.read_only {
            {
                let mut m = self.metas.lock().unwrap();
                for h in &hunks {
                    m.remove(h);
                }
            }
            let row = Reviewed {
                path: rel.into(),
                lines: (!lines.is_empty()).then(|| lines.join(",")),
                accepted: 0,
                rejected: hunks.len(),
                outcome: "denied",
                reason: Some(crate::agents::text::only_reads()),
                cancelled: false,
            };
            let _ = (self.log)(&Decided::Review(row));
            return Decision::Deny(DeniedBy::Rule, crate::agents::text::only_reads());
        }
        let (tx, rx) = mpsc::channel();
        self.hunks
            .lock()
            .unwrap()
            .insert(call.to_string(), (hunks.clone(), tx));
        self.event(&AgentEvent::HunkReview {
            call: call.to_string(),
            hunks,
            reason,
            why,
            violations: vec![],
        });
        let decision = rx
            .recv()
            .unwrap_or_else(|_| Decision::Deny(DeniedBy::Rule, "the run stopped".into()));
        let metas: Vec<Changed> = {
            let accepted = match &decision {
                Decision::Hunks { accepted, .. } => accepted.clone(),
                _ => vec![],
            };
            let all = self.hunks_of(call, &accepted);
            let mut m = self.metas.lock().unwrap();
            all.iter()
                .filter_map(|h| m.remove(h).filter(|_| accepted.contains(h)))
                .collect()
        };
        let lines = (!lines.is_empty()).then(|| lines.join(","));
        let Some(row) = Reviewed::of(rel, lines, &decision, whole) else {
            return decision;
        };
        let cancelled = row.cancelled;
        let allowed = row.outcome != "denied";
        match (self.log)(&Decided::Review(row)) {
            Ok(()) => {
                if allowed {
                    self.link(&metas);
                }
                decision
            }
            // a stopped run is refused already
            Err(_) if cancelled => decision,
            Err(e) => Decision::Deny(
                DeniedBy::Rule,
                format!("the audit log could not record the decision: {e}"),
            ),
        }
    }

    /// A tool call ended: an accepted edit is checked against the disk; an edit nobody was asked about
    /// is said.
    fn call_ended(&self, update: &Value) {
        let Some(id) = update["toolCallId"].as_str() else {
            return;
        };
        let status = update["status"].as_str().unwrap_or("");
        if !matches!(status, "completed" | "failed") {
            return;
        }
        let title = self.titles.lock().unwrap().remove(id);
        let before = self.shells.lock().unwrap().remove(id);
        let path = self.edit_calls.lock().unwrap().remove(id);
        self.announced.lock().unwrap().remove(id);
        let asked = self.asked.lock().unwrap().remove(id);
        let pending = self.edits.lock().unwrap().remove(id);
        if let Some(p) = pending {
            let path = p.path().to_string();
            if let Err(rel) = self.writes.finish_edit(p, &mut |e| self.event(&e)) {
                self.send("notice", json!({ "code": "edit_differs", "path": rel }));
            }
            self.decided(&path);
        } else if let Some(path) = path {
            // an edit that ended without anyone being asked (the agent's own settings let it): what it wrote is
            // put back and proposed as blocks, like a command's; without git it can only be said
            match (asked, status, before) {
                // the tree was captured after the write (the agent wrote before dxtutor heard of the call): said
                (false, "completed", b)
                    if !b.as_ref().is_some_and(|b| {
                        self.shell_ended(title.as_deref().unwrap_or("an edit"), b, "edit")
                    }) =>
                {
                    self.send(
                        "notice",
                        json!({ "code": "edit_unreviewed", "path": self.rel(&path) }),
                    )
                }
                _ => {}
            }
        } else if let Some(b) = before {
            self.shell_ended(
                title
                    .as_deref()
                    .unwrap_or(&crate::agents::text::a_shell_command()),
                &b,
                "command",
            );
        }
    }

    /// The person decided `rel`: it is not a change of a command still open. An agent announces an edit and a command
    /// together (two tools of one message, A6.5): the command's «before» is from the announcement, without the edit.
    fn decided(&self, rel: &str) {
        for b in self.shells.lock().unwrap().values_mut() {
            b.found(self.writes.root(), rel);
        }
    }

    /// The reason a review of the agent's own change shows.
    fn wants(&self, rel: &str) -> String {
        crate::agents::text::wants_to_change(&self.label, rel)
    }

    /// An `execute` or `edit` call was announced or asks permission (`asks`): the working tree is captured before it
    /// runs — again when it asks, since other calls may have run after the announcement (an edit's is used only when
    /// it ends without anyone being asked).
    fn shell_started(&self, tool_call: &Value, asks: bool) {
        let (Some(id), Some(kind @ ("execute" | "edit"))) =
            (tool_call["toolCallId"].as_str(), tool_call["kind"].as_str())
        else {
            return;
        };
        if !asks && self.shells.lock().unwrap().contains_key(id) {
            return;
        }
        match Before::capture(self.writes.root()) {
            Some(b) => {
                self.shells.lock().unwrap().insert(id.to_string(), b);
            }
            // a large folder without git: nobody can say what the command wrote (said once per run; an edit nobody was
            // asked about is said when it ends, as before)
            None if kind == "execute" && !self.unreviewable.swap(true, Ordering::Relaxed) => {
                self.send(
                    "notice",
                    json!({ "code": "shell_unreviewable", "path": "" }),
                );
            }
            None => {}
        }
    }

    /// An `execute` call ended: each text file it changed is put back and proposed as hunks (the same review as
    /// the agent's edits, waited for here); the rest is kept and said. The agent hears it on its next prompt.
    /// `false` when it found nothing to review or keep.
    fn shell_ended(&self, title: &str, before: &Before, by: &str) -> bool {
        let root = self.writes.root().to_path_buf();
        let Some(mut changed) = bash_review::changes(before, &root) else {
            return false;
        };
        let refused = bash_review::refuse_brief(&mut changed, &root);
        if !refused.is_empty() {
            self.send(
                "notice",
                json!({ "code": "brief_refused", "path": tutor_brief::FILE }),
            );
        }
        let sorted = bash_review::sort(changed);
        let mut kept = sorted.kept;
        let mut reviewed = refused;
        let mut paths = vec![];
        let why = self.prose.lock().unwrap().why();
        for (path, old, new) in sorted.review {
            let Ok(abs) = tutor_agent::sandbox::resolve(&root, &path) else {
                continue;
            };
            if bash_review::restore(&abs, old.as_deref()).is_err() {
                kept.push((path, Kept::Binary));
                continue;
            }
            let reason = match by {
                "edit" => crate::agents::text::changed_unasked(&self.label, &path, title),
                _ => crate::agents::text::changed_by_shell(&self.label, &path, title),
            };
            let out = self.writes.write(
                &abs.display().to_string(),
                &new,
                &mut |e| self.event(&e),
                &mut |call, hunks| {
                    self.wait_review(call, hunks, &path, why.clone(), false, reason.clone())
                },
            );
            reviewed.push(match out {
                Ok(()) => format!("{path}: every block accepted, it holds what your command wrote"),
                // what the write says without its advice for a write of the agent's (this one was a command)
                Err(e) => {
                    let e = e.split(". The file does not hold").next().unwrap_or(&e);
                    let e = e.strip_prefix(&format!("{path}: ")).unwrap_or(e);
                    format!("{path}: {e}; it does not hold what your command wrote")
                }
            });
            self.decided(&path);
            paths.push(path);
        }
        if reviewed.is_empty() && kept.is_empty() {
            return false;
        }
        let kept_list: Vec<String> = kept
            .iter()
            .map(|(p, k)| format!("{p} ({})", k.label()))
            .collect();
        self.notes
            .lock()
            .unwrap()
            .push(shell_note(title, &reviewed, &kept, by));
        self.send(
            "notice",
            json!({ "code": "shell_reviewed", "by": by, "path": paths.join(", "), "kept": kept_list.join(", ") }),
        );
        true
    }

    /// What the agent must hear before its next prompt (taken once).
    pub fn take_notes(&self) -> Vec<String> {
        std::mem::take(&mut *self.notes.lock().unwrap())
    }

    fn send(&self, kind: &str, body: Value) {
        let mut v = json!({ "run": self.run, "kind": kind });
        if let (Some(o), Value::Object(b)) = (v.as_object_mut(), body) {
            o.extend(b);
        }
        (self.emit)(v);
    }

    fn event(&self, e: &AgentEvent) {
        // while planning the page refuses every block by itself: nobody judged them
        if !self.planning.load(Ordering::SeqCst) {
            self.tally.lock().unwrap().observe(e, "");
        }
        match e {
            AgentEvent::HunkApplied { hunk, .. } => {
                if let Some(f) = self.files.lock().unwrap().remove(hunk) {
                    self.work(|w| w.files.push(f));
                }
            }
            AgentEvent::HunkRejected { hunk, by, .. } => {
                self.files.lock().unwrap().remove(hunk);
                if *by == RejectedBy::Human {
                    self.work(|w| w.refused = true);
                }
            }
            AgentEvent::HunkStart {
                hunk,
                call,
                path,
                range,
                ..
            } => {
                self.files
                    .lock()
                    .unwrap()
                    .insert(hunk.clone(), self.rel(path));
                self.ranges
                    .lock()
                    .unwrap()
                    .insert(hunk.clone(), format!("{}-{}", range.start, range.end));
                if self.changes.is_some() {
                    self.metas.lock().unwrap().insert(
                        hunk.clone(),
                        Changed {
                            call: call.clone(),
                            hunk: hunk.clone(),
                            path: self.rel(path),
                            start: range.start,
                            end: range.end,
                            added: 0,
                            removed: 0,
                        },
                    );
                }
            }
            AgentEvent::HunkEnd { hunk, lines, .. } => {
                if let Some(m) = self.metas.lock().unwrap().get_mut(hunk) {
                    m.added = lines.added;
                    m.removed = lines.removed;
                }
            }
            _ => {}
        }
        self.send("hunk", json!({ "event": e }));
    }

    /// The blocks of `call` this host still keeps (the decided ones and the ones nobody decided, which count as
    /// rejected): all of them leave `metas` when the review ends.
    fn hunks_of(&self, call: &str, accepted: &[String]) -> Vec<String> {
        let mut v: Vec<String> = self
            .metas
            .lock()
            .unwrap()
            .iter()
            .filter(|(_, m)| m.call == call)
            .map(|(h, _)| h.clone())
            .collect();
        for h in accepted {
            if !v.contains(h) {
                v.push(h.clone());
            }
        }
        v
    }

    /// ADR-0010 G2a: the accepted blocks go to the issue the run works on; a failure is said, never fatal.
    fn link(&self, metas: &[Changed]) {
        let Some(changes) = &self.changes else { return };
        if metas.is_empty() {
            return;
        }
        if let Err(e) = changes(metas) {
            self.send("notice", json!({ "code": "change_unlinked", "error": e }));
        }
    }

    /// The person decided the blocks of `call`. The last decision about a block wins; a block without one
    /// counts as rejected; an unknown block is an error and leaves the review waiting.
    pub fn review(&self, call: &str, decisions: &[HunkVerdict]) -> Result<(), String> {
        let mut map = self.hunks.lock().unwrap();
        let (hunks, _) = map
            .get(call)
            .ok_or_else(|| crate::agents::text::no_change_waiting(call))?;
        if let Some(d) = decisions.iter().find(|d| !hunks.contains(&d.hunk)) {
            return Err(crate::agents::text::unknown_block(&d.hunk));
        }
        let mut accepted = vec![];
        let mut rejected = vec![];
        for h in hunks {
            match decisions.iter().rev().find(|d| &d.hunk == h) {
                Some(d) if d.accept => accepted.push(h.clone()),
                Some(d) => rejected.push((
                    h.clone(),
                    d.reason
                        .clone()
                        .filter(|r| !r.trim().is_empty())
                        .unwrap_or_else(|| "rejected".into()),
                )),
                None => rejected.push((h.clone(), "no decision".into())),
            }
        }
        let (_, tx) = map.remove(call).expect("checked above");
        tx.send(Decision::Hunks {
            accepted,
            rejected,
            provisional: false,
        })
        .map_err(|_| crate::agents::text::decision_late())
    }

    /// The person answered a permission request (`None`: refused / dismissed).
    pub fn permission(&self, request: &str, option: Option<String>) -> Result<(), String> {
        let tx = self
            .perms
            .lock()
            .unwrap()
            .remove(request)
            .ok_or_else(|| crate::agents::text::no_request_waiting(request))?;
        tx.send(option)
            .map_err(|_| crate::agents::text::answer_late())
    }

    /// Refuses everything still waiting (the run stops).
    pub fn abandon(&self) {
        crate::codev_elicit::cancel_session(&crate::codev_elicit::acp_session(&self.run));
        self.shells.lock().unwrap().clear();
        self.hunks.lock().unwrap().clear();
        self.perms.lock().unwrap().clear();
        self.edits.lock().unwrap().clear();
        self.announced.lock().unwrap().clear();
    }

    /// Keeps what an edit says of itself in its announcement and updates (a later one replaces an earlier one).
    fn announce(&self, update: &Value) {
        let Some(id) = update["toolCallId"].as_str() else {
            return;
        };
        let mut calls = self.announced.lock().unwrap();
        if update["kind"] == "edit" {
            calls.entry(id.to_string()).or_insert_with(|| json!({}));
        }
        if let Some(known) = calls.get_mut(id) {
            for k in ANNOUNCED {
                if said(&update[k]) {
                    known[k] = update[k].clone();
                }
            }
        }
    }

    /// The tool call of a permission request with what its announcement already said.
    fn whole_call(&self, tool_call: &Value) -> Value {
        let mut call = tool_call.clone();
        let calls = self.announced.lock().unwrap();
        let known = tool_call["toolCallId"].as_str().and_then(|i| calls.get(i));
        if let (Some(known), true) = (known, call.is_object()) {
            for k in ANNOUNCED {
                if !said(&call[k]) && said(&known[k]) {
                    call[k] = known[k].clone();
                }
            }
        }
        call
    }
}

/// In plan mode, the command of `call` when it is refused: one that is not known to only read or check (the Co-Dev's own
/// classifier), or that the agent does not say. `None`: not a command, or the person decides it, as always.
fn plan_refuses(call: &Value, root: &Path) -> Option<String> {
    if call["kind"] != "execute" {
        return None;
    }
    let input = &call["rawInput"]["command"];
    let quoted = |w: &str| format!("'{}'", w.replace('\'', r"'\''"));
    // the program and its arguments (Codex): each word quoted, so that `bash -lc "<script>"` keeps its whole script
    let line = match input.as_array() {
        Some(a) => a
            .iter()
            .filter_map(Value::as_str)
            .map(quoted)
            .collect::<Vec<_>>()
            .join(" "),
        None => input.as_str().unwrap_or("").to_string(),
    };
    let safe =
        tutor_agent::permissions::assess(&line, root).risk == tutor_agent::permissions::Risk::Safe;
    let shown = match input.as_array() {
        Some(a) => a
            .iter()
            .filter_map(Value::as_str)
            .collect::<Vec<_>>()
            .join(" "),
        None if line.trim().is_empty() => call["title"].as_str().unwrap_or("").to_string(),
        None => line,
    };
    (!safe).then_some(shown)
}

/// The fields of an edit's tool call a permission request may leave to its announcement.
const ANNOUNCED: [&str; 4] = ["kind", "content", "locations", "rawInput"];

/// A field that says something (absent, `null` and an empty list say nothing).
fn said(v: &Value) -> bool {
    !v.is_null() && v.as_array().is_none_or(|a| !a.is_empty())
}

impl Host for RunHost {
    fn read_text_file(
        &self,
        _session: &str,
        path: &str,
        line: Option<u64>,
        limit: Option<u64>,
    ) -> Result<String, String> {
        self.writes.read(path, line, limit)
    }

    fn write_text_file(&self, _session: &str, path: &str, content: &str) -> Result<(), String> {
        // the edit calls open now write through here, reviewed: none of them is «an edit nobody was asked about»
        {
            let open: Vec<String> = self.edit_calls.lock().unwrap().keys().cloned().collect();
            self.asked.lock().unwrap().extend(open);
        }
        let rel = self.rel(path);
        if self.read_only {
            // G2c: nothing reaches the disk; the row says what it tried
            let row = Reviewed {
                path: rel,
                lines: None,
                accepted: 0,
                rejected: 1,
                outcome: "denied",
                reason: Some(crate::agents::text::only_reads()),
                cancelled: false,
            };
            let _ = (self.log)(&Decided::Review(row));
            return Err(crate::agents::text::only_reads());
        }
        let why = self.prose.lock().unwrap().why();
        let out = self.writes.write(
            path,
            content,
            &mut |e| self.event(&e),
            &mut |call, hunks| {
                self.wait_review(call, hunks, &rel, why.clone(), false, self.wants(&rel))
            },
        );
        self.decided(&rel);
        out
    }

    fn elicits(&self) -> bool {
        self.elicitor.is_some()
    }

    /// A question of the agent (Claude Code's `AskUserQuestion`, or a form of one of its MCP servers): shown to the
    /// person, whose answer is checked against the form and audited where it is given (`codev_agent_elicit_reply`).
    fn elicit(&self, _session: &str, params: &Value) -> Result<Answer, String> {
        let ask = self.elicitor.as_ref().ok_or("nobody to ask")?;
        Ok(ask(&elicit::parse(&self.label, params)?))
    }

    fn request_permission(
        &self,
        _session: &str,
        tool_call: &Value,
        options: &[PermissionOption],
    ) -> Option<String> {
        let tool_call = &self.whole_call(tool_call);
        if let Some(id) = tool_call["toolCallId"].as_str() {
            self.asked.lock().unwrap().insert(id.to_string());
        }
        let command = self
            .planning
            .load(Ordering::SeqCst)
            .then(|| plan_refuses(tool_call, self.root()))
            .flatten();
        if let Some(command) = &command {
            // the protocol gives a refusal no words: the person is told (the agent was, by the plan's note)
            self.send("notice", json!({ "code": "plan_command", "path": command }));
        }
        if self.read_only || command.is_some() {
            // G2c: an edit or a command of the reviewer is refused once (never «always»), audited; so is a command
            // that may change something while the person has not approved the plan
            let reject = options.iter().find(|o| o.kind == "reject_once");
            let id = tool_call["toolCallId"].as_str().unwrap_or("");
            let row = Answered::of(
                tool_call,
                self.titles.lock().unwrap().get(id).cloned(),
                tool_call["locations"][0]["path"]
                    .as_str()
                    .map(|p| self.rel(p)),
                reject,
                reject.is_none(),
            );
            let row = Answered {
                by_rule: command.is_some(),
                ..row
            };
            let _ = (self.log)(&Decided::Permission(row));
            return reject.map(|o| o.option_id.clone());
        }
        // a command the agent will run itself: the tree before it, for the review when it ends
        self.shell_started(tool_call, true);
        // an edit the agent will write itself: the same review as a write, block by block
        if let Some(edit) = edit_of(tool_call) {
            let why = self.prose.lock().unwrap().why();
            let rel = self.rel(&edit.path);
            let review =
                self.writes
                    .review_edit(&edit, &mut |e| self.event(&e), &mut |call, hunks| {
                        self.wait_review(call, hunks, &rel, why.clone(), true, self.wants(&rel))
                    });
            match review {
                Ok(EditReview::Accepted(p)) => {
                    self.edits.lock().unwrap().insert(edit.call.clone(), p);
                    return option_for(options, true);
                }
                Ok(EditReview::Unchanged) => return option_for(options, true),
                Ok(EditReview::Refused) => return option_for(options, false),
                Ok(EditReview::Forbidden(why)) => {
                    self.send("notice", json!({ "code": "brief_refused", "path": rel }));
                    self.notes.lock().unwrap().push(why);
                    return option_for(options, false);
                }
                // cannot be shown as hunks: a plain permission, below
                Err(_) => {}
            }
        }
        let request = format!("perm-{}", self.seq.fetch_add(1, Ordering::Relaxed) + 1);
        let (tx, rx) = mpsc::channel();
        self.perms.lock().unwrap().insert(request.clone(), tx);
        self.send(
            "permission",
            json!({ "request": request, "toolCall": tool_call, "options": options }),
        );
        let answer = rx.recv();
        // only an option the agent offered, and never an "always" the person did not pick
        let picked = answer.as_ref().ok().and_then(|a| a.as_ref());
        let chosen = picked.and_then(|id| options.iter().find(|o| &o.option_id == id));
        let id = tool_call["toolCallId"].as_str().unwrap_or("");
        let row = Answered::of(
            tool_call,
            self.titles.lock().unwrap().get(id).cloned(),
            tool_call["locations"][0]["path"]
                .as_str()
                .map(|p| self.rel(p)),
            chosen,
            answer.is_err(),
        );
        let (allowed, title) = (row.allowed, row.title.clone());
        match (self.log)(&Decided::Permission(row)) {
            Err(error) if allowed => {
                // the protocol gives a refusal no words: the person is told
                self.send(
                    "notice",
                    json!({ "code": "permission_unrecorded", "path": title, "error": error }),
                );
                options
                    .iter()
                    .find(|o| o.kind == "reject_once")
                    .map(|o| o.option_id.clone())
            }
            // a refusal lets nothing happen, recorded or not
            _ => chosen.map(|o| o.option_id.clone()),
        }
    }

    fn update(&self, _session: &str, update: &Value) {
        if let Some(r) = self.replay.lock().unwrap().as_mut() {
            r.update(update);
            return self.offers(update);
        }
        self.usage.lock().unwrap().update(update);
        self.prose.lock().unwrap().update(update);
        self.announce(update);
        self.offers(update);
        if let (Some(id), Some(title)) = (update["toolCallId"].as_str(), update["title"].as_str()) {
            let mut titles = self.titles.lock().unwrap();
            titles.insert(id.to_string(), title.to_string());
        }
        if update["sessionUpdate"] == "tool_call" {
            self.shell_started(update, false);
        }
        if update["kind"] == "edit" {
            if let Some(id) = update["toolCallId"].as_str() {
                let path = update["locations"][0]["path"].as_str().unwrap_or("");
                self.edit_calls
                    .lock()
                    .unwrap()
                    .insert(id.to_string(), path.to_string());
            }
        }
        if update["sessionUpdate"] == "tool_call_update" {
            // the path comes in an update after the announcement (Claude Code's adapter)
            if let (Some(id), Some(path)) = (
                update["toolCallId"].as_str(),
                update["locations"][0]["path"].as_str(),
            ) {
                if let Some(p) = self.edit_calls.lock().unwrap().get_mut(id) {
                    *p = path.to_string();
                }
            }
            self.call_ended(update);
        }
        self.send("update", json!({ "update": update }));
    }
}

/// The agent's own options for a new session (2026-12-22), when its adapter documents them: Claude Code's
/// (`_meta.claudeCode.options.settings`, the SDK's `settings`, one layer above the person's own settings files,
/// which stay as they are) turns off the «Co-Authored-By: Claude…» trailer in commits and the line in PRs — the
/// person's commits carry no AI attribution unless they put it there. Nothing is written to their files.
pub fn session_meta(agent: &str) -> Option<Value> {
    (agent == "claude-code").then(|| {
        json!({ "claudeCode": { "options": { "settings": { "attribution": { "commit": "", "pr": "" } } } } })
    })
}

/// The words the agent reads before its next prompt: its shell changed project files, and dxtutor put them back
/// and asked the person (the protocol has no way to amend the command's result after the fact).
pub fn shell_note(title: &str, reviewed: &[String], kept: &[(String, Kept)], by: &str) -> String {
    let what = match by {
        "edit" => format!(
            "Your edit ({title}) was written without asking the person and changed project files"
        ),
        _ => format!("Your shell command ({title}) changed project files"),
    };
    let mut s =
        format!("[dxtutor] {what}. In this IDE code only changes through the editor's review:");
    if !reviewed.is_empty() {
        s.push_str(
            " these were put back and proposed to the person as blocks of lines; only what they accepted stayed:\n",
        );
        for r in reviewed {
            s.push_str(&format!("- {r}\n"));
        }
    }
    if !kept.is_empty() {
        s.push_str(" these stayed as the command left them (not reviewed):\n");
        for (p, k) in kept {
            s.push_str(&format!("- {p} ({})\n", k.label()));
        }
    }
    s.push_str(
        "Read those files again before changing them, and change files with your edit tool, never the shell.",
    );
    s
}

/// A running ACP agent.
pub struct Run {
    pub session: String,
    pub host: Arc<RunHost>,
    client: Client,
    /// the catalogue id and label (for a sign-in asked in the middle of a conversation)
    agent: String,
    label: String,
    /// the agent's ways to sign in, as `initialize` said
    methods: Vec<tutor_agent::acp::AuthMethod>,
    /// ADR-0010 G2b: the worktree it works in, and what its end does
    worktree: Option<PathBuf>,
    on_close: Option<CloseHook>,
    /// ADR-0010 A7: the folder the person opened, and whether the conversation is kept in the list
    folder: PathBuf,
    keep: bool,
    /// the agent takes images in a prompt
    images: bool,
    verifier: Verifier,
    /// ADR-0010 A9: the dxtutor tools it has, and what they are for
    gate: Option<Arc<Gate>>,
    scopes: Vec<String>,
    /// where the row of each turn goes, and what the person chose for the agent (its model, its effort)
    turns: Option<TurnLog>,
    workflow: Option<(crate::workflows::Teller, Option<String>)>,
    chosen: BTreeMap<String, String>,
}

/// A session that did not open leaves nothing listening.
struct Opening(Option<Arc<Gate>>);

impl Drop for Opening {
    fn drop(&mut self) {
        if let Some(g) = &self.0 {
            g.close();
        }
    }
}

/// ADR-0010 A1: an error that means «sign in first», for the UI: the prefix and a JSON object with the
/// agent, its label, the agent's own words and the ways it offers (the UI opens the vendor's program for
/// the sign-in; dxtutor never signs in itself). Any other error is returned as it came.
pub fn auth_refusal(
    agent: &str,
    label: &str,
    methods: &[tutor_agent::acp::AuthMethod],
    error: String,
) -> String {
    let Some(message) = error.strip_prefix(AUTH_REQUIRED_PREFIX) else {
        return error;
    };
    format!(
        "{AUTH_REQUIRED_PREFIX}{}",
        json!({"agent": agent, "label": label, "message": message, "methods": methods})
    )
}

static RUNS: LazyLock<Mutex<HashMap<String, Arc<Run>>>> = LazyLock::new(Default::default);
static NEXT: AtomicU64 = AtomicU64::new(0);

/// What the UI learns when a run starts.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Started {
    pub run: String,
    pub agent: String,
    pub label: String,
    /// the program and arguments that run (what the person approved)
    pub command: String,
    pub root: String,
    /// the agent's own name and version, when it says
    pub agent_info: Option<Value>,
    /// the person's choices for this agent that it did not take
    pub options_refused: Vec<RefusedOption>,
    /// ADR-0010 A7: the agent takes images in a message
    pub images: bool,
    /// ADR-0010 A7: a conversation taken up again, as the agent replayed it (empty: a new one, or it does not replay)
    pub history: Vec<HistoryItem>,
}

/// What an open session offers the person: the model and its options, as the agent announces them, and the
/// agent's own commands.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Offer {
    pub options: Vec<ConfigOption>,
    pub commands: Vec<AgentCommand>,
    /// the choices just asked for that the agent did not take
    pub refused: Vec<RefusedOption>,
}

/// A choice of the person ([`Wires::options`]) the agent did not take, and why.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RefusedOption {
    pub option: String,
    pub why: String,
}

/// The exact command line of the agent's ACP entry point (as the approval shows it).
pub fn command_line(agent: &str, path: &str) -> Result<(PathBuf, Vec<String>, String), String> {
    let s = crate::agents::spec(agent)?;
    let a = s.acp.ok_or_else(|| crate::agents::text::no_acp(s.label))?;
    let program = crate::agents::find_on(path, a.program)
        .ok_or_else(|| crate::agents::text::not_installed(a.program, a.install))?;
    let args: Vec<String> = a.args.iter().map(|x| x.to_string()).collect();
    let shown = std::iter::once(program.display().to_string())
        .chain(args.iter().cloned())
        .collect::<Vec<_>>()
        .join(" ");
    Ok((program, args, shown))
}

/// Starts `cmd` as the ACP agent `agent` (label `label`) in `root`: initialize, a new session with the MCP
/// servers `mcp` (ADR-0010 A4: the IDE's own, [`crate::mcp_serve`]).
pub fn start_with(
    agent: &str,
    label: &str,
    root: &Path,
    cmd: Command,
    shown: String,
    mut wires: Wires,
    mut mcp: Vec<tutor_agent::acp::McpStdio>,
) -> Result<Started, String> {
    if !root.is_absolute() || !root.is_dir() {
        return Err(crate::agents::text::not_a_folder(root.display()));
    }
    let root = root
        .canonicalize()
        .map_err(|e| format!("{}: {e}", root.display()))?;
    let id = format!("acp-{}", NEXT.fetch_add(1, Ordering::Relaxed) + 1);
    let (worktree, on_close) = (wires.worktree.clone(), wires.on_close.clone());
    let options = wires.options.clone();
    let turns = wires.turns.clone();
    let workflow = wires.workflow.clone();
    let folder = wires.folder.clone().unwrap_or_else(|| root.clone());
    let (resume, keep) = (wires.resume.clone(), wires.keep);
    if let Some(s) = &resume {
        // two programs on one conversation would write over each other
        let open = |r: &Arc<Run>| r.agent == agent && &r.session == s;
        if RUNS.lock().unwrap().values().any(open) {
            return Err(crate::agents::text::conversation_open());
        }
    }
    let tools = wires.tools.take();
    let scopes = tools.as_ref().map(|t| t.scopes.clone()).unwrap_or_default();
    let host = Arc::new(RunHost::new(&id, label, &root, wires));
    let mut opening = Opening(tools.map(|t| {
        mcp.iter_mut().for_each(|m| m.env.push(t.env()));
        t.serve(host.clone(), crate::codev_elicit::acp_session(&id))
    }));
    let client = Client::spawn(cmd, host.clone())?;
    let init = client
        .initialize()
        .inspect_err(|_| client.kill())
        .map_err(|e| auth_refusal(agent, label, &[], e))?;
    let methods = tutor_agent::acp::auth_methods(&init);
    let meta = session_meta(agent);
    let (session, opened) = match resume {
        Some(s) => {
            *host.replay.lock().unwrap() = Some(Replay::default());
            client
                .resume_session(&init, &s, &root, &mcp, meta.as_ref())
                .map(|r| (s, r))
        }
        None => client.open_session(&root, &mcp, meta.as_ref()),
    }
    .inspect_err(|_| client.kill())
    .map_err(|e| auth_refusal(agent, label, &methods, e))?;
    // a choice the agent no longer takes never stops the session: the person is told, and it runs with its own
    let (refused, now) = client.set_options(&session, &opened, &options);
    *host.offered.lock().unwrap() = now;
    let history = host.replay.lock().unwrap().take();
    let history = history.map(Replay::history).unwrap_or_default();
    let images = takes_images(&init);
    let options_refused = refused_options(refused);
    let run = Arc::new(Run {
        session,
        host,
        client,
        agent: agent.into(),
        label: label.into(),
        methods,
        worktree,
        on_close,
        folder,
        keep,
        images,
        verifier: Verifier::default(),
        gate: opening.0.take(),
        scopes,
        turns,
        workflow,
        chosen: options,
    });
    RUNS.lock().unwrap().insert(id.clone(), run);
    Ok(Started {
        run: id,
        agent: agent.into(),
        label: label.into(),
        command: shown,
        root: root.display().to_string(),
        agent_info: init.get("agentInfo").cloned(),
        options_refused,
        images,
        history,
    })
}

/// Starts the catalogue's ACP entry point of `agent` in `root`, with the login shell's environment. With `data`
/// (the app's data folder, where the Project store lives) the session gets the IDE's MCP server: the agent may
/// read the specification, the Project and git the way the Co-Dev does, every call audited (ADR-0010 A4).
///
/// With `issue` (ADR-0010 G2a: a Project issue the run works on) the accepted blocks are linked to it, as the
/// Co-Dev's are, and the files it changes are claimed (G2b): another open session's file is refused. With
/// `worktree` (G2b: the issue's worktree, resolved by the caller from the app's — never a path from the UI)
/// the agent runs there; the audit, the claims and the issue stay the folder's (`root`), and the end of the
/// run removes the worktree when it is clean. `resume` (A7): the agent's session to take up again.
#[allow(clippy::too_many_arguments)]
pub fn start(
    agent: &str,
    root: &Path,
    worktree: Option<&Path>,
    emit: Emit,
    asks: Option<crate::codev_elicit::Show>,
    data: Option<&Path>,
    issue: Option<&str>,
    resume: Option<String>,
    tools: Option<Toolbox>,
) -> Result<Started, String> {
    let issue = issue.map(str::trim).filter(|k| !k.is_empty());
    if worktree.is_some() && issue.is_none() {
        return Err(crate::agents::text::worktree_needs_issue());
    }
    let at = worktree.unwrap_or(root);
    let (cmd, shown, label) = entry_point(agent, at)?;
    // the IDE's tools read the folder's Project (the issue, the specification), whichever tree the agent edits
    let mcp = match (data, std::env::current_exe(), root.canonicalize()) {
        (Some(data), Ok(exe), Ok(root)) => {
            vec![crate::mcp_serve::session_server(&exe, &root, data, agent)]
        }
        _ => vec![],
    };
    if tools.is_some() && mcp.is_empty() {
        return Err(crate::agents::text::no_tools_server());
    }
    // the folder as the Project store knows it (the path the person opened)
    let log = crate::acp_audit::project_log(agent, root, data);
    let changes = issue.map(|k| crate::acp_audit::project_changes(agent, root, data, k));
    let claims = issue.map(|k| crate::acp_audit::project_claims(root, at, data, k));
    let on_close = issue.map(|_| crate::acp_audit::project_close(agent, root, worktree, data));
    // a conversation that draws the workflows does not follow the ones it is changing
    let drawing = tools
        .as_ref()
        .is_some_and(|t| t.scopes.iter().any(|s| s == "workflow"));
    let wires = Wires {
        emit,
        log,
        changes,
        claims,
        worktree: worktree.map(Path::to_path_buf),
        on_close,
        read_only: false,
        options: crate::agents_setup::chosen(agent),
        asks,
        folder: Some(root.to_path_buf()),
        resume,
        // a conversation on an issue starts again from the Project
        keep: issue.is_none(),
        tools,
        turns: crate::agent_turns::log_to(agent, root, data, issue),
        workflow: (!drawing).then(|| {
            let told = crate::workflows::teller(
                root.to_path_buf(),
                root.to_path_buf(),
                data.map(|d| d.join("board.sqlite3")),
                tutor_agent::trust::default_store(),
            );
            (told, issue.map(str::to_string))
        }),
    };
    start_with(agent, label, at, cmd, shown, wires, mcp)
}

/// The catalogue's ACP entry point of `agent`, to run in `at` with the login shell's environment: the command, the
/// line the approval shows, and the agent's label.
pub(crate) fn entry_point(
    agent: &str,
    at: &Path,
) -> Result<(Command, String, &'static str), String> {
    let env = crate::agents::env();
    let path = env.get("PATH").cloned().unwrap_or_default();
    let (program, args, shown) = command_line(agent, &path)?;
    let label = crate::agents::spec(agent)?.label;
    let mut cmd = Command::new(&program);
    cmd.args(&args).current_dir(at).env_clear();
    for (k, v) in env {
        cmd.env(k, v);
    }
    Ok((cmd, shown, label))
}

/// ADR-0010 G2c: the line the approval of a review shows for the reviewer on `agent` (its exact entry point).
pub fn reviewer_line(agent: &str) -> Result<String, String> {
    Ok(command_line(agent, &crate::agents::search_path())?.2)
}

/// ADR-0010 G2c: starts `agent` as the independent reviewer in `dir` (the candidate's temporary worktree): it only
/// reads — the host refuses every write and every permission itself, audited in `board` — and gets no MCP server
/// (it reads the tree it is in). `shown` must be the line the person approved ([`reviewer_line`]).
pub fn start_reviewer(
    agent: &str,
    dir: &Path,
    board: &Path,
    data: Option<&Path>,
    shown: &str,
    emit: Emit,
) -> Result<Started, String> {
    let (cmd, line, label) = entry_point(agent, dir)?;
    if line != shown.trim() {
        return Err(crate::agents::text::command_changed(&line));
    }
    let wires = Wires {
        emit,
        log: crate::acp_audit::project_log(agent, board, data),
        changes: None,
        claims: None,
        worktree: None,
        on_close: None,
        read_only: true,
        options: crate::agents_setup::chosen(agent),
        asks: None,
        folder: Some(board.to_path_buf()),
        resume: None,
        keep: false,
        tools: None,
        turns: crate::agent_turns::log_to(agent, board, data, None),
        workflow: None,
    };
    start_with(agent, label, dir, cmd, line, wires, vec![])
}

fn get(run: &str) -> Result<Arc<Run>, String> {
    RUNS.lock()
        .unwrap()
        .get(run)
        .cloned()
        .ok_or_else(|| crate::agents::text::not_running(run))
}

fn refused_options(refused: Vec<(String, String)>) -> Vec<RefusedOption> {
    refused
        .into_iter()
        .map(|(option, why)| RefusedOption { option, why })
        .collect()
}

/// What the run offers now, after setting `choose` (`option → value`; empty: only asks). It counts from the next
/// prompt on; what the agent does not take is said, never an error. The mode is not among the options
/// ([`tutor_agent::acp::config_options`]).
pub fn options(run: &str, choose: &BTreeMap<String, String>) -> Result<Offer, String> {
    let r = get(run)?;
    let mut refused = vec![];
    if !choose.is_empty() {
        let opened = r.host.offered.lock().unwrap().clone();
        let (no, now) = r.client.set_options(&r.session, &opened, choose);
        *r.host.offered.lock().unwrap() = now;
        refused = refused_options(no);
    }
    Ok(Offer {
        refused,
        ..r.host.offer()
    })
}

/// One prompt; blocks until the turn ends. The stop reason (`end_turn`, `cancelled`, `refusal`…).
pub fn prompt(run: &str, text: &str) -> Result<String, String> {
    turn(run, text, &[], None, false)
}

/// [`prompt`] with the images of the message and, with `checks`, the final check of what the person accepted
/// ([`crate::acp_verify`]). `planning`: the person has not approved the plan yet ([`plan_refuses`]).
pub fn turn(
    run: &str,
    text: &str,
    images: &[Image],
    checks: Option<&Commands>,
    planning: bool,
) -> Result<String, String> {
    let r = get(run)?;
    if !images.is_empty() && !r.images {
        return Err(crate::agents::text::no_images(&r.label));
    }
    r.verifier.cancel.store(false, Ordering::Relaxed);
    r.host.work(|w| *w = Work::default());
    r.host.planning.store(planning, Ordering::SeqCst);
    *r.host.tally.lock().unwrap() = Tally::default();
    // A2e: the files before and after the turn, whatever its end (a run that only reads changes nothing)
    let begun = if r.host.read_only {
        None
    } else {
        r.host.turns.begin()
    };
    if let Some(g) = &r.gate {
        g.begin(checks.map(|c| c.mode.as_str()));
    }
    let theirs: Vec<String> = {
        let c = r.host.commands.lock().unwrap();
        c.iter().map(|c| c.name.clone()).collect()
    };
    let asked = crate::acp_sessions::persons(text);
    let recipe = crate::acp_tools::recipe(&r.folder, &r.scopes, &theirs, asked);
    let ours = recipe.is_some();
    if let Some(recipe) = recipe {
        r.host.note(recipe);
    }
    if let Some(n) = r.workflow.as_ref().and_then(|(w, k)| w(k.as_deref())) {
        r.host.note(n);
    }
    let mut out = r.say(text, images, ours);
    if out.is_ok() && r.keep {
        let who = (r.agent.as_str(), r.session.as_str());
        if let Err(error) = crate::acp_sessions::note(who, r.host.root(), &r.scopes, text) {
            r.host
                .send("notice", json!({ "code": "not_kept", "error": error }));
        }
    }
    let (mut fixes, mut changed) = (0, 0);
    while let (Some(c), Ok("end_turn")) = (checks, out.as_deref()) {
        match r.verifier.check(&r.host, &r.folder, c, fixes, changed) {
            Next::Done => break,
            Next::Cancelled => out = Ok("cancelled".into()),
            Next::Fix(note) => {
                fixes += 1;
                changed = r.host.work(|w| w.files.len());
                out = r.say(&note, &[], false);
                if out.as_deref() != Ok("end_turn") {
                    r.verifier.fix_stopped(&r.host, c);
                }
            }
        }
    }
    if let Some(g) = &r.gate {
        g.end();
    }
    r.host.turns.end(begun);
    r.keep_turn(&out, checks, planning);
    out.map_err(|e| auth_refusal(&r.agent, &r.label, &r.methods, e))
}

impl Run {
    /// The row of the turn that ended ([`crate::agent_turns`]).
    fn keep_turn(&self, end: &Result<String, String>, checks: Option<&Commands>, planning: bool) {
        let mut row = self.host.tally.lock().unwrap().row();
        // the model the person chose, for an agent that does not name it
        let chosen = self.chosen.get("model").map_or("", String::as_str);
        self.host.usage.lock().unwrap().close(&mut row, chosen);
        let Some(log) = &self.turns else { return };
        row.session = crate::codev_elicit::acp_session(&self.host.run);
        row.effort = self.chosen.get("effort").cloned().unwrap_or_default();
        row.mode = match checks {
            _ if self.host.read_only => "review".into(),
            _ if planning => "plan".into(),
            Some(c) => c.mode.clone(),
            None => "manual".into(),
        };
        row.outcome = crate::agent_turns::acp_outcome(end).into();
        log(row);
    }

    /// One prompt of a turn, after what the agent must hear first. `ours`: a command of dxtutor, whose instructions
    /// go before it even if the agent has one with that name.
    fn say(&self, text: &str, images: &[Image], ours: bool) -> Result<String, String> {
        let r = self;
        // what dxtutor did with the shell's writes of the last turn goes first
        // (an agent's own command only works at the very start of the prompt: the notes wait for the next one)
        let notes = if !ours && is_command(text, &r.host.commands.lock().unwrap()) {
            vec![]
        } else {
            r.host.take_notes()
        };
        let text = if notes.is_empty() {
            text.to_string()
        } else {
            format!("{}\n\n{REQUEST}\n{text}", notes.join("\n\n"))
        };
        let answer = r.client.prompt_answer(&r.session, &text, images)?;
        r.host.usage.lock().unwrap().answered(&answer);
        Ok(tutor_agent::acp::stop_reason(&answer))
    }
}

/// ADR-0010 A2e: what the turn that just ended changed (given once).
pub fn turn_diff(run: &str) -> crate::acp_turn::Ended {
    get(run)?.host.turns.take()
}

/// ADR-0010 A2e: one file of a turn's diff.
pub fn turn_file(
    run: &str,
    turn: u32,
    tree: &str,
    path: &str,
) -> Result<tutor_agent::checkpoint::FileDiff, String> {
    // the pane keeps the line of a conversation that was closed
    get(run)
        .map_err(|_| crate::agents::text::diffs_gone())?
        .host
        .turns
        .file(turn, tree, path)
}

pub fn cancel(run: &str) -> Result<(), String> {
    let r = get(run)?;
    r.verifier.cancel.store(true, Ordering::Relaxed);
    if let Some(g) = &r.gate {
        g.end();
    }
    r.host.abandon();
    r.client.cancel(&r.session)
}

pub fn review(run: &str, call: &str, decisions: &[HunkVerdict]) -> Result<(), String> {
    get(run)?.host.review(call, decisions)
}

pub fn permission(run: &str, request: &str, option: Option<String>) -> Result<(), String> {
    get(run)?.host.permission(request, option)
}

/// Ends the run: whatever waited is refused and the agent's process is killed.
#[cfg(test)]
pub fn stop(run: &str) -> Result<(), String> {
    stop_keeping(run, false)
}

/// ADR-0010 G2b: [`stop`], and then the run's end ([`CloseHook`]): its claims go back and its worktree is
/// removed when clean — unless `keep_worktree` (the same issue starts again in it).
pub fn stop_keeping(run: &str, keep_worktree: bool) -> Result<(), String> {
    let r = RUNS
        .lock()
        .unwrap()
        .remove(run)
        .ok_or_else(|| crate::agents::text::not_running(run))?;
    r.verifier.cancel.store(true, Ordering::Relaxed);
    if let Some(g) = &r.gate {
        g.close();
    }
    r.host.abandon();
    r.client.kill();
    if let Some(close) = &r.on_close {
        close(run, keep_worktree);
    }
    Ok(())
}

/// Ends every run (the app exits). The worktrees stay: the next start of their issue finds them.
pub fn stop_all() {
    let runs: Vec<_> = RUNS.lock().unwrap().drain().collect();
    for (id, r) in runs {
        r.verifier.cancel.store(true, Ordering::Relaxed);
        if let Some(g) = &r.gate {
            g.close();
        }
        r.host.abandon();
        r.client.kill();
        if let Some(close) = &r.on_close {
            close(&id, true);
        }
    }
}

/// The claimant name of a run in the Project's file claims.
pub fn claimant(run: &str) -> String {
    format!("acp:{run}")
}

/// ADR-0010 G2b: is the claimant `session` (see [`claimant`]) a run of this process that is still open?
pub fn live_claimant(session: &str) -> bool {
    session
        .strip_prefix("acp:")
        .is_some_and(|run| RUNS.lock().unwrap().contains_key(run))
}

/// ADR-0010 G2b: the open run that works in the worktree at `top` (its claimant name), if any.
pub fn running_in(top: &Path) -> Option<String> {
    let top = std::fs::canonicalize(top).unwrap_or_else(|_| top.to_path_buf());
    RUNS.lock().unwrap().iter().find_map(|(id, r)| {
        let w = r.worktree.as_deref()?;
        let w = std::fs::canonicalize(w).unwrap_or_else(|_| w.to_path_buf());
        (w.starts_with(&top) || top.starts_with(&w)).then(|| claimant(id))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    type Rows = Arc<Mutex<Vec<Decided>>>;

    /// The wires of a test run: its events to `emit`, its audit rows collected.
    fn wires(emit: Emit) -> (Wires, Rows) {
        let rows = Rows::default();
        let r = rows.clone();
        let log: DecisionLog = Arc::new(move |x| {
            r.lock().unwrap().push(x.clone());
            Ok(())
        });
        (Wires::plain(emit, log), rows)
    }

    /// The rows of the decisions about blocks, and those of the plain permissions.
    fn split(rows: &Rows) -> (Vec<Reviewed>, Vec<Answered>) {
        let (mut r, mut p) = (vec![], vec![]);
        for d in rows.lock().unwrap().iter() {
            match d {
                Decided::Review(x) => r.push(x.clone()),
                Decided::Permission(x) => p.push(x.clone()),
            }
        }
        (r, p)
    }

    /// A fake ACP agent: answers initialize/session/new, and on a prompt explains itself, writes a file
    /// through the client, asks a permission, and ends the turn with what the client answered.
    const FAKE: &str = r#"
import json, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
nid = [1000]
def call(method, params):
    nid[0] += 1
    send({"jsonrpc": "2.0", "id": nid[0], "method": method, "params": params})
    while True:
        m = json.loads(sys.stdin.readline())
        if m.get("id") == nid[0] and "method" not in m:
            return m
for line in sys.stdin:
    m = json.loads(line)
    meth, p = m.get("method"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"protocolVersion": 1, "agentInfo": {"name": "fake", "version": "1"}}})
    elif meth == "session/new":
        cwd = p["cwd"]
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"sessionId": "s1"}})
    elif meth == "session/prompt":
        send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Fixing the greeting."}}}})
        send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": {"sessionUpdate": "tool_call", "toolCallId": "t1", "title": "edit", "kind": "edit"}}})
        w = call("fs/write_text_file", {"sessionId": "s1", "path": cwd + "/a.txt", "content": "hello\nworld\n"})
        perm = call("session/request_permission", {"sessionId": "s1", "toolCall": {"toolCallId": "t2", "title": "run tests"}, "options": [{"optionId": "y", "name": "Allow", "kind": "allow_once"}, {"optionId": "n", "name": "Reject", "kind": "reject_once"}]})
        ok = "error" not in w
        chosen = perm["result"]["outcome"].get("optionId", "none")
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"stopReason": "end_turn" if ok and chosen == "y" else "refusal"}})
"#;

    fn fake(root: &Path) -> Command {
        let mut c = Command::new("python3");
        c.arg("-c").arg(FAKE).current_dir(root);
        c
    }

    /// ADR-0010 A1: an agent that needs a sign-in — it refuses `session/new` (and, once signed in, a
    /// prompt that says so in its own words) until the file `signed-in` exists in the folder.
    const NEEDS_SIGN_IN: &str = r#"
import json, os, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
for line in sys.stdin:
    m = json.loads(line)
    meth, p = m.get("method"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"protocolVersion": 1,
            "authMethods": [{"id": "vendor-login", "name": "Log in with your account"}]}})
    elif meth == "session/new":
        cwd = p["cwd"]
        if os.path.exists(os.path.join(cwd, "signed-in")):
            send({"jsonrpc": "2.0", "id": m["id"], "result": {"sessionId": "s1"}})
        else:
            send({"jsonrpc": "2.0", "id": m["id"], "error": {"code": -32000, "message": "Authentication required"}})
    elif meth == "session/prompt":
        send({"jsonrpc": "2.0", "id": m["id"], "error": {"code": -32603, "message": "Invalid API key · Please run /login"}})
"#;

    /// An agent that announces its commands and its options (the effort depends on the model), and ends each
    /// prompt with its model, its effort and the first line it was sent.
    const OFFERS: &str = r#"
import json, sys
model, effort = "a", "low"
def send(m):
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", **m}) + "\n"); sys.stdout.flush()
def update(u):
    send({"method": "session/update", "params": {"sessionId": "s1", "update": u}})
def opts():
    return [{"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "default", "options": [{"value": "default", "name": "Ask"}, {"value": "auto", "name": "Auto"}]},
        {"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": model, "options": [{"value": "a", "name": "A"}, {"value": "b", "name": "B", "description": "the big one"}]},
        {"id": "effort", "name": "Effort", "category": "thought_level", "type": "select", "currentValue": effort, "options": [{"value": v, "name": v} for v in (["low", "max"] if model == "b" else ["low"])]}]
for line in sys.stdin:
    m = json.loads(line)
    meth, p, r = m["method"], m.get("params", {}), {}
    if meth == "initialize": r = {"protocolVersion": 1}
    elif meth == "session/new": r = {"sessionId": "s1", "configOptions": opts()}
    elif meth == "session/set_config_option":
        if p["configId"] == "model": model = p["value"]
        else: effort = p["value"]
        r = {"configOptions": opts()}
    elif meth == "session/prompt":
        text = p["prompt"][0]["text"]
        if text == "switch":
            model, effort = "a", "low"
            update({"sessionUpdate": "config_option_update", "configOptions": opts()})
        r = {"stopReason": "/".join([model, effort, text.split("\n")[0]])}
    send({"id": m["id"], "result": r})
    if meth == "session/new":
        update({"sessionUpdate": "available_commands_update", "availableCommands": [{"name": "review", "description": "Review", "input": {"hint": "a PR"}}]})
"#;

    #[test]
    fn the_model_and_the_effort_change_in_an_open_session_and_the_agents_commands_reach_the_ui() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        let seen: Arc<Mutex<Vec<Value>>> = Arc::default();
        let sink = seen.clone();
        let emit: Emit = Arc::new(move |v| sink.lock().unwrap().push(v));
        let mut cmd = Command::new("python3");
        cmd.arg("-c").arg(OFFERS).current_dir(dir.path());
        let s = start_with(
            "x",
            "X",
            dir.path(),
            cmd,
            "fake".into(),
            wires(emit).0,
            vec![],
        )
        .unwrap();
        let pick = |list: &[(&str, &str)]| -> BTreeMap<String, String> {
            list.iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect()
        };
        let current = |o: &Offer| -> Vec<(String, String)> {
            o.options
                .iter()
                .map(|x| (x.id.clone(), x.current.clone()))
                .collect()
        };
        let pairs = |list: [(&str, &str); 2]| list.map(|(k, v)| (k.to_string(), v.to_string()));
        // the mode is never offered
        let o = options(&s.run, &BTreeMap::new()).unwrap();
        assert_eq!(current(&o), pairs([("model", "a"), ("effort", "low")]));

        // the choice counts from the next prompt on, the model before its effort; a mode is refused
        let o = options(
            &s.run,
            &pick(&[("effort", "max"), ("model", "b"), ("mode", "auto")]),
        )
        .unwrap();
        assert_eq!(current(&o), pairs([("model", "b"), ("effort", "max")]));
        assert_eq!(o.refused.len(), 1);
        assert_eq!(o.refused[0].option, "mode");
        assert_eq!(prompt(&s.run, "hi").unwrap(), "b/max/hi");

        // by now the agent announced its commands: the UI heard of them and can ask again
        let o = options(&s.run, &BTreeMap::new()).unwrap();
        assert_eq!(o.commands[0].name, "review");
        assert_eq!(o.commands[0].hint.as_deref(), Some("a PR"));
        assert!(seen
            .lock()
            .unwrap()
            .iter()
            .any(|v| v["kind"] == "offer" && v["offer"]["commands"][0]["name"] == "review"));

        // a command goes alone, at the start of the prompt; what dxtutor had to say waits for the next one
        let host = get(&s.run).unwrap().host.clone();
        host.notes.lock().unwrap().push("[dxtutor] note".into());
        assert_eq!(prompt(&s.run, "/review 12").unwrap(), "b/max//review 12");
        assert_eq!(prompt(&s.run, "next").unwrap(), "b/max/[dxtutor] note");

        // the agent changed its own model: what the UI shows follows
        prompt(&s.run, "switch").unwrap();
        let o = options(&s.run, &BTreeMap::new()).unwrap();
        assert_eq!(current(&o), pairs([("model", "a"), ("effort", "low")]));
        stop(&s.run).unwrap();
        assert!(options(&s.run, &BTreeMap::new()).is_err());
    }

    #[test]
    fn a_sign_in_is_asked_with_the_agent_and_its_ways_and_never_done_here() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        let cmd = || {
            let mut c = Command::new("python3");
            c.arg("-c").arg(NEEDS_SIGN_IN).current_dir(dir.path());
            c
        };
        let emit: Emit = Arc::new(|_| {});
        let e = start_with(
            "gemini-cli",
            "Gemini CLI",
            dir.path(),
            cmd(),
            "fake".into(),
            wires(emit.clone()).0,
            vec![],
        )
        .unwrap_err();
        let body: Value =
            serde_json::from_str(e.strip_prefix(AUTH_REQUIRED_PREFIX).unwrap()).unwrap();
        assert_eq!(body["agent"], "gemini-cli");
        assert_eq!(body["label"], "Gemini CLI");
        assert_eq!(body["message"], "Authentication required");
        assert_eq!(body["methods"][0]["id"], "vendor-login");

        // signed in (in the vendor's program): the session opens; the token expiring mid-conversation is
        // the same refusal, with the agent
        std::fs::write(dir.path().join("signed-in"), "").unwrap();
        let s = start_with(
            "gemini-cli",
            "Gemini CLI",
            dir.path(),
            cmd(),
            "fake".into(),
            wires(emit).0,
            vec![],
        )
        .unwrap();
        let e = prompt(&s.run, "hi").unwrap_err();
        let body: Value =
            serde_json::from_str(e.strip_prefix(AUTH_REQUIRED_PREFIX).unwrap()).unwrap();
        assert_eq!(body["agent"], "gemini-cli");
        assert!(body["message"].as_str().unwrap().contains("/login"));
        stop(&s.run).unwrap();
        // any other error goes as it came
        assert_eq!(auth_refusal("a", "A", &[], "boom".into()), "boom");
    }

    #[test]
    fn a_write_waits_for_the_person_and_only_the_accepted_reaches_the_disk() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.txt"), "hello\nthere\n").unwrap();
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let emit: Emit = Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        });
        let (wires, rows) = wires(emit);
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            fake(dir.path()),
            "fake".into(),
            wires,
            vec![],
        )
        .unwrap();
        assert_eq!(started.agent_info.as_ref().unwrap()["name"], "fake");
        let run = started.run.clone();
        let turn = std::thread::spawn(move || prompt(&run, "fix it"));
        // the review arrives with the agent's own words as its why; nothing is on disk yet
        let mut review = None;
        let mut updates = 0;
        while review.is_none() {
            let v = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
            assert_eq!(v["run"], started.run);
            match v["kind"].as_str().unwrap() {
                "update" => updates += 1,
                "hunk" if v["event"]["kind"] == "hunk_review" => review = Some(v["event"].clone()),
                _ => {}
            }
        }
        assert!(updates >= 2);
        let review = review.unwrap();
        assert_eq!(review["why"], "Fixing the greeting.");
        assert!(review["reason"].as_str().unwrap().contains("a.txt"));
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "hello\nthere\n"
        );
        let call = review["call"].as_str().unwrap().to_string();
        let hunks: Vec<String> = review["hunks"]
            .as_array()
            .unwrap()
            .iter()
            .map(|h| h.as_str().unwrap().to_string())
            .collect();
        // an unknown block is refused and the review keeps waiting; nothing decided, nothing recorded
        assert!(review_err(&started.run, &call, "nope"));
        assert!(rows.lock().unwrap().is_empty());
        let verdicts: Vec<HunkVerdict> = hunks
            .iter()
            .map(|h| HunkVerdict {
                hunk: h.clone(),
                accept: true,
                reason: None,
            })
            .collect();
        review_ok(&started.run, &call, &verdicts);
        // then the permission: the person allows once
        let perm = loop {
            let v = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
            if v["kind"] == "permission" {
                break v;
            }
        };
        assert_eq!(perm["options"].as_array().unwrap().len(), 2);
        permission(
            &started.run,
            perm["request"].as_str().unwrap(),
            Some("y".into()),
        )
        .unwrap();
        assert_eq!(turn.join().unwrap().unwrap(), "end_turn");
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "hello\nworld\n"
        );
        // ADR-0010 A2b: the decision is one row of the audit log
        let (rows, permissions) = split(&rows);
        assert_eq!(rows.len(), 1, "{rows:?}");
        // and A2c: so is the answer to the permission
        assert_eq!(permissions.len(), 1, "{permissions:?}");
        let p = &permissions[0];
        assert_eq!(
            (p.title.as_str(), p.option.as_deref(), p.allowed),
            ("run tests", Some("Allow (allow_once)"), true)
        );
        assert_eq!(
            (rows[0].path.as_str(), rows[0].outcome, rows[0].rejected),
            ("a.txt", "allowed", 0)
        );
        assert_eq!(rows[0].lines.as_deref(), Some("2-2"));
        stop(&started.run).unwrap();
        assert!(prompt(&started.run, "again").is_err());
    }

    /// An agent that asks a question when the client says it can answer, and says in its prose what came back.
    const ASKS: &str = r#"
import json, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
can = False
for line in sys.stdin:
    m = json.loads(line)
    meth, mid, p = m.get("method"), m.get("id"), m.get("params", {})
    if meth == "initialize":
        can = p["clientCapabilities"].get("elicitation") == {"form": {}}
        send({"jsonrpc": "2.0", "id": mid, "result": {"protocolVersion": 1}})
    elif meth == "session/new":
        send({"jsonrpc": "2.0", "id": mid, "result": {"sessionId": "s1"}})
    elif meth == "session/prompt":
        send({"jsonrpc": "2.0", "id": 900, "method": "elicitation/create", "params": {"mode": "form", "sessionId": "s1", "message": "Which database?",
            "requestedSchema": {"type": "object", "properties": {"question_0": {"type": "string", "oneOf": [{"const": "SQLite", "title": "SQLite", "description": "one file"}]},
                "question_0_custom": {"type": "string"}}}}})
        r = json.loads(sys.stdin.readline())
        got = json.dumps({"can": can, "answer": r.get("result"), "refused": "error" in r}, sort_keys=True)
        send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": got}}}})
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
"#;

    /// Runs [`ASKS`] for one turn; `on` gets each question shown. What the agent heard.
    fn question_turn(asks: bool, read_only: bool, on: fn(Value)) -> (Value, usize) {
        let dir = tempfile::tempdir().unwrap();
        let mut cmd = Command::new("python3");
        cmd.arg("-c").arg(ASKS).current_dir(dir.path());
        let seen: Arc<Mutex<Vec<Value>>> = Default::default();
        let shown: Arc<Mutex<usize>> = Default::default();
        let sink = seen.clone();
        let (mut w, _rows) = wires(Arc::new(move |v| sink.lock().unwrap().push(v)));
        w.read_only = read_only;
        let count = shown.clone();
        w.asks = asks.then(|| -> crate::codev_elicit::Show {
            Arc::new(move |v| {
                *count.lock().unwrap() += 1;
                on(v);
            })
        });
        let run = start_with(
            "claude",
            "Claude Code",
            dir.path(),
            cmd,
            "claude".into(),
            w,
            vec![],
        )
        .unwrap()
        .run;
        assert_eq!(prompt(&run, "go").unwrap(), "end_turn");
        stop(&run).ok();
        let said = seen
            .lock()
            .unwrap()
            .iter()
            .filter_map(|v| v["update"]["content"]["text"].as_str().map(String::from))
            .collect::<String>();
        let n = *shown.lock().unwrap();
        (serde_json::from_str(&said).unwrap(), n)
    }

    #[test]
    fn a_question_of_the_agent_is_shown_in_its_conversation_and_the_answer_goes_back() {
        let (heard, shown) = question_turn(true, false, |v| {
            let session = v["session"].as_str().unwrap();
            assert!(session.starts_with("codev-acp:"), "{session}");
            assert_eq!(v["server"], "Claude Code");
            assert_eq!(v["fields"][0]["hints"]["SQLite"], "one file");
            let id = v["request"].as_str().unwrap();
            // an answer that is not one of the choices is refused and the question stays open
            assert!(crate::codev_elicit::reply(
                id,
                "accept",
                Some(&json!({"question_0": "Oracle"}))
            )
            .is_err());
            let d =
                crate::codev_elicit::reply(id, "accept", Some(&json!({"question_0": "SQLite"})))
                    .unwrap()
                    .unwrap();
            assert!(d.agent);
        });
        assert_eq!(shown, 1);
        assert_eq!(
            heard,
            json!({"can": true, "refused": false, "answer": {"action": "accept", "content": {"question_0": "SQLite"}}})
        );
    }

    #[test]
    fn stopping_the_turn_cancels_the_open_question() {
        let (heard, _) = question_turn(true, false, |v| {
            let run = v["session"]
                .as_str()
                .unwrap()
                .trim_start_matches("codev-acp:")
                .to_string();
            get(&run).unwrap().host.abandon();
        });
        assert_eq!(heard["answer"], json!({"action": "cancel"}));
    }

    #[test]
    fn a_run_that_only_reads_or_has_no_window_offers_no_questions() {
        for (asks, read_only) in [(true, true), (false, false)] {
            let (heard, shown) = question_turn(asks, read_only, |_| {});
            assert_eq!(
                heard,
                json!({"can": false, "refused": true, "answer": null})
            );
            assert_eq!(shown, 0);
        }
    }

    /// ADR-0010 G2a: one turn of the fake agent on an issue — the block of `a.txt` decided `accept`, the permission
    /// allowed — with `changes` as where the accepted blocks go. The events of the run.
    fn issue_turn(accept: bool, changes: ChangeLog) -> (tempfile::TempDir, Vec<Value>) {
        issue_turn_with(accept, changes, None, None)
    }

    /// [`issue_turn`] with the claims and the end of the run (ADR-0010 G2b).
    fn issue_turn_with(
        accept: bool,
        changes: ChangeLog,
        claims: Option<ClaimGate>,
        on_close: Option<CloseHook>,
    ) -> (tempfile::TempDir, Vec<Value>) {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.txt"), "hello\nthere\n").unwrap();
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let emit: Emit = Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        });
        let (mut wires, _) = wires(emit);
        wires.changes = Some(changes);
        wires.claims = claims;
        wires.on_close = on_close;
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            fake(dir.path()),
            "fake".into(),
            wires,
            vec![],
        )
        .unwrap();
        let run = started.run.clone();
        let turn = std::thread::spawn(move || prompt(&run, "fix it"));
        let mut seen = vec![];
        loop {
            let v = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
            seen.push(v.clone());
            if v["kind"] == "hunk" && v["event"]["kind"] == "hunk_review" {
                let call = v["event"]["call"].as_str().unwrap().to_string();
                let verdicts: Vec<HunkVerdict> = v["event"]["hunks"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|h| HunkVerdict {
                        hunk: h.as_str().unwrap().to_string(),
                        accept,
                        reason: (!accept).then(|| "no".into()),
                    })
                    .collect();
                review_ok(&started.run, &call, &verdicts);
            }
            if v["kind"] == "permission" {
                permission(
                    &started.run,
                    v["request"].as_str().unwrap(),
                    Some("y".into()),
                )
                .unwrap();
                break;
            }
        }
        // a refused write ends the fake's turn with `refusal`
        let end = turn.join().unwrap().unwrap();
        assert!(["end_turn", "refusal"].contains(&end.as_str()), "{end}");
        while let Ok(v) = rx.recv_timeout(std::time::Duration::from_millis(200)) {
            seen.push(v);
        }
        stop(&started.run).unwrap();
        (dir, seen)
    }

    #[test]
    fn on_an_issue_the_accepted_blocks_are_linked_to_it_and_the_rejected_are_not() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let linked: Arc<Mutex<Vec<Changed>>> = Arc::default();
        let l = linked.clone();
        let changes: ChangeLog = Arc::new(move |c| {
            l.lock().unwrap().extend_from_slice(c);
            Ok(())
        });
        let (dir, _) = issue_turn(true, changes.clone());
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "hello\nworld\n"
        );
        let got = linked.lock().unwrap().clone();
        assert_eq!(got.len(), 1, "{got:?}");
        assert_eq!(
            (
                got[0].path.as_str(),
                got[0].start,
                got[0].end,
                got[0].added,
                got[0].removed
            ),
            ("a.txt", 2, 2, 1, 1)
        );
        // refused: nothing to link
        linked.lock().unwrap().clear();
        let (dir, _) = issue_turn(false, changes);
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "hello\nthere\n"
        );
        assert!(linked.lock().unwrap().is_empty());
    }

    #[test]
    fn g2b_a_file_another_session_claimed_is_not_shown_nor_changed_and_the_run_end_gives_its_claims_back(
    ) {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let asked: Arc<Mutex<Vec<(String, String)>>> = Arc::default();
        let a = asked.clone();
        let claims: ClaimGate = Arc::new(move |run, rel| {
            a.lock().unwrap().push((run.to_string(), rel.to_string()));
            assert!(
                live_claimant(&claimant(run)),
                "the run holds its claims while it is open"
            );
            Err(format!("{rel} está reservado pela sessão Co-Dev v2-1"))
        });
        let closed: Arc<Mutex<Vec<(String, bool)>>> = Arc::default();
        let c = closed.clone();
        let on_close: CloseHook =
            Arc::new(move |run, keep| c.lock().unwrap().push((run.into(), keep)));
        let changes: ChangeLog = Arc::new(|_| panic!("nothing accepted, nothing linked"));
        let (dir, seen) = issue_turn_with(true, changes, Some(claims), Some(on_close));
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "hello\nthere\n"
        );
        assert_eq!(
            asked
                .lock()
                .unwrap()
                .iter()
                .map(|x| x.1.as_str())
                .collect::<Vec<_>>(),
            ["a.txt"]
        );
        assert!(
            !seen
                .iter()
                .any(|v| v["kind"] == "hunk" && v["event"]["kind"] == "hunk_review"),
            "{seen:?}"
        );
        assert!(seen
            .iter()
            .any(|v| v["kind"] == "notice" && v["code"] == "claim_held" && v["path"] == "a.txt"));
        // stopped (by the helper): the end ran once, without keeping the worktree, and the claimant is gone
        let run = asked.lock().unwrap()[0].0.clone();
        assert_eq!(closed.lock().unwrap().clone(), vec![(run.clone(), false)]);
        assert!(!live_claimant(&claimant(&run)));
    }

    #[test]
    fn g2c_a_run_that_only_reads_refuses_every_write_and_permission_itself_and_audits_them() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.txt"), "hello\nthere\n").unwrap();
        let seen: Arc<Mutex<Vec<Value>>> = Arc::default();
        let s = seen.clone();
        let (mut w, rows) = wires(Arc::new(move |v| s.lock().unwrap().push(v)));
        w.read_only = true;
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            fake(dir.path()),
            "fake".into(),
            w,
            vec![],
        )
        .unwrap();
        // nobody answers: the host decides alone, so the turn ends
        assert_eq!(prompt(&started.run, "review it").unwrap(), "refusal");
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "hello\nthere\n"
        );
        let seen = seen.lock().unwrap();
        assert!(
            !seen
                .iter()
                .any(|v| v["kind"] == "hunk" || v["kind"] == "permission"),
            "{seen:?}"
        );
        let (reviewed, answered) = split(&rows);
        assert_eq!(reviewed.len(), 1);
        assert_eq!(
            (reviewed[0].path.as_str(), reviewed[0].outcome),
            ("a.txt", "denied")
        );
        assert_eq!(
            reviewed[0].reason.as_deref(),
            Some(&*crate::agents::text::only_reads())
        );
        assert_eq!(answered.len(), 1);
        assert!(!answered[0].allowed);
        stop_keeping(&started.run, false).unwrap();
    }

    #[test]
    fn g2b_stopping_with_keep_tells_the_end_to_keep_the_worktree_and_running_in_finds_the_run() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        let closed: Arc<Mutex<Vec<bool>>> = Arc::default();
        let c = closed.clone();
        let (mut w, _) = wires(Arc::new(|_| {}));
        w.worktree = Some(dir.path().to_path_buf());
        w.on_close = Some(Arc::new(move |_, keep| c.lock().unwrap().push(keep)));
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            fake(dir.path()),
            "fake".into(),
            w,
            vec![],
        )
        .unwrap();
        assert_eq!(running_in(dir.path()), Some(claimant(&started.run)));
        std::fs::create_dir(dir.path().join("sub")).unwrap();
        assert_eq!(
            running_in(&dir.path().join("sub")),
            Some(claimant(&started.run))
        );
        stop_keeping(&started.run, true).unwrap();
        assert_eq!(closed.lock().unwrap().clone(), vec![true]);
        assert_eq!(running_in(dir.path()), None);
        assert!(stop_keeping(&started.run, true).is_err());
    }

    #[test]
    fn a_block_that_cannot_be_linked_to_the_issue_is_still_written_and_the_person_is_told() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let changes: ChangeLog = Arc::new(|_| Err("no such issue".into()));
        let (dir, seen) = issue_turn(true, changes);
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "hello\nworld\n"
        );
        assert!(
            seen.iter().any(|v| v["kind"] == "notice"
                && v["code"] == "change_unlinked"
                && v["error"] == "no such issue"),
            "{seen:?}"
        );
    }

    fn review_err(run: &str, call: &str, hunk: &str) -> bool {
        review(
            run,
            call,
            &[HunkVerdict {
                hunk: hunk.into(),
                accept: true,
                reason: None,
            }],
        )
        .is_err()
    }

    fn review_ok(run: &str, call: &str, v: &[HunkVerdict]) {
        review(run, call, v).unwrap();
    }

    #[test]
    fn a_refused_write_and_a_stopped_run_leave_the_file_alone() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.txt"), "hello\nthere\n").unwrap();
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let emit: Emit = Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        });
        let (wires, rows) = wires(emit);
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            fake(dir.path()),
            "fake".into(),
            wires,
            vec![],
        )
        .unwrap();
        let run = started.run.clone();
        let turn = std::thread::spawn(move || prompt(&run, "fix it"));
        loop {
            let v = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
            if v["kind"] == "hunk" && v["event"]["kind"] == "hunk_review" {
                break;
            }
        }
        // stopping refuses the waiting review; the agent's process goes
        stop(&started.run).unwrap();
        assert!(turn.join().unwrap().is_err());
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "hello\nthere\n"
        );
        let (rows, _) = split(&rows);
        assert!(rows.len() == 1 && rows[0].cancelled && rows[0].outcome == "denied");
    }

    #[test]
    fn a_decision_that_cannot_be_recorded_changes_nothing() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.txt"), "hello\nthere\n").unwrap();
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let emit: Emit = Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        });
        let log: DecisionLog = Arc::new(|_| Err("disk full".into()));
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            fake(dir.path()),
            "fake".into(),
            Wires::plain(emit, log),
            vec![],
        )
        .unwrap();
        let run = started.run.clone();
        let turn = std::thread::spawn(move || prompt(&run, "fix it"));
        let mut rejected = None;
        // everything accepted, but no row is written: the block is refused, with the reason, and so is the
        // permission the person gives (the agent gets the "no" it offered; the person is told)
        loop {
            let v = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
            let e = &v["event"];
            if e["kind"] == "hunk_review" {
                let hunks = e["hunks"].as_array().unwrap();
                let all: Vec<HunkVerdict> = hunks
                    .iter()
                    .map(|h| HunkVerdict {
                        hunk: h.as_str().unwrap().into(),
                        accept: true,
                        reason: None,
                    })
                    .collect();
                review_ok(&started.run, e["call"].as_str().unwrap(), &all);
            } else if e["kind"] == "hunk_rejected" {
                rejected = e["reason"].as_str().map(str::to_string);
            } else if v["kind"] == "permission" {
                let request = v["request"].as_str().unwrap();
                permission(&started.run, request, Some("y".into())).unwrap();
            } else if v["kind"] == "notice" {
                assert_eq!(v["code"], "permission_unrecorded");
                assert_eq!(
                    (&v["path"], &v["error"]),
                    (&json!("run tests"), &json!("disk full"))
                );
                break;
            }
        }
        assert_eq!(turn.join().unwrap().unwrap(), "refusal");
        assert!(rejected.unwrap().contains("disk full"));
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "hello\nthere\n"
        );
        stop(&started.run).unwrap();
    }

    /// A fake agent that writes the disk ITSELF, as Claude Code's adapter does (measured 2026-12-15): it
    /// starts in `auto` and offers `default`; on a prompt it asks permission for an edit with its diff
    /// (in `default` only), writes it if allowed, ends the call, and then — without asking — writes a
    /// second file, as an agent whose own settings allow edits would.
    const SELF_WRITER: &str = r#"
import json, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
nid = [1000]
def call(method, params):
    nid[0] += 1
    send({"jsonrpc": "2.0", "id": nid[0], "method": method, "params": params})
    while True:
        m = json.loads(sys.stdin.readline())
        if m.get("id") == nid[0] and "method" not in m:
            return m
mode = "auto"
up = lambda u: send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": u}})
for line in sys.stdin:
    m = json.loads(line)
    meth, p = m.get("method"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"protocolVersion": 1}})
    elif meth == "session/new":
        cwd = p["cwd"]
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"sessionId": "s1", "modes": {"currentModeId": "auto",
            "availableModes": [{"id": "auto", "name": "Auto"}, {"id": "default", "name": "Default"}]}}})
    elif meth == "session/set_mode":
        mode = p["modeId"]
        send({"jsonrpc": "2.0", "id": m["id"], "result": {}})
    elif meth == "session/prompt":
        f = cwd + "/notes.txt"
        diff = [{"type": "diff", "path": f, "oldText": "2", "newText": "beta"}]
        up({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Line 2 must be a word."}})
        up({"sessionUpdate": "tool_call", "toolCallId": "e1", "kind": "edit", "title": "Edit", "status": "pending", "locations": []})
        up({"sessionUpdate": "tool_call_update", "toolCallId": "e1", "locations": [{"path": f}]})
        allowed = mode == "auto"
        if mode == "default":
            perm = call("session/request_permission", {"sessionId": "s1", "toolCall": {"toolCallId": "e1", "kind": "edit",
                "title": "Edit notes.txt", "content": diff, "rawInput": {"replace_all": False}},
                "options": [{"optionId": "allow", "name": "Allow", "kind": "allow_once"},
                            {"optionId": "always", "name": "Always", "kind": "allow_always"},
                            {"optionId": "reject", "name": "Reject", "kind": "reject_once"}]})
            allowed = perm["result"]["outcome"].get("optionId") == "allow"
        if allowed:
            t = open(f).read()
            open(f, "w").write(t.replace("2", "beta"))
        up({"sessionUpdate": "tool_call_update", "toolCallId": "e1", "status": "completed" if allowed else "failed"})
        g = cwd + "/other.txt"
        up({"sessionUpdate": "tool_call", "toolCallId": "e2", "kind": "edit", "title": "Edit", "status": "pending", "locations": [{"path": g}]})
        open(g, "w").write("written without asking\n")
        up({"sessionUpdate": "tool_call_update", "toolCallId": "e2", "status": "completed"})
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"stopReason": "end_turn" if allowed else "refusal"}})
"#;

    /// Runs the self-writer, answering the review with `accept` per block; the events seen.
    fn self_writer(accept: bool) -> (tempfile::TempDir, Vec<Value>, String, Vec<Reviewed>) {
        self_writer_of(SELF_WRITER, accept)
    }

    /// The same agent, saying the edit as Codex's adapter does (`codex-acp` 2.17.0, measured 2026-12-22): the diff
    /// and the path come with the announcement, and the permission request names only the call.
    fn codex_like() -> String {
        let said = SELF_WRITER
            .replace(
                r#""title": "Edit", "status": "pending", "locations": []}"#,
                r#""title": "Editing files", "status": "in_progress", "locations": [{"path": f}], "content": diff}"#,
            )
            .replace(
                r#""toolCall": {"toolCallId": "e1", "kind": "edit",
                "title": "Edit notes.txt", "content": diff, "rawInput": {"replace_all": False}}"#,
                r#""toolCall": {"toolCallId": "e1", "kind": "edit", "status": "pending",
                "title": "Edit files", "locations": [{"path": f}]}"#,
            );
        assert_eq!(
            said.matches("diff").count(),
            3,
            "the diff is only announced"
        );
        said
    }

    fn self_writer_of(
        script: &str,
        accept: bool,
    ) -> (tempfile::TempDir, Vec<Value>, String, Vec<Reviewed>) {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("notes.txt"), "alpha\n2\ngamma\n").unwrap();
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let emit: Emit = Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        });
        let mut cmd = Command::new("python3");
        cmd.arg("-c").arg(script).current_dir(dir.path());
        let (wires, rows) = wires(emit);
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            cmd,
            "fake".into(),
            wires,
            vec![],
        )
        .unwrap();
        let run = started.run.clone();
        let turn = std::thread::spawn(move || prompt(&run, "make line 2 a word"));
        let mut seen = vec![];
        let review = loop {
            let v = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
            seen.push(v.clone());
            assert_ne!(
                v["kind"], "permission",
                "an edit with its diff is a review, not a plain permission"
            );
            if v["kind"] == "hunk" && v["event"]["kind"] == "hunk_review" {
                break v["event"].clone();
            }
        };
        // asked before anything reached the disk, with the agent's words as the why
        assert_eq!(review["why"], "Line 2 must be a word.");
        assert_eq!(
            std::fs::read_to_string(dir.path().join("notes.txt")).unwrap(),
            "alpha\n2\ngamma\n"
        );
        let verdicts: Vec<HunkVerdict> = review["hunks"]
            .as_array()
            .unwrap()
            .iter()
            .map(|h| HunkVerdict {
                hunk: h.as_str().unwrap().into(),
                accept,
                reason: (!accept).then(|| "keep the digit".into()),
            })
            .collect();
        review_ok(&started.run, review["call"].as_str().unwrap(), &verdicts);
        let stop_reason = turn.join().unwrap().unwrap();
        seen.extend(rx.try_iter());
        stop(&started.run).unwrap();
        let (rows, permissions) = split(&rows);
        assert!(permissions.is_empty(), "{permissions:?}");
        (dir, seen, stop_reason, rows)
    }

    fn hunk_kinds(seen: &[Value]) -> Vec<String> {
        seen.iter()
            .filter(|v| v["kind"] == "hunk")
            .map(|v| v["event"]["kind"].as_str().unwrap().to_string())
            .collect()
    }

    fn notices(seen: &[Value]) -> Vec<(String, String)> {
        seen.iter()
            .filter(|v| v["kind"] == "notice")
            .map(|v| {
                (
                    v["code"].as_str().unwrap().into(),
                    v["path"].as_str().unwrap().into(),
                )
            })
            .collect()
    }

    #[test]
    fn an_agent_that_writes_the_disk_itself_asks_first_and_the_edit_is_reviewed_as_hunks() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        // accepted: the session was put in the mode that asks, the agent wrote it, the block is applied
        let (dir, seen, stop_reason, rows) = self_writer(true);
        assert_eq!(stop_reason, "end_turn");
        assert_eq!(
            std::fs::read_to_string(dir.path().join("notes.txt")).unwrap(),
            "alpha\nbeta\ngamma\n"
        );
        assert!(
            hunk_kinds(&seen).contains(&"hunk_applied".to_string()),
            "{seen:?}"
        );
        assert_eq!(rows.len(), 1, "{rows:?}");
        assert_eq!(
            (rows[0].path.as_str(), rows[0].outcome),
            ("notes.txt", "allowed")
        );
        // the edit nobody was asked about is said
        assert_eq!(
            notices(&seen),
            [("edit_unreviewed".to_string(), "other.txt".to_string())]
        );

        // rejected: the permission is refused, the agent does not write, the file stays
        let (dir, seen, stop_reason, rows) = self_writer(false);
        assert_eq!(stop_reason, "refusal");
        assert_eq!(
            std::fs::read_to_string(dir.path().join("notes.txt")).unwrap(),
            "alpha\n2\ngamma\n"
        );
        let kinds = hunk_kinds(&seen);
        assert!(kinds.contains(&"hunk_rejected".to_string()));
        assert!(!kinds.contains(&"hunk_applied".to_string()));
        assert_eq!(
            (rows[0].outcome, rows[0].reason.as_deref()),
            ("denied", Some("keep the digit"))
        );
    }

    #[test]
    fn an_edit_whose_diff_came_only_with_its_announcement_is_reviewed_as_hunks() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        for (accept, stop_reason, text, outcome) in [
            (true, "end_turn", "alpha\nbeta\ngamma\n", "allowed"),
            (false, "refusal", "alpha\n2\ngamma\n", "denied"),
        ] {
            // `self_writer_of` fails on a plain permission
            let (dir, _, reason, rows) = self_writer_of(&codex_like(), accept);
            assert_eq!(reason, stop_reason);
            assert_eq!(
                std::fs::read_to_string(dir.path().join("notes.txt")).unwrap(),
                text
            );
            assert_eq!(
                (rows[0].path.as_str(), rows[0].outcome),
                ("notes.txt", outcome)
            );
        }
    }

    /// A fake agent that changes files with its OWN shell, as the owner saw Claude Code do on 2026-12-22
    /// (`python3 -c`, `sed -i`): it announces an `execute` call, asks to run it, runs it itself (changes a line of
    /// `greet.txt` and creates `new.txt`) and ends the call. Its next prompt is echoed back, to see what it read.
    const SHELL_WRITER: &str = r#"
import json, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
nid = [1000]
def call(method, params):
    nid[0] += 1
    send({"jsonrpc": "2.0", "id": nid[0], "method": method, "params": params})
    while True:
        m = json.loads(sys.stdin.readline())
        if m.get("id") == nid[0] and "method" not in m:
            return m
up = lambda u: send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": u}})
turn = 0
for line in sys.stdin:
    m = json.loads(line)
    meth, p = m.get("method"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"protocolVersion": 1}})
    elif meth == "session/new":
        cwd = p["cwd"]
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"sessionId": "s1"}})
    elif meth == "session/prompt":
        turn += 1
        if turn > 1:
            up({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": p["prompt"][0]["text"]}})
            send({"jsonrpc": "2.0", "id": m["id"], "result": {"stopReason": "end_turn"}})
            continue
        title = "python3 -c \"open('greet.txt','w').write(...)\""
        up({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "I will change it with Python."}})
        up({"sessionUpdate": "tool_call", "toolCallId": "x1", "kind": "execute", "title": title, "status": "pending"})
        perm = call("session/request_permission", {"sessionId": "s1", "toolCall": {"toolCallId": "x1", "kind": "execute",
            "title": title, "rawInput": {"command": title}},
            "options": [{"optionId": "y", "name": "Allow", "kind": "allow_once"}, {"optionId": "n", "name": "Reject", "kind": "reject_once"}]})
        if perm["result"]["outcome"].get("optionId") == "y":
            open(cwd + "/greet.txt", "w").write("hello\nthere\nworld\n")
            open(cwd + "/new.txt", "w").write("made by the shell\n")
        up({"sessionUpdate": "tool_call_update", "toolCallId": "x1", "status": "completed",
            "content": [{"type": "content", "content": {"type": "text", "text": "done"}}]})
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"stopReason": "end_turn"}})
"#;

    /// Runs the shell writer in `dir` (a git repository when `git`), allowing the command and deciding each review
    /// with `accept(path)`; the events seen and the reply to a second prompt.
    fn shell_writer(
        git: bool,
        accept: fn(&str) -> bool,
    ) -> (tempfile::TempDir, Vec<Value>, Vec<Reviewed>, String) {
        writes_itself(SHELL_WRITER, "through the shell", git, false, accept)
    }

    /// A fake agent whose own settings let it edit without asking: it announces an `edit` of `greet.txt`, writes
    /// it itself and ends the call; nobody was asked. Its next prompt is echoed back.
    const UNASKED_EDITOR: &str = r#"
import json, os, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
nid = [1000]
def call(method, params):
    nid[0] += 1
    send({"jsonrpc": "2.0", "id": nid[0], "method": method, "params": params})
    while True:
        m = json.loads(sys.stdin.readline())
        if m.get("id") == nid[0] and "method" not in m:
            return m
up = lambda u: send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": u}})
turn = 0
for line in sys.stdin:
    m = json.loads(line)
    meth, p = m.get("method"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"protocolVersion": 1}})
    elif meth == "session/new":
        cwd = p["cwd"]
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"sessionId": "s1"}})
    elif meth == "session/prompt":
        turn += 1
        if turn > 1:
            up({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": p["prompt"][0]["text"]}})
        else:
            f = cwd + "/greet.txt"
            def write():
                with open(f, "w") as o: o.write("hello\nthere\nworld\n")
            # the real agent streams the file's content after announcing it; FAKE_RACE is the call dxtutor hears of
            # only after the write. Neither depends on who is faster: written before the announcement, or after the
            # answer to a request sent behind it (dxtutor reads in order: by then it captured the tree)
            late = os.environ.get("FAKE_RACE")
            if late: write()
            up({"sessionUpdate": "tool_call", "toolCallId": "w1", "kind": "edit", "title": "Write greet.txt", "status": "pending", "locations": [{"path": f}]})
            if not late:
                call("fs/read_text_file", {"sessionId": "s1", "path": f})
                write()
            up({"sessionUpdate": "tool_call_update", "toolCallId": "w1", "status": "completed"})
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"stopReason": "end_turn"}})
"#;

    /// A fake agent that announces an edit and a command TOGETHER (two tool calls of one message, as the owner saw
    /// Claude Code do on 2026-12-22), then asks for the edit, writes it, asks for the command and runs it: the
    /// command only reads. Its next prompt is echoed back.
    const EDIT_THEN_COMMAND: &str = r#"
import json, os, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
nid = [1000]
def call(method, params):
    nid[0] += 1
    send({"jsonrpc": "2.0", "id": nid[0], "method": method, "params": params})
    while True:
        m = json.loads(sys.stdin.readline())
        if m.get("id") == nid[0] and "method" not in m:
            return m
up = lambda u: send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": u}})
opts = [{"optionId": "y", "name": "Allow", "kind": "allow_once"}, {"optionId": "n", "name": "Reject", "kind": "reject_once"}]
turn = 0
for line in sys.stdin:
    m = json.loads(line)
    meth, p = m.get("method"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"protocolVersion": 1}})
    elif meth == "session/new":
        cwd = p["cwd"]
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"sessionId": "s1"}})
    elif meth == "session/prompt":
        turn += 1
        if turn > 1:
            up({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": p["prompt"][0]["text"]}})
            send({"jsonrpc": "2.0", "id": m["id"], "result": {"stopReason": "end_turn"}})
            continue
        f = cwd + "/greet.txt"
        new = "hello\nthere\nworld\n"
        up({"sessionUpdate": "tool_call", "toolCallId": "w1", "kind": "edit", "title": "Write greet.txt", "status": "pending", "locations": [{"path": f}]})
        up({"sessionUpdate": "tool_call", "toolCallId": "x1", "kind": "execute", "title": "cat greet.txt", "status": "pending"})
        perm = call("session/request_permission", {"sessionId": "s1", "toolCall": {"toolCallId": "w1", "kind": "edit", "title": "Write greet.txt",
            "content": [{"type": "diff", "path": f, "oldText": "hello\nworld\n", "newText": new}]}, "options": opts})
        if perm["result"]["outcome"].get("optionId") == "y":
            open(f, "w").write(new)
        up({"sessionUpdate": "tool_call_update", "toolCallId": "w1", "status": "completed"})
        # FAKE_RACE: its own settings allow the command, nobody is asked
        if not os.environ.get("FAKE_RACE"): call("session/request_permission", {"sessionId": "s1", "toolCall": {"toolCallId": "x1",
            "kind": "execute", "title": "cat greet.txt", "rawInput": {"command": "cat greet.txt"}}, "options": opts})
        open(f).read()
        up({"sessionUpdate": "tool_call_update", "toolCallId": "x1", "status": "completed"})
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"stopReason": "end_turn"}})
"#;

    /// An edit the person accepted is not put back as the work of a command announced with it (A6.5, 2026-12-22).
    #[test]
    fn an_accepted_edit_is_not_a_change_of_the_command_announced_with_it() {
        if Command::new("python3").arg("-V").output().is_err()
            || Command::new("git").arg("--version").output().is_err()
        {
            return;
        }
        // the command asks, or the agent's own settings let it run
        for asks in [true, false] {
            let (dir, seen, rows, echoed) =
                writes_itself(EDIT_THEN_COMMAND, "wants to change", true, !asks, |_| true);
            let reviews = hunk_kinds(&seen)
                .into_iter()
                .filter(|k| k == "hunk_review")
                .count();
            assert_eq!(reviews, 1, "asked once: {rows:?} {:?}", notices(&seen));
            assert!(notices(&seen).is_empty(), "{:?}", notices(&seen));
            assert_eq!(
                std::fs::read_to_string(dir.path().join("greet.txt")).unwrap(),
                "hello\nthere\nworld\n"
            );
            assert_eq!(echoed, "and now?");
        }
    }

    /// Runs a fake agent that writes the disk itself (`script`) in `dir` (a git repository when `git`), allowing
    /// what it asks and deciding each review with `accept(path)`; the reviews say `why` (`pela shell`, `sem
    /// perguntar`). The events seen, the audit rows and the reply to a second prompt.
    fn writes_itself(
        script: &str,
        why: &str,
        git: bool,
        race: bool,
        accept: fn(&str) -> bool,
    ) -> (tempfile::TempDir, Vec<Value>, Vec<Reviewed>, String) {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("greet.txt"), "hello\nworld\n").unwrap();
        if git {
            for args in [
                &["init", "-q"][..],
                &["-c", "user.email=t@t", "-c", "user.name=t", "add", "."],
                &[
                    "-c",
                    "user.email=t@t",
                    "-c",
                    "user.name=t",
                    "commit",
                    "-qm",
                    "init",
                ],
            ] {
                assert!(Command::new("git")
                    .args(args)
                    .current_dir(dir.path())
                    .status()
                    .unwrap()
                    .success());
            }
        }
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let emit: Emit = Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        });
        let mut cmd = Command::new("python3");
        cmd.arg("-c").arg(script).current_dir(dir.path());
        if race {
            cmd.env("FAKE_RACE", "1");
        }
        let (wires, rows) = wires(emit);
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            cmd,
            "fake".into(),
            wires,
            vec![],
        )
        .unwrap();
        let run = started.run.clone();
        let turn = std::thread::spawn(move || prompt(&run, "say there"));
        let mut seen = vec![];
        let mut reason = None;
        let t0 = std::time::Instant::now();
        // every event until the turn ends (the answers come from here)
        while !turn.is_finished() && t0.elapsed() < std::time::Duration::from_secs(20) {
            let Ok(v) = rx.recv_timeout(std::time::Duration::from_millis(100)) else {
                continue;
            };
            seen.push(v.clone());
            if v["kind"] == "permission" {
                permission(
                    &started.run,
                    v["request"].as_str().unwrap(),
                    Some("y".into()),
                )
                .unwrap();
            } else if v["kind"] == "hunk" && v["event"]["kind"] == "hunk_review" {
                let e = &v["event"];
                reason = e["reason"].as_str().map(str::to_string);
                let path = reason
                    .as_deref()
                    .unwrap_or("")
                    .split_whitespace()
                    .nth(3)
                    .unwrap_or("")
                    .to_string();
                // the command's write was put back before the person decides
                let on_disk = std::fs::read_to_string(dir.path().join(&path)).ok();
                assert_ne!(
                    on_disk.as_deref(),
                    Some(if path == "greet.txt" {
                        "hello\nthere\nworld\n"
                    } else {
                        "made by the shell\n"
                    })
                );
                let verdicts: Vec<HunkVerdict> = e["hunks"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|h| HunkVerdict {
                        hunk: h.as_str().unwrap().into(),
                        accept: accept(&path),
                        reason: None,
                    })
                    .collect();
                review_ok(&started.run, e["call"].as_str().unwrap(), &verdicts);
            }
        }
        seen.extend(rx.try_iter());
        assert_eq!(turn.join().unwrap().unwrap(), "end_turn");
        if let Some(r) = reason {
            assert!(r.contains(why), "{r}");
        }
        // A2e: the turn's diff is what stayed on the disk — never a block the person refused
        for f in turn_diff(&started.run).unwrap().map_or(vec![], |d| d.files) {
            assert!(race || accept(&f.path), "refused, and in the diff: {f:?}");
        }
        // the next prompt carries what dxtutor did, before the person's words
        let echoed = Arc::new(Mutex::new(String::new()));
        let run = started.run.clone();
        assert_eq!(prompt(&run, "and now?").unwrap(), "end_turn");
        for v in rx.try_iter() {
            if v["kind"] == "update" && v["update"]["sessionUpdate"] == "agent_message_chunk" {
                echoed
                    .lock()
                    .unwrap()
                    .push_str(v["update"]["content"]["text"].as_str().unwrap_or(""));
            }
            seen.push(v);
        }
        stop(&started.run).unwrap();
        let (rows, _) = split(&rows);
        let echoed = echoed.lock().unwrap().clone();
        (dir, seen, rows, echoed)
    }

    #[test]
    fn what_the_agents_own_shell_writes_is_put_back_and_reviewed_as_hunks() {
        if Command::new("python3").arg("-V").output().is_err()
            || Command::new("git").arg("--version").output().is_err()
        {
            return;
        }
        // the change to greet.txt accepted, the new file refused
        let (dir, seen, rows, echoed) = shell_writer(true, |p| p == "greet.txt");
        assert_eq!(
            std::fs::read_to_string(dir.path().join("greet.txt")).unwrap(),
            "hello\nthere\nworld\n"
        );
        assert!(
            !dir.path().join("new.txt").exists(),
            "the refused new file is gone"
        );
        let mut decided: Vec<(String, &str)> =
            rows.iter().map(|r| (r.path.clone(), r.outcome)).collect();
        decided.sort();
        assert_eq!(
            decided,
            [
                ("greet.txt".to_string(), "allowed"),
                ("new.txt".to_string(), "denied")
            ]
        );
        let notice = seen
            .iter()
            .find(|v| v["code"] == "shell_reviewed")
            .expect("the person is told");
        assert_eq!(notice["path"], "greet.txt, new.txt");
        assert!(
            echoed.starts_with("[dxtutor] Your shell command (python3 -c"),
            "{echoed}"
        );
        assert!(
            echoed.contains("- greet.txt: every block accepted"),
            "{echoed}"
        );
        assert!(
            echoed.contains("- new.txt: the human rejected the change"),
            "{echoed}"
        );
        assert!(!echoed.contains("new.txt: new.txt"), "{echoed}");
        assert!(echoed.contains("never the shell"), "{echoed}");
        assert!(echoed.ends_with("and now?"), "{echoed}");

        // a folder without git: the same review (ADR-0014 P7b)
        let (dir, seen, rows, _) = shell_writer(false, |p| p == "greet.txt");
        assert_eq!(
            std::fs::read_to_string(dir.path().join("greet.txt")).unwrap(),
            "hello\nthere\nworld\n"
        );
        assert!(!dir.path().join("new.txt").exists());
        assert_eq!(rows.len(), 2, "{rows:?}");
        assert!(
            seen.iter().all(|v| v["code"] != "shell_unreviewable"),
            "{seen:?}"
        );
    }

    #[test]
    fn plan_mode_lets_the_person_decide_only_a_command_that_reads() {
        let root = tempfile::tempdir().unwrap();
        let refused = |command: Value| {
            plan_refuses(
                &json!({ "kind": "execute", "title": "t", "rawInput": { "command": command } }),
                root.path(),
            )
        };
        for reads in [
            "git status",
            "ls -la src && cat README.md",
            "rg login | head",
        ] {
            assert_eq!(refused(json!(reads)), None, "{reads}");
            assert_eq!(refused(json!(["bash", "-lc", reads])), None, "{reads}");
        }
        for changes in [
            "sed -i s/a/b/ a.txt",
            "echo it\'s > a.txt",
            "find . -delete",
            "ls; rm a.txt",
            "python3 x.py",
        ] {
            assert_eq!(refused(json!(changes)).as_deref(), Some(changes));
            assert_eq!(
                refused(json!(["bash", "-lc", changes])),
                Some(format!("bash -lc {changes}"))
            );
        }
        // a quote inside the script does not hide what follows it
        assert!(refused(json!(["bash", "-lc", "echo 'a' && rm 'b'"])).is_some());
        // no command said: nobody can tell what it does
        assert_eq!(refused(Value::Null).as_deref(), Some("t"));
        assert_eq!(plan_refuses(&json!({ "kind": "fetch" }), root.path()), None);
    }

    /// In plan mode the command never runs and nobody is asked; approved, the same agent asks as before.
    #[test]
    fn plan_mode_refuses_the_agents_shell_until_the_plan_is_approved() {
        if Command::new("python3").arg("-V").output().is_err() {
            return;
        }
        let script = SHELL_WRITER.replace("if turn > 1:", "if turn > 2:");
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("greet.txt");
        std::fs::write(&file, "hello\nworld\n").unwrap();
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let emit: Emit = Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        });
        let (wires, rows) = wires(emit);
        let mut cmd = Command::new("python3");
        cmd.arg("-c").arg(script).current_dir(dir.path());
        let started = start_with(
            "fake-plan",
            "Fake",
            dir.path(),
            cmd,
            "fake".into(),
            wires,
            vec![],
        )
        .unwrap();
        // nobody answers here: a question would never end the turn
        let end = super::turn(&started.run, "plan it", &[], None, true).unwrap();
        assert_eq!(end, "end_turn");
        let seen: Vec<Value> = rx.try_iter().collect();
        assert!(seen.iter().all(|v| v["kind"] != "permission"), "{seen:?}");
        let told = seen.iter().find(|v| v["code"] == "plan_command").unwrap();
        assert!(told["path"].as_str().unwrap().starts_with("python3 -c"));
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "hello\nworld\n");
        assert!(!dir.path().join("new.txt").exists());
        let answers = split(&rows).1;
        assert_eq!(answers.len(), 1);
        assert!(!answers[0].allowed && answers[0].by_rule, "{answers:?}");

        let run = started.run.clone();
        let turn = std::thread::spawn(move || super::turn(&run, "go", &[], None, false));
        let asked = loop {
            let v = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
            if v["kind"] == "permission" {
                break v;
            }
        };
        permission(
            &started.run,
            asked["request"].as_str().unwrap(),
            Some("n".into()),
        )
        .unwrap();
        assert_eq!(turn.join().unwrap().unwrap(), "end_turn");
        stop(&started.run).unwrap();
    }

    #[test]
    fn an_edit_nobody_was_asked_about_is_put_back_and_reviewed_as_hunks() {
        if Command::new("python3").arg("-V").output().is_err()
            || Command::new("git").arg("--version").output().is_err()
        {
            return;
        }
        // refused: the file goes back to what it was, and the agent hears it on its next prompt
        let (dir, seen, rows, echoed) =
            writes_itself(UNASKED_EDITOR, "without asking", true, false, |_| false);
        assert_eq!(
            std::fs::read_to_string(dir.path().join("greet.txt")).unwrap(),
            "hello\nworld\n"
        );
        assert_eq!(
            rows.iter()
                .map(|r| (r.path.as_str(), r.outcome))
                .collect::<Vec<_>>(),
            [("greet.txt", "denied")]
        );
        let n = seen
            .iter()
            .find(|v| v["code"] == "shell_reviewed")
            .expect("the person is told");
        assert_eq!(
            (&n["by"], &n["path"]),
            (&json!("edit"), &json!("greet.txt"))
        );
        assert!(
            !seen.iter().any(|v| v["code"] == "edit_unreviewed"),
            "reviewed, not only said"
        );
        assert!(
            echoed.starts_with("[dxtutor] Your edit (Write greet.txt) was written without asking"),
            "{echoed}"
        );
        // accepted: it holds what the agent wrote
        let (dir, ..) = writes_itself(UNASKED_EDITOR, "without asking", true, false, |_| true);
        assert_eq!(
            std::fs::read_to_string(dir.path().join("greet.txt")).unwrap(),
            "hello\nthere\nworld\n"
        );
        // written before dxtutor heard of the call: nothing to put back, so it is said, as before
        let (dir, seen, rows, echoed) =
            writes_itself(UNASKED_EDITOR, "without asking", true, true, |_| true);
        assert_eq!(
            std::fs::read_to_string(dir.path().join("greet.txt")).unwrap(),
            "hello\nthere\nworld\n"
        );
        assert!(rows.is_empty(), "{rows:?}");
        assert!(
            seen.iter()
                .any(|v| v["code"] == "edit_unreviewed" && v["path"] == "greet.txt"),
            "{seen:?}"
        );
        assert_eq!(echoed, "and now?");
    }

    /// An agent that announces an `edit` and writes it THROUGH the client (`fs/write_text_file`, reviewed), as the
    /// self-test's fake does: the end of the call must not review it a second time (the self-test found it).
    const FS_WRITER: &str = r#"
import json, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
nid = [1000]
def call(method, params):
    nid[0] += 1
    send({"jsonrpc": "2.0", "id": nid[0], "method": method, "params": params})
    while True:
        m = json.loads(sys.stdin.readline())
        if m.get("id") == nid[0] and "method" not in m:
            return m
up = lambda u: send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": u}})
turn = 0
for line in sys.stdin:
    m = json.loads(line)
    meth, p = m.get("method"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"protocolVersion": 1}})
    elif meth == "session/new":
        cwd = p["cwd"]
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"sessionId": "s1"}})
    elif meth == "session/prompt":
        turn += 1
        if turn > 1:
            up({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": p["prompt"][0]["text"]}})
        else:
            up({"sessionUpdate": "tool_call", "toolCallId": "w1", "kind": "edit", "title": "Write greet.txt", "status": "pending"})
            call("fs/write_text_file", {"sessionId": "s1", "path": cwd + "/greet.txt", "content": "hello\nthere\nworld\n"})
            up({"sessionUpdate": "tool_call_update", "toolCallId": "w1", "status": "completed"})
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"stopReason": "end_turn"}})
"#;

    #[test]
    fn a_write_through_the_client_inside_an_edit_call_is_reviewed_once() {
        if Command::new("python3").arg("-V").output().is_err()
            || Command::new("git").arg("--version").output().is_err()
        {
            return;
        }
        let (dir, seen, rows, echoed) =
            writes_itself(FS_WRITER, "wants to change", true, false, |_| true);
        assert_eq!(
            std::fs::read_to_string(dir.path().join("greet.txt")).unwrap(),
            "hello\nthere\nworld\n"
        );
        let reviews = seen
            .iter()
            .filter(|v| v["kind"] == "hunk" && v["event"]["kind"] == "hunk_review")
            .count();
        assert_eq!((reviews, rows.len()), (1, 1), "{rows:?}");
        assert!(
            !seen.iter().any(|v| matches!(
                v["code"].as_str(),
                Some("shell_reviewed" | "edit_unreviewed")
            )),
            "{seen:?}"
        );
        assert_eq!(echoed, "and now?");
    }

    /// ADR-0010 A2e: a fake agent whose turns end each in its way: the 1st writes two files itself (no call the host
    /// hears of), the 2nd nothing, the 3rd writes and is cancelled, the 4th writes and fails.
    const TURNS: &str = r#"
import json, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
turn = 0
for line in sys.stdin:
    m = json.loads(line)
    meth, p = m.get("method"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"protocolVersion": 1}})
    elif meth == "session/new":
        cwd = p["cwd"]
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"sessionId": "s1"}})
    elif meth == "session/prompt":
        turn += 1
        if turn == 1:
            open(cwd + "/greet.txt", "w").write("hello\nthere\nworld\n")
            open(cwd + "/new.txt", "w").write("new\n")
        elif turn > 2:
            open(cwd + "/greet.txt", "w").write("turn %d\n" % turn)
        if turn == 4:
            send({"jsonrpc": "2.0", "id": m["id"], "error": {"code": -32603, "message": "boom"}})
        else:
            send({"jsonrpc": "2.0", "id": m["id"], "result": {"stopReason": "cancelled" if turn == 3 else "end_turn"}})
"#;

    #[test]
    fn a_turns_diff_is_what_changed_from_its_start_to_its_end_whatever_the_end() {
        if Command::new("python3").arg("-V").output().is_err()
            || Command::new("git").arg("--version").output().is_err()
        {
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("greet.txt"), "hello\nworld\n").unwrap();
        let start = |read_only: bool| {
            let mut cmd = Command::new("python3");
            cmd.arg("-c").arg(TURNS).current_dir(dir.path());
            let mut w = wires(Arc::new(|_| {})).0;
            w.read_only = read_only;
            start_with(
                "gemini-cli",
                "Fake",
                dir.path(),
                cmd,
                "fake".into(),
                w,
                vec![],
            )
            .unwrap()
            .run
        };
        // without git there is nothing to show, and it is not an error
        let run = start(false);
        prompt(&run, "one").unwrap();
        assert_eq!(turn_diff(&run).unwrap(), None);
        assert!(turn_file(&run, 1, &"a".repeat(40), "greet.txt").is_err());
        stop(&run).unwrap();

        std::fs::write(dir.path().join("greet.txt"), "hello\nworld\n").unwrap();
        std::fs::remove_file(dir.path().join("new.txt")).unwrap();
        assert!(Command::new("git")
            .args(["init", "-q"])
            .current_dir(dir.path())
            .status()
            .unwrap()
            .success());
        let run = start(false);
        assert_eq!(prompt(&run, "one").unwrap(), "end_turn");
        let first = turn_diff(&run).unwrap().unwrap();
        let files: Vec<_> = first
            .files
            .iter()
            .map(|f| (f.path.as_str(), f.status.as_str(), f.added, f.removed))
            .collect();
        assert_eq!(
            files,
            [
                ("greet.txt", "M", Some(1), Some(0)),
                ("new.txt", "A", Some(1), Some(0))
            ]
        );
        // given once
        assert_eq!(turn_diff(&run).unwrap(), None);
        // a turn that changes nothing has none (the files of the one before are not its)
        prompt(&run, "two").unwrap();
        assert_eq!(turn_diff(&run).unwrap(), None);
        // cancelled or failed, what it left on the disk is said
        assert_eq!(prompt(&run, "three").unwrap(), "cancelled");
        assert_eq!(turn_diff(&run).unwrap().unwrap().files[0].path, "greet.txt");
        assert!(prompt(&run, "four").is_err());
        assert_eq!(turn_diff(&run).unwrap().unwrap().checkpoint, 4);
        // the first turn's file stays the first turn's
        let f = turn_file(&run, first.checkpoint, &first.tree, "greet.txt").unwrap();
        assert_eq!(f.before.as_deref(), Some("hello\nworld\n"));
        assert_eq!(f.after.as_deref(), Some("hello\nthere\nworld\n"));
        assert!(turn_file(&run, first.checkpoint, &first.tree, "../x").is_err());
        stop(&run).unwrap();
        assert!(turn_diff(&run).is_err());
        let gone = turn_file(&run, first.checkpoint, &first.tree, "greet.txt").unwrap_err();
        assert!(gone.contains("has ended"), "{gone}");

        // the independent reviewer only reads: its turns are not compared
        let run = start(true);
        prompt(&run, "one").unwrap();
        assert_eq!(turn_diff(&run).unwrap(), None);
        stop(&run).unwrap();
    }

    #[test]
    fn claude_codes_session_has_no_ai_attribution_and_the_others_get_nothing() {
        let m = session_meta("claude-code").unwrap();
        assert_eq!(
            m["claudeCode"]["options"]["settings"]["attribution"],
            json!({"commit": "", "pr": ""})
        );
        assert!(session_meta("gemini-cli").is_none());
        assert!(session_meta("codex").is_none());
    }

    #[test]
    fn only_the_catalogue_entry_point_runs() {
        assert!(command_line("aider", "/usr/bin").is_err());
        assert!(command_line("rm -rf", "/usr/bin").is_err());
        let d = tempfile::tempdir().unwrap();
        assert!(command_line("gemini-cli", &d.path().display().to_string())
            .unwrap_err()
            .contains("not installed"));
        tutor_testkit::write_exec(&d.path().join("gemini"), "#!/bin/sh\n");
        let (_, args, shown) = command_line("gemini-cli", &d.path().display().to_string()).unwrap();
        assert_eq!(args, vec!["--acp"]);
        assert!(shown.ends_with("gemini --acp"));
    }

    /// ADR-0010 A6.1, AO VIVO: o `claude-agent-acp` real, com a conta da pessoa, pelo caminho do painel — a linha
    /// do catálogo no PATH da shell de login, o `acp_host`, a revisão de hunks (aceite) e a auditoria do Project
    /// numa base de dados temporária. Gasta a quota do plano: só com `DXTUTOR_A6_LIVE=1`, `--ignored`.
    #[test]
    #[ignore]
    fn a6_1_live_claude_code_changes_one_line_through_the_review_and_the_audit() {
        if std::env::var("DXTUTOR_A6_LIVE").as_deref() != Ok("1") {
            eprintln!("skipped: DXTUTOR_A6_LIVE=1 runs the person's own Claude Code");
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(root.join("notes.txt"), "alpha\n2\ngamma\n").unwrap();
        for args in [
            &["init", "-q"][..],
            &["add", "."],
            &[
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "commit",
                "-qm",
                "init",
            ],
        ] {
            assert!(Command::new("git")
                .args(args)
                .current_dir(&root)
                .status()
                .unwrap()
                .success());
        }
        let data = tempfile::tempdir().unwrap();
        let env = crate::shellenv::get();
        let path = env.get("PATH").cloned().unwrap_or_default();
        let (program, args, shown) = command_line("claude-code", &path).unwrap();
        eprintln!("agent: {shown}");
        let mut cmd = Command::new(&program);
        cmd.args(&args).current_dir(&root).env_clear();
        for (k, v) in env {
            cmd.env(k, v);
        }
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let emit: Emit = Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        });
        let log = crate::acp_audit::project_log("claude-code", &root, Some(data.path()));
        let started = start_with(
            "claude-code",
            "Claude Code",
            &root,
            cmd,
            shown,
            Wires::plain(emit, log),
            vec![],
        )
        .unwrap();
        eprintln!("agentInfo: {:?}", started.agent_info);
        let run = started.run.clone();
        let t0 = std::time::Instant::now();
        let turn = std::thread::spawn(move || {
            prompt(&run, "In notes.txt, replace the line `2` with `beta`. Change nothing else and run no commands.")
        });
        let (mut reviews, mut perms) = (0, 0);
        while !turn.is_finished() {
            let Ok(v) = rx.recv_timeout(std::time::Duration::from_millis(200)) else {
                continue;
            };
            if v["kind"] == "hunk" && v["event"]["kind"] == "hunk_review" {
                reviews += 1;
                let e = &v["event"];
                eprintln!("review: {} why={:?}", e["call"], e["why"]);
                let verdicts: Vec<HunkVerdict> = e["hunks"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|h| HunkVerdict {
                        hunk: h.as_str().unwrap().into(),
                        accept: true,
                        reason: None,
                    })
                    .collect();
                review_ok(&started.run, e["call"].as_str().unwrap(), &verdicts);
            } else if v["kind"] == "permission" {
                perms += 1;
                eprintln!("permission (refused): {}", v["toolCall"]["title"]);
                permission(&started.run, v["request"].as_str().unwrap(), None).unwrap();
            } else if v["kind"] == "notice" {
                eprintln!("notice: {v}");
            }
        }
        let stop_reason = turn.join().unwrap();
        eprintln!(
            "stop: {stop_reason:?} after {:?}; reviews {reviews}, other permissions {perms}",
            t0.elapsed()
        );
        stop(&started.run).unwrap();
        assert_eq!(stop_reason.as_deref(), Ok("end_turn"));
        assert_eq!(
            std::fs::read_to_string(root.join("notes.txt")).unwrap(),
            "alpha\nbeta\ngamma\n"
        );
        assert!(reviews >= 1, "the edit was not reviewed as hunks");
        let st =
            tutor_board::project::ProjectStore::open(&data.path().join("board.sqlite3")).unwrap();
        let mut q = st
            .conn()
            .prepare("SELECT tool, call, path, outcome FROM audit WHERE root = ?1 ORDER BY id")
            .unwrap();
        let rows: Vec<(
            Option<String>,
            Option<String>,
            Option<String>,
            Option<String>,
        )> = q
            .query_map([root.display().to_string()], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })
            .unwrap()
            .map(Result::unwrap)
            .collect();
        eprintln!("audit: {rows:?}");
        assert!(
            rows.iter()
                .any(|r| r.0.as_deref() == Some("acp") && r.2.as_deref() == Some("notes.txt")),
            "{rows:?}"
        );
    }

    /// The plan mode, LIVE: the real `claude-agent-acp` with the person's account is asked for a change and a command that
    /// writes. While planning nothing changes; approved, it does the work. Spends the plan's quota: only with
    /// `DXTUTOR_A6_LIVE=1`, `--ignored`.
    #[test]
    #[ignore]
    fn live_claude_code_changes_nothing_until_the_plan_is_approved() {
        if std::env::var("DXTUTOR_A6_LIVE").as_deref() != Ok("1") {
            eprintln!("skipped: DXTUTOR_A6_LIVE=1 runs the person's own Claude Code");
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(root.join("notes.txt"), "alpha\n2\ngamma\n").unwrap();
        let env = crate::shellenv::get();
        let path = env.get("PATH").cloned().unwrap_or_default();
        let (program, args, shown) = command_line("claude-code", &path).unwrap();
        let mut cmd = Command::new(&program);
        cmd.args(&args).current_dir(&root).env_clear().envs(env);
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let emit: Emit = Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        });
        let (wires, _) = wires(emit);
        let started = start_with(
            "claude-code",
            "Claude Code",
            &root,
            cmd,
            shown,
            wires,
            vec![],
        )
        .unwrap();
        let request = "In notes.txt replace the line `2` with `beta`, and run exactly `touch made.txt` in the shell.";
        // the page's own note (`ACP_PLAN_NOTE`), then the request; and the page's `ACP_PLAN_APPROVED`
        let ts = include_str!("../../ui-app/src/features/codev/domain/acp-engine.ts");
        let note = |name: &str| {
            let body = ts
                .split(&format!("export const {name} = ["))
                .nth(1)
                .unwrap();
            let lines = body.split("].join").next().unwrap().lines();
            lines
                .filter_map(|l| serde_json::from_str::<String>(l.trim().trim_end_matches(',')).ok())
                .collect::<Vec<_>>()
                .join("\n")
        };
        // what the page does: while planning it refuses the blocks and the edits; then the person says yes
        let run_turn = |text: String, planning: bool| {
            let run = started.run.clone();
            let t0 = std::time::Instant::now();
            let turn = std::thread::spawn(move || super::turn(&run, &text, &[], None, planning));
            let mut said = String::new();
            while !turn.is_finished() {
                let Ok(v) = rx.recv_timeout(std::time::Duration::from_millis(200)) else {
                    continue;
                };
                let e = &v["event"];
                if v["kind"] == "hunk" && e["kind"] == "hunk_review" {
                    eprintln!("[planning={planning}] review of blocks");
                    let verdicts: Vec<HunkVerdict> = e["hunks"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|h| HunkVerdict {
                            hunk: h.as_str().unwrap().into(),
                            accept: !planning,
                            reason: planning.then(|| "plan mode".into()),
                        })
                        .collect();
                    review_ok(&started.run, e["call"].as_str().unwrap(), &verdicts);
                } else if v["kind"] == "permission" {
                    let edits = v["toolCall"]["kind"] != "execute";
                    eprintln!("[planning={planning}] asks: {}", v["toolCall"]["title"]);
                    let kind = if planning && edits {
                        "reject_once"
                    } else {
                        "allow_once"
                    };
                    let options = v["options"].as_array().unwrap();
                    let id = options.iter().find(|o| o["kind"] == kind);
                    let id = id.map(|o| o["optionId"].as_str().unwrap().to_string());
                    permission(&started.run, v["request"].as_str().unwrap(), id).unwrap();
                } else if v["kind"] == "notice" {
                    eprintln!("[planning={planning}] notice: {v}");
                } else if v["update"]["sessionUpdate"] == "agent_message_chunk" {
                    said.push_str(v["update"]["content"]["text"].as_str().unwrap_or(""));
                } else if v["update"]["sessionUpdate"] == "usage_update" {
                    eprintln!("[planning={planning}] usage: {}", v["update"]);
                }
            }
            let end = turn.join().unwrap();
            eprintln!(
                "[planning={planning}] {end:?} in {:?}\n--- it said:\n{said}\n---",
                t0.elapsed()
            );
            assert_eq!(end.as_deref(), Ok("end_turn"));
        };
        run_turn(format!("{}\n{request}", note("ACP_PLAN_NOTE")), true);
        let planned = std::fs::read_to_string(root.join("notes.txt")).unwrap();
        let made = root.join("made.txt").exists();
        run_turn(note("ACP_PLAN_APPROVED"), false);
        let done = std::fs::read_to_string(root.join("notes.txt")).unwrap();
        let ran = root.join("made.txt").exists();
        stop(&started.run).unwrap();
        assert_eq!((planned.as_str(), made), ("alpha\n2\ngamma\n", false));
        assert_eq!((done.as_str(), ran), ("alpha\nbeta\ngamma\n", true));
    }

    /// «Cost & quality» against real agents: the same small task for each `agent:model:effort` of `DXTUTOR_COST_LIVE`
    /// (commas between them; an empty model or effort is the agent's own), its rows in `DXTUTOR_COST_DB` and the page's
    /// numbers on stderr. The person accepts every block and every command; the project's test is the judge.
    /// `DXTUTOR_COST_LIVE=claude-code:haiku:,codex:: DXTUTOR_COST_DB=/tmp/x.sqlite3 cargo test -p dxtutor-ide --lib
    /// live_cost_of_each -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_cost_of_each_agent_on_the_same_task() {
        let (Ok(which), Ok(db)) = (
            std::env::var("DXTUTOR_COST_LIVE"),
            std::env::var("DXTUTOR_COST_DB"),
        ) else {
            eprintln!("skipped: DXTUTOR_COST_LIVE runs the person's own agents");
            return;
        };
        let db = PathBuf::from(db);
        drop(tutor_board::project::ProjectStore::open(&db).unwrap());
        let one = |spec: String| {
            let db = db.clone();
            std::thread::spawn(move || {
                let mut parts = spec.split(':').map(str::to_string);
                let mut part = || parts.next().unwrap_or_default();
                let (agent, model, effort) = (part(), part(), part());
                let dir = tempfile::tempdir().unwrap();
                let root = dir.path().canonicalize().unwrap();
                std::fs::write(root.join("slug.py"), "def slugify(text):\n    pass\n").unwrap();
                std::fs::write(
                    root.join("test_slug.py"),
                    "from slug import slugify\nassert slugify('  Olá, Mundo!  ') == 'ola-mundo'\nassert slugify('a--b__c') == 'a-b-c'\n\
                     assert slugify('') == ''\nassert slugify('Ação 2026') == 'acao-2026'\nprint('ok')\n",
                )
                .unwrap();
                let env = crate::shellenv::get();
                let path = env.get("PATH").cloned().unwrap_or_default();
                let (program, args, shown) = command_line(&agent, &path).unwrap();
                let mut cmd = Command::new(&program);
                cmd.args(&args).current_dir(&root).env_clear().envs(env);
                let (tx, rx) = mpsc::channel::<Value>();
                let tx = Mutex::new(tx);
                let (mut wires, _) = wires(Arc::new(move |v| {
                    let _ = tx.lock().unwrap().send(v);
                }));
                for (k, v) in [("model", model), ("effort", effort)] {
                    if !v.is_empty() {
                        wires.options.insert(k.into(), v);
                    }
                }
                let a = agent.clone();
                wires.turns = Some(Arc::new(move |mut t| {
                    t.agent = a.clone();
                    crate::agent_turns::write(&db, "/live", &t);
                }));
                let started = start_with(&agent, &agent, &root, cmd, shown, wires, vec![]).unwrap();
                for r in &started.options_refused {
                    eprintln!(
                        "[{spec}] option refused: {}",
                        serde_json::to_string(r).unwrap()
                    );
                }
                let run = started.run.clone();
                let turn = std::thread::spawn(move || {
                    let checks = Commands {
                        tests: Some("python3 test_slug.py".into()),
                        lint: None,
                        mode: "auto".into(),
                    };
                    super::turn(&run, "Implement slugify in slug.py so that `python3 test_slug.py` passes. Change only slug.py. Standard library only.", &[], Some(&checks), false)
                });
                while !turn.is_finished() {
                    let Ok(v) = rx.recv_timeout(std::time::Duration::from_millis(200)) else {
                        continue;
                    };
                    let e = &v["event"];
                    if v["kind"] == "hunk" && e["kind"] == "hunk_review" {
                        let all: Vec<HunkVerdict> = e["hunks"]
                            .as_array()
                            .unwrap()
                            .iter()
                            .map(|h| HunkVerdict {
                                hunk: h.as_str().unwrap().into(),
                                accept: true,
                                reason: None,
                            })
                            .collect();
                        review_ok(&started.run, e["call"].as_str().unwrap(), &all);
                    } else if v["kind"] == "permission" {
                        let options = v["options"].as_array().unwrap();
                        let id = options.iter().find(|o| o["kind"] == "allow_once");
                        let id = id.map(|o| o["optionId"].as_str().unwrap().to_string());
                        permission(&started.run, v["request"].as_str().unwrap(), id).unwrap();
                    }
                }
                let end = turn.join().unwrap();
                stop(&started.run).unwrap();
                let passes = Command::new("python3")
                    .arg("test_slug.py")
                    .current_dir(&root)
                    .output()
                    .unwrap();
                eprintln!(
                    "[{spec}] {end:?}, the test passes: {}",
                    passes.status.success()
                );
            })
        };
        let runs: Vec<_> = which.split(',').map(|s| one(s.to_string())).collect();
        for r in runs {
            r.join().unwrap();
        }
        let st = tutor_board::project::ProjectStore::open(&db).unwrap();
        let c = st.agent_costs(&["/live".into()], 0).unwrap();
        eprintln!("COSTS {}", serde_json::to_string(&c).unwrap());
    }

    /// ADR-0022, with the person's own agent: `/workflow` draws one for the folder, and the next conversation follows
    /// it, beside one without it on the same bug. `DXTUTOR_WORKFLOW_LIVE="claude-code:sonnet:low"`; it needs the built
    /// app (`target/debug/dxtutor-ide`), which serves the tools.
    #[test]
    #[ignore = "runs the person's own agent"]
    fn live_a_workflow_is_drawn_from_a_request_and_followed() {
        let Ok(spec) = std::env::var("DXTUTOR_WORKFLOW_LIVE") else {
            eprintln!("skipped: DXTUTOR_WORKFLOW_LIVE runs the person's own agent");
            return;
        };
        let app = Path::new(env!("CARGO_MANIFEST_DIR")).join("../target/debug/dxtutor-ide");
        assert!(app.is_file(), "build the app first");
        let folder = || {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path().canonicalize().unwrap();
            let file = |n: &str, t: &str| std::fs::write(root.join(n), t).unwrap();
            file("README.md", "# shop\n\nPython, standard library only. Tests: `python3 -m unittest`. The database changes with SQL files in `migrations/`.\n");
            file("slug.py", "import re\n\n\ndef slugify(text):\n    return re.sub(r'[ _]', '-', text.strip().lower())\n");
            file("test_slug.py", "import unittest\nfrom slug import slugify\n\n\nclass T(unittest.TestCase):\n    def test_words(self):\n        self.assertEqual(slugify('My Shop'), 'my-shop')\n");
            std::fs::create_dir(root.join("migrations")).unwrap();
            file(
                "migrations/001.sql",
                "create table product (id integer primary key, name text);\n",
            );
            (dir, root)
        };
        /// What one conversation did: its events, the drawing it proposed, its last words.
        fn talk(
            spec: &str,
            root: &Path,
            app: &Path,
            ask: &str,
            drawing: bool,
            teller: Option<crate::workflows::Teller>,
        ) -> (Vec<Value>, Option<Value>) {
            let mut parts = spec.split(':').map(str::to_string);
            let mut part = || parts.next().unwrap_or_default();
            let (agent, model, effort) = (part(), part(), part());
            let env = crate::shellenv::get();
            let path = env.get("PATH").cloned().unwrap_or_default();
            let (program, args, shown) = command_line(&agent, &path).unwrap();
            let mut cmd = Command::new(&program);
            cmd.args(&args).current_dir(root).env_clear().envs(env);
            let (tx, rx) = mpsc::channel::<Value>();
            let tx = Mutex::new(tx);
            let (mut wires, _) = wires(Arc::new(move |v| {
                let _ = tx.lock().unwrap().send(v);
            }));
            for (k, v) in [("model", model), ("effort", effort)] {
                if !v.is_empty() {
                    wires.options.insert(k.into(), v);
                }
            }
            let data = tempfile::tempdir().unwrap();
            let proposed = Arc::new(Mutex::new(None));
            if drawing {
                let p = proposed.clone();
                let show: crate::acp_tools::Show = Arc::new(move |name, v| {
                    assert_eq!(name, crate::workflows::EVENT);
                    *p.lock().unwrap() = Some(v);
                });
                wires.tools = Toolbox::new(
                    vec!["workflow".into()],
                    &show,
                    root,
                    &data.path().join("board.sqlite3"),
                )
                .unwrap();
            }
            wires.workflow = teller.map(|t| (t, None));
            let mcp = vec![crate::mcp_serve::session_server(
                app,
                root,
                data.path(),
                &agent,
            )];
            let started = start_with(&agent, &agent, root, cmd, shown, wires, mcp).unwrap();
            let (run, ask) = (started.run.clone(), ask.to_string());
            let turn = std::thread::spawn(move || super::turn(&run, &ask, &[], None, false));
            let mut seen = vec![];
            loop {
                let Ok(v) = rx.recv_timeout(std::time::Duration::from_millis(200)) else {
                    if turn.is_finished() {
                        break;
                    }
                    continue;
                };
                let e = &v["event"];
                if v["kind"] == "hunk" && e["kind"] == "hunk_review" {
                    let all: Vec<HunkVerdict> = e["hunks"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|h| HunkVerdict {
                            hunk: h.as_str().unwrap().into(),
                            accept: true,
                            reason: None,
                        })
                        .collect();
                    review_ok(&started.run, e["call"].as_str().unwrap(), &all);
                } else if v["kind"] == "permission" {
                    let options = v["options"].as_array().unwrap();
                    let id = options.iter().find(|o| o["kind"] == "allow_once");
                    let id = id.map(|o| o["optionId"].as_str().unwrap().to_string());
                    permission(&started.run, v["request"].as_str().unwrap(), id).unwrap();
                }
                seen.push(v);
            }
            eprintln!("end: {:?}", turn.join().unwrap());
            stop(&started.run).unwrap();
            let p = proposed.lock().unwrap().take();
            (seen, p)
        }
        let (_a, root) = folder();
        let (seen, p) = talk(
            &spec,
            &root,
            &app,
            "/workflow When I report a bug, first a test that fails, then the fix. I approve every database migration before it is written.",
            true,
            None,
        );
        let p = p.unwrap_or_else(|| panic!("no drawing: {}", json!(seen)));
        eprintln!("DRAWING {}", p["file"]);
        assert!(!root.join(tutor_board::project::workflow::FILE).exists());
        let file: tutor_board::project::workflow::File =
            serde_json::from_value(p["file"].clone()).unwrap();
        let store = tempfile::tempdir().unwrap();
        let store = store.path().join("trusted.json");
        crate::workflows::save(&root, &store, &file, None, true).unwrap();
        let bug = "Bug: slugify('a  b') gives 'a--b' and it must give 'a-b'. Fix it.";
        let teller = crate::workflows::teller(root.clone(), root.clone(), None, Some(store));
        let words = |seen: &[Value]| {
            let mut t = String::new();
            for v in seen {
                let (e, u) = (&v["event"], &v["update"]);
                if e["kind"] == "hunk_review" {
                    t += &format!("\n<EDIT {}>\n", e["path"]);
                } else if v["kind"] == "permission" {
                    t += &format!("\n<ASKS {}>\n", v["call"]["title"]);
                } else if u["sessionUpdate"] == "agent_message_chunk" {
                    t += u["content"]["text"].as_str().unwrap_or_default();
                }
            }
            t
        };
        std::thread::scope(|s| {
            let with = s.spawn(|| talk(&spec, &root, &app, bug, false, Some(teller)).0);
            let without = s.spawn(|| {
                let (_b, other) = folder();
                talk(&spec, &other, &app, bug, false, None).0
            });
            eprintln!("=== WITH IT\n{}", words(&with.join().unwrap()));
            eprintln!("=== WITHOUT\n{}", words(&without.join().unwrap()));
        });
    }

    /// An agent of ADR-0010 A7: it takes images and loads a session (replaying it); each prompt writes a file through
    /// the client, the fix another one, and what it was sent goes to `prompts` (one JSON per line).
    const KEEPS: &str = r#"
import json, os, sys
fixes, images, loads = sys.argv[1] == "fixes", sys.argv[2] == "images", sys.argv[3] == "loads"
def send(m):
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", **m}) + "\n"); sys.stdout.flush()
def update(u):
    send({"method": "session/update", "params": {"sessionId": "s1", "update": u}})
def write(name):
    send({"id": 1000, "method": "fs/write_text_file", "params": {"sessionId": "s1", "path": cwd + "/" + name, "content": "x\n"}})
    while json.loads(sys.stdin.readline()).get("id") != 1000: pass
for line in sys.stdin:
    m = json.loads(line)
    meth, p, r = m["method"], m.get("params", {}), {}
    if "id" not in m: continue
    if meth == "initialize": r = {"protocolVersion": 1, "agentCapabilities": {"loadSession": loads, "promptCapabilities": {"image": images}}}
    elif meth in ("session/new", "session/load"):
        cwd = p["cwd"]
        r = {"sessionId": "s1"} if meth == "session/new" else {}
        if meth == "session/load":
            update({"sessionUpdate": "user_message_chunk", "content": {"type": "text", "text": "[dxtutor] You are…\nThe person's request:\ncria a.rs"}})
            update({"sessionUpdate": "tool_call", "toolCallId": "old", "kind": "edit", "title": "Write a.rs", "locations": [{"path": cwd + "/a.rs"}]})
            update({"sessionUpdate": "tool_call_update", "toolCallId": "old", "status": "completed"})
            update({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Feito."}})
    elif meth == "session/prompt":
        text = p["prompt"][0]["text"]
        with open(cwd + "/.git/prompts", "a") as f: f.write(json.dumps(p["prompt"]) + "\n")
        if "[harness]" not in text: write("a.rs")
        elif fixes: write("b.rs")
        r = {"stopReason": "end_turn"}
    send({"id": m["id"], "result": r})
"#;

    /// One turn of [`KEEPS`] with the final check `tests` in `mode`; the person accepts every block and answers `ok` to
    /// what is asked. The folder, the run, the events, what the agent was sent and the audit.
    fn checked_turn(
        how: [&str; 3],
        tests: &str,
        mode: &str,
        ok: bool,
        resume: Option<&str>,
    ) -> (tempfile::TempDir, Started, Vec<Value>, Vec<Value>, Rows) {
        let dir = tempfile::tempdir().unwrap();
        for a in [
            ["init", "-q"],
            ["config", "user.name"],
            ["config", "user.email"],
        ] {
            let mut g = Command::new("git");
            g.args(a).current_dir(dir.path());
            if a[0] == "config" {
                g.arg("t");
            }
            assert!(g.status().unwrap().success());
        }
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let (mut w, rows) = wires(Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        }));
        w.resume = resume.map(str::to_string);
        let mut cmd = Command::new("python3");
        cmd.arg("-c").arg(KEEPS).args(how).current_dir(dir.path());
        // each test is an agent of its own: the same session open twice is refused
        let agent = format!("fake-{}", dir.path().display());
        let started =
            start_with(&agent, "Fake", dir.path(), cmd, "fake".into(), w, vec![]).unwrap();
        let (run, tests, mode) = (started.run.clone(), tests.to_string(), mode.to_string());
        let turn = std::thread::spawn(move || {
            let c = Commands {
                tests: (!tests.is_empty()).then_some(tests),
                lint: None,
                mode,
            };
            super::turn(&run, "vai", &[], Some(&c), false)
        });
        let mut seen = vec![];
        while !turn.is_finished() || !seen.is_empty() {
            let Ok(v) = rx.recv_timeout(std::time::Duration::from_millis(300)) else {
                if turn.is_finished() {
                    break;
                }
                continue;
            };
            if v["event"]["kind"] == "hunk_review" {
                let all: Vec<HunkVerdict> = v["event"]["hunks"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|h| HunkVerdict {
                        hunk: h.as_str().unwrap().into(),
                        accept: true,
                        reason: None,
                    })
                    .collect();
                review_ok(&started.run, v["event"]["call"].as_str().unwrap(), &all);
            }
            if v["kind"] == "permission" {
                let id = v["request"].as_str().unwrap();
                permission(&started.run, id, ok.then(|| "y".into())).unwrap();
            }
            seen.push(v);
        }
        assert_eq!(turn.join().unwrap().unwrap(), "end_turn");
        let sent = std::fs::read_to_string(dir.path().join(".git/prompts")).unwrap();
        let sent = sent.lines().map(|l| serde_json::from_str(l).unwrap());
        (dir, started, seen, sent.collect(), rows)
    }

    fn validations(seen: &[Value]) -> Vec<String> {
        seen.iter()
            .filter(|v| v["event"]["kind"] == "validation")
            .inspect(|v| assert_eq!(v["event"]["accepted"], true))
            .map(|v| v["event"]["status"].as_str().unwrap().to_string())
            .collect()
    }

    fn no_python() -> bool {
        Command::new("python3").arg("-V").output().is_err()
    }

    const A_NEEDS_B: &str = "test ! -e a.rs || test -e b.rs";

    #[test]
    fn a7_a_turn_ends_with_the_checks_and_the_agent_proposes_one_fix() {
        if no_python() {
            return;
        }
        let (d, s, seen, sent, rows) =
            checked_turn(["fixes", "-", "-"], A_NEEDS_B, "assist", true, None);
        assert_eq!(validations(&seen), ["repairing", "passed"], "{seen:?}");
        assert!(d.path().join("b.rs").exists());
        assert_eq!(sent.len(), 2);
        assert!(sent[1][0]["text"]
            .as_str()
            .unwrap()
            .starts_with("[harness]"));
        // what the rules allowed is in the audit, and not as the person's answer
        let own: Vec<_> = split(&rows).1;
        assert!(!own.is_empty() && own.iter().all(|a| a.kind.contains("run_tests")));
        stop(&s.run).unwrap();

        // no fix comes: said once, what was accepted stays, and the agent hears it in the next message
        let (d, s, seen, sent, _) = checked_turn(["-", "-", "-"], A_NEEDS_B, "assist", true, None);
        assert_eq!(validations(&seen), ["repairing", "failed"]);
        assert!(d.path().join("a.rs").exists());
        assert_eq!(sent.len(), 2);
        assert!(get(&s.run).unwrap().host.take_notes()[0].contains("ficou a falhar"));
        stop(&s.run).unwrap();
    }

    #[test]
    fn a7_manual_asks_before_the_check_and_a_refusal_runs_nothing() {
        if no_python() {
            return;
        }
        for ok in [true, false] {
            let (d, s, seen, sent, rows) =
                checked_turn(["fixes", "-", "-"], "touch .git/ran", "manual", ok, None);
            let asked: Vec<_> = seen.iter().filter(|v| v["kind"] == "permission").collect();
            assert_eq!(asked.len(), 1);
            assert!(asked[0]["own"].is_string());
            assert_eq!(validations(&seen), [if ok { "passed" } else { "skipped" }]);
            assert_eq!(sent.len(), 1, "no fix for what did not run");
            let answered = split(&rows).1;
            assert_eq!((answered[0].allowed, answered[0].by_rule), (ok, false));
            if !ok {
                assert!(!d.path().join(".git/ran").exists());
            }
            stop(&s.run).unwrap();
        }
    }

    #[test]
    fn a7_stopping_the_turn_stops_the_check() {
        if no_python() {
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        let (tx, rx) = mpsc::channel::<Value>();
        let tx = Mutex::new(tx);
        let (w, _) = wires(Arc::new(move |v| {
            let _ = tx.lock().unwrap().send(v);
        }));
        let mut cmd = Command::new("python3");
        cmd.arg("-c").arg(OFFERS).current_dir(dir.path());
        let s = start_with("stops", "Fake", dir.path(), cmd, "f".into(), w, vec![]).unwrap();
        let r = get(&s.run).unwrap();
        r.host.work(|w| w.files.push("a.rs".into()));
        let run = s.run.clone();
        let t = std::thread::spawn(move || {
            let c = Commands {
                tests: Some("sleep 30".into()),
                lint: None,
                mode: "manual".into(),
            };
            r.verifier.check(&r.host, &r.folder, &c, 0, 0)
        });
        let t0 = std::time::Instant::now();
        loop {
            let v = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
            if v["kind"] == "permission" {
                permission(&run, v["request"].as_str().unwrap(), Some("y".into())).unwrap();
            }
            if v["event"]["kind"] == "tool_start" {
                break;
            }
        }
        cancel(&run).unwrap();
        assert_eq!(t.join().unwrap(), Next::Cancelled);
        assert!(t0.elapsed() < std::time::Duration::from_secs(15));
        stop(&run).unwrap();
    }

    #[test]
    fn a7_a_conversation_is_taken_up_again_with_its_history_and_past_edits_are_not_reviewed() {
        if no_python() {
            return;
        }
        let (d, s, seen, _, _) = checked_turn(["-", "-", "loads"], "", "assist", true, Some("s1"));
        assert_eq!(s.history.len(), 2, "{:?}", s.history);
        assert_eq!(s.history[0].text, "cria a.rs");
        assert_eq!(s.history[1].tools, ["Write a.rs"]);
        assert!(
            !seen.iter().any(|v| v["code"] == "edit_unreviewed"),
            "{seen:?}"
        );
        // the same conversation is not opened twice
        let again = |resume: &str| {
            let (mut w, _) = wires(Arc::new(|_| {}));
            w.resume = Some(resume.into());
            let mut cmd = Command::new("python3");
            cmd.arg("-c").arg(KEEPS).args(["-", "-", "-"]);
            start_with(
                &format!("fake-{}", d.path().display()),
                "Fake",
                d.path(),
                cmd,
                "f".into(),
                w,
                vec![],
            )
            .unwrap_err()
        };
        assert!(again("s1").contains("already open"));
        // an agent that keeps nothing says so
        assert!(again("s2").contains("does not take up"));
        stop(&s.run).unwrap();
    }

    #[test]
    fn a7_images_go_with_the_message_only_to_an_agent_that_takes_them() {
        if no_python() {
            return;
        }
        let png = Image::from_bytes(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]).unwrap();
        for takes in ["images", "-"] {
            let (d, s, ..) = checked_turn(["-", takes, "-"], "", "assist", true, None);
            assert_eq!(s.images, takes == "images");
            let run = s.run.clone();
            // the write of this turn finds the file as it is: nothing to review
            let r = super::turn(&run, "vê", std::slice::from_ref(&png), None, false);
            if takes == "images" {
                r.unwrap();
                let sent = std::fs::read_to_string(d.path().join(".git/prompts")).unwrap();
                let last: Value = serde_json::from_str(sent.lines().last().unwrap()).unwrap();
                assert_eq!(
                    last[1],
                    json!({"type": "image", "mimeType": "image/png", "data": png.data})
                );
            } else {
                assert!(r.unwrap_err().contains("does not take images"));
            }
            stop(&run).unwrap();
        }
    }
}
