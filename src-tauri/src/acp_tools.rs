//! ADR-0010 A9: the dxtutor tools of `/backlog`, `/project`, `/debug`, `/pricing` and the architecture conversations,
//! for an agent of the person's account. The agent only reaches the IDE's MCP server ([`crate::mcp_serve`]), a process
//! without a window; these tools need the app (a proposal shown in the chat, the debugger of the Run and Debug pane).
//! So the app opens one [`Gate`] per run, on this machine only, and the MCP server hands the calls over.
//!
//! The rules, all here:
//! - **only the conversation that needs them**: a run gets the tools of its scopes ([`SCOPES`]), as the Co-Dev's own
//!   sessions do; a run without scopes opens nothing;
//! - **only this run**: the gate listens on the loopback, and a call without the run's random token is dropped unread;
//! - **only during a turn** the person asked for;
//! - **the Co-Dev's own policy decides** ([`Policy::decide`]): `debugger start` is the person's in every mode, and
//!   Manual asks for whatever is not a read. Nothing here trusts what the agent's program was told to allow;
//! - **recorded before it runs** ([`RunHost::own_call`]): without the row it does not run;
//! - **secrets are masked** in what goes back.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde_json::{json, Value};
use tutor_agent::agent::{AgentEvent, PendingCall};
use tutor_agent::extensions;
use tutor_agent::permissions::{Mode, Origin, Policy, Rules, Verdict};
use tutor_agent::{Tool, ToolCtx};

use crate::acp_host::RunHost;

/// What a conversation may be for, beyond a plain one: the names the page and the saved conversations use.
pub const SCOPES: [&str; 5] = ["architecture", "backlog", "debug", "pricing", "workflow"];

/// The environment variable the MCP server finds the gate by: `<port>:<token>`.
pub const ENV: &str = "DXTUTOR_ACP_TOOLS";

/// The largest call read (an architecture or a backlog of a few hundred issues is far below it).
const MAX_CALL: u64 = 4 * 1024 * 1024;
/// How long a connection has to say what it wants.
const HELLO: Duration = Duration::from_secs(5);

/// Sends an event to the window (its name and payload).
pub type Show = Arc<dyn Fn(&str, Value) + Send + Sync>;

/// The scopes the page asked for: an unknown one is an error, never ignored.
pub fn scopes(asked: Vec<String>) -> Result<Vec<String>, String> {
    let mut v: Vec<String> = vec![];
    for s in asked {
        if !SCOPES.contains(&s.as_str()) {
            return Err(format!("unknown kind of conversation: «{s}»"));
        }
        if !v.contains(&s) {
            v.push(s);
        }
    }
    Ok(v)
}

/// The tools of `scopes`. `session` is filled when the run starts: the window shows a proposal in its conversation.
fn tools_of(
    scopes: &[String],
    show: &Show,
    folder: &Path,
    db: &Path,
    session: &Arc<OnceLock<String>>,
) -> Vec<Arc<dyn Tool>> {
    let has = |s: &str| scopes.iter().any(|x| x == s);
    let mut v: Vec<Arc<dyn Tool>> = vec![];
    if has("architecture") {
        let show = show.clone();
        v.push(Arc::new(crate::agent::ArchProposeTool {
            emit: Arc::new(move |p| show("arch://proposal", json!(p))),
        }));
    }
    if has("backlog") {
        let (show, session) = (show.clone(), session.clone());
        let emit: crate::backlog::Emit = Arc::new(move |p| {
            show(
                "backlog://proposal",
                json!({"session": session.get(), "proposal": p}),
            )
        });
        v.push(Arc::new(crate::backlog::BacklogProposeTool {
            emit: emit.clone(),
            built: true,
        }));
        v.push(Arc::new(crate::backlog::ProjectProposeTool { emit }));
    }
    if has("debug") {
        let show = show.clone();
        v.push(Arc::new(crate::live_debug_tool::LiveDebugTool::new(
            Arc::new(move |r| show("codev-agent://debug", r)),
            session.clone(),
        )));
    }
    if has("pricing") {
        v.push(Arc::new(crate::pricing_tool::PricingTool::new(
            folder.to_path_buf(),
            Some(db.to_path_buf()),
        )));
    }
    if has("workflow") {
        let (show, session) = (show.clone(), session.clone());
        v.push(Arc::new(crate::workflows::WorkflowProposeTool {
            emit: Some(Arc::new(move |mut p| {
                p["session"] = json!(session.get());
                show(crate::workflows::EVENT, p);
            })),
            db: Some(db.to_path_buf()),
        }));
    }
    v
}

