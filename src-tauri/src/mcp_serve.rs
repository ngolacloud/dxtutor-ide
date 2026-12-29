//! `dxtutor-ide mcp-serve` (ADR-0010 A4): what the IDE knows about the open project, for an agent that is not the
//! Co-Dev — a Claude Code, a Gemini CLI started through ACP — as a local MCP server over stdio. The IDE passes it in
//! the agent's `session/new` (`acp_host`), so the agent can ask for the specification, the Project, git and the
//! codebase map the way the Co-Dev does with its `ide` tool.
//!
//! The rules, all here:
//! - **only reads**: the actions of the `ide` tool that only read (the toolset-13 ones, `spec.*`, and the toolset-14
//!   ones of level `Read`). Anything that asks the person in the Co-Dev (`work.bind`, `incident.open`, `iac.plan`,
//!   `runbook.check`…) is not offered and is refused if asked for: an outside agent has no approval dialog here;
//! - **every call is audited**, refused ones too (feature `acp`, action `mcp.<action>`), in the Project store of the
//!   open folder; a call whose row cannot be written gives the agent nothing;
//! - **the tools of a `/backlog`, a `/debug`…** (ADR-0010 A9) are the app's: this process, which has no window, only
//!   hands their calls over to it ([`crate::acp_tools`], where their rules are), and only in the runs that have them;
//! - **secrets are masked** in what goes back (the redaction rules and the `.env` values of the folder): the answer
//!   goes to another vendor's model, past the redaction of our own requests.

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use serde_json::{json, Value};
use tutor_agent::{Tool, ToolCtx};

use crate::ide_tool::{ops, IdeTool, ACTIONS, IDE_TOOL, SPEC_ACTIONS};

