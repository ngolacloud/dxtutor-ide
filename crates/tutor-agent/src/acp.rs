//! W4 (docs/v2/AUDIT-harness-2.md F5): dxtutor as the CLIENT of the Agent Client Protocol
//! (<https://agentclientprotocol.com>), so an external coding agent (Claude Code through its ACP adapter,
//! Gemini CLI, Codex through its adapter, OpenCode…) edits files THROUGH the editor instead of writing
//! the disk behind the Dev's back.
//!
//! - [`Client`]: JSON-RPC 2.0 over the agent's stdio, one message per line. `initialize` advertises
//!   `fs.readTextFile` and `fs.writeTextFile` (and no terminal): an agent that honours it asks the client
//!   to read and write files. Each request the agent sends is answered on a thread of its own — a write
//!   waits for the person, and the agent may keep streaming updates meanwhile.
//! - [`Host`]: what the client asks of dxtutor (read, write, a permission, each `session/update`).
//! - [`EditorWrites`]: the files side of a host. A write is never applied as it comes: it is diffed
//!   against the file on disk into the same hunks as a Co-Dev `write` ([`HunkTracker::propose`]),
//!   announced with the same events, decided by the person block by block and applied with the same
//!   [`crate::hunks::apply`] — only what was accepted reaches the disk (I1/I2). Paths outside the
//!   session's folder are refused, for reads and writes.
//! - [`Prose`]: the agent's own words before each tool call — the `why` of its blocks (as W3 does for
//!   the Co-Dev).
//!
//! - An agent that writes the disk ITSELF (measured on 2026-12-15: Claude Code's adapter never calls
//!   `fs/write_text_file`, and starts in a mode that asks nothing): a new session is put in the mode that
//!   asks before each edit ([`asking_mode`]), and the edit it asks permission for — its `diff` — is shown as
//!   the same hunks ([`EditorWrites::review_edit`]); every block accepted allows it, one rejected refuses it
//!   whole, and when the call ends the file is checked against what was accepted
//!   ([`EditorWrites::finish_edit`]).
//!
//! - **No terminal** (ADR-0010 A3, measured on 2026-12-22 by reading the published packages): none of the
//!   catalogue's adapters calls `terminal/create` — `@agentclientprotocol/claude-agent-acp` 0.119.1 runs
//!   Claude Code's own Bash, `@google/gemini-cli` 0.74.1 (`--acp`) reads only `clientCapabilities.fs`, and
//!   `@agentclientprotocol/codex-acp` 2.16.1 runs the commands in Codex and reports them as display terminals
//!   (`_meta.terminal_info`/`terminal_output`). Offering `terminal` would change nothing they do, so it stays
//!   `false` and the UI says the commands run in the agent's own shell; a command it asks permission for
//!   is answered by the person ([`Host::request_permission`]).
//!
//! What this does NOT cover (said in the audit): an agent that runs a shell command writes with it (the
//! client offers no terminal, so the agent runs it itself), and an agent that writes the disk directly
//! without asking (its own settings may allow edits without a question): the host says so when such an
//! edit ends. The agent is the vendor's program with the person's
//! credentials, outside dxtutor's sandbox — the UI says so when it starts.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::agent::{AgentEvent, Decision, DeniedBy};
use crate::hunks::{HunkTracker, RejectedBy};
use crate::mcp::elicit::Answer;
use crate::tools::FileState;

/// The protocol's major version this client speaks.
pub const PROTOCOL_VERSION: u64 = 1;

/// What the agent asks of dxtutor. Every method may block (a write waits for the person).
pub trait Host: Send + Sync + 'static {
    /// `fs/read_text_file`: the text of `path` (absolute), from 1-based `line`, at most `limit` lines.
    fn read_text_file(
        &self,
        session: &str,
        path: &str,
        line: Option<u64>,
        limit: Option<u64>,
    ) -> Result<String, String>;
    /// `fs/write_text_file`: `Ok` only when `content` is what the file now holds.
    fn write_text_file(&self, session: &str, path: &str, content: &str) -> Result<(), String>;
    /// `session/request_permission`: the chosen `optionId`, or `None` (cancelled).
    fn request_permission(
        &self,
        session: &str,
        tool_call: &Value,
        options: &[PermissionOption],
    ) -> Option<String>;
    /// One `session/update` notification (`update` is the object with `sessionUpdate`).
    fn update(&self, session: &str, update: &Value);
    /// Can this host ask the person a question with choices (`elicitation/create`, form mode)? Said to the agent in
    /// `initialize`: Claude Code's adapter only offers its question tool (`AskUserQuestion`) to a client that can.
    fn elicits(&self) -> bool {
        false
    }
    /// `elicitation/create`: what the person answered (blocks until they do).
    fn elicit(&self, _session: &str, _params: &Value) -> Result<Answer, String> {
        Err("dxtutor cannot ask the person here".into())
    }
}

/// A local MCP server for the agent's session (ACP `McpServerStdio`): the agent starts `command` with `args` and
/// speaks MCP to it over stdio. `env` is for what other users of the machine must not read on a command line.
#[derive(Clone, PartialEq)]
pub struct McpStdio {
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
}

/// The params of a `session/new` in `cwd` with the MCP servers `mcp`.
pub fn new_session_params(cwd: &Path, mcp: &[McpStdio]) -> Value {
    let servers: Vec<Value> = mcp
        .iter()
        .map(|m| {
            let env: Vec<Value> = m
                .env
                .iter()
                .map(|(k, v)| json!({"name": k, "value": v}))
                .collect();
            json!({"name": m.name, "command": m.command, "args": m.args, "env": env})
        })
        .collect();
    json!({"cwd": cwd.display().to_string(), "mcpServers": servers})
}

/// [`new_session_params`] with the agent's own `_meta` (an option the adapter documents, e.g. Claude Code's
/// `claudeCode.options`); `None` sends none.
pub fn new_session_params_meta(cwd: &Path, mcp: &[McpStdio], meta: Option<&Value>) -> Value {
    let mut v = new_session_params(cwd, mcp);
    if let (Some(m), Some(o)) = (meta, v.as_object_mut()) {
        o.insert("_meta".into(), m.clone());
    }
    v
}

/// One choice of a permission request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionOption {
    pub option_id: String,
    pub name: String,
    /// `allow_once`, `allow_always`, `reject_once`, `reject_always`
    pub kind: String,
}

/// JSON-RPC "method not found".
const METHOD_NOT_FOUND: i64 = -32601;
/// JSON-RPC "invalid params".
const INVALID_PARAMS: i64 = -32602;
/// JSON-RPC "internal error": the host refused or failed (the message says why).
const INTERNAL_ERROR: i64 = -32603;
/// ACP `auth_required`: the agent needs the person to sign in before it opens a session or answers.
pub const AUTH_REQUIRED: i64 = -32000;
/// The prefix of an error that means «sign in first» ([`is_auth_error`]); the host and the UI look for it.
pub const AUTH_REQUIRED_PREFIX: &str = "ACP_AUTH_REQUIRED: ";

/// A way the agent offers to sign in (`initialize` → `authMethods`). dxtutor never calls `authenticate`
/// itself: the person signs in in the vendor's own program (ADR-0010 A1); these only say what the agent
/// expects.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AuthMethod {
    pub id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

