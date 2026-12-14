//! W4 (docs/v2/AUDIT-harness-2.md F5): an external agent over the Agent Client Protocol, writing THROUGH
//! the editor. The client is [`tutor_agent::acp`]; this is the host side of the IDE:
//!
//! - **Only the catalogue's ACP entry points run** ([`crate::agents::AcpSpec`]), found on the login shell's
//!   PATH, in the folder the person opened (never a worktree: the Dev follows the hunks in the editor of
//!   that folder). The UI names the agent; the program and its arguments are decided here.
//! - **Each `fs/write_text_file` is a review:** the change becomes hunks (the same events as a Co-Dev write,
//!   on `acp://event` with the run), waits for the person's decision per block ([`review`]) and only the
//!   accepted blocks reach the disk. Nothing outside the folder is read or written for the agent.
//! - **Permissions** (`session/request_permission`) go to the person ([`permission`]); the run never answers
//!   "always" by itself. Stopping a run refuses whatever was still waiting.
//! - What the agent writes with its own shell is NOT covered (the client offers no terminal): the agent is
//!   the vendor's program with the person's credentials, outside dxtutor's sandbox — the UI says so.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, LazyLock, Mutex};

use serde::Serialize;
use serde_json::{json, Value};
use tutor_agent::acp::{Client, EditorWrites, Host, PermissionOption, Prose};
use tutor_agent::agent::{AgentEvent, Decision};

use crate::codev_agent::HunkVerdict;

/// Where a run's events go (the app emits them on `acp://event`; the tests collect them).
pub type Emit = Arc<dyn Fn(Value) + Send + Sync>;

/// A write waiting for the person: its blocks and where the decision goes.
type Waiting = (Vec<String>, mpsc::Sender<Decision>);

/// The host of one run: the files side, the decisions it waits for and the agent's prose.
pub struct RunHost {
    run: String,
    label: String,
    writes: EditorWrites,
    emit: Emit,
    /// call → (its hunks, where the decision goes)
    hunks: Mutex<HashMap<String, Waiting>>,
    /// permission request id → where the chosen option goes
    perms: Mutex<HashMap<String, mpsc::Sender<Option<String>>>>,
    prose: Mutex<Prose>,
    seq: AtomicU64,
}

impl RunHost {
    pub fn new(run: &str, label: &str, root: &Path, emit: Emit) -> Self {
        RunHost {
            run: run.into(),
            label: label.into(),
            writes: EditorWrites::new(root),
            emit,
            hunks: Mutex::new(HashMap::new()),
            perms: Mutex::new(HashMap::new()),
            prose: Mutex::new(Prose::default()),
            seq: AtomicU64::new(0),
        }
    }

    fn send(&self, kind: &str, body: Value) {
        let mut v = json!({ "run": self.run, "kind": kind });
        if let (Some(o), Value::Object(b)) = (v.as_object_mut(), body) {
            o.extend(b);
        }
        (self.emit)(v);
    }

    fn event(&self, e: &AgentEvent) {
        self.send("hunk", json!({ "event": e }));
    }

    /// The person decided the blocks of `call`. The last decision about a block wins; a block without one
    /// counts as rejected; an unknown block is an error and leaves the review waiting.
    pub fn review(&self, call: &str, decisions: &[HunkVerdict]) -> Result<(), String> {
        let mut map = self.hunks.lock().unwrap();
        let (hunks, _) = map
            .get(call)
            .ok_or_else(|| format!("no change waiting for review with the id {call}"))?;
        if let Some(d) = decisions.iter().find(|d| !hunks.contains(&d.hunk)) {
            return Err(format!("unknown block in this review: {}", d.hunk));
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
        .map_err(|_| "the agent no longer waits for this decision".to_string())
    }

    /// The person answered a permission request (`None`: refused / dismissed).
    pub fn permission(&self, request: &str, option: Option<String>) -> Result<(), String> {
        let tx = self
            .perms
            .lock()
            .unwrap()
            .remove(request)
            .ok_or_else(|| format!("no permission request waiting with the id {request}"))?;
        tx.send(option)
            .map_err(|_| "the agent no longer waits for this answer".to_string())
    }

    /// Refuses everything still waiting (the run stops).
    pub fn abandon(&self) {
        self.hunks.lock().unwrap().clear();
        self.perms.lock().unwrap().clear();
    }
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
        let why = self.prose.lock().unwrap().why();
        let rel = path
            .strip_prefix(&*self.writes.root().to_string_lossy())
            .map(|r| r.trim_start_matches('/'))
            .unwrap_or(path)
            .to_string();
        self.writes.write(
            path,
            content,
            &mut |e| self.event(&e),
            &mut |call, hunks| {
                let (tx, rx) = mpsc::channel();
                self.hunks
                    .lock()
                    .unwrap()
                    .insert(call.to_string(), (hunks.clone(), tx));
                self.event(&AgentEvent::HunkReview {
                    call: call.to_string(),
                    hunks,
                    reason: format!("{} (ACP) quer mudar {rel}", self.label),
                    why: why.clone(),
                    violations: vec![],
                });
                rx.recv()
                    .unwrap_or_else(|_| Decision::Deny("the run stopped".into()))
            },
        )
    }