/// The tools of a run that is about to start, and the port they will be served on.
pub struct Toolbox {
    pub scopes: Vec<String>,
    tools: Vec<Arc<dyn Tool>>,
    session: Arc<OnceLock<String>>,
    folder: PathBuf,
    listener: TcpListener,
    port: u16,
    token: String,
}

impl Toolbox {
    /// `None` for a plain conversation (no scope).
    pub fn new(
        scopes: Vec<String>,
        show: &Show,
        folder: &Path,
        db: &Path,
    ) -> Result<Option<Toolbox>, String> {
        if scopes.is_empty() {
            return Ok(None);
        }
        let session = Arc::new(OnceLock::new());
        let tools = tools_of(&scopes, show, folder, db, &session);
        Toolbox::with(scopes, tools, session, folder).map(Some)
    }

    fn with(
        scopes: Vec<String>,
        tools: Vec<Arc<dyn Tool>>,
        session: Arc<OnceLock<String>>,
        folder: &Path,
    ) -> Result<Toolbox, String> {
        let failed = |e: std::io::Error| format!("the dxtutor tools could not be served: {e}");
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(failed)?;
        let port = listener.local_addr().map_err(failed)?.port();
        let mut b = [0u8; 32];
        getrandom::fill(&mut b).map_err(|e| e.to_string())?;
        Ok(Toolbox {
            scopes,
            tools,
            session,
            folder: folder.to_path_buf(),
            listener,
            port,
            token: b.iter().map(|x| format!("{x:02x}")).collect(),
        })
    }

    /// What the MCP server of this run needs to reach the gate (its environment, never its command line, which
    /// every user of the machine can read).
    pub fn env(&self) -> (String, String) {
        (ENV.into(), format!("{}:{}", self.port, self.token))
    }

    /// Serves the tools to the run of `host`, until the gate closes.
    pub fn serve(self, host: Arc<RunHost>, session: String) -> Arc<Gate> {
        let _ = self.session.set(session);
        host.note(told(&self.tools));
        let gate = Arc::new(Gate {
            tools: self.tools,
            folder: self.folder,
            token: self.token,
            port: self.port,
            host,
            turn: Mutex::new(None),
            cancel: Arc::new(AtomicBool::new(false)),
            closed: AtomicBool::new(false),
        });
        let g = gate.clone();
        std::thread::spawn(move || {
            for c in self.listener.incoming() {
                if g.closed.load(Ordering::SeqCst) {
                    break;
                }
                let Ok(c) = c else { continue };
                let g = g.clone();
                std::thread::spawn(move || g.connection(c));
            }
        });
        gate
    }
}

/// What the agent hears of its tools, before its first request.
fn told(tools: &[Arc<dyn Tool>]) -> String {
    let names: Vec<String> = tools.iter().map(|t| format!("`{}`", t.name())).collect();
    format!(
        "This conversation also has {} on the MCP server `dxtutor`. They act in the person's IDE: a proposal is shown \
         to them there, and they decide.",
        names.join(", ")
    )
}

/// One run's tools, being served.
pub struct Gate {
    tools: Vec<Arc<dyn Tool>>,
    folder: PathBuf,
    token: String,
    port: u16,
    host: Arc<RunHost>,
    /// the mode of the turn that is running; `None` between turns
    turn: Mutex<Option<Mode>>,
    cancel: Arc<AtomicBool>,
    closed: AtomicBool,
}

impl Gate {
    /// A turn of the person begins, in `mode` (Manual when the page did not say).
    pub fn begin(&self, mode: Option<&str>) {
        self.cancel.store(false, Ordering::SeqCst);
        *self.turn.lock().unwrap() = Some(mode.map_or(Mode::Manual, Mode::parse));
    }