/// The `authMethods` of an `initialize` answer (those without an id are left out).
pub fn auth_methods(init: &Value) -> Vec<AuthMethod> {
    init["authMethods"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|m| {
                    let id = m["id"].as_str().filter(|s| !s.is_empty())?;
                    Some(AuthMethod {
                        id: id.to_string(),
                        name: m["name"].as_str().unwrap_or(id).to_string(),
                        description: m["description"].as_str().map(str::to_string),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// An error of the agent that means the person has to sign in: the protocol's `auth_required` code, or a
/// message that says so in the words the vendors' programs use («Authentication required», «not logged
/// in», «please run /login», «invalid API key», «401 Unauthorized»).
pub fn is_auth_error(code: Option<i64>, message: &str) -> bool {
    if code == Some(AUTH_REQUIRED) {
        return true;
    }
    let m = message.to_lowercase();
    [
        "authentication required",
        "auth required",
        "not authenticated",
        "not logged in",
        "not signed in",
        "please log in",
        "please login",
        "please sign in",
        "run /login",
        "/login to",
        "invalid api key",
        "invalid x-api-key",
        "401 unauthorized",
    ]
    .iter()
    .any(|p| m.contains(p))
}

/// Does the agent take images in a prompt (its answer to `initialize`)?
pub fn takes_images(init: &Value) -> bool {
    init["agentCapabilities"]["promptCapabilities"]["image"] == true
}

type Waiter = mpsc::Sender<Result<Value, String>>;

/// A running ACP agent and the connection to it.
pub struct Client {
    stdin: Arc<Mutex<ChildStdin>>,
    child: Mutex<Child>,
    next: AtomicU64,
    waiting: Arc<Mutex<HashMap<u64, Waiter>>>,
    /// the end of what the agent wrote on stderr (for the error when it exits)
    stderr: Arc<Mutex<String>>,
    /// the host asks the person questions with choices ([`Host::elicits`])
    elicits: bool,
}

const STDERR_KEEP: usize = 4096;

/// The `stopReason` of the answer to a prompt.
pub fn stop_reason(answer: &Value) -> String {
    answer["stopReason"]
        .as_str()
        .unwrap_or("end_turn")
        .to_string()
}

impl Client {
    /// Starts `cmd` (its stdio becomes the connection) and serves its requests with `host`.
    pub fn spawn(mut cmd: Command, host: Arc<dyn Host>) -> Result<Client, String> {
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let elicits = host.elicits();
        let mut child = cmd.spawn().map_err(|e| crate::text::acp_not_started(&e))?;
        let stdin = Arc::new(Mutex::new(child.stdin.take().ok_or("no stdin")?));
        let stdout = child.stdout.take().ok_or("no stdout")?;
        let mut err = child.stderr.take().ok_or("no stderr")?;
        let stderr = Arc::new(Mutex::new(String::new()));
        // the stderr reader says when it is done: an agent that exits has its last words read before
        // they are quoted
        let (err_done, err_finished) = mpsc::channel::<()>();
        {
            let stderr = stderr.clone();
            thread::spawn(move || {
                let _done = err_done;
                let mut buf = [0u8; 2048];
                while let Ok(n) = err.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    let mut s = stderr.lock().unwrap();
                    s.push_str(&String::from_utf8_lossy(&buf[..n]));
                    if s.len() > STDERR_KEEP {
                        let cut = s.len() - STDERR_KEEP;
                        let at = (cut..s.len()).find(|i| s.is_char_boundary(*i)).unwrap_or(0);
                        s.drain(..at);
                    }
                }
            });
        }
        let waiting: Arc<Mutex<HashMap<u64, Waiter>>> = Arc::new(Mutex::new(HashMap::new()));
        {
            let (waiting, stdin, stderr) = (waiting.clone(), stdin.clone(), stderr.clone());
            thread::spawn(move || {
                for line in BufReader::new(stdout).lines() {
                    let Ok(line) = line else { break };
                    let Ok(msg) = serde_json::from_str::<Value>(line.trim()) else {
                        continue; // not a protocol line (some agents log to stdout)
                    };
                    dispatch(msg, &host, &waiting, &stdin);
                }
                // the agent is gone: nobody will answer what is still waiting
                let _ = err_finished.recv_timeout(std::time::Duration::from_millis(500));
                let why = crate::text::acp_exited(&match stderr.lock().unwrap().trim() {
                    "" => String::new(),
                    t => format!(": {}", tail(t, 600)),
                });
                for (_, w) in waiting.lock().unwrap().drain() {
                    let _ = w.send(Err(why.clone()));
                }
            });
        }
        Ok(Client {
            stdin,
            child: Mutex::new(child),
            next: AtomicU64::new(1),
            waiting,
            stderr,
            elicits,
        })
    }

    /// A request to the agent; blocks until it answers (or exits).
    pub fn request(&self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = mpsc::channel();
        self.waiting.lock().unwrap().insert(id, tx);
        let sent = send(
            &self.stdin,
            &json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params}),
        );
        if let Err(e) = sent {
            self.waiting.lock().unwrap().remove(&id);
            return Err(e);
        }
        rx.recv().unwrap_or_else(|_| Err(crate::text::acp_closed()))
    }

    /// A notification to the agent (no answer).
    pub fn notify(&self, method: &str, params: Value) -> Result<(), String> {
        send(
            &self.stdin,
            &json!({"jsonrpc": "2.0", "method": method, "params": params}),
        )
    }

    /// `initialize`: the client reads and writes files for the agent (no terminal: no adapter of the
    /// catalogue uses it, see the module's notes). Refuses another major version of the protocol.
    pub fn initialize(&self) -> Result<Value, String> {
        let mut capabilities = json!({
            "fs": {"readTextFile": true, "writeTextFile": true},
            "terminal": false
        });
        if self.elicits {
            // the form mode only: a link the agent wants opened is not a question
            capabilities["elicitation"] = json!({ "form": {} });
        }
        let r = self.request(
            "initialize",
            json!({
                "protocolVersion": PROTOCOL_VERSION,
                "clientCapabilities": capabilities,
                "clientInfo": {"name": "dxtutor", "title": "dxtutor IDE", "version": env!("CARGO_PKG_VERSION")}
            }),
        )?;
        match r["protocolVersion"].as_u64() {
            Some(PROTOCOL_VERSION) => Ok(r),
            other => Err(crate::text::acp_version(
                other.map(|v| v.to_string()).unwrap_or_else(|| "?".into()),
                PROTOCOL_VERSION,
            )),
        }
    }

    /// `session/new` in `cwd` (absolute), without MCP servers: [`Client::new_session_with`].
    pub fn new_session(&self, cwd: &Path) -> Result<String, String> {
        self.new_session_with(cwd, &[])
    }

    /// `session/new` in `cwd` (absolute) with the stdio MCP servers `mcp`: the session id. When the agent offers a
    /// mode that asks before each edit ([`asking_mode`]) and does not start in it, the session is put in
    /// it — an agent that writes the disk itself (Claude Code's adapter does) then asks first, and the
    /// host shows the edit as hunks ([`edit_of`]). A switch the agent refuses fails the session.
    pub fn new_session_with(&self, cwd: &Path, mcp: &[McpStdio]) -> Result<String, String> {
        self.new_session_meta(cwd, mcp, None)
    }

    /// [`Client::new_session_with`] with the agent's own `_meta` ([`new_session_params_meta`]).
    pub fn new_session_meta(
        &self,
        cwd: &Path,
        mcp: &[McpStdio],
        meta: Option<&Value>,
    ) -> Result<String, String> {
        Ok(self.open_session(cwd, mcp, meta)?.0)
    }

    /// [`Client::new_session_meta`] with what the agent answered too: its modes, its models and its
    /// configuration options ([`config_options`]).
    pub fn open_session(
        &self,
        cwd: &Path,
        mcp: &[McpStdio],
        meta: Option<&Value>,
    ) -> Result<(String, Value), String> {
        let r = self.request("session/new", new_session_params_meta(cwd, mcp, meta))?;
        let session = r["sessionId"]
            .as_str()
            .map(str::to_string)
            .ok_or_else(crate::text::acp_no_session)?;
        self.asks_first(&session, &r)?;
        Ok((session, r))
    }

    /// Takes up `session` again, a conversation the agent keeps (`init`: its answer to `initialize`): `session/load`,
    /// which replays it in updates before it answers, or `session/resume`, which does not. The session is put in the mode
    /// that asks before each edit, as a new one. What the agent answered: its modes, models and options.
    pub fn resume_session(
        &self,
        init: &Value,
        session: &str,
        cwd: &Path,
        mcp: &[McpStdio],
        meta: Option<&Value>,
    ) -> Result<Value, String> {
        let caps = &init["agentCapabilities"];
        let method = if caps["loadSession"] == true {
            "session/load"
        } else if caps["sessionCapabilities"]["resume"].is_object() {
            "session/resume"
        } else {
            return Err(crate::text::acp_no_resume());
        };
        let mut params = new_session_params_meta(cwd, mcp, meta);
        params["sessionId"] = json!(session);
        let r = self.request(method, params)?;
        self.asks_first(session, &r)?;
        Ok(r)
    }

    /// Puts `session` in the mode that asks before each edit, when the agent offers one ([`asking_mode`]).
    fn asks_first(&self, session: &str, r: &Value) -> Result<(), String> {
        let switched = match (asking_mode(r), asking_option(r)) {
            (Some(mode), _) => Some((
                mode.clone(),
                self.request(
                    "session/set_mode",
                    json!({"sessionId": session, "modeId": mode}),
                ),
            )),
            // an agent that only offers its modes as a configuration option (the protocol drops `modes`)
            (None, Some((id, mode))) => Some((
                mode.clone(),
                self.request(
                    "session/set_config_option",
                    json!({"sessionId": session, "configId": id, "value": mode}),
                ),
            )),
            (None, None) => None,
        };
        if let Some((mode, Err(e))) = switched {
            return Err(crate::text::acp_no_mode(&mode, &e));
        }
        Ok(())
    }

    /// Sets the options the person chose for this agent (`id → value`) on `session`, whose `session/new`
    /// answered `opened`. Only options the agent offers now ([`config_options`]), with a value it offers now:
    /// the others are returned with why, and never fail the session. The model goes first: another option's
    /// values may depend on it, so each answer replaces what is known. The second value is `opened` as it
    /// stands after that (what the session offers now).
    pub fn set_options(
        &self,
        session: &str,
        opened: &Value,
        chosen: &BTreeMap<String, String>,
    ) -> (Vec<(String, String)>, Value) {
        let mut now = opened.clone();
        let mut refused = vec![];
        let mut order: Vec<_> = chosen.iter().collect();
        order.sort_by_key(|(id, _)| {
            config_options(opened)
                .iter()
                .find(|o| &o.id == *id)
                .map_or(2, |o| u8::from(o.category != "model"))
        });
        for (id, value) in order {
            let offered = config_options(&now);
            let Some(o) = offered.iter().find(|o| &o.id == id) else {
                refused.push((id.clone(), crate::text::acp_no_option()));
                continue;
            };
            if &o.current == value {
                continue;
            }
            if !o.values.iter().any(|v| &v.value == value) {
                refused.push((id.clone(), crate::text::acp_no_value(value)));
                continue;
            }
            let r = if o.legacy_model {
                self.request(
                    "session/set_model",
                    json!({"sessionId": session, "modelId": value}),
                )
            } else {
                self.request(
                    "session/set_config_option",
                    json!({"sessionId": session, "configId": id, "value": value}),
                )
            };
            match r {
                Ok(r) if r["configOptions"].is_array() => {
                    now["configOptions"] = r["configOptions"].clone()
                }
                Ok(_) => now_is(&mut now, id, value, o.legacy_model),
                Err(e) => refused.push((id.clone(), e)),
            }
        }
        (refused, now)
    }

    /// `auth/status`, for an agent that says it answers it (`agentCapabilities.auth.status`): is the person
    /// signed in? `None`: it does not say. Only the state is read: the answer may also name the account, which
    /// dxtutor neither keeps nor shows (ADR-0010 D2).
    pub fn signed_in(&self, init: &Value) -> Option<bool> {
        if !init["agentCapabilities"]["auth"]["status"].is_object() {
            return None;
        }
        match self.request("auth/status", json!({})).ok()?["state"].as_str()? {
            "authenticated" | "not_required" => Some(true),
            "unauthenticated" => Some(false),
            _ => None,
        }
    }

    /// `session/prompt` with a text: the `stopReason` (blocks for the whole turn).
    pub fn prompt(&self, session: &str, text: &str) -> Result<String, String> {
        self.prompt_with(session, text, &[])
    }

    /// [`Client::prompt`] with images after the text (only for an agent that [`takes_images`]).
    pub fn prompt_with(
        &self,
        session: &str,
        text: &str,
        images: &[crate::types::Image],
    ) -> Result<String, String> {
        let r = self.prompt_answer(session, text, images)?;
        Ok(stop_reason(&r))
    }

    /// [`Client::prompt_with`], with the whole answer: besides the `stopReason`, what the turn used (`usage`), when the
    /// agent says it.
    pub fn prompt_answer(
        &self,
        session: &str,
        text: &str,
        images: &[crate::types::Image],
    ) -> Result<Value, String> {
        let mut prompt = vec![json!({"type": "text", "text": text})];
        prompt.extend(
            images
                .iter()
                .map(|i| json!({"type": "image", "mimeType": i.media_type, "data": i.data})),
        );
        self.request(
            "session/prompt",
            json!({"sessionId": session, "prompt": prompt}),
        )
    }

    /// `session/cancel`: the agent stops the turn (its `prompt` answers `cancelled`).
    pub fn cancel(&self, session: &str) -> Result<(), String> {
        self.notify("session/cancel", json!({"sessionId": session}))
    }

    /// The end of the agent's stderr (for a failure message).
    pub fn stderr_tail(&self) -> String {
        tail(self.stderr.lock().unwrap().trim(), 600)
    }

    /// Stops the agent.
    pub fn kill(&self) {
        let mut c = self.child.lock().unwrap();
        let _ = c.kill();
        let _ = c.wait();
    }
}

impl Drop for Client {
    fn drop(&mut self) {
        self.kill();
    }
}

fn tail(t: &str, n: usize) -> String {
    let count = t.chars().count();
    if count <= n {
        return t.to_string();
    }
    format!("…{}", t.chars().skip(count - n).collect::<String>())
}

fn send(stdin: &Mutex<ChildStdin>, v: &Value) -> Result<(), String> {
    let mut s = stdin.lock().unwrap();
    let mut line = v.to_string();
    line.push('\n');
    s.write_all(line.as_bytes())
        .and_then(|_| s.flush())
        .map_err(|e| crate::text::acp_closed_why(&e))
}

fn dispatch(
    msg: Value,
    host: &Arc<dyn Host>,
    waiting: &Mutex<HashMap<u64, Waiter>>,
    stdin: &Arc<Mutex<ChildStdin>>,
) {
    let method = msg["method"].as_str().map(str::to_string);
    match (method, msg.get("id").cloned()) {
        // a request of the agent: answered on its own thread (a write waits for the person)
        (Some(m), Some(id)) => {
            let (host, stdin) = (host.clone(), stdin.clone());
            let params = msg["params"].clone();
            thread::spawn(move || {
                let reply = match serve(&*host, &m, &params) {
                    Ok(result) => json!({"jsonrpc": "2.0", "id": id, "result": result}),
                    Err((code, message)) => {
                        json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
                    }
                };
                let _ = send(&stdin, &reply);
            });
        }
        (Some(m), None) => {
            if m == "session/update" {
                let s = msg["params"]["sessionId"].as_str().unwrap_or("");
                host.update(s, &msg["params"]["update"]);
            }
        }
        (None, Some(id)) => {
            let Some(id) = id.as_u64() else { return };
            if let Some(w) = waiting.lock().unwrap().remove(&id) {
                let r = match msg.get("error") {
                    Some(e) => {
                        let m = e["message"]
                            .as_str()
                            .map_or_else(crate::text::acp_error, String::from);
                        // the data may carry the vendor's own words (Claude Code's adapter puts them there)
                        let detail = e["data"].as_str().unwrap_or("");
                        Err(
                            if is_auth_error(e["code"].as_i64(), &format!("{m} {detail}")) {
                                format!("{AUTH_REQUIRED_PREFIX}{m}")
                            } else {
                                m.to_string()
                            },
                        )
                    }
                    None => Ok(msg.get("result").cloned().unwrap_or(Value::Null)),
                };
                let _ = w.send(r);
            }
        }
        (None, None) => {}
    }
}

/// One request of the agent, answered by `host`.
fn serve(host: &dyn Host, method: &str, p: &Value) -> Result<Value, (i64, String)> {
    let session = p["sessionId"].as_str().unwrap_or("");
    let path = || {
        p["path"]
            .as_str()
            .ok_or((INVALID_PARAMS, "path is required".to_string()))
    };
    match method {
        "fs/read_text_file" => {
            let content = host
                .read_text_file(session, path()?, p["line"].as_u64(), p["limit"].as_u64())
                .map_err(|e| (INTERNAL_ERROR, e))?;
            Ok(json!({ "content": content }))
        }
        "fs/write_text_file" => {
            let content = p["content"]
                .as_str()
                .ok_or((INVALID_PARAMS, "content is required".to_string()))?;
            host.write_text_file(session, path()?, content)
                .map_err(|e| (INTERNAL_ERROR, e))?;
            Ok(json!({}))
        }
        "session/request_permission" => {
            let options: Vec<PermissionOption> = serde_json::from_value(p["options"].clone())
                .map_err(|e| (INVALID_PARAMS, format!("options: {e}")))?;
            Ok(
                match host.request_permission(session, &p["toolCall"], &options) {
                    Some(id) if options.iter().any(|o| o.option_id == id) => {
                        json!({"outcome": {"outcome": "selected", "optionId": id}})
                    }
                    _ => json!({"outcome": {"outcome": "cancelled"}}),
                },
            )
        }
        "elicitation/create" if host.elicits() => host
            .elicit(session, p)
            .map(|a| a.result())
            .map_err(|e| (INVALID_PARAMS, e)),
        other => Err((METHOD_NOT_FOUND, format!("dxtutor does not offer {other}"))),
    }
}

/// The lines `line..line+limit` (1-based) of `text`; the whole text without them.
pub fn slice_lines(text: &str, line: Option<u64>, limit: Option<u64>) -> String {
    if line.is_none() && limit.is_none() {
        return text.to_string();
    }
    let from = line.unwrap_or(1).max(1) as usize - 1;
    let n = limit.map(|l| l as usize).unwrap_or(usize::MAX);
    text.split_inclusive('\n').skip(from).take(n).collect()
}

/// The option to choose for a yes or a no (a one-off choice first: dxtutor never answers «always» for the
/// person; without one of the kind, the «always» one).
pub fn option_for(options: &[PermissionOption], allow: bool) -> Option<String> {
    let (once, always) = if allow {
        ("allow_once", "allow_always")
    } else {
        ("reject_once", "reject_always")
    };
    options
        .iter()
        .find(|o| o.kind == once)
        .or_else(|| options.iter().find(|o| o.kind == always))
        .map(|o| o.option_id.clone())
}

/// The agent's words before each tool call: what it wrote since the previous call (or, when it wrote
/// nothing in between, what it wrote before that) — the `why` of the blocks of the next write.
#[derive(Default)]
pub struct Prose {
    since: String,
    last: String,
}

/// The longest `why` kept.
const WHY_MAX: usize = 400;

impl Prose {
    /// Feeds one `session/update`.
    pub fn update(&mut self, u: &Value) {
        match u["sessionUpdate"].as_str() {
            Some("agent_message_chunk") => {
                if let Some(t) = u["content"]["text"].as_str() {
                    self.since.push_str(t);
                }
            }
            Some("tool_call") => self.close(),
            _ => {}
        }
    }

    fn close(&mut self) {
        let t = self.since.split_whitespace().collect::<Vec<_>>().join(" ");
        if !t.is_empty() {
            self.last = if t.chars().count() > WHY_MAX {
                let cut: String = t.chars().take(WHY_MAX).collect();
                let at = cut.rfind(' ').unwrap_or(cut.len());
                format!("{}…", &cut[..at])
            } else {
                t
            };
        }
        self.since.clear();
    }

    /// The why of the write being decided now (`None`: the agent said nothing).
    pub fn why(&mut self) -> Option<String> {
        self.close();
        (!self.last.is_empty()).then(|| self.last.clone())
    }
}

/// The number of the next reviewed call, for the whole process: the editor's review finds a block by its id
/// (`<call>:<n>`), and two runs that both started at `acp-1` sent a decision to the older one (the self-test's
/// `acpShell` after `acpEngine` found it, 2026-12-22).
static NEXT_CALL: AtomicU64 = AtomicU64::new(0);

/// The files side of an ACP host: reads inside the session's folder, writes reviewed as hunks.
pub struct EditorWrites {
    root: PathBuf,
    files: Arc<FileState>,
    tracker: Mutex<HunkTracker>,
}

impl EditorWrites {
    pub fn new(root: &Path) -> Self {
        let files = Arc::new(FileState::default());
        EditorWrites {
            root: root.to_path_buf(),
            tracker: Mutex::new(HunkTracker::new(root, files.clone())),
            files,
        }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// `path` (absolute, as the protocol says) inside the folder; anything else is refused.
    fn resolve(&self, path: &str) -> Result<PathBuf, String> {
        crate::sandbox::resolve(&self.root, path).map_err(|e| {
            format!("{e} — dxtutor only reads and writes the session's folder for the agent")
        })
    }

    /// `fs/read_text_file` from the disk.
    pub fn read(
        &self,
        path: &str,
        line: Option<u64>,
        limit: Option<u64>,
    ) -> Result<String, String> {
        let abs = self.resolve(path)?;
        let text = std::fs::read_to_string(&abs).map_err(|e| format!("{path}: {e}"))?;
        Ok(slice_lines(&text, line, limit))
    }

    /// `fs/write_text_file`: the change, as hunks announced on `events`, waits for `decide(call, hunks)`; only
    /// the accepted blocks are written. `Ok` only when the file now holds `content` (all accepted); otherwise
    /// the error says what happened, for the agent to read the file again.
    pub fn write(
        &self,
        path: &str,
        content: &str,
        events: &mut dyn FnMut(AgentEvent),
        decide: &mut dyn FnMut(&str, Vec<String>) -> Decision,
    ) -> Result<(), String> {
        let abs = self.resolve(path)?;
        let old =
            match std::fs::read(&abs) {
                Ok(b) => Some(String::from_utf8(b).map_err(|_| {
                    format!("{path} is not a text file: dxtutor does not change it")
                })?),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
                Err(e) => return Err(format!("{path}: {e}")),
            };
        if old.as_deref() == Some(content) {
            return Ok(());
        }
        // refused before the person is asked to judge it (ADR-0024 N2)
        tutor_brief::check_write(&abs, path, old.as_deref(), Some(content))?;
        let call = format!("acp-{}", NEXT_CALL.fetch_add(1, Ordering::Relaxed) + 1);
        let plan =
            self.tracker
                .lock()
                .unwrap()
                .propose(&call, &abs, old.as_deref(), content, events);
        if plan.hunks.is_empty() {
            return Ok(());
        }
        let all = plan.ids();
        // the lock is not held while the person decides: other writes go on being proposed
        let (accepted, reasons, provisional): (HashSet<String>, HashMap<String, String>, bool) =
            match decide(&call, all.clone()) {
                Decision::Allow => (all.iter().cloned().collect(), HashMap::new(), false),
                Decision::Hunks {
                    accepted,
                    rejected,
                    provisional,
                } => (
                    accepted.into_iter().collect(),
                    rejected.into_iter().collect(),
                    provisional,
                ),
                Decision::Deny(by, why) => {
                    self.tracker
                        .lock()
                        .unwrap()
                        .reject(&plan, by.rejected_by(), &why, events);
                    return Err(match by {
                        DeniedBy::Human => format!(
                            "the person refused the change to {path} ({why}); the file is unchanged"
                        ),
                        DeniedBy::Rule => format!(
                            "a rule refused the change to {path}, nobody was asked ({why}); the file is unchanged"
                        ),
                    });
                }
            };
        let mut capture: Vec<AgentEvent> = vec![];
        let out = crate::hunks::apply(
            &plan,
            &accepted,
            &reasons,
            provisional,
            &self.files,
            &self.root,
            &mut |e| capture.push(e),
        );
        let applied = capture
            .iter()
            .filter(|e| matches!(e, AgentEvent::HunkApplied { .. }))
            .count();
        for e in capture {
            events(e);
        }
        self.tracker.lock().unwrap().settle(&plan);
        if applied == all.len() && !out.is_error {
            Ok(())
        } else {
            Err(format!(
                "{}. The file does not hold what you sent: read it again before changing it.",
                out.content
            ))
        }
    }
}

/// The session modes that ask the person before each edit, by agent: Claude Code's adapter and the Gemini CLI
/// call theirs `default` (the first starts in `auto`, which asks nothing); Codex's adapter calls its own
/// `read-only` («requires approval to edit files»; read in its source on 2026-12-22) and starts in `agent`,
/// where Codex itself reviews and the person is not asked.
const ASKING_MODES: &[&str] = &["default", "read-only"];

fn asking<'a>(offered: &[&'a str], current: &str) -> Option<&'a str> {
    let mode = ASKING_MODES
        .iter()
        .find_map(|m| offered.iter().find(|o| *o == m).copied())?;
    (mode != current).then_some(mode)
}