    fn request_permission(
        &self,
        _session: &str,
        tool_call: &Value,
        options: &[PermissionOption],
    ) -> Option<String> {
        let request = format!("perm-{}", self.seq.fetch_add(1, Ordering::Relaxed) + 1);
        let (tx, rx) = mpsc::channel();
        self.perms.lock().unwrap().insert(request.clone(), tx);
        self.send(
            "permission",
            json!({ "request": request, "toolCall": tool_call, "options": options }),
        );
        let chosen = rx.recv().ok().flatten()?;
        // only an option the agent offered, and never an "always" the person did not pick
        options
            .iter()
            .any(|o| o.option_id == chosen)
            .then_some(chosen)
    }

    fn update(&self, _session: &str, update: &Value) {
        self.prose.lock().unwrap().update(update);
        self.send("update", json!({ "update": update }));
    }
}

/// A running ACP agent.
pub struct Run {
    pub session: String,
    pub host: Arc<RunHost>,
    client: Client,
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
}

/// The exact command line of the agent's ACP entry point (as the approval shows it).
pub fn command_line(agent: &str, path: &str) -> Result<(PathBuf, Vec<String>, String), String> {
    let s = crate::agents::spec(agent)?;
    let a = s
        .acp
        .ok_or_else(|| format!("{} does not speak the Agent Client Protocol", s.label))?;
    let program = crate::agents::find_on(path, a.program)
        .ok_or_else(|| format!("{} is not installed: {}", a.program, a.install))?;
    let args: Vec<String> = a.args.iter().map(|x| x.to_string()).collect();
    let shown = std::iter::once(program.display().to_string())
        .chain(args.iter().cloned())
        .collect::<Vec<_>>()
        .join(" ");
    Ok((program, args, shown))
}

/// Starts `cmd` as the ACP agent `agent` (label `label`) in `root`: initialize, a new session.
pub fn start_with(
    agent: &str,
    label: &str,
    root: &Path,
    cmd: Command,
    shown: String,
    emit: Emit,
) -> Result<Started, String> {
    if !root.is_absolute() || !root.is_dir() {
        return Err(format!("not a folder: {}", root.display()));
    }
    let root = root
        .canonicalize()
        .map_err(|e| format!("{}: {e}", root.display()))?;
    let id = format!("acp-{}", NEXT.fetch_add(1, Ordering::Relaxed) + 1);
    let host = Arc::new(RunHost::new(&id, label, &root, emit));
    let client = Client::spawn(cmd, host.clone())?;
    let init = client.initialize().inspect_err(|_| client.kill())?;
    let session = client.new_session(&root).inspect_err(|_| client.kill())?;
    let run = Arc::new(Run {
        session,
        host,
        client,
    });
    RUNS.lock().unwrap().insert(id.clone(), run);
    Ok(Started {
        run: id,
        agent: agent.into(),
        label: label.into(),
        command: shown,
        root: root.display().to_string(),
        agent_info: init.get("agentInfo").cloned(),
    })
}

/// Starts the catalogue's ACP entry point of `agent` in `root`, with the login shell's environment.
pub fn start(agent: &str, root: &Path, emit: Emit) -> Result<Started, String> {
    let env = crate::shellenv::get();
    let path = env.get("PATH").cloned().unwrap_or_default();
    let (program, args, shown) = command_line(agent, &path)?;
    let label = crate::agents::spec(agent)?.label;
    let mut cmd = Command::new(&program);
    cmd.args(&args).current_dir(root).env_clear();
    for (k, v) in env {
        cmd.env(k, v);
    }
    start_with(agent, label, root, cmd, shown, emit)
}

fn get(run: &str) -> Result<Arc<Run>, String> {
    RUNS.lock()
        .unwrap()
        .get(run)
        .cloned()
        .ok_or_else(|| format!("no ACP agent running with the id {run}"))
}

/// One prompt; blocks until the turn ends. The stop reason (`end_turn`, `cancelled`, `refusal`…).
pub fn prompt(run: &str, text: &str) -> Result<String, String> {
    let r = get(run)?;
    r.client.prompt(&r.session, text)
}

pub fn cancel(run: &str) -> Result<(), String> {
    let r = get(run)?;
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
pub fn stop(run: &str) -> Result<(), String> {
    let r = RUNS
        .lock()
        .unwrap()
        .remove(run)
        .ok_or_else(|| format!("no ACP agent running with the id {run}"))?;
    r.host.abandon();
    r.client.kill();
    Ok(())
}

/// Ends every run (the app exits).
pub fn stop_all() {
    let runs: Vec<_> = RUNS.lock().unwrap().drain().map(|(_, r)| r).collect();
    for r in runs {
        r.host.abandon();
        r.client.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            fake(dir.path()),
            "fake".into(),
            emit,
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
        // an unknown block is refused and the review keeps waiting
        assert!(review_err(&started.run, &call, "nope"));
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
        stop(&started.run).unwrap();
        assert!(prompt(&started.run, "again").is_err());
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
        let started = start_with(
            "claude-code",
            "Fake",
            dir.path(),
            fake(dir.path()),
            "fake".into(),
            emit,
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
}