    /// The turn ended or was stopped: a call still running stops, and none starts.
    pub fn end(&self) {
        *self.turn.lock().unwrap() = None;
        self.cancel.store(true, Ordering::SeqCst);
    }

    pub fn close(&self) {
        self.end();
        if !self.closed.swap(true, Ordering::SeqCst) {
            // wakes the thread that waits for connections, which then ends
            let _ = TcpStream::connect((Ipv4Addr::LOCALHOST, self.port));
        }
    }

    fn connection(&self, c: TcpStream) {
        let _ = c.set_read_timeout(Some(HELLO));
        let mut line = String::new();
        let Ok(from) = c.try_clone() else { return };
        if BufReader::new(from.take(MAX_CALL))
            .read_line(&mut line)
            .is_err()
        {
            return;
        }
        let Ok(m) = serde_json::from_str::<Value>(&line) else {
            return;
        };
        if !same(m["token"].as_str().unwrap_or_default(), &self.token) {
            return;
        }
        let answer = match m["name"].as_str() {
            None => json!({"tools": self.definitions()}),
            Some(name) => {
                let (text, error) = match self.call(name, &m["input"]) {
                    Ok(out) => (out.content, out.is_error),
                    Err(e) => (e, true),
                };
                json!({"text": self.masked(&text), "error": error})
            }
        };
        let _ = writeln!(&c, "{answer}");
    }

    fn definitions(&self) -> Vec<Value> {
        self.tools
            .iter()
            .map(|t| {
                json!({
                    "name": t.name(),
                    "description": t.description(),
                    "inputSchema": t.input_schema(),
                    "annotations": {"readOnlyHint": t.read_only(), "openWorldHint": false}
                })
            })
            .collect()
    }

    fn masked(&self, text: &str) -> String {
        let root = self.folder.display().to_string();
        crate::place::Place {
            root: root.clone(),
            board: root,
        }
        .redactor()
        .mask(text)
    }

    fn call(&self, name: &str, input: &Value) -> Result<tutor_agent::ToolOutput, String> {
        let tool = self
            .tools
            .iter()
            .find(|t| t.name() == name)
            .ok_or_else(|| format!("«{name}» is not a tool of this conversation"))?;
        let mode = (*self.turn.lock().unwrap())
            .ok_or("no request of the person is running: this tool only works during one")?;
        let host = &self.host;
        let mut policy = Policy::new(
            mode,
            Rules::load(
                &self.folder,
                Rules::user_file().as_deref(),
                tutor_agent::trust::default_store().as_deref(),
            ),
            host.root().to_path_buf(),
        );
        policy.origin = serde_json::from_value::<Origin>(json!({"kind": "chat"})).ok();
        let id = host.next_id("tool");
        let verdict = policy.decide(&PendingCall {
            id: id.clone(),
            name: name.into(),
            input: input.clone(),
            read_only: tool.read_only_for(input),
            command: None,
            hunks: vec![],
            hook: None,
            why: None,
        });
        let shown = shown(name, input);
        let refused = |why: String| format!("`{name}` did not run: {why}");
        match verdict {
            Verdict::Allow => host.own_call(&id, name, &shown, None),
            Verdict::Ask { reason, .. } => host.own_call(&id, name, &shown, Some(&reason)),
            Verdict::Deny { reason } => Err(reason),
        }
        .map_err(refused)?;
        if self.cancel.load(Ordering::SeqCst) {
            return Err(refused("the turn was stopped".into()));
        }
        // the debugger's steps are listed in the turn, as the Co-Dev's own are
        let steps = name == crate::live_debug_tool::NAME;
        if steps {
            host.engine(&AgentEvent::ToolStart {
                id: id.clone(),
                name: name.into(),
                input: input.clone(),
            });
        }
        let out = tool.run(
            input,
            &ToolCtx {
                root: host.root().to_path_buf(),
                cancel: self.cancel.clone(),
            },
        );
        if steps {
            host.engine(&AgentEvent::ToolResult {
                id,
                name: name.into(),
                content: out.content.clone(),
                is_error: out.is_error,
            });
        }
        Ok(out)
    }
}

/// Compared whole, whatever the first difference is.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |d, (x, y)| d | (x ^ y)) == 0
}