/// The MCP versions this server answers in (the newest first); another one gets the newest.
const VERSIONS: &[&str] = &["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

/// Why an action that is not offered is refused (the agent reads it, and the audit row keeps it).
pub const READS_ONLY: &str =
    "only the IDE's read actions are offered to an outside agent: the rest asks the person, \
     in the dxtutor IDE";

/// The actions an outside agent may call: the ones of the `ide` tool that only read.
pub fn allowed() -> Vec<(&'static str, &'static str)> {
    let mut v: Vec<(&str, &str)> = ACTIONS.to_vec();
    v.extend(SPEC_ACTIONS);
    v.extend(
        ops::ACTIONS
            .iter()
            .filter(|(_, l, _)| *l == ops::Level::Read)
            .map(|(a, _, d)| (*a, *d)),
    );
    v
}

/// One server: the open folder, the Project store and who is asking (the agent's catalogue id).
pub struct Server {
    root: PathBuf,
    db: PathBuf,
    agent: String,
    tool: IdeTool,
    /// the app's tools of this run, when it has any
    app: Option<crate::acp_tools::Client>,
}

impl Server {
    pub fn new(root: PathBuf, db: PathBuf, agent: String) -> Server {
        let board = Arc::new(std::sync::OnceLock::new());
        let _ = board.set(root.clone());
        let tool = IdeTool {
            root: root.clone(),
            board,
            db: Some(db.clone()),
            ops: true,
            spec: true,
            work: false,
            next: false,
        };
        Server {
            root,
            db,
            agent,
            tool,
            app: None,
        }
    }

    /// With the tools the app serves to this run.
    pub fn with_app(mut self, app: Option<crate::acp_tools::Client>) -> Server {
        self.app = app;
        self
    }

    /// The answer to one JSON-RPC message (`None` for a notification).
    pub fn handle(&self, m: &Value) -> Option<Value> {
        let id = m.get("id").cloned()?;
        let method = m["method"].as_str().unwrap_or_default();
        let r = match method {
            "initialize" => {
                let asked = m["params"]["protocolVersion"].as_str().unwrap_or_default();
                let v = VERSIONS
                    .iter()
                    .find(|v| **v == asked)
                    .unwrap_or(&VERSIONS[0]);
                Ok(json!({
                    "protocolVersion": v,
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "dxtutor", "title": "dxtutor IDE", "version": env!("CARGO_PKG_VERSION")},
                    "instructions": "What the dxtutor IDE knows about the open project: the specification (spec.check, \
                        spec.show, spec.trace), the Project board and issues, git, the codebase map. Only reads."
                }))
            }
            "ping" => Ok(json!({})),
            "tools/list" => {
                let mut tools = vec![self.definition()];
                // without the app the agent still has what this process knows
                tools.extend(self.app_tools());
                Ok(json!({"tools": tools}))
            }
            "tools/call" => Ok(self.call(&m["params"])),
            _ => Err((-32601, format!("method not found: {method}"))),
        };
        Some(match r {
            Ok(result) => json!({"jsonrpc": "2.0", "id": id, "result": result}),
            Err((code, message)) => {
                json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
            }
        })
    }

    fn app_tools(&self) -> Vec<Value> {
        self.app
            .as_ref()
            .and_then(|a| {
                a.tools()
                    .inspect_err(|e| eprintln!("dxtutor-ide mcp-serve: {e}"))
                    .ok()
            })
            .unwrap_or_default()
    }

    /// The tool of this process, `ide`, with only the actions it offers.
    fn definition(&self) -> Value {
        let actions = allowed();
        let list = actions
            .iter()
            .map(|(a, d)| format!("{a} — {d}"))
            .collect::<Vec<_>>()
            .join("\n");
        json!({
            "name": IDE_TOOL,
            "title": "dxtutor IDE",
            "description": format!("What the dxtutor IDE knows about this project, by action; every action only \
                reads. Check the specification (spec.check) before and after you change it, and trace a file \
                (spec.trace) before you change code.\n{list}"),
            "inputSchema": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": actions.iter().map(|a| a.0).collect::<Vec<_>>()},
                    "args": {"type": "object", "description": "the action's arguments, e.g. {\"key\": \"SHOP-12\"}"}
                },
                "required": ["action"],
                "additionalProperties": false
            },
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        })
    }

    /// `tools/call`: the result an MCP client reads (`isError` for a refusal or a failure).
    fn call(&self, p: &Value) -> Value {
        let text = |t: String, error: bool| json!({"content": [{"type": "text", "text": t}], "isError": error});
        let name = p["name"].as_str().unwrap_or_default();
        let input = p.get("arguments").cloned().unwrap_or_else(|| json!({}));
        if let Some(app) = self
            .app
            .as_ref()
            .filter(|_| name != IDE_TOOL && self.app_tools().iter().any(|t| t["name"] == name))
        {
            // asked about, recorded and masked by the app
            let (t, error) = app.call(name, &input);
            return text(t, error);
        }
        let action = input["action"].as_str().unwrap_or_default().to_string();
        let offered = name == IDE_TOOL && allowed().iter().any(|(a, _)| *a == action);
        // the row is written for every call; without the store nothing runs
        let mut store = match tutor_board::project::ProjectStore::open(&self.db) {
            Ok(s) => s,
            Err(e) => {
                return text(
                    format!("the IDE's audit log is not available, so nothing runs: {e}"),
                    true,
                )
            }
        };
        if !offered {
            let what = if name == IDE_TOOL {
                action.as_str()
            } else {
                name
            };
            let _ = self.audit(&mut store, &action, &input, false, None, Some(READS_ONLY));
            return text(format!("«{what}» is not offered: {READS_ONLY}"), true);
        }
        let ctx = ToolCtx {
            root: self.root.clone(),
            cancel: Arc::new(AtomicBool::new(false)),
        };
        let out = self.tool.run(&input, &ctx);
        let outcome = if out.is_error { "failed" } else { "ok" };
        if let Err(e) = self.audit(&mut store, &action, &input, true, Some(outcome), None) {
            return text(
                format!("the call could not be audited, so its result is withheld: {e}"),
                true,
            );
        }
        let masked = crate::place::Place {
            root: self.root.display().to_string(),
            board: self.root.display().to_string(),
        }
        .redactor()
        .mask(&out.content);
        text(masked, out.is_error)
    }

    fn audit(
        &self,
        store: &mut tutor_board::project::ProjectStore,
        action: &str,
        input: &Value,
        approved: bool,
        outcome: Option<&str>,
        reason: Option<&str>,
    ) -> Result<(), String> {
        let slug = |s: &str| {
            !s.is_empty()
                && s.chars().all(|c| {
                    c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-')
                })
        };
        let mut args = input.get("args").map(Value::to_string).unwrap_or_default();
        if args.len() > 2000 {
            let mut cut = 2000;
            while !args.is_char_boundary(cut) {
                cut -= 1;
            }
            args.truncate(cut);
            args.push('…');
        }
        let shown: String = action.chars().take(64).collect();
        let entry = crate::board::IdeAudit {
            feature: "acp".into(),
            action: if slug(action) && action.len() <= 60 {
                format!("mcp.{action}")
            } else {
                "mcp.unknown".into()
            },
            command: format!("{IDE_TOOL} {shown} {args}").trim().to_string(),
            scope: Some(format!("agent {}", self.agent)),
            approved,
            reason: reason.map(str::to_string),
            outcome: outcome.map(str::to_string),
            decided_at: None,
        };
        crate::board::record_ide_audit_in(store, &self.root.display().to_string(), None, &entry)
            .map_err(|e| e.message)
    }
}

