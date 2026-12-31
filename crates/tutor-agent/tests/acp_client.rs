//! W4: the ACP client against a fake agent (a Python script speaking the protocol on stdio): the
//! handshake, the agent's prose as updates, a read and a permission served by the host, and a write that
//! reaches the disk only as the person decides — through the same hunks as the Co-Dev's.

use std::path::Path;
use std::process::Command;
use std::sync::{Arc, Mutex};

use serde_json::Value;
use tutor_agent::acp::{
    auth_methods, config_options, option_for, Client, EditorWrites, Host, PermissionOption, Prose,
    AUTH_REQUIRED_PREFIX,
};
use tutor_agent::{AgentEvent, Decision};

/// The fake agent: on `session/prompt` it explains, reads `a.txt`, asks to run a command, writes `a.txt`
/// and ends the turn, saying in its last message what each answer was.
const AGENT: &str = r#"
import json, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
nid = [100]
def call(method, params):
    nid[0] += 1
    send({"jsonrpc": "2.0", "id": nid[0], "method": method, "params": params})
    while True:
        m = json.loads(sys.stdin.readline())
        if m.get("id") == nid[0] and "method" not in m:
            return m
print("a log line that is not the protocol")
sys.stdout.flush()
root = None
for line in sys.stdin:
    m = json.loads(line)
    meth, mid, p = m.get("method"), m.get("id"), m.get("params", {})
    if meth == "initialize":
        assert p["clientCapabilities"]["fs"] == {"readTextFile": True, "writeTextFile": True}
        send({"jsonrpc": "2.0", "id": mid, "result": {"protocolVersion": 1, "agentCapabilities": {}, "authMethods": []}})
    elif meth == "session/new":
        root = p["cwd"]
        send({"jsonrpc": "2.0", "id": mid, "result": {"sessionId": "s1"}})
    elif meth == "session/prompt":
        up = lambda u: send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": u}})
        up({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "The second line must be a word."}})
        r = call("fs/read_text_file", {"sessionId": "s1", "path": root + "/a.txt", "line": 2, "limit": 1})
        up({"sessionUpdate": "tool_call", "toolCallId": "t1", "title": "Run make", "kind": "execute", "status": "pending"})
        perm = call("session/request_permission", {"sessionId": "s1", "toolCall": {"toolCallId": "t1"},
            "options": [{"optionId": "yes", "name": "Allow", "kind": "allow_once"}, {"optionId": "no", "name": "Reject", "kind": "reject_once"}]})
        up({"sessionUpdate": "tool_call", "toolCallId": "t2", "title": "Edit a.txt", "kind": "edit", "status": "pending"})
        w = call("fs/write_text_file", {"sessionId": "s1", "path": root + "/a.txt", "content": "1\ntwo\n3\n"})
        out = call("fs/read_text_file", {"sessionId": "s1", "path": "/etc/hostname"})
        up({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": json.dumps(
            {"read": r.get("result"), "perm": perm.get("result"), "write": "error" in w, "outside": "error" in out})}})
        send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
"#;

struct TestHost {
    files: EditorWrites,
    prose: Mutex<Prose>,
    updates: Mutex<Vec<Value>>,
    events: Mutex<Vec<AgentEvent>>,
    whys: Mutex<Vec<Option<String>>>,
    asked: Mutex<Vec<Value>>,
}

impl Host for TestHost {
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
        let why = self.prose.lock().unwrap().why();
        self.whys.lock().unwrap().push(why);
        let mut evs = vec![];
        let r = self
            .files
            .write(path, content, &mut |e| evs.push(e), &mut |_, hunks| {
                // the person accepts the block
                Decision::Hunks {
                    accepted: hunks,
                    rejected: vec![],
                    provisional: false,
                }
            });
        self.events.lock().unwrap().extend(evs);
        r
    }
    fn request_permission(
        &self,
        _s: &str,
        tc: &Value,
        options: &[PermissionOption],
    ) -> Option<String> {
        self.asked.lock().unwrap().push(tc.clone());
        option_for(options, false)
    }
    fn update(&self, _s: &str, u: &Value) {
        self.prose.lock().unwrap().update(u);
        self.updates.lock().unwrap().push(u.clone());
    }
}