/// The mode to switch a new session to (its `session/new` answer), when the agent offers one that asks
/// before each edit and is not in it yet.
pub fn asking_mode(new_session: &Value) -> Option<String> {
    let modes = &new_session["modes"];
    let current = modes["currentModeId"].as_str().unwrap_or("");
    let offered: Vec<&str> = modes["availableModes"]
        .as_array()?
        .iter()
        .filter_map(|m| m["id"].as_str())
        .collect();
    asking(&offered, current).map(str::to_string)
}

/// The same, for an agent whose modes are only a configuration option (category `mode`): the option and the
/// value to set.
fn asking_option(new_session: &Value) -> Option<(String, String)> {
    if new_session["modes"]["availableModes"].is_array() {
        return None;
    }
    let o = new_session["configOptions"]
        .as_array()?
        .iter()
        .find(|o| o["category"] == "mode")?;
    let values = select_values(&o["options"]);
    let offered: Vec<&str> = values.iter().map(|v| v.value.as_str()).collect();
    let mode = asking(&offered, o["currentValue"].as_str().unwrap_or(""))?;
    Some((o["id"].as_str()?.to_string(), mode.to_string()))
}

/// Marks `value` as the current one of `id` in a `session/new` answer, for an agent that took it and did not
/// answer with its options.
fn now_is(session: &mut Value, id: &str, value: &str, legacy_model: bool) {
    if legacy_model {
        session["models"]["currentModelId"] = json!(value);
    } else if let Some(o) = session["configOptions"]
        .as_array_mut()
        .and_then(|a| a.iter_mut().find(|o| o["id"] == id))
    {
        o["currentValue"] = json!(value);
    }
}

