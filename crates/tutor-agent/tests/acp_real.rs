//! W4 against a REAL agent: the ACP client of `acp_client.rs`, now driving an agent from another vendor
//! (Claude Code's ACP adapter, `@agentclientprotocol/claude-agent-acp`) in a throwaway repository.
//!
//! Measured on 2026-12-15 (adapter 0.117.1): that adapter never calls `fs/write_text_file` — its Edit writes
//! the disk itself — and a session starts in `auto`, which asks nothing. So the client puts the session in
//! the mode that asks ([`tutor_agent::acp::asking_mode`]) and the host reviews the permission of each edit as
//! hunks ([`EditorWrites::review_edit`]), as `src-tauri/src/acp_host.rs` does. This proves, with the real
//! agent, that an accepted edit lands as accepted and a rejected block never reaches the disk.
//!
//! Ignored: it runs the person's own agent, with their account, and costs credit. Run it with
//! `DXTUTOR_REAL_ACP=<the adapter's command> cargo test -p tutor-agent --test acp_real -- --ignored
//! --nocapture --test-threads=1` (`DXTUTOR_REAL_ACP_MODEL` picks the model, through `ANTHROPIC_MODEL`;
//! `DXTUTOR_REAL_ACP_TRACE` prints the tool calls).

use std::collections::HashMap;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, Mutex};

use serde_json::Value;
use tutor_agent::acp::{
    edit_of, option_for, Client, EditReview, EditorWrites, Host, PendingEdit, PermissionOption,
    Prose,
};
use tutor_agent::{AgentEvent, Decision};

/// What the person does with the blocks of an edit.
#[derive(Clone, Copy)]
enum Blocks {
    Accept,
    Reject,
}

struct RealHost {
    files: EditorWrites,
    blocks: Blocks,
    prose: Mutex<Prose>,
    events: Mutex<Vec<AgentEvent>>,
    whys: Mutex<Vec<Option<String>>>,
    /// tool call → an accepted edit the agent has yet to write
    pending: Mutex<HashMap<String, PendingEdit>>,
    /// what `finish_edit` said of each accepted edit
    finished: Mutex<Vec<Result<(), String>>>,
    writes: Mutex<Vec<String>>,
    asked: Mutex<Vec<(String, Option<String>)>>,
    text: Mutex<String>,
}

impl RealHost {
    fn decide(&self, hunks: Vec<String>) -> Decision {
        match self.blocks {
            Blocks::Accept => Decision::Hunks {
                accepted: hunks,
                rejected: vec![],
                provisional: false,
            },
            Blocks::Reject => Decision::Hunks {
                accepted: vec![],
                rejected: hunks
                    .into_iter()
                    .map(|h| (h, "keep the digit".to_string()))
                    .collect(),
                provisional: false,
            },
        }
    }

    fn record(&self, e: AgentEvent) {
        self.events.lock().unwrap().push(e);
    }
}

impl Host for RealHost {
    fn read_text_file(
        &self,
        _s: &str,
        path: &str,
        line: Option<u64>,
        limit: Option<u64>,
    ) -> Result<String, String> {
        self.files.read(path, line, limit)
    }
    fn write_text_file(&self, _s: &str, path: &str, content: &str) -> Result<(), String> {
        self.writes.lock().unwrap().push(path.to_string());
        let why = self.prose.lock().unwrap().why();
        self.whys.lock().unwrap().push(why);
        self.files
            .write(path, content, &mut |e| self.record(e), &mut |_, hunks| {
                self.decide(hunks)
            })
    }
    /// An edit with its diff is reviewed as hunks (as the app's host does); anything else that is not a
    /// read is refused — a command above all.
    fn request_permission(
        &self,
        _s: &str,
        tc: &Value,
        options: &[PermissionOption],
    ) -> Option<String> {
        if std::env::var("DXTUTOR_REAL_ACP_TRACE").is_ok() {
            eprintln!("permission: {tc}");
        }
        let title = tc["title"].as_str().unwrap_or("").to_string();
        let pick = if let Some(edit) = edit_of(tc) {
            let why = self.prose.lock().unwrap().why();
            self.whys.lock().unwrap().push(why);
            match self
                .files
                .review_edit(&edit, &mut |e| self.record(e), &mut |_, h| self.decide(h))
            {
                Ok(EditReview::Accepted(p)) => {
                    self.pending.lock().unwrap().insert(edit.call.clone(), p);
                    option_for(options, true)
                }
                Ok(EditReview::Unchanged) => option_for(options, true),
                Ok(EditReview::Refused | EditReview::Forbidden(_)) => option_for(options, false),
                Err(e) => panic!("the edit could not be shown as hunks: {e}"),
            }
        } else {
            option_for(options, tc["kind"] == "read")
        };
        self.asked.lock().unwrap().push((title, pick.clone()));
        pick
    }
    fn update(&self, _s: &str, u: &Value) {
        self.prose.lock().unwrap().update(u);
        if std::env::var("DXTUTOR_REAL_ACP_TRACE").is_ok()
            && matches!(
                u["sessionUpdate"].as_str(),
                Some("tool_call" | "tool_call_update")
            )
        {
            eprintln!("update: {u}");
        }
        if u["sessionUpdate"] == "agent_message_chunk" {
            if let Some(t) = u["content"]["text"].as_str() {
                self.text.lock().unwrap().push_str(t);
            }
        }
        if u["sessionUpdate"] == "tool_call_update"
            && matches!(u["status"].as_str(), Some("completed" | "failed"))
        {
            let id = u["toolCallId"].as_str().unwrap_or("");
            let pending = self.pending.lock().unwrap().remove(id);
            if let Some(p) = pending {
                let r = self.files.finish_edit(p, &mut |e| self.record(e));
                self.finished.lock().unwrap().push(r);
            }
        }
    }
}