fn python() -> Option<&'static str> {
    Command::new("python3")
        .arg("--version")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|_| "python3")
}

fn start(root: &Path) -> (Client, Arc<TestHost>) {
    let host = Arc::new(TestHost {
        files: EditorWrites::new(root),
        prose: Mutex::new(Prose::default()),
        updates: Mutex::new(vec![]),
        events: Mutex::new(vec![]),
        whys: Mutex::new(vec![]),
        asked: Mutex::new(vec![]),
    });
    let mut cmd = Command::new(python().unwrap());
    cmd.arg("-c").arg(AGENT).current_dir(root);
    let c = Client::spawn(cmd, host.clone()).unwrap();
    (c, host)
}

#[test]
fn an_acp_agent_edits_through_the_editor() {
    if python().is_none() {
        eprintln!("skipped: no python3");
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().canonicalize().unwrap();
    std::fs::write(root.join("a.txt"), "1\n2\n3\n").unwrap();
    let (c, host) = start(&root);
    c.initialize().unwrap();
    let s = c.new_session(&root).unwrap();
    assert_eq!(s, "s1");
    assert_eq!(c.prompt(&s, "make line 2 a word").unwrap(), "end_turn");

    // the write went through the hunks, with the agent's words as its why
    assert_eq!(
        std::fs::read_to_string(root.join("a.txt")).unwrap(),
        "1\ntwo\n3\n"
    );
    let evs = host.events.lock().unwrap();
    assert!(evs
        .iter()
        .any(|e| matches!(e, AgentEvent::HunkStart { .. })));
    assert!(evs
        .iter()
        .any(|e| matches!(e, AgentEvent::HunkApplied { .. })));
    assert_eq!(
        host.whys.lock().unwrap().as_slice(),
        [Some("The second line must be a word.".to_string())]
    );
    // the permission was asked with the tool call, and refused (once)
    assert_eq!(host.asked.lock().unwrap()[0]["toolCallId"], "t1");
    let last = host.updates.lock().unwrap().last().cloned().unwrap();
    let report: Value = serde_json::from_str(last["content"]["text"].as_str().unwrap()).unwrap();
    assert_eq!(report["read"]["content"], "2\n");
    assert_eq!(report["perm"]["outcome"]["optionId"], "no");
    assert_eq!(report["write"], false);
    // a path outside the folder is an error for the agent, not a read
    assert_eq!(report["outside"], true);
}

#[test]
fn an_agent_that_exits_fails_the_waiting_request_with_its_stderr() {
    if python().is_none() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let host = Arc::new(TestHost {
        files: EditorWrites::new(dir.path()),
        prose: Mutex::new(Prose::default()),
        updates: Mutex::new(vec![]),
        events: Mutex::new(vec![]),
        whys: Mutex::new(vec![]),
        asked: Mutex::new(vec![]),
    });
    let mut cmd = Command::new("python3");
    cmd.arg("-c").arg(
        "import sys; sys.stdin.readline(); sys.stderr.write('please sign in first'); sys.exit(1)",
    );
    let c = Client::spawn(cmd, host).unwrap();
    let e = c.initialize().unwrap_err();
    assert!(
        e.contains("exited") && e.contains("please sign in first"),
        "{e}"
    );
}

/// ADR-0010 A1: an agent that needs the person to sign in. It offers its ways in `initialize` and refuses
/// `session/new` with `auth_required` until the file `signed-in` exists in the folder — what the vendor's
/// own program leaves behind when the person signs in there.
const NEEDS_SIGN_IN: &str = r#"
import json, os, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
for line in sys.stdin:
    m = json.loads(line)
    meth, mid, p = m.get("method"), m.get("id"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": mid, "result": {"protocolVersion": 1, "agentCapabilities": {},
            "authMethods": [{"id": "vendor-login", "name": "Log in with your account", "description": "Run the vendor's program"}]}})
    elif meth == "authenticate":
        send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32603, "message": "dxtutor must never call authenticate"}})
    elif meth == "session/new":
        if os.path.exists(os.path.join(p["cwd"], "signed-in")):
            send({"jsonrpc": "2.0", "id": mid, "result": {"sessionId": "s1"}})
        else:
            send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32000, "message": "Authentication required"}})