/// A command the agent announces (`available_commands_update`): the person writes `/name` and what follows.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AgentCommand {
    pub name: String,
    pub description: String,
    /// what to write after it, when it takes something
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hint: Option<String>,
}

/// The commands of an `available_commands_update` (`None`: another update). A name with spaces is left out: it
/// could not be written as one word.
pub fn agent_commands(update: &Value) -> Option<Vec<AgentCommand>> {
    if update["sessionUpdate"] != "available_commands_update" {
        return None;
    }
    let short = |v: &Value| v.as_str().map(|s| s.chars().take(300).collect::<String>());
    Some(
        update["availableCommands"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|c| {
                let name = c["name"].as_str()?.trim_start_matches('/');
                (!name.is_empty() && !name.contains(char::is_whitespace)).then(|| AgentCommand {
                    name: name.into(),
                    description: short(&c["description"]).unwrap_or_default(),
                    hint: short(&c["input"]["hint"]).filter(|h| !h.trim().is_empty()),
                })
            })
            .take(500)
            .collect(),
    )
}

/// Is `text` one of the agent's own commands? Agents only know one when the prompt starts with it.
pub fn is_command(text: &str, commands: &[AgentCommand]) -> bool {
    let word = text.split_whitespace().next().unwrap_or("");
    text.starts_with('/') && commands.iter().any(|c| word[1..] == c.name)
}