/// One line of the call, for the approval and the audit row: the values that say what it does.
fn shown(name: &str, input: &Value) -> String {
    let mut s = name.to_string();
    for k in [
        "action",
        "test",
        "target",
        "file",
        "line",
        "condition",
        "kind",
        "expression",
        "title",
        "method",
    ] {
        match &input[k] {
            Value::String(v) => s.push_str(&format!(" {v}")),
            Value::Number(v) => s.push_str(&format!(" {v}")),
            _ => {}
        }
    }
    if let Some(args) = input["args"].as_array().filter(|a| !a.is_empty()) {
        s.push_str(&format!(" {}", Value::from(args.clone())));
    }
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(400)
        .collect()
}

/// The instructions behind a dxtutor command the person typed (`/backlog a shop`), for an agent that does not know it:
/// `None` when `text` is no command of dxtutor or of this project. `theirs`: the agent's own commands, which win except
/// over the command this conversation was opened for.
pub fn recipe(folder: &Path, scopes: &[String], theirs: &[String], text: &str) -> Option<String> {
    let text = text.trim();
    let name = text.strip_prefix('/')?.split_whitespace().next()?;
    let ours = match name {
        extensions::BACKLOG_COMMAND | extensions::PROJECT_COMMAND => "backlog",
        extensions::DEBUG_COMMAND => "debug",
        extensions::PRICING_COMMAND => "pricing",
        extensions::WORKFLOW_COMMAND => "workflow",
        _ => "",
    };
    let opened_for = scopes.iter().any(|s| s == ours);
    // a command whose tools this conversation does not have would send the agent after something it cannot call
    if (!ours.is_empty() && !opened_for) || (!opened_for && theirs.iter().any(|t| t == name)) {
        return None;
    }
    let (name, mut body) = extensions::expand(folder, text)?;
    if body.trim().is_empty() {
        return None;
    }
    if name == extensions::REVERSE_COMMAND {
        body.push_str(&crate::codev_agent::reverse_plan_note(folder));
    }
    // ADR-0024 N4: a phase of the project starts with its brief
    body.push_str(&crate::codev_project::phases::note(
        &name,
        folder,
        tutor_text::current(),
    ));
    Some(format!(
        "The person typed `/{name}`, a command of dxtutor. Follow the instructions below. They name the tools of \
         dxtutor's own agent: `ide`, `backlog_propose`, `project_propose`, `arch_propose`, `workflow_propose`, `debugger` and `pricing` are \
         on the MCP server `dxtutor`, when this conversation has them; for the others use your own — `read`, `glob`, \
         `grep` and `outline`: read and search; `write`, `edit` and `edit_lines`: your file edit tool, never the shell; \
         `run_tests` and `bash`: your shell; `web_fetch`: your web access, and without it say the number is an \
         assumption; `ask_human`: your way to ask the person, or ask in your answer and stop there.\n\n{body}"
    ))
}

// ── the MCP server's side ────────────────────────────────────────────────────────────────────────────────────────

/// How the MCP server reaches the gate of its run.
#[derive(Clone)]
pub struct Client {
    port: u16,
    token: String,
}

impl Client {
    /// From [`ENV`]'s value; `None` when it is not one.
    pub fn parse(v: &str) -> Option<Client> {
        let (port, token) = v.split_once(':')?;
        Some(Client {
            port: port.parse().ok()?,
            token: (!token.is_empty()).then(|| token.to_string())?,
        })
    }

    fn ask(&self, mut m: Value) -> Result<Value, String> {
        let gone = |e: std::io::Error| format!("the dxtutor app did not answer: {e}");
        m["token"] = json!(self.token);
        let mut c = TcpStream::connect((Ipv4Addr::LOCALHOST, self.port)).map_err(gone)?;
        writeln!(c, "{m}").map_err(gone)?;
        // no limit: the person may be deciding, or the project building
        let mut line = String::new();
        BufReader::new(c).read_line(&mut line).map_err(gone)?;
        serde_json::from_str(&line).map_err(|_| "the dxtutor app closed the conversation".into())
    }

    /// The definitions of the run's tools, as `tools/list` gives them.
    pub fn tools(&self) -> Result<Vec<Value>, String> {
        Ok(self.ask(json!({}))?["tools"]
            .as_array()
            .cloned()
            .unwrap_or_default())
    }