/// The adapter's command, or `None` (and the test says why) when it was not asked for.
fn adapter() -> Option<String> {
    match std::env::var("DXTUTOR_REAL_ACP") {
        Ok(c) if !c.trim().is_empty() => Some(c),
        _ => {
            eprintln!("skipped: set DXTUTOR_REAL_ACP to the ACP adapter's command");
            None
        }
    }
}

/// A git repository with `notes.txt`, the file the agent is asked to change.
fn repo() -> (tempfile::TempDir, std::path::PathBuf) {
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
        let ok = Command::new("git")
            .args(args)
            .current_dir(&root)
            .status()
            .unwrap()
            .success();
        assert!(ok, "git {args:?}");
    }
    (dir, root)
}

fn run(command: &str, root: &Path, blocks: Blocks) -> (Arc<RealHost>, String) {
    let host = Arc::new(RealHost {
        files: EditorWrites::new(root),
        blocks,
        prose: Mutex::new(Prose::default()),
        events: Mutex::new(vec![]),
        whys: Mutex::new(vec![]),
        pending: Mutex::new(HashMap::new()),
        finished: Mutex::new(vec![]),
        writes: Mutex::new(vec![]),
        asked: Mutex::new(vec![]),
        text: Mutex::new(String::new()),
    });
    let mut cmd = Command::new(command);
    cmd.current_dir(root);
    if let Ok(m) = std::env::var("DXTUTOR_REAL_ACP_MODEL") {
        cmd.env("ANTHROPIC_MODEL", m);
    }
    let c = Client::spawn(cmd, host.clone()).unwrap();
    let init = c
        .initialize()
        .unwrap_or_else(|e| panic!("initialize: {e}\n{}", c.stderr_tail()));
    eprintln!("agent: {}", init["agentInfo"]);
    // the client puts the session in the mode that asks before each edit
    let s = c
        .new_session(root)
        .unwrap_or_else(|e| panic!("session/new: {e}\n{}", c.stderr_tail()));
    let stop = c
        .prompt(
            &s,
            "In notes.txt, line 2 is the digit 2. Change it to the word beta, so the file reads alpha, beta, \
             gamma. Use your file editing tool on notes.txt; do not run shell commands. Then stop.",
        )
        .unwrap_or_else(|e| panic!("session/prompt: {e}\n{}", c.stderr_tail()));
    c.kill();
    (host, stop)
}

fn kinds(host: &RealHost) -> Vec<&'static str> {
    host.events
        .lock()
        .unwrap()
        .iter()
        .map(|e| match e {
            AgentEvent::HunkStart { .. } => "start",
            AgentEvent::HunkReview { .. } => "review",
            AgentEvent::HunkApplied { .. } => "applied",
            AgentEvent::HunkRejected { .. } => "rejected",
            AgentEvent::HunkStale { .. } => "stale",
            _ => "other",
        })
        .collect()
}

fn report(host: &RealHost, stop: &str) {
    eprintln!("stop: {stop}");
    eprintln!("asked: {:?}", host.asked.lock().unwrap());
    eprintln!("hunk events: {:?}", kinds(host));
    eprintln!("finished: {:?}", host.finished.lock().unwrap());
    eprintln!("fs writes: {:?}", host.writes.lock().unwrap());
    eprintln!("whys: {:?}", host.whys.lock().unwrap());
    eprintln!("said: {}", host.text.lock().unwrap().trim());
}

#[test]
#[ignore = "runs a real agent with the person's account (credit): DXTUTOR_REAL_ACP=<command>"]
fn a_real_agent_edits_through_the_editor() {
    let Some(command) = adapter() else { return };
    let (_dir, root) = repo();
    let (host, stop) = run(&command, &root, Blocks::Accept);
    report(&host, &stop);

    assert_eq!(stop, "end_turn");
    // the edit was shown as hunks before it was allowed, and found on disk as accepted
    let k = kinds(&host);
    assert!(k.contains(&"start") && k.contains(&"applied"), "{k:?}");
    assert!(!k.contains(&"stale"), "{k:?}");
    assert!(host.finished.lock().unwrap().iter().all(|r| r.is_ok()));
    assert_eq!(
        std::fs::read_to_string(root.join("notes.txt")).unwrap(),
        "alpha\nbeta\ngamma\n"
    );
}

#[test]
#[ignore = "runs a real agent with the person's account (credit): DXTUTOR_REAL_ACP=<command>"]
fn a_block_the_person_rejects_never_reaches_the_disk() {
    let Some(command) = adapter() else { return };
    let (_dir, root) = repo();
    let (host, stop) = run(&command, &root, Blocks::Reject);
    report(&host, &stop);

    // the agent asked, saw the blocks rejected, and wrote nothing — nor anything behind the editor's back
    let k = kinds(&host);
    assert!(k.contains(&"start") && k.contains(&"rejected"), "{k:?}");
    assert!(!k.contains(&"applied"), "{k:?}");
    assert_eq!(
        std::fs::read_to_string(root.join("notes.txt")).unwrap(),
        "alpha\n2\ngamma\n"
    );
    let status = Command::new("git")
        .args(["status", "--porcelain"])
        .current_dir(&root)
        .output()
        .unwrap();
    assert_eq!(String::from_utf8_lossy(&status.stdout), "");
}