/// A value of a [`ConfigOption`].
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ConfigValue {
    pub value: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

/// Something of the agent the person may choose: its model, how much it thinks.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ConfigOption {
    pub id: String,
    pub name: String,
    pub category: String,
    pub current: String,
    pub values: Vec<ConfigValue>,
    /// the agent offers its models the older way (`models`, set with `session/set_model`)
    #[serde(skip)]
    pub legacy_model: bool,
}

/// The categories of options the person may choose here. Never `mode`: the mode decides whether the agent asks
/// before it edits, and dxtutor keeps it in the one that asks ([`asking_mode`]). An option without a known
/// category is left to the agent's own settings: dxtutor cannot say what it allows.
const CHOOSABLE: &[&str] = &["model", "thought_level", "model_config"];

fn select_values(options: &Value) -> Vec<ConfigValue> {
    let mut out = vec![];
    for o in options.as_array().into_iter().flatten() {
        if o["group"].is_string() {
            out.extend(select_values(&o["options"]));
        } else if let Some(v) = o["value"].as_str() {
            out.push(ConfigValue {
                value: v.into(),
                name: o["name"].as_str().unwrap_or(v).into(),
                description: o["description"].as_str().map(str::to_string),
            });
        }
    }
    out
}

/// What the person may choose of an agent, from its `session/new` answer: the `configOptions` of a known
/// category or, when it offers none for the model, the older `models`.
pub fn config_options(new_session: &Value) -> Vec<ConfigOption> {
    let mut out: Vec<ConfigOption> = new_session["configOptions"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|o| o["type"] == "select")
        .filter_map(|o| {
            let category = o["category"].as_str()?;
            let values = select_values(&o["options"]);
            (CHOOSABLE.contains(&category) && !values.is_empty()).then_some(())?;
            let id = o["id"].as_str()?;
            Some(ConfigOption {
                id: id.into(),
                name: o["name"].as_str().unwrap_or(id).into(),
                category: category.into(),
                current: o["currentValue"].as_str().unwrap_or("").into(),
                values,
                legacy_model: false,
            })
        })
        .collect();
    if !out.iter().any(|o| o.category == "model") {
        let m = &new_session["models"];
        let values: Vec<ConfigValue> = m["availableModels"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|x| {
                let id = x["modelId"].as_str()?;
                Some(ConfigValue {
                    value: id.into(),
                    name: x["name"].as_str().unwrap_or(id).into(),
                    description: x["description"].as_str().map(str::to_string),
                })
            })
            .collect();
        if !values.is_empty() {
            out.insert(
                0,
                ConfigOption {
                    id: "model".into(),
                    name: "Model".into(),
                    category: "model".into(),
                    current: m["currentModelId"].as_str().unwrap_or("").into(),
                    values,
                    legacy_model: true,
                },
            );
        }
    }
    out
}

/// An edit the agent asks permission for (`session/request_permission` of a tool call of kind `edit`
/// with `diff` content): the agent will write it itself, so the host reviews it before answering.
#[derive(Debug, Clone, PartialEq)]
pub struct AgentEdit {
    pub call: String,
    /// absolute, as the protocol says
    pub path: String,
    /// `(oldText, newText)` in order: `oldText` is the whole file, or a piece found in it, or `None` (a new
    /// file)
    pub diffs: Vec<(Option<String>, String)>,
    /// every occurrence of each `oldText` (Claude Code's `replace_all`)
    pub replace_all: bool,
}

/// The edit in a permission's tool call, when it is one dxtutor can show as hunks: kind `edit`, at least
/// one `diff`, all on the same file. Anything else (a delete, a move, two files) goes to the person as a
/// plain permission.
pub fn edit_of(tool_call: &Value) -> Option<AgentEdit> {
    if tool_call["kind"].as_str() != Some("edit") {
        return None;
    }
    let diffs: Vec<&Value> = tool_call["content"]
        .as_array()?
        .iter()
        .filter(|c| c["type"] == "diff")
        .collect();
    let path = diffs.first()?["path"].as_str()?.to_string();
    if diffs
        .iter()
        .any(|d| d["path"].as_str() != Some(path.as_str()))
    {
        return None;
    }
    Some(AgentEdit {
        call: tool_call["toolCallId"].as_str().unwrap_or("").to_string(),
        path,
        diffs: diffs
            .iter()
            .map(|d| {
                (
                    d["oldText"].as_str().map(str::to_string),
                    d["newText"].as_str().unwrap_or("").to_string(),
                )
            })
            .collect(),
        replace_all: tool_call["rawInput"]["replace_all"] == true,
    })
}

/// What the file will hold after the edit (`current`: the file now, `None` when it does not exist). An
/// `oldText` that is the whole file replaces it; otherwise it must be found exactly once (every time,
/// with `replace_all`) — anything else cannot be shown as hunks, and the error says why.
pub fn edit_result(
    current: Option<&str>,
    diffs: &[(Option<String>, String)],
    replace_all: bool,
) -> Result<String, String> {
    let mut text = current.map(str::to_string);
    for (old, new) in diffs {
        text = Some(match (text, old) {
            (None, None) => new.clone(),
            (None, Some(_)) => return Err("the file does not exist".into()),
            (Some(t), None) if t.is_empty() => new.clone(),
            (Some(_), None) => return Err("the file already exists".into()),
            (Some(t), Some(o)) if t == *o => new.clone(),
            (Some(_), Some(o)) if o.is_empty() => return Err("an empty piece to replace".into()),
            (Some(t), Some(o)) => match t.matches(o.as_str()).count() {
                0 => return Err("the text to replace is not in the file".into()),
                1 => t.replacen(o.as_str(), new, 1),
                _ if replace_all => t.replace(o.as_str(), new),
                n => return Err(format!("the text to replace appears {n} times")),
            },
        });
    }
    text.ok_or_else(|| "no change".into())
}