"#;

#[test]
fn an_agent_that_needs_a_sign_in_says_so_and_works_after_it() {
    if python().is_none() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().canonicalize().unwrap();
    let spawn = || {
        let host = Arc::new(TestHost {
            files: EditorWrites::new(&root),
            prose: Mutex::new(Prose::default()),
            updates: Mutex::new(vec![]),
            events: Mutex::new(vec![]),
            whys: Mutex::new(vec![]),
            asked: Mutex::new(vec![]),
        });
        let mut cmd = Command::new("python3");
        cmd.arg("-c").arg(NEEDS_SIGN_IN).current_dir(&root);
        Client::spawn(cmd, host).unwrap()
    };
    let c = spawn();
    let init = c.initialize().unwrap();
    let methods = auth_methods(&init);
    assert_eq!(methods.len(), 1);
    assert_eq!(methods[0].id, "vendor-login");
    let e = c.new_session(&root).unwrap_err();
    assert!(e.starts_with(AUTH_REQUIRED_PREFIX), "{e}");
    assert!(e.ends_with("Authentication required"), "{e}");
    drop(c);

    // the person signed in in the vendor's program: a new connection opens the session
    std::fs::write(root.join("signed-in"), "").unwrap();
    let c = spawn();
    c.initialize().unwrap();
    assert_eq!(c.new_session(&root).unwrap(), "s1");
}

/// An agent whose model decides which efforts it offers; it logs what it was asked to set.
const OPTIONS: &str = r#"
import json, sys
model, effort = "a", "low"
def opts():
    return [{"id": "effort", "name": "Effort", "category": "thought_level", "type": "select", "currentValue": effort,
             "options": [{"value": v, "name": v} for v in (["low", "max"] if model == "b" else ["low"])]},
            {"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": model,
             "options": [{"value": "a", "name": "A"}, {"value": "b", "name": "B"}]}]
for line in sys.stdin:
    m = json.loads(line)
    p, r = m.get("params", {}), {}
    if m["method"] == "initialize": r = {"protocolVersion": 1}
    elif m["method"] == "session/new": r = {"sessionId": "s1", "configOptions": opts()}
    elif m["method"] == "session/set_config_option":
        if p["configId"] == "model": model = p["value"]
        else: effort = p["value"]
        r = {"configOptions": opts()}
    elif m["method"] == "session/prompt": r = {"stopReason": model + "/" + effort}
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": m["id"], "result": r}) + "\n"); sys.stdout.flush()
"#;

#[test]
fn the_persons_choices_are_set_model_first_and_a_stale_one_is_said() {
    let Some(py) = python() else { return };
    let dir = tempfile::tempdir().unwrap();
    let mut cmd = Command::new(py);
    cmd.arg("-c").arg(OPTIONS);
    let host = Arc::new(TestHost {
        files: EditorWrites::new(dir.path()),
        prose: Mutex::new(Prose::default()),
        updates: Mutex::new(vec![]),
        events: Mutex::new(vec![]),
        whys: Mutex::new(vec![]),
        asked: Mutex::new(vec![]),
    });
    let c = Client::spawn(cmd, host).unwrap();
    c.initialize().unwrap();
    let (s, opened) = c.open_session(dir.path(), &[], None).unwrap();
    let chosen = [("effort", "max"), ("gone", "x"), ("model", "b")]
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .into();
    // «max» exists only once the model is «b»
    let (refused, now) = c.set_options(&s, &opened, &chosen);
    let current: Vec<_> = config_options(&now)
        .into_iter()
        .map(|o| (o.id, o.current))
        .collect();
    assert_eq!(
        current,
        [("effort", "max"), ("model", "b")].map(|(k, v)| (k.to_string(), v.to_string()))
    );
    assert_eq!(c.prompt(&s, "hi").unwrap(), "b/max");
    assert_eq!(refused.len(), 1);
    assert_eq!(refused[0].0, "gone");
    let stale = [("model".to_string(), "z".to_string())].into();
    let (refused, _) = c.set_options(&s, &opened, &stale);
    assert!(
        refused[0].1.contains("no longer offers \"z\""),
        "{refused:?}"
    );
}