/// Serves newline-delimited JSON-RPC on `input`/`output` until the client closes `input`.
pub fn serve(server: &Server, input: impl BufRead, mut output: impl Write) -> std::io::Result<()> {
    for line in input.lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let answer = match serde_json::from_str::<Value>(&line) {
            Ok(m) => server.handle(&m),
            Err(e) => Some(
                json!({"jsonrpc": "2.0", "id": null, "error": {"code": -32700, "message": format!("parse error: {e}")}}),
            ),
        };
        if let Some(a) = answer {
            writeln!(output, "{a}")?;
            output.flush()?;
        }
    }
    Ok(())
}

/// The command line: `mcp-serve --root DIR [--data DIR] [--agent NAME]`.
#[derive(Debug, PartialEq)]
pub struct Args {
    pub root: PathBuf,
    pub data: Option<PathBuf>,
    pub agent: String,
}

pub fn parse(args: &[String]) -> Result<Args, String> {
    let (mut root, mut data, mut agent) = (None, None, "agent".to_string());
    let mut it = args.iter();
    while let Some(a) = it.next() {
        let mut value = || it.next().cloned().ok_or(format!("{a} needs a value"));
        match a.as_str() {
            "--root" => root = Some(PathBuf::from(value()?)),
            "--data" => data = Some(PathBuf::from(value()?)),
            "--agent" => agent = value()?,
            other => return Err(format!("unknown argument: {other}")),
        }
    }
    let root = root.ok_or("--root is required: the folder open in the IDE")?;
    if !agent
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        || agent.len() > 64
    {
        return Err(format!("--agent: «{agent}» is not a catalogue id"));
    }
    Ok(Args { root, data, agent })
}

/// `dxtutor-ide mcp-serve …` serves on stdin/stdout and exits; any other command line is not ours.
pub fn from_args(args: &[String]) -> Option<i32> {
    if args.get(1).map(String::as_str) != Some("mcp-serve") {
        return None;
    }
    let a = match parse(&args[2..]) {
        Ok(a) => a,
        Err(e) => {
            eprintln!("dxtutor-ide mcp-serve: {e}\nusage: dxtutor-ide mcp-serve --root DIR [--data DIR] [--agent NAME]");
            return Some(2);
        }
    };
    let root = match a.root.canonicalize() {
        Ok(r) if r.is_dir() => r,
        _ => {
            eprintln!("dxtutor-ide mcp-serve: not a folder: {}", a.root.display());
            return Some(2);
        }
    };
    let db = a
        .data
        .unwrap_or_else(crate::headless::data_dir)
        .join("board.sqlite3");
    let app = std::env::var(crate::acp_tools::ENV)
        .ok()
        .and_then(|v| crate::acp_tools::Client::parse(&v));
    let server = Server::new(root, db, a.agent).with_app(app);
    let stdin = std::io::stdin();
    match serve(&server, stdin.lock(), std::io::stdout().lock()) {
        Ok(()) => Some(0),
        Err(e) => {
            eprintln!("dxtutor-ide mcp-serve: {e}");
            Some(1)
        }
    }
}