/// The person's answer to an edit the agent will write itself.
pub enum EditReview {
    /// every block accepted: allow it, and [`EditorWrites::finish_edit`] when the call ends
    Accepted(PendingEdit),
    /// a block was rejected: the edit is refused whole (the agent writes all of it or nothing)
    Refused,
    /// a rule refused it before anybody was asked, and why (the protocol gives a refusal no words: the host says it)
    Forbidden(String),
    /// the edit changes nothing
    Unchanged,
}

/// An accepted edit the agent has yet to write.
pub struct PendingEdit {
    plan: crate::hunks::Plan,
    original: Option<String>,
    expected: String,
}

impl PendingEdit {
    /// The file, relative to the folder.
    pub fn path(&self) -> &str {
        &self.plan.path
    }
}

impl EditorWrites {
    /// An edit the agent asks permission for, shown as the hunks of a write ([`HunkTracker::propose`], the
    /// same events) and decided by `decide`; nothing is written here (the agent writes it once allowed).
    /// `Err` when it cannot be shown as hunks (outside the folder, a piece not found once): then it is a
    /// plain permission.
    pub fn review_edit(
        &self,
        edit: &AgentEdit,
        events: &mut dyn FnMut(AgentEvent),
        decide: &mut dyn FnMut(&str, Vec<String>) -> Decision,
    ) -> Result<EditReview, String> {
        let abs = self.resolve(&edit.path)?;
        let original = match std::fs::read(&abs) {
            Ok(b) => Some(String::from_utf8(b).map_err(|_| "not a text file".to_string())?),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => return Err(format!("{}: {e}", edit.path)),
        };
        let expected = edit_result(original.as_deref(), &edit.diffs, edit.replace_all)?;
        if original.as_deref() == Some(expected.as_str()) {
            return Ok(EditReview::Unchanged);
        }
        // ADR-0024 N2: refused, never a plain permission (an `Err` here would become one)
        if let Err(why) =
            tutor_brief::check_write(&abs, &edit.path, original.as_deref(), Some(&expected))
        {
            return Ok(EditReview::Forbidden(why));
        }
        let call = format!("acp-{}", NEXT_CALL.fetch_add(1, Ordering::Relaxed) + 1);
        let plan = self.tracker.lock().unwrap().propose(
            &call,
            &abs,
            original.as_deref(),
            &expected,
            events,
        );
        if plan.hunks.is_empty() {
            return Ok(EditReview::Unchanged);
        }
        let all = plan.ids();
        let rejected: Vec<(String, String)> = match decide(&call, all.clone()) {
            Decision::Allow => vec![],
            Decision::Hunks {
                accepted, rejected, ..
            } => {
                let mut r = rejected;
                for h in &all {
                    if !accepted.contains(h) && !r.iter().any(|(id, _)| id == h) {
                        r.push((h.clone(), "no decision".into()));
                    }
                }
                r
            }
            Decision::Deny(_, why) => all.iter().map(|h| (h.clone(), why.clone())).collect(),
        };
        if rejected.is_empty() {
            return Ok(EditReview::Accepted(PendingEdit {
                plan,
                original,
                expected,
            }));
        }
        // all or nothing: the agent's edit is one write
        for h in &all {
            let reason = rejected
                .iter()
                .find(|(id, _)| id == h)
                .map(|(_, r)| r.clone())
                .unwrap_or_else(|| {
                    "the agent writes its edit whole, and another block of it was rejected".into()
                });
            events(AgentEvent::HunkRejected {
                hunk: h.clone(),
                by: RejectedBy::Human,
                reason,
            });
        }
        self.tracker.lock().unwrap().settle(&plan);
        Ok(EditReview::Refused)
    }

