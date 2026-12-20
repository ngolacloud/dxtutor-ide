//! ADR-0010 A4: `dxtutor-ide mcp-serve` end to end — the real binary, started by an ACP agent the way a Gemini CLI
//! or Claude Code starts the MCP servers of its `session/new`. The agent here is a fake (Python): it starts each stdio
//! server it was given, initializes it, lists the tools, calls a read and an action that asks the person, and writes
//! what it got. A read answers (secrets masked), the action is refused, and both are in the IDE's audit log.

use std::process::Command;
use std::sync::Arc;

use serde_json::Value;
use tutor_agent::acp::{Client, Host, PermissionOption};

fn bin_path() -> std::path::PathBuf {
    if let Some(p) = option_env!("CARGO_BIN_EXE_dxtutor-ide") {
        return p.into();
    }
    let exe = std::env::current_exe().unwrap();
    let dir = exe.parent().unwrap().parent().unwrap();
    let b = dir.join("dxtutor-ide");
    assert!(
        b.exists(),
        "build the IDE first: cargo build -p dxtutor-ide ({})",
        b.display()
    );
    b
}

const FAKE: &str = r#"
import json, subprocess, sys
def send(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
for line in sys.stdin:
    m = json.loads(line)
    meth, p = m.get("method"), m.get("params", {})
    if meth == "initialize":
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"protocolVersion": 1, "agentInfo": {"name": "fake", "version": "1"}}})
    elif meth == "session/new":
        got = {"servers": p["mcpServers"], "answers": []}
        for s in p["mcpServers"]:
            srv = subprocess.Popen([s["command"]] + s["args"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
            msgs = [
                {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "fake", "version": "1"}}},
                {"jsonrpc": "2.0", "method": "notifications/initialized"},
                {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
                {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "ide", "arguments": {"action": "spec.show", "args": {"id": "RF-1"}}}},
                {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "ide", "arguments": {"action": "incident.open", "args": {"title": "down", "severity": "SEV-1"}}}},
            ]
            for x in msgs:
                srv.stdin.write(json.dumps(x) + "\n"); srv.stdin.flush()
                if "id" in x:
                    got["answers"].append(json.loads(srv.stdout.readline()))
            srv.stdin.close(); got["exit"] = srv.wait()
        open(p["cwd"] + "/mcp-results.json", "w").write(json.dumps(got))
        send({"jsonrpc": "2.0", "id": m["id"], "result": {"sessionId": "s1"}})
"#;

struct NoHost;

impl Host for NoHost {
    fn read_text_file(
        &self,
        _: &str,
        _: &str,
        _: Option<u64>,
        _: Option<u64>,
    ) -> Result<String, String> {
        Err("no".into())
    }
    fn write_text_file(&self, _: &str, _: &str, _: &str) -> Result<(), String> {
        Err("no".into())
    }
    fn request_permission(&self, _: &str, _: &Value, _: &[PermissionOption]) -> Option<String> {
        None
    }
    fn update(&self, _: &str, _: &Value) {}
}

#[test]
fn an_acp_agent_reads_the_ide_through_mcp_and_every_call_is_audited() {
    if Command::new("python3").arg("-V").output().is_err() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let root = dir.path().canonicalize().unwrap();
    std::fs::create_dir_all(root.join("docs/spec")).unwrap();
    std::fs::write(
        root.join("docs/spec/requirements.md"),
        "# Requisitos\n\n## RF-1 — Entrar com s3cr3t-v4lue-123456\n\nPrioridade: Must\nEstado: proposto\n\nCritérios:\n\
         - Dado um utilizador, Quando entra, Então vê o painel\n",
    )
    .unwrap();
    std::fs::write(root.join(".env"), "API_TOKEN=s3cr3t-v4lue-123456\n").unwrap();

    let server =
        dxtutor_ide_lib::mcp_serve::session_server(&bin_path(), &root, data.path(), "gemini-cli");
    let mut cmd = Command::new("python3");
    cmd.arg("-c").arg(FAKE).current_dir(&root);
    let client = Client::spawn(cmd, Arc::new(NoHost)).unwrap();
    client.initialize().unwrap();
    assert_eq!(client.new_session_with(&root, &[server]).unwrap(), "s1");
    client.kill();

    let got: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join("mcp-results.json")).unwrap())
            .unwrap();
    assert_eq!(got["servers"][0]["name"], "dxtutor");
    assert_eq!(got["exit"], 0, "{got}");
    let a = &got["answers"];
    assert_eq!(a[0]["result"]["serverInfo"]["name"], "dxtutor", "{got}");
    assert_eq!(a[1]["result"]["tools"][0]["name"], "ide");
    let read = &a[2]["result"];
    assert_eq!(read["isError"], false, "{got}");
    let text = read["content"][0]["text"].as_str().unwrap();
    assert!(text.contains("RF-1") && text.contains("Entrar"), "{text}");
    assert!(!text.contains("s3cr3t-v4lue-123456"), "{text}");
    assert_eq!(a[3]["result"]["isError"], true, "{got}");

    let st = tutor_board::project::ProjectStore::open(&data.path().join("board.sqlite3")).unwrap();
    let rows = st.audit(&root.display().to_string(), None).unwrap();
    let call = |c: &str| rows.iter().find(|e| e.call.as_deref() == Some(c));
    let r = call("mcp.spec.show").expect("the read is audited");
    assert_eq!(r.outcome.as_deref(), Some("ok"));
    assert_eq!(r.tool.as_deref(), Some("acp"));
    assert_eq!(r.path.as_deref(), Some("agent gemini-cli"));
    let refused = call("mcp.incident.open").expect("the refusal is audited");
    assert_eq!(refused.outcome.as_deref(), Some("denied"));
}