    /// The text of a call and whether it is an error.
    pub fn call(&self, name: &str, input: &Value) -> (String, bool) {
        match self.ask(json!({"name": name, "input": input})) {
            Ok(v) => (
                v["text"].as_str().unwrap_or_default().to_string(),
                v["error"].as_bool().unwrap_or(true),
            ),
            Err(e) => (e, true),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::acp_audit::Decided;
    use crate::acp_host::Wires;

    type Seen = Arc<Mutex<Vec<(String, Value)>>>;

    struct World {
        dir: tempfile::TempDir,
        gate: Arc<Gate>,
        client: Client,
        /// what the window was sent by the tools
        window: Seen,
        /// what the run sent the page
        page: Arc<Mutex<Vec<Value>>>,
        rows: Arc<Mutex<Vec<String>>>,
        host: Arc<RunHost>,
    }

    impl Drop for World {
        fn drop(&mut self) {
            self.gate.close();
        }
    }

    fn world(names: &[&str], records: bool) -> World {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(root.join(".env"), "API_TOKEN=s3cr3t-v4lue-123456\n").unwrap();
        let window: Seen = Default::default();
        let w = window.clone();
        let show: Show = Arc::new(move |n, v| w.lock().unwrap().push((n.into(), v)));
        let names = scopes(names.iter().map(|s| s.to_string()).collect()).unwrap();
        let tb = Toolbox::new(names, &show, &root, &root.join("board.sqlite3"))
            .unwrap()
            .unwrap();
        let client = Client::parse(&tb.env().1).unwrap();
        let page: Arc<Mutex<Vec<Value>>> = Default::default();
        let rows: Arc<Mutex<Vec<String>>> = Default::default();
        let (p, r) = (page.clone(), rows.clone());
        let host = Arc::new(RunHost::new(
            "acp-1",
            "Fake",
            &root,
            Wires::plain(
                Arc::new(move |v| p.lock().unwrap().push(v)),
                Arc::new(move |d| {
                    if !records {
                        return Err("no store".into());
                    }
                    if let Decided::Permission(a) = d {
                        r.lock()
                            .unwrap()
                            .push(format!("{} {} {}", a.kind, a.title, a.allowed));
                    }
                    Ok(())
                }),
            ),
        ));
        let gate = tb.serve(host.clone(), "codev-acp:acp-1".into());
        World {
            dir,
            gate,
            client,
            window,
            page,
            rows,
            host,
        }
    }

    fn backlog() -> Value {
        json!({"title": "Shop s3cr3t-v4lue-123456", "issues": [{"ref": "B1", "title": "Cart", "kind": "task", "points": 3,
            "description": "The cart", "acceptance": ["Given a cart, When an item is added, Then it shows"],
            "scope": ["src/cart.js"]}]})
    }

    /// Answers the next question of dxtutor in this run.
    fn answer(w: &World, option: &'static str) -> std::thread::JoinHandle<Value> {
        let (page, host) = (w.page.clone(), w.host.clone());
        std::thread::spawn(move || {
            for _ in 0..200 {
                let ask = page
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|v| v["kind"] == "permission")
                    .cloned();
                if let Some(a) = ask {
                    host.permission(a["request"].as_str().unwrap(), Some(option.into()))
                        .unwrap();
                    return a;
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            panic!("nobody was asked");
        })
    }

    #[test]
    fn each_kind_of_conversation_has_its_tools_and_no_other() {
        for (scope, names) in [
            ("architecture", vec!["arch_propose"]),
            ("backlog", vec!["backlog_propose", "project_propose"]),
            ("debug", vec!["debugger"]),
            ("pricing", vec!["pricing"]),
        ] {
            let w = world(&[scope], true);
            let tools = w.client.tools().unwrap();
            let got: Vec<&str> = tools.iter().filter_map(|t| t["name"].as_str()).collect();
            assert_eq!(got, names);
            assert!(tools
                .iter()
                .all(|t| t["inputSchema"]["type"] == "object" && t["description"].is_string()));
            w.gate.begin(Some("auto"));
            let (t, error) = w.client.call("bash", &json!({"command": "id"}));
            assert!(error && t.contains("not a tool"), "{t}");
            assert!(w.host.take_notes()[0].contains(names[0]));
        }
        assert!(scopes(vec!["shell".into()]).is_err());
        let show: Show = Arc::new(|_, _| {});
        assert!(
            Toolbox::new(vec![], &show, Path::new("/"), Path::new("/x"))
                .unwrap()
                .is_none(),
            "a plain conversation opens nothing"
        );
    }

    #[test]
    fn a_backlog_is_saved_shown_in_its_conversation_and_recorded() {
        let w = world(&["backlog"], true);
        w.gate.begin(Some("assist"));
        let (t, error) = w.client.call("backlog_propose", &backlog());
        assert!(!error, "{t}");
        assert!(!t.contains("s3cr3t-v4lue-123456"), "not masked: {t}");
        assert!(w.dir.path().join(".dxtutor/backlog.json").is_file());
        let seen = w.window.lock().unwrap();
        assert_eq!(seen[0].0, "backlog://proposal");
        assert_eq!(seen[0].1["session"], "codev-acp:acp-1");
        let rows = w.rows.lock().unwrap();
        assert!(rows[0].contains("backlog_propose") && rows[0].ends_with("true"));
    }

    #[test]
    fn manual_asks_first_and_a_no_saves_nothing() {
        let w = world(&["backlog"], true);
        w.gate.begin(None);
        let person = answer(&w, "n");
        let (t, error) = w.client.call("backlog_propose", &backlog());
        assert!(error, "{t}");
        let asked = person.join().unwrap();
        assert!(asked["own"].is_string(), "dxtutor asks, not the agent");
        assert!(!w.dir.path().join(".dxtutor/backlog.json").exists());
        assert!(w.window.lock().unwrap().is_empty());
        assert!(w.rows.lock().unwrap()[0].ends_with("false"));
    }

    #[test]
    fn launching_the_debugger_is_the_persons_in_every_mode() {
        let w = world(&["debug"], true);
        w.gate.begin(Some("auto"));
        let person = answer(&w, "n");
        let (t, error) = w.client.call(
            "debugger",
            &json!({"action": "start", "test": "cart::total"}),
        );
        assert!(error, "{t}");
        assert_eq!(
            person.join().unwrap()["toolCall"]["title"],
            "debugger start cart::total"
        );
        assert!(w.window.lock().unwrap().is_empty(), "nothing was launched");
    }

    #[test]
    fn the_debugger_acts_in_the_window_and_its_steps_are_in_the_turn() {
        let w = world(&["debug"], true);
        w.gate.begin(Some("auto"));
        let window = w.window.clone();
        let ide = std::thread::spawn(move || {
            for _ in 0..200 {
                if let Some((n, v)) = window.lock().unwrap().first().cloned() {
                    assert_eq!(n, "codev-agent://debug");
                    let r = crate::live_debug_tool::Reply {
                        state: Some(json!({"status": "none"})),
                        error: None,
                    };
                    assert!(crate::live_debug_tool::reply(
                        v["request"].as_str().unwrap(),
                        r
                    ));
                    return;
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            panic!("the window was not asked");
        });
        let (t, error) = w.client.call("debugger", &json!({"action": "state"}));
        ide.join().unwrap();
        assert!(!error && t.contains("No debugging session"), "{t}");
        let engine = |p: &Vec<Value>| p.iter().filter(|v| v["kind"] == "engine").count();
        assert_eq!(engine(&w.page.lock().unwrap()), 2);
    }

    #[test]
    fn nothing_runs_between_turns_after_a_stop_without_a_row_or_with_another_token() {
        let w = world(&["backlog"], true);
        let (t, error) = w.client.call("backlog_propose", &backlog());
        assert!(error && t.contains("no request of the person"), "{t}");
        w.gate.begin(Some("auto"));
        w.gate.end();
        assert!(w.client.call("backlog_propose", &backlog()).1);
        w.gate.begin(Some("auto"));
        let mut other = w.client.clone();
        other.token = "0".repeat(64);
        assert!(other.tools().is_err());
        assert!(other.call("backlog_propose", &backlog()).1);
        w.gate.close();
        assert!(w.client.call("backlog_propose", &backlog()).1);
        assert!(!w.dir.path().join(".dxtutor/backlog.json").exists());

        let silent = world(&["backlog"], false);
        silent.gate.begin(Some("auto"));
        let (t, error) = silent.client.call("backlog_propose", &backlog());
        assert!(error, "it ran without its audit row: {t}");
        assert!(!silent.dir.path().join(".dxtutor/backlog.json").exists());
    }

    #[test]
    fn the_mcp_server_offers_them_beside_ide_and_hands_the_calls_over() {
        let w = world(&["backlog"], true);
        w.gate.begin(Some("assist"));
        let root = w.dir.path().canonicalize().unwrap();
        let server = |app| {
            crate::mcp_serve::Server::new(root.clone(), root.join("b.sqlite3"), "gemini-cli".into())
                .with_app(app)
        };
        let ask = |s: &crate::mcp_serve::Server, method: &str, params: Value| {
            s.handle(&json!({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}))
                .unwrap()["result"]
                .clone()
        };
        let names = |v: Value| -> Vec<String> {
            let t = v["tools"].as_array().unwrap();
            t.iter()
                .map(|t| t["name"].as_str().unwrap().into())
                .collect()
        };
        let s = server(Some(w.client.clone()));
        assert_eq!(
            names(ask(&s, "tools/list", json!({}))),
            ["ide", "backlog_propose", "project_propose"]
        );
        let call = json!({"name": "backlog_propose", "arguments": backlog()});
        let r = ask(&s, "tools/call", call.clone());
        assert_eq!(r["isError"], false, "{r}");
        assert!(root.join(".dxtutor/backlog.json").is_file());
        // a plain conversation has only `ide`, and a tool it does not have is refused
        let plain = server(None);
        assert_eq!(names(ask(&plain, "tools/list", json!({}))), ["ide"]);
        assert_eq!(ask(&plain, "tools/call", call)["isError"], true);
        // the app is gone: the server still answers with what it knows
        w.gate.close();
        assert_eq!(names(ask(&s, "tools/list", json!({}))), ["ide"]);
    }

    #[test]
    fn a_command_goes_with_its_instructions() {
        let d = tempfile::tempdir().unwrap();
        let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        let of = |sc: &[&str], theirs: &[&str], t: &str| recipe(d.path(), &s(sc), &s(theirs), t);
        let b = of(&["backlog"], &[], "/backlog a shop").unwrap();
        assert!(b.contains("a shop") && b.contains("Call `backlog_propose` once"));
        assert!(of(&["backlog"], &[], "/project scrum").is_some());
        // the agent may have a command with that name: this conversation was opened for dxtutor's
        assert!(of(&["debug"], &["debug"], "/debug it crashes").is_some());
        assert!(of(&["pricing"], &[], "/pricing").is_some());
        let w = of(&["workflow"], &["workflow"], "/workflow for bugs").unwrap();
        assert!(w.contains("for bugs") && w.contains("`workflow_propose`"));
        // without the tools, or for the agent's own commands, the text goes as it is
        assert!(of(&[], &[], "/backlog a shop").is_none());
        assert!(of(&[], &["spec"], "/spec a shop").is_none());
        assert!(of(&[], &[], "/spec a shop").unwrap().contains("a shop"));
        assert!(of(&[], &[], "/reverse").unwrap().contains("```json"));
        // ADR-0024 N4: the phase starts with what the person answered in the one before
        let brief = d.path().join(tutor_brief::FILE);
        std::fs::create_dir_all(brief.parent().unwrap()).unwrap();
        let said = [("Que moeda?".to_string(), "Kwanza".to_string())];
        let text = tutor_brief::answered(&tutor_brief::new("uma loja"), &said, "2027-01-02");
        std::fs::write(&brief, text).unwrap();
        let b = of(&["backlog"], &[], "/backlog a shop").unwrap();
        assert!(
            b.contains("> uma loja") && b.contains("Que moeda?\n  > Kwanza"),
            "{b}"
        );
        assert!(!of(&["debug"], &[], "/debug x").unwrap().contains("Kwanza"));
        for t in ["hello", "/nothing here", "/compact", "a /backlog"] {
            assert!(of(&["backlog"], &[], t).is_none(), "{t}");
        }
    }
}