    /// The call of an accepted edit ended: the blocks are applied when the file holds what the person
    /// accepted; rejected when the agent did not write it; stale — and an `Err` saying so — when the file
    /// holds something else.
    pub fn finish_edit(
        &self,
        pending: PendingEdit,
        events: &mut dyn FnMut(AgentEvent),
    ) -> Result<(), String> {
        let PendingEdit {
            plan,
            original,
            expected,
        } = pending;
        let now = std::fs::read(&plan.abs)
            .ok()
            .map(|b| String::from_utf8_lossy(&b).to_string());
        let r = if now.as_deref() == Some(expected.as_str()) {
            self.files.record(&plan.abs, expected.as_bytes());
            let fingerprint =
                crate::hunks::fingerprint_hex(FileState::fingerprint(expected.as_bytes()));
            for h in &plan.hunks {
                events(AgentEvent::HunkApplied {
                    hunk: h.id.clone(),
                    provisional: false,
                    fingerprint: fingerprint.clone(),
                });
            }
            Ok(())
        } else if now == original {
            for h in &plan.hunks {
                events(AgentEvent::HunkRejected {
                    hunk: h.id.clone(),
                    by: RejectedBy::Human,
                    reason: "the agent did not write the edit".into(),
                });
            }
            Ok(())
        } else {
            for h in &plan.hunks {
                events(AgentEvent::HunkStale {
                    hunk: h.id.clone(),
                    path: plan.path.clone(),
                });
            }
            Err(plan.path.clone())
        };
        self.tracker.lock().unwrap().settle(&plan);
        r
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_session_carries_the_stdio_mcp_servers() {
        let none = new_session_params(Path::new("/p"), &[]);
        assert_eq!(none, json!({"cwd": "/p", "mcpServers": []}));
        let m = McpStdio {
            name: "dxtutor".into(),
            command: "/bin/dx".into(),
            args: vec!["mcp-serve".into(), "--root".into(), "/p".into()],
            env: vec![("KEY".into(), "v".into())],
        };
        let with = new_session_params_meta(Path::new("/p"), &[], Some(&json!({"x": 1})));
        assert_eq!(with["_meta"], json!({"x": 1}));
        assert!(new_session_params_meta(Path::new("/p"), &[], None)
            .get("_meta")
            .is_none());
        let v = new_session_params(Path::new("/p"), &[m]);
        assert_eq!(
            v["mcpServers"],
            json!([{"name": "dxtutor", "command": "/bin/dx", "args": ["mcp-serve", "--root", "/p"],
                "env": [{"name": "KEY", "value": "v"}]}])
        );
    }

    #[test]
    fn an_auth_error_is_the_code_or_the_vendors_words() {
        assert!(is_auth_error(Some(AUTH_REQUIRED), "anything"));
        assert!(is_auth_error(
            Some(-32603),
            "Invalid API key · Please run /login"
        ));
        assert!(is_auth_error(None, "Authentication required"));
        assert!(is_auth_error(None, "Error: you are not logged in"));
        assert!(is_auth_error(None, "HTTP 401 Unauthorized"));
        // a tool failure that only mentions keys or permissions is not a sign-in
        assert!(!is_auth_error(Some(-32603), "permission denied: a.txt"));
        assert!(!is_auth_error(
            None,
            "the API key field is empty in config.toml"
        ));
        assert!(!is_auth_error(
            None,
            "unauthorized: cannot write outside the folder"
        ));
    }

    #[test]
    fn the_auth_methods_come_from_initialize() {
        let init = json!({"authMethods": [
            {"id": "oauth-personal", "name": "Log in with Google", "description": "In the browser"},
            {"id": "gemini-api-key"},
            {"name": "no id"}
        ]});
        let m = auth_methods(&init);
        assert_eq!(m.len(), 2);
        assert_eq!(m[0].name, "Log in with Google");
        assert_eq!(m[1].name, "gemini-api-key");
        assert!(auth_methods(&json!({})).is_empty());
    }

    #[test]
    fn lines_are_sliced_from_one() {
        let t = "a\nb\nc\n";
        assert_eq!(slice_lines(t, None, None), t);
        assert_eq!(slice_lines(t, Some(2), None), "b\nc\n");
        assert_eq!(slice_lines(t, Some(2), Some(1)), "b\n");
        assert_eq!(slice_lines(t, None, Some(1)), "a\n");
    }

    #[test]
    fn the_person_is_never_answered_always() {
        let o = |id: &str, kind: &str| PermissionOption {
            option_id: id.into(),
            name: id.into(),
            kind: kind.into(),
        };
        let opts = [
            o("aa", "allow_always"),
            o("a1", "allow_once"),
            o("r1", "reject_once"),
        ];
        assert_eq!(option_for(&opts, true).as_deref(), Some("a1"));
        assert_eq!(option_for(&opts, false).as_deref(), Some("r1"));
        assert_eq!(option_for(&opts[..1], true).as_deref(), Some("aa"));
        assert_eq!(option_for(&opts[..1], false), None);
    }

    #[test]
    fn a_session_goes_to_the_mode_that_asks_before_each_edit() {
        let r = |cur: &str| {
            json!({"sessionId": "s", "modes": {"currentModeId": cur, "availableModes": [
            {"id": "auto", "name": "Auto"}, {"id": "default", "name": "Default"}, {"id": "plan", "name": "Plan"}]}})
        };
        assert_eq!(asking_mode(&r("auto")).as_deref(), Some("default"));
        assert_eq!(asking_mode(&r("default")), None);
        // no modes, or none that asks: nothing to switch
        assert_eq!(asking_mode(&json!({"sessionId": "s"})), None);
        assert_eq!(
            asking_mode(&json!({"modes": {"currentModeId": "a", "availableModes": [{"id": "a"}]}})),
            None
        );
    }

    #[test]
    fn codex_is_put_in_the_mode_that_asks_even_when_modes_are_only_an_option() {
        // the ids of `codex-acp` 2.17.0 (src/AgentMode.ts): it starts in `agent`, reviewed by Codex itself
        let codex = json!({"modes": {"currentModeId": "agent", "availableModes": [
            {"id": "read-only"}, {"id": "workspace-write"}, {"id": "agent"}, {"id": "agent-full-access"}]}});
        assert_eq!(asking_mode(&codex).as_deref(), Some("read-only"));
        assert_eq!(asking_option(&codex), None);
        let mode = |current: &str| {
            json!({"configOptions": [{"id": "m", "category": "mode", "type": "select", "currentValue": current,
                "options": [{"group": "g", "name": "G", "options": [{"value": "agent", "name": "A"}, {"value": "read-only", "name": "R"}]}]}]})
        };
        assert_eq!(
            asking_option(&mode("agent")),
            Some(("m".into(), "read-only".into()))
        );
        assert_eq!(asking_option(&mode("read-only")), None);
        assert_eq!(asking_option(&json!({})), None);
    }

    #[test]
    fn the_person_may_choose_the_model_and_never_the_mode() {
        let r = json!({"configOptions": [
            {"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "x", "options": [{"value": "x", "name": "X"}]},
            {"id": "yolo", "name": "Yolo", "type": "select", "currentValue": "x", "options": [{"value": "x", "name": "X"}]},
            {"id": "fast", "name": "Fast", "category": "model_config", "type": "boolean", "currentValue": true},
            {"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": "a",
             "options": [{"value": "a", "name": "A"}, {"value": "b"}]}],
            "models": {"currentModelId": "old", "availableModels": [{"modelId": "old", "name": "Old"}]}});
        let o = config_options(&r);
        assert_eq!(o.len(), 1);
        assert_eq!((o[0].id.as_str(), o[0].current.as_str()), ("model", "a"));
        assert_eq!(o[0].values[1].name, "b");
        assert!(!o[0].legacy_model);
        // the Gemini CLI offers its models the older way
        let o = config_options(&json!({"models": r["models"]}));
        assert!(o[0].legacy_model && o[0].id == "model" && o[0].current == "old");
        assert!(config_options(&json!({"sessionId": "s"})).is_empty());
    }

    #[test]
    fn the_agents_commands_are_read_and_only_they_are_commands() {
        let u = json!({"sessionUpdate": "available_commands_update", "availableCommands": [
            {"name": "review", "description": "Review", "input": {"hint": "a PR"}},
            {"name": "/init", "description": "Start", "input": null},
            {"name": "two words", "description": "x"}, {"description": "no name"}]});
        let c = agent_commands(&u).unwrap();
        let got: Vec<_> = c
            .iter()
            .map(|c| (c.name.as_str(), c.hint.as_deref()))
            .collect();
        assert_eq!(got, [("review", Some("a PR")), ("init", None)]);
        assert!(agent_commands(&json!({"sessionUpdate": "plan"})).is_none());
        assert!(is_command("/review 12", &c) && is_command("/init", &c));
        for other in ["/usr/bin is empty", "review 12", " /review", "/", ""] {
            assert!(!is_command(other, &c), "{other}");
        }
    }

    #[test]
    fn an_edit_permission_is_read_from_its_tool_call() {
        // as Claude Code's adapter asks it (measured, 0.117.1)
        let tc = json!({"toolCallId": "toolu_1", "kind": "edit", "title": "Edit notes.txt",
            "content": [{"type": "diff", "path": "/p/notes.txt", "oldText": "alpha\n2\ngamma", "newText": "alpha\nbeta\ngamma"}],
            "rawInput": {"file_path": "/p/notes.txt", "old_string": "alpha\n2\ngamma", "new_string": "alpha\nbeta\ngamma", "replace_all": false}});
        let e = edit_of(&tc).unwrap();
        assert_eq!(e.call, "toolu_1");
        assert_eq!(e.path, "/p/notes.txt");
        assert_eq!(
            e.diffs,
            [(Some("alpha\n2\ngamma".into()), "alpha\nbeta\ngamma".into())]
        );
        assert!(!e.replace_all);
        // not an edit, no diff, or two files: a plain permission
        assert!(edit_of(&json!({"kind": "execute", "content": []})).is_none());
        assert!(edit_of(&json!({"kind": "edit", "content": []})).is_none());
        let two = json!({"kind": "edit", "content": [
            {"type": "diff", "path": "/p/a", "newText": "x"}, {"type": "diff", "path": "/p/b", "newText": "y"}]});
        assert!(edit_of(&two).is_none());
    }

    #[test]
    fn the_result_of_an_edit_is_computed_or_refused() {
        let d = |o: Option<&str>, n: &str| vec![(o.map(str::to_string), n.to_string())];
        // a piece found once, the whole file, a new file
        assert_eq!(
            edit_result(Some("a\n2\nc\n"), &d(Some("2"), "b"), false).unwrap(),
            "a\nb\nc\n"
        );
        assert_eq!(
            edit_result(Some("x\n"), &d(Some("x\n"), "y\n"), false).unwrap(),
            "y\n"
        );
        assert_eq!(
            edit_result(None, &d(None, "new\n"), false).unwrap(),
            "new\n"
        );
        // twice: only with replace_all
        assert!(edit_result(Some("a a"), &d(Some("a"), "b"), false)
            .unwrap_err()
            .contains("2 times"));
        assert_eq!(
            edit_result(Some("a a"), &d(Some("a"), "b"), true).unwrap(),
            "b b"
        );
        // what cannot be placed
        assert!(edit_result(Some("abc"), &d(Some("z"), "y"), false).is_err());
        assert!(edit_result(None, &d(Some("z"), "y"), false).is_err());
        assert!(edit_result(Some("abc"), &d(None, "y"), false).is_err());
        // several pieces, in order
        let two = vec![
            (Some("a".into()), "b".into()),
            (Some("b c".into()), "d".into()),
        ];
        assert_eq!(edit_result(Some("a c"), &two, false).unwrap(), "d");
    }

    /// ADR-0024 N2: an agent of the account cannot change what the person said in the brief, by either way of writing,
    /// and nobody is asked; what it assumes goes through the review like any other change.
    #[test]
    fn what_the_person_said_in_the_brief_is_refused_without_asking() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        let file = root.join(tutor_brief::FILE);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        let brief = tutor_brief::new("a shop");
        std::fs::write(&file, &brief).unwrap();
        let w = EditorWrites::new(&root);
        let path = file.display().to_string();
        let mut never = |_: &str, _: Vec<String>| -> Decision { panic!("the person was asked") };
        let err = w
            .write(
                &path,
                &brief.replace("a shop", "a bank"),
                &mut |_| {},
                &mut never,
            )
            .unwrap_err();
        assert!(err.contains("Nothing was written"), "{err}");
        let edit = |old: &str, new: &str| AgentEdit {
            call: "t1".into(),
            path: path.clone(),
            diffs: vec![(Some(old.into()), new.into())],
            replace_all: false,
        };
        let r = w
            .review_edit(&edit("a shop", "a bank"), &mut |_| {}, &mut never)
            .unwrap();
        assert!(matches!(r, EditReview::Forbidden(_)));
        assert_eq!(std::fs::read_to_string(&file).unwrap(), brief);
        let more = brief.replace("## Assumptions\n", "## Assumptions\n\n- one shop\n");
        w.write(&path, &more, &mut |_| {}, &mut |_, _| Decision::Allow)
            .unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), more);
    }

    #[test]
    fn an_edit_the_agent_writes_itself_is_reviewed_as_hunks() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        let file = root.join("n.txt");
        std::fs::write(&file, "alpha\n2\ngamma\n").unwrap();
        let w = EditorWrites::new(&root);
        let edit = AgentEdit {
            call: "t1".into(),
            path: file.display().to_string(),
            diffs: vec![(Some("2".into()), "beta".into())],
            replace_all: false,
        };
        let accept = |_: &str, hunks: Vec<String>| Decision::Hunks {
            accepted: hunks,
            rejected: vec![],
            provisional: false,
        };

        // accepted: nothing written by dxtutor; applied once the agent wrote exactly that
        let mut evs = vec![];
        let r = w
            .review_edit(&edit, &mut |e| evs.push(e), &mut |c, h| accept(c, h))
            .unwrap();
        let EditReview::Accepted(p) = r else {
            panic!("not accepted")
        };
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "alpha\n2\ngamma\n");
        assert!(evs
            .iter()
            .any(|e| matches!(e, AgentEvent::HunkStart { .. })));
        std::fs::write(&file, "alpha\nbeta\ngamma\n").unwrap();
        let mut done = vec![];
        w.finish_edit(p, &mut |e| done.push(e)).unwrap();
        assert!(matches!(done[..], [AgentEvent::HunkApplied { .. }]));

        // the agent wrote something else: stale, and said
        std::fs::write(&file, "alpha\n2\ngamma\n").unwrap();
        let EditReview::Accepted(p) = w
            .review_edit(&edit, &mut |_| {}, &mut |c, h| accept(c, h))
            .unwrap()
        else {
            panic!("not accepted")
        };
        std::fs::write(&file, "something else\n").unwrap();
        let mut done = vec![];
        assert!(w.finish_edit(p, &mut |e| done.push(e)).is_err());
        assert!(matches!(done[..], [AgentEvent::HunkStale { .. }]));

        // a rejected block refuses the edit whole
        std::fs::write(&file, "alpha\n2\ngamma\n").unwrap();
        let two = AgentEdit {
            diffs: vec![(Some("alpha\n2\ngamma".into()), "ALPHA\n2\nGAMMA".into())],
            ..edit.clone()
        };
        let mut evs = vec![];
        let r = w
            .review_edit(&two, &mut |e| evs.push(e), &mut |_, h| Decision::Hunks {
                accepted: vec![h[0].clone()],
                rejected: vec![(h[1].clone(), "keep gamma".into())],
                provisional: false,
            })
            .unwrap();
        assert!(matches!(r, EditReview::Refused));
        let rejected: Vec<String> = evs
            .iter()
            .filter_map(|e| match e {
                AgentEvent::HunkRejected { reason, .. } => Some(reason.clone()),
                _ => None,
            })
            .collect();
        assert_eq!(rejected.len(), 2);
        assert!(rejected.contains(&"keep gamma".to_string()));

        // outside the folder, or a piece not found once: a plain permission
        let outside = AgentEdit {
            path: "/etc/hostname".into(),
            ..edit.clone()
        };
        assert!(w
            .review_edit(&outside, &mut |_| {}, &mut |c, h| accept(c, h))
            .is_err());
        let missing = AgentEdit {
            diffs: vec![(Some("zzz".into()), "y".into())],
            ..edit
        };
        assert!(w
            .review_edit(&missing, &mut |_| {}, &mut |c, h| accept(c, h))
            .is_err());
    }

    #[test]
    fn two_hosts_never_name_a_reviewed_call_alike() {
        let (a, b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let mut calls = vec![];
        for d in [&a, &b] {
            let root = d.path().canonicalize().unwrap();
            let w = EditorWrites::new(&root);
            let f = root.join("x.txt").display().to_string();
            let _ = w.write(&f, "x\n", &mut |_| {}, &mut |call, _| {
                calls.push(call.to_string());
                Decision::Deny(DeniedBy::Human, "no".into())
            });
        }
        assert_eq!(calls.len(), 2);
        assert_ne!(calls[0], calls[1]);
    }

    #[test]
    fn the_why_is_the_prose_before_the_call() {
        let mut p = Prose::default();
        assert_eq!(p.why(), None);
        let chunk = |t: &str| json!({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": t}});
        p.update(&chunk("The cache keeps "));
        p.update(&chunk("the newest entry."));
        p.update(&json!({"sessionUpdate": "tool_call", "toolCallId": "t1", "title": "Edit"}));
        assert_eq!(
            p.why().as_deref(),
            Some("The cache keeps the newest entry.")
        );
        // a second call with no new words keeps the explanation
        p.update(&json!({"sessionUpdate": "tool_call", "toolCallId": "t2", "title": "Edit"}));
        assert_eq!(
            p.why().as_deref(),
            Some("The cache keeps the newest entry.")
        );
    }

    #[test]
    fn a_write_outside_the_folder_is_refused_and_one_inside_waits_for_the_person() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(root.join("a.txt"), "1\n2\n3\n").unwrap();
        let w = EditorWrites::new(&root);
        let mut evs = vec![];
        let outside = w.write("/etc/passwd", "x", &mut |e| evs.push(e), &mut |_, _| {
            Decision::Allow
        });
        assert!(outside.unwrap_err().contains("session's folder"));
        assert!(w.read("/etc/hostname", None, None).is_err());

        // nothing reaches the disk before the decision; only the accepted block after it
        let p = root.join("a.txt").display().to_string();
        let mut seen = String::new();
        let r = w.write(
            &p,
            "one\n2\nthree\n",
            &mut |e| evs.push(e),
            &mut |call, hunks| {
                seen = std::fs::read_to_string(root.join("a.txt")).unwrap();
                assert_eq!(hunks, [format!("{call}:1"), format!("{call}:2")]);
                Decision::Hunks {
                    accepted: vec![format!("{call}:2")],
                    rejected: vec![(format!("{call}:1"), "keep the digit".into())],
                    provisional: false,
                }
            },
        );
        assert_eq!(seen, "1\n2\n3\n");
        assert_eq!(
            std::fs::read_to_string(root.join("a.txt")).unwrap(),
            "1\n2\nthree\n"
        );
        assert!(r.unwrap_err().contains("read it again"));
        assert!(evs
            .iter()
            .any(|e| matches!(e, AgentEvent::HunkStart { .. })));
        assert!(evs
            .iter()
            .any(|e| matches!(e, AgentEvent::HunkRejected { .. })));

        // a new file, all accepted: Ok, and on disk
        let n = root.join("src/new.rs").display().to_string();
        std::fs::create_dir_all(root.join("src")).unwrap();
        w.write(&n, "fn x() {}\n", &mut |e| evs.push(e), &mut |_, _| {
            Decision::Allow
        })
        .unwrap();
        assert_eq!(
            std::fs::read_to_string(root.join("src/new.rs")).unwrap(),
            "fn x() {}\n"
        );
        assert_eq!(w.read(&n, Some(1), Some(1)).unwrap(), "fn x() {}\n");

        // refused: unchanged, and the agent is told
        let r = w.write(&p, "gone\n", &mut |e| evs.push(e), &mut |_, _| {
            Decision::Deny(DeniedBy::Human, "no".into())
        });
        assert!(r.unwrap_err().contains("unchanged"));
        assert_eq!(
            std::fs::read_to_string(root.join("a.txt")).unwrap(),
            "1\n2\nthree\n"
        );
    }
}