/// The `mcpServers` entry of a `session/new` for the agent `agent` working in `root` (ACP: a stdio server).
pub fn session_server(
    exe: &Path,
    root: &Path,
    data: &Path,
    agent: &str,
) -> tutor_agent::acp::McpStdio {
    tutor_agent::acp::McpStdio {
        name: "dxtutor".into(),
        command: exe.display().to_string(),
        args: vec![
            "mcp-serve".into(),
            "--root".into(),
            root.display().to_string(),
            "--data".into(),
            data.display().to_string(),
            "--agent".into(),
            agent.into(),
        ],
        env: vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    fn server() -> (tempfile::TempDir, tempfile::TempDir, Server) {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("docs/spec")).unwrap();
        std::fs::write(
            dir.path().join("docs/spec/requirements.md"),
            "# Requisitos\n\n## RF-1 — Entrar\n\nPrioridade: Must\nEstado: proposto\n\nCritérios:\n- Dado um utilizador, \
             Quando entra, Então vê o painel\n",
        )
        .unwrap();
        std::fs::write(dir.path().join(".env"), "API_TOKEN=s3cr3t-v4lue-123456\n").unwrap();
        let data = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        let srv = Server::new(root, data.path().join("board.sqlite3"), "gemini-cli".into());
        (dir, data, srv)
    }

    fn call(srv: &Server, action: &str, args: Value) -> Value {
        srv.handle(&json!({"jsonrpc": "2.0", "id": 7, "method": "tools/call",
            "params": {"name": "ide", "arguments": {"action": action, "args": args}}}))
            .unwrap()["result"]
            .clone()
    }

    fn audit_rows(srv: &Server) -> Vec<tutor_board::project::AuditEntry> {
        let st = tutor_board::project::ProjectStore::open(&srv.db).unwrap();
        st.audit(&srv.root.display().to_string(), None).unwrap()
    }

    #[test]
    fn only_the_read_actions_are_offered() {
        let a: Vec<&str> = allowed().iter().map(|a| a.0).collect();
        for read in [
            "spec.check",
            "spec.show",
            "spec.trace",
            "project.board",
            "git.log",
            "codebase.map",
            "runbook.list",
            "kube.state",
        ] {
            assert!(a.contains(&read), "{read} missing");
        }
        for never in [
            "work.bind",
            "incident.open",
            "incident.add",
            "incident.metrics",
            "iac.plan",
            "deploy.plan",
            "runbook.check",
        ] {
            assert!(!a.contains(&never), "{never} offered");
        }
    }

    #[test]
    fn it_speaks_mcp() {
        let (_d, _data, srv) = server();
        let init = srv
            .handle(&json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}}))
            .unwrap();
        assert_eq!(init["result"]["protocolVersion"], "2025-06-18");
        assert_eq!(init["result"]["capabilities"]["tools"], json!({}));
        let other = srv
            .handle(&json!({"jsonrpc": "2.0", "id": 2, "method": "initialize", "params": {"protocolVersion": "1999-01-01"}}))
            .unwrap();
        assert_eq!(other["result"]["protocolVersion"], VERSIONS[0]);
        assert!(srv
            .handle(&json!({"jsonrpc": "2.0", "method": "notifications/initialized"}))
            .is_none());
        let tools = srv
            .handle(&json!({"jsonrpc": "2.0", "id": 3, "method": "tools/list"}))
            .unwrap();
        let t = &tools["result"]["tools"][0];
        assert_eq!(t["name"], "ide");
        assert_eq!(t["annotations"]["readOnlyHint"], true);
        let e: Vec<&str> = t["inputSchema"]["properties"]["action"]["enum"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(Value::as_str)
            .collect();
        assert!(e.contains(&"spec.check") && !e.contains(&"work.bind"));
        let unknown = srv
            .handle(&json!({"jsonrpc": "2.0", "id": 4, "method": "resources/list"}))
            .unwrap();
        assert_eq!(unknown["error"]["code"], -32601);
    }

    #[test]
    fn a_read_runs_and_is_audited() {
        let (_d, _data, srv) = server();
        let r = call(&srv, "spec.show", json!({"id": "RF-1"}));
        assert_eq!(r["isError"], false, "{r}");
        assert!(
            r["content"][0]["text"].as_str().unwrap().contains("Entrar"),
            "{r}"
        );
        let rows = audit_rows(&srv);
        let row = rows
            .iter()
            .find(|e| e.call.as_deref() == Some("mcp.spec.show"))
            .expect("audit row");
        assert_eq!(row.outcome.as_deref(), Some("ok"));
        assert_eq!(row.tool.as_deref(), Some("acp"));
    }

    #[test]
    fn an_action_that_asks_the_person_is_refused_and_audited() {
        let (_d, _data, srv) = server();
        for action in ["incident.open", "work.bind", "runbook.check"] {
            let r = call(&srv, action, json!({"title": "x"}));
            assert_eq!(r["isError"], true, "{action}: {r}");
            assert!(
                r["content"][0]["text"]
                    .as_str()
                    .unwrap()
                    .contains("only the IDE's read actions"),
                "{r}"
            );
        }
        let other = srv
            .handle(&json!({"jsonrpc": "2.0", "id": 9, "method": "tools/call", "params": {"name": "bash", "arguments": {}}}))
            .unwrap();
        assert_eq!(other["result"]["isError"], true);
        let rows = audit_rows(&srv);
        let denied = rows
            .iter()
            .filter(|e| e.outcome.as_deref() == Some("denied"))
            .count();
        assert_eq!(denied, 4, "{rows:?}");
        assert!(rows
            .iter()
            .any(|e| e.call.as_deref() == Some("mcp.incident.open")));
    }

    #[test]
    fn the_answer_has_the_folders_secrets_masked() {
        let (d, _data, srv) = server();
        std::fs::write(
            d.path().join("docs/spec/requirements.md"),
            "# Requisitos\n\n## RF-1 — Entrar com s3cr3t-v4lue-123456\n\nPrioridade: Must\n",
        )
        .unwrap();
        let r = call(&srv, "spec.show", json!({"id": "RF-1"}));
        let t = r["content"][0]["text"].as_str().unwrap();
        assert!(!t.contains("s3cr3t-v4lue-123456"), "{t}");
    }

    #[test]
    fn serve_answers_line_by_line_and_reports_bad_json() {
        let (_d, _data, srv) = server();
        let input = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}\n\nnot json\n{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}\n";
        let mut out = Vec::new();
        serve(&srv, input.as_bytes(), &mut out).unwrap();
        let lines: Vec<Value> = String::from_utf8(out)
            .unwrap()
            .lines()
            .map(|l| serde_json::from_str(l).unwrap())
            .collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0]["result"], json!({}));
        assert_eq!(lines[1]["error"]["code"], -32700);
    }

    #[test]
    fn the_command_line() {
        let a = parse(&s(&[
            "--root",
            "/p",
            "--data",
            "/d",
            "--agent",
            "gemini-cli",
        ]))
        .unwrap();
        assert_eq!(
            a,
            Args {
                root: "/p".into(),
                data: Some("/d".into()),
                agent: "gemini-cli".into()
            }
        );
        assert!(parse(&s(&[])).is_err());
        assert!(parse(&s(&["--root"])).is_err());
        assert!(parse(&s(&["--root", "/p", "--agent", "x; rm -rf /"])).is_err());
        assert!(parse(&s(&["--root", "/p", "--what"])).is_err());
        assert_eq!(from_args(&s(&["dxtutor-ide", "agent"])), None);
        assert_eq!(from_args(&s(&["dxtutor-ide", "mcp-serve"])), Some(2));
        let m = session_server(
            Path::new("/bin/dx"),
            Path::new("/p"),
            Path::new("/d"),
            "gemini-cli",
        );
        assert_eq!(m.command, "/bin/dx");
        assert_eq!(
            m.args,
            s(&[
                "mcp-serve",
                "--root",
                "/p",
                "--data",
                "/d",
                "--agent",
                "gemini-cli"
            ])
        );
    }
}
