//! Cliente MCP (Model Context Protocol) sobre stdio (F7).
//!
//! Configuração (formato habitual dos clientes MCP):
//! ```json
//! { "mcpServers": { "github": { "command": "npx", "args": ["-y", "@x/mcp-github"], "env": {"TOKEN": "…"} } } }
//! ```
//! em `~/.config/dxtutor/mcp.json` (do utilizador) e `.dxtutor/mcp.json` (do projecto — só
//! arranca se o humano confiou nele, [`crate::trust`]: são comandos definidos pelo repo).
//!
//! JSON-RPC 2.0, uma mensagem por linha: `initialize` → `notifications/initialized` →
//! `tools/list` (com paginação) → `tools/call`. Cada ferramenta de um servidor é exposta ao
//! agente como `mcp__<servidor>__<ferramenta>`; não é só leitura (a política decide).
//!
//! H5e — servidores remotos (o transporte «Streamable HTTP» do MCP):
//! ```json
//! { "mcpServers": { "docs": { "url": "https://mcp.example.com/mcp", "headers": {"Authorization": "Bearer ${env:DOCS_TOKEN}"} } } }
//! ```
//! Cada mensagem é um `POST` ao `url` (`Accept: application/json, text/event-stream`); a resposta vem em JSON ou
//! num stream SSE; a sessão segue no cabeçalho `Mcp-Session-Id` (e um `DELETE` fecha-a). Só `https`, ou `http` para
//! esta máquina, e nunca com credenciais no URL. `${env:NOME}` nos cabeçalhos lê-se do ambiente do IDE (o token não
//! fica no ficheiro). A ligação é do IDE (fora da sandbox dos comandos); um `.dxtutor/mcp.json` do projecto continua
//! a precisar da confiança do humano.
//!
//! OAuth ([`oauth`]): um servidor remoto sem `Authorization` nos cabeçalhos usa os tokens que o humano obteve ao
//! entrar (no keychain, renovados quando expiram ou num 401); sem eles, ou se a renovação falhar, o servidor
//! «precisa de entrar» e as ferramentas dele ficam de fora — o browser nunca abre a meio de um turno.
//! `{"oauth": {"clientId": "…", "scopes": ["…"]}}` é opcional (sem `clientId`, o registo dinâmico).
//!
//! Descrições fixadas ([`pins`]): uma ferramenta cuja definição mudou desde a primeira ligação (ou que apareceu
//! depois) não chega ao modelo até o humano a aprovar ([`connect_all_with`] com `pins`).

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tutor_protect::keychain::Store;

use crate::tool::{Tool, ToolCtx, ToolOutput};

pub mod catalog;
pub mod elicit;
pub mod oauth;
pub mod pins;
#[cfg(test)]
mod remote_tests;

pub const PROJECT_FILE: &str = ".dxtutor/mcp.json";
pub const PROTOCOL_VERSION: &str = "2025-06-18";
const INIT_TIMEOUT: Duration = Duration::from_secs(30);
const CALL_TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize, Default)]
pub struct ServerConfig {
    /// a local server (stdio): its program — or, for a remote one, `url`
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    /// H5e: a remote server (Streamable HTTP)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    /// H5e: headers sent to a remote server (`${env:NAME}` read from the IDE's environment)
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub headers: BTreeMap<String, String>,
    /// a remote server's OAuth client (optional: without a `clientId`, Dynamic Client Registration)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub oauth: Option<OAuthConfig>,
}

/// `"oauth": {"clientId": "…", "scopes": ["…"]}` of a remote server.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OAuthConfig {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub client_id: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub scopes: Vec<String>,
}

impl ServerConfig {
    /// Whether the config sets its own `Authorization` header (then OAuth is not used).
    pub fn has_authorization_header(&self) -> bool {
        self.headers
            .keys()
            .any(|k| k.trim().eq_ignore_ascii_case("authorization"))
    }
}

/// H5e: whether a remote server's address is acceptable: `https`, or `http` only for this machine.
pub fn url_allowed(url: &str) -> Result<(), String> {
    let authority = url
        .trim()
        .split_once("://")
        .map(|(_, r)| r.split(['/', '?', '#']).next().unwrap_or(""))
        .unwrap_or("");
    if authority.contains('@') {
        return Err("an MCP server's URL never carries credentials: put them in `headers` (with ${env:NAME}) or sign in".into());
    }
    let host =
        crate::tools::web::host_of(url).ok_or_else(|| format!("«{url}» is not an http(s) URL"))?;
    if url.trim().starts_with("https://") {
        return Ok(());
    }
    let loopback = host == "localhost"
        || host
            .parse::<std::net::IpAddr>()
            .is_ok_and(|ip| ip.is_loopback());
    if loopback {
        return Ok(());
    }
    Err(format!(
        "«{url}»: a remote MCP server needs https (http only for this machine)"
    ))
}

/// H5e: `${env:NAME}` in a header, from the IDE's environment (a missing variable is an error, never empty).
pub fn expand_env(value: &str) -> Result<String, String> {
    let re = regex::Regex::new(r"\$\{env:([A-Za-z_][A-Za-z0-9_]*)\}").unwrap();
    let mut missing = None;
    let out = re.replace_all(value, |c: &regex::Captures| match std::env::var(&c[1]) {
        Ok(v) => v,
        Err(_) => {
            missing = Some(c[1].to_string());
            String::new()
        }
    });
    match missing {
        Some(n) => Err(format!("${{env:{n}}} is not set in the IDE's environment")),
        None => Ok(out.into_owned()),
    }
}

#[derive(Debug, Default, Deserialize)]
struct ConfigFile {
    #[serde(default, rename = "mcpServers", alias = "servers")]
    servers: BTreeMap<String, ServerConfig>,
}

/// Lê um ficheiro de configuração MCP. Inexistente → vazio.
pub fn load_config(path: &Path) -> Result<BTreeMap<String, ServerConfig>, String> {
    let servers = match std::fs::read_to_string(path) {
        Ok(t) => serde_json::from_str::<ConfigFile>(&t)
            .map(|f| f.servers)
            .map_err(|e| format!("{}: {e}", path.display()))?,
        Err(_) => return Ok(BTreeMap::new()),
    };
    // H5e: a server is local (`command`) or remote (`url`), never both or neither
    for (name, s) in &servers {
        match (s.command.trim().is_empty(), &s.url) {
            (true, None) => {
                return Err(format!(
                    "{}: {name}: needs `command` or `url`",
                    path.display()
                ))
            }
            (false, Some(_)) => {
                return Err(format!(
                    "{}: {name}: `command` or `url`, not both",
                    path.display()
                ))
            }
            (true, Some(u)) => {
                url_allowed(u).map_err(|e| format!("{}: {name}: {e}", path.display()))?
            }
            (false, None) if s.oauth.is_some() => {
                return Err(format!(
                    "{}: {name}: `oauth` is only for a remote server (`url`)",
                    path.display()
                ))
            }
            _ => {}
        }
    }
    Ok(servers)
}

pub fn user_config() -> Option<std::path::PathBuf> {
    let home = std::env::var("HOME").ok().filter(|h| !h.is_empty())?;
    Some(std::path::PathBuf::from(home).join(".config/dxtutor/mcp.json"))
}

/// Uma ferramenta anunciada por um servidor (e gravada com a sessão, para a retoma enviar
/// as mesmas definições).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct McpToolDef {
    pub server: String,
    /// Nome no servidor.
    pub tool: String,
    /// Nome exposto ao modelo (`mcp__servidor__ferramenta`).
    pub exposed: String,
    pub description: String,
    pub input_schema: Value,
}

fn sanitize(s: &str) -> String {
    s.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

/// `mcp__<servidor>__<ferramenta>`, no máximo 64 caracteres (limite da API).
pub fn exposed_name(server: &str, tool: &str) -> String {
    let n = format!("mcp__{}__{}", sanitize(server), sanitize(tool));
    n.chars().take(64).collect()
}

enum Transport {
    /// a local server: the process dies with the connection
    Stdio {
        child: Child,
        stdin: ChildStdin,
        rx: Receiver<Value>,
    },
    /// H5e: a remote server (Streamable HTTP)
    Http {
        agent: ureq::Agent,
        url: String,
        headers: Vec<(String, String)>,
        session: Option<String>,
        /// OAuth: where the tokens are (none when the config sets its own `Authorization`)
        auth: Option<Arc<dyn Store>>,
        /// the tokens in use (read from the keychain once, refreshed there)
        tokens: Option<Box<oauth::Tokens>>,
        /// whether the keychain was read (once per connection)
        loaded: bool,
    },
}

/// How a server is signed in to (what `/comandos` shows).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AuthState {
    /// a local server, or a remote one that asked for nothing
    None,
    /// the config sends its own `Authorization` header
    Header,
    /// OAuth tokens in the keychain
    SignedIn,
    /// a remote server without tokens, not yet known to need them
    SignedOut,
    /// it answered 401 and there is no token that works: the human signs in from the UI
    NeedsSignIn,
}

/// What the last connection learned about each remote server's sign-in, by URL (this process only).
fn auth_seen() -> &'static Mutex<BTreeMap<String, AuthState>> {
    static M: Mutex<BTreeMap<String, AuthState>> = Mutex::new(BTreeMap::new());
    &M
}

fn note_auth(url: &str, st: AuthState) {
    auth_seen()
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(oauth::resource_of(url), st);
}

/// A remote server's sign-in state: its own header, the tokens in the keychain, or what the last
/// connection learned (`SignedOut` when nothing is known yet).
pub fn auth_state(cfg: &ServerConfig, tokens: Option<&dyn Store>) -> AuthState {
    let Some(url) = &cfg.url else {
        return AuthState::None;
    };
    if cfg.has_authorization_header() {
        return AuthState::Header;
    }
    let seen = auth_seen()
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .get(&oauth::resource_of(url))
        .copied();
    if seen == Some(AuthState::NeedsSignIn) {
        return AuthState::NeedsSignIn;
    }
    if tokens.is_some_and(|s| oauth::load(s, url).ok().flatten().is_some()) {
        return AuthState::SignedIn;
    }
    match seen {
        Some(AuthState::None) => AuthState::None,
        _ => AuthState::SignedOut,
    }
}

/// Forgets what was learned about a server's sign-in (after the human signs in or out).
pub fn reset_auth_state(url: &str) {
    auth_seen()
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .remove(&oauth::resource_of(url));
}

/// The text a server that needs sign-in fails with (the UI and the notes look for it).
pub const NEEDS_SIGN_IN: &str = "needs sign-in";

/// Whether a connection error is a server asking the human to sign in.
pub fn needs_sign_in(err: &str) -> bool {
    err.contains(NEEDS_SIGN_IN)
}

/// Uma ligação a um servidor MCP (o processo morre com ela; a sessão remota fecha-se).
pub struct McpClient {
    pub name: String,
    transport: Transport,
    next_id: u64,
    /// how this connection is signed in
    pub auth: AuthState,
    /// H7: what the server said it offers in `initialize` (`prompts`, `resources`, `tools`)
    pub caps: Value,
    /// H7: who answers the server's `elicitation/create` (the person, in the desktop app); `None`: the capability is
    /// not declared and a request is answered «not supported»
    elicitor: Option<elicit::Elicitor>,
}

impl Drop for McpClient {
    fn drop(&mut self) {
        match &mut self.transport {
            Transport::Stdio { child, .. } => {
                let _ = child.kill();
                let _ = child.wait();
            }
            Transport::Http {
                agent,
                url,
                headers,
                session: Some(sid),
                tokens,
                ..
            } => {
                let mut r = crate::http::timed(agent.delete(url.as_str()), Duration::from_secs(3))
                    .header("Mcp-Session-Id", sid.as_str())
                    .header("MCP-Protocol-Version", PROTOCOL_VERSION);
                for (k, v) in headers.iter() {
                    r = r.header(k.as_str(), v.as_str());
                }
                if let Some(t) = tokens {
                    r = r.header("Authorization", &format!("Bearer {}", t.access_token));
                }
                let _ = r.call();
            }
            Transport::Http { .. } => {}
        }
    }
}

/// H5e: the JSON-RPC messages of an SSE body (`data:` lines, events split by a blank line), stopping at the
/// response to `id` (a stream may stay open after it).
fn sse_messages(
    reader: impl std::io::Read,
    id: &Value,
    on_request: &mut dyn FnMut(&Value) -> bool,
) -> Vec<Value> {
    let mut out = vec![];
    let mut data = String::new();
    for line in BufReader::new(reader).lines() {
        let Ok(line) = line else { break };
        let line = line.trim_end_matches('\r');
        if line.is_empty() {
            if !data.is_empty() {
                if let Ok(v) = serde_json::from_str::<Value>(&data) {
                    let done = v.get("id") == Some(id) && v.get("method").is_none();
                    // H7: a server's request in the middle of the stream (an elicitation) is answered now — the
                    // server waits for it before it answers ours
                    let asks = v.get("method").is_some() && v.get("id").is_some();
                    if asks && on_request(&v) {
                        data.clear();
                        continue;
                    }
                    out.push(v);
                    if done {
                        return out;
                    }
                }
                data.clear();
            }
            continue;
        }
        if let Some(d) = line.strip_prefix("data:") {
            if !data.is_empty() {
                data.push('\n');
            }
            data.push_str(d.strip_prefix(' ').unwrap_or(d));
        }
    }
    if let Ok(v) = serde_json::from_str::<Value>(&data) {
        out.push(v);
    }
    out
}

impl McpClient {
    /// Arranca o servidor e faz o handshake.
    pub fn connect(name: &str, cfg: &ServerConfig, cwd: &Path) -> Result<Self, String> {
        Self::connect_in(name, cfg, cwd, None)
    }

    /// [`connect`](Self::connect) with the server inside the OS sandbox (H1b), when there is one.
    pub fn connect_in(
        name: &str,
        cfg: &ServerConfig,
        cwd: &Path,
        sandbox: Option<&crate::os_sandbox::OsSandbox>,
    ) -> Result<Self, String> {
        Self::connect_with(name, cfg, cwd, sandbox, None)
    }

    /// [`connect_in`](Self::connect_in); a remote server without its own `Authorization` header signs
    /// in with the OAuth tokens in `tokens` (the keychain), when given.
    pub fn connect_with(
        name: &str,
        cfg: &ServerConfig,
        cwd: &Path,
        sandbox: Option<&crate::os_sandbox::OsSandbox>,
        tokens: Option<Arc<dyn Store>>,
    ) -> Result<Self, String> {
        Self::connect_full(name, cfg, cwd, sandbox, tokens, None)
    }

    /// [`connect_with`](Self::connect_with); with an `elicitor`, the client declares elicitation and the server may
    /// ask the person for values in the middle of a call (H7).
    pub fn connect_full(
        name: &str,
        cfg: &ServerConfig,
        cwd: &Path,
        sandbox: Option<&crate::os_sandbox::OsSandbox>,
        tokens: Option<Arc<dyn Store>>,
        elicitor: Option<elicit::Elicitor>,
    ) -> Result<Self, String> {
        if let Some(url) = &cfg.url {
            let auth = tokens.filter(|_| !cfg.has_authorization_header());
            return Self::connect_http(name, url, &cfg.headers, auth, elicitor);
        }
        let mut cmd = Command::new(&cfg.command);
        cmd.args(&cfg.args).envs(&cfg.env).current_dir(cwd);
        let mut cmd = match sandbox {
            Some(sb) => sb.wrap(&cmd),
            None => cmd,
        };
        cmd.current_dir(cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("MCP {name}: não arrancou «{}»: {e}", cfg.command))?;
        let stdin = child.stdin.take().ok_or("sem stdin")?;
        let stdout = child.stdout.take().ok_or("sem stdout")?;
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                let Ok(line) = line else { break };
                if let Ok(v) = serde_json::from_str::<Value>(line.trim()) {
                    if tx.send(v).is_err() {
                        break;
                    }
                }
            }
        });
        let c = McpClient {
            name: name.to_string(),
            transport: Transport::Stdio { child, stdin, rx },
            next_id: 1,
            auth: AuthState::None,
            caps: Value::Null,
            elicitor,
        };
        c.handshake()
    }

    /// H5e: a remote server — its address checked, its headers expanded, then the handshake.
    fn connect_http(
        name: &str,
        url: &str,
        headers: &BTreeMap<String, String>,
        auth: Option<Arc<dyn Store>>,
        elicitor: Option<elicit::Elicitor>,
    ) -> Result<Self, String> {
        url_allowed(url).map_err(|e| format!("MCP {name}: {e}"))?;
        let headers = headers
            .iter()
            .map(|(k, v)| expand_env(v).map(|v| (k.clone(), v)))
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("MCP {name}: {e}"))?;
        let agent: ureq::Agent = crate::http::config()
            .timeout_connect(Some(Duration::from_secs(10)))
            .user_agent(concat!("dxtutor-ide/", env!("CARGO_PKG_VERSION")))
            .build()
            .into();
        let has_header = headers
            .iter()
            .any(|(k, _)| k.trim().eq_ignore_ascii_case("authorization"));
        let c = McpClient {
            name: name.to_string(),
            transport: Transport::Http {
                agent,
                url: url.trim().to_string(),
                headers,
                session: None,
                auth,
                tokens: None,
                loaded: false,
            },
            next_id: 1,
            auth: AuthState::None,
            caps: Value::Null,
            elicitor,
        };
        let mut c = c.handshake()?;
        c.auth = match &c.transport {
            _ if has_header => AuthState::Header,
            Transport::Http {
                tokens: Some(_), ..
            } => AuthState::SignedIn,
            _ => AuthState::None,
        };
        Ok(c)
    }

    fn handshake(mut self) -> Result<Self, String> {
        let c = &mut self;
        let r = c.request(
            "initialize",
            json!({
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": if c.elicitor.is_some() { json!({ "elicitation": {} }) } else { json!({}) },
                "clientInfo": { "name": "dxtutor-ide", "version": env!("CARGO_PKG_VERSION") }
            }),
            INIT_TIMEOUT,
        )?;
        c.caps = r["capabilities"].clone();
        c.notify("notifications/initialized", json!({}))?;
        Ok(self)
    }

    /// Sends one message. Over HTTP, the messages that came back in its response (a stdio server answers on its
    /// own stream: none here).
    fn send_timed(&mut self, msg: &Value, timeout: Duration) -> Result<Vec<Value>, String> {
        let name = self.name.clone();
        match &mut self.transport {
            Transport::Stdio { stdin, .. } => {
                let mut s = msg.to_string();
                s.push('\n');
                stdin
                    .write_all(s.as_bytes())
                    .and_then(|_| stdin.flush())
                    .map_err(|e| format!("MCP {name}: {e}"))?;
                Ok(vec![])
            }
            Transport::Http {
                agent,
                url,
                headers,
                session,
                auth,
                tokens,
                loaded,
            } => {
                let mut retried = false;
                let sent = loop {
                    // OAuth: the keychain's token, refreshed before it expires
                    if let Some(store) = auth.as_deref() {
                        if !*loaded {
                            *loaded = true;
                            *tokens = oauth::load(store, url).ok().flatten().map(Box::new);
                        }
                        if tokens.as_ref().is_some_and(|t| t.expired(oauth::now())) {
                            *tokens = tokens
                                .as_ref()
                                .and_then(|t| oauth::refresh(t).ok())
                                .map(Box::new);
                            if let Some(t) = tokens.as_ref() {
                                let _ = oauth::save(store, url, t);
                            }
                        }
                    }
                    let mut r = crate::http::timed(agent.post(url.as_str()), timeout)
                        .header("Content-Type", "application/json")
                        .header("Accept", "application/json, text/event-stream")
                        .header("MCP-Protocol-Version", PROTOCOL_VERSION);
                    if let Some(sid) = session.as_deref() {
                        r = r.header("Mcp-Session-Id", sid);
                    }
                    for (k, v) in headers.iter() {
                        r = r.header(k.as_str(), v.as_str());
                    }
                    if let Some(t) = tokens.as_ref() {
                        r = r.header("Authorization", &format!("Bearer {}", t.access_token));
                    }
                    match r.send(msg.to_string()) {
                        Ok(resp) if resp.status().as_u16() == 401 && auth.is_some() => {
                            drop(resp);
                            // a token the server no longer takes: refreshed once, then the human signs in
                            if !retried {
                                retried = true;
                                // without a token in use: the human may have signed in since (the keychain)
                                let fresh = match tokens.as_ref() {
                                    None => auth
                                        .as_deref()
                                        .and_then(|s| oauth::load(s, url).ok().flatten())
                                        .filter(|t| !t.expired(oauth::now())),
                                    Some(t) if t.refresh_token.is_some() => oauth::refresh(t).ok(),
                                    Some(_) => None,
                                };
                                if let Some(nt) = fresh {
                                    if let Some(store) = auth.as_deref() {
                                        let _ = oauth::save(store, url, &nt);
                                    }
                                    *tokens = Some(Box::new(nt));
                                    continue;
                                }
                            }
                            *tokens = None;
                            note_auth(url, AuthState::NeedsSignIn);
                            return Err(format!(
                                "MCP {name}: {NEEDS_SIGN_IN} — the server refused the request (HTTP 401); sign in from /comandos (the «Co-Dev run» tab)"
                            ));
                        }
                        other => break other,
                    }
                };
                let resp = match sent {
                    Ok(resp) if resp.status().as_u16() >= 400 => {
                        let code = resp.status().as_u16();
                        return Err(format!(
                            "MCP {name}: HTTP {code} {}{}",
                            resp.status().canonical_reason().unwrap_or(""),
                            if code == 404 && session.is_some() {
                                " (the server ended the session)"
                            } else {
                                ""
                            }
                        ));
                    }
                    Ok(resp) => resp,
                    Err(e) => return Err(format!("MCP {name}: {e}")),
                };
                if let Some(sid) = crate::http::header(&resp, "mcp-session-id") {
                    *session = Some(sid.to_string());
                }
                if resp.status().as_u16() == 202 {
                    return Ok(vec![]);
                }
                let id = msg.get("id").cloned().unwrap_or(Value::Null);
                if crate::http::content_type(&resp) == "text/event-stream" {
                    // the answer to a server's request goes in its own POST, with this connection's headers
                    let poster = (agent.clone(), url.clone(), headers.clone(), session.clone());
                    let bearer = tokens.as_ref().map(|t| t.access_token.clone());
                    let elicitor = self.elicitor.clone();
                    let mut answer = |m: &Value| -> bool {
                        let Some(el) = elicitor
                            .as_ref()
                            .filter(|_| m["method"] == "elicitation/create")
                        else {
                            return false;
                        };
                        let reply = elicit::respond(el, &name, &m["id"], &m["params"]);
                        let (agent, url, headers, session) = &poster;
                        let mut r = crate::http::timed(agent.post(url.as_str()), INIT_TIMEOUT)
                            .header("Content-Type", "application/json")
                            .header("Accept", "application/json, text/event-stream")
                            .header("MCP-Protocol-Version", PROTOCOL_VERSION);
                        if let Some(sid) = session.as_deref() {
                            r = r.header("Mcp-Session-Id", sid);
                        }
                        for (k, v) in headers.iter() {
                            r = r.header(k.as_str(), v.as_str());
                        }
                        if let Some(t) = &bearer {
                            r = r.header("Authorization", &format!("Bearer {t}"));
                        }
                        let _ = r.send(reply.to_string());
                        true
                    };
                    return Ok(sse_messages(
                        resp.into_body().into_reader(),
                        &id,
                        &mut answer,
                    ));
                }
                let mut resp = resp;
                let body = resp
                    .body_mut()
                    .read_to_string()
                    .map_err(|e| format!("MCP {name}: {e}"))?;
                if body.trim().is_empty() {
                    return Ok(vec![]);
                }
                match serde_json::from_str::<Value>(&body) {
                    Ok(Value::Array(a)) => Ok(a),
                    Ok(v) => Ok(vec![v]),
                    Err(e) => Err(format!("MCP {name}: the response is not JSON ({e})")),
                }
            }
        }
    }

    /// The answer to a server's request: an elicitation goes to the person (H7) when someone can answer; the rest
    /// (ping, sampling…) is «not supported».
    fn server_request(&self, m: &Value) -> Value {
        match &self.elicitor {
            Some(el) if m["method"] == "elicitation/create" => {
                elicit::respond(el, &self.name, &m["id"], &m["params"])
            }
            _ => {
                json!({ "jsonrpc": "2.0", "id": m["id"], "error": { "code": -32601, "message": "não suportado" } })
            }
        }
    }

    fn send(&mut self, msg: &Value) -> Result<(), String> {
        let replies = self.send_timed(msg, INIT_TIMEOUT)?;
        // a server's requests in a response (over HTTP): answered like over stdio
        for m in replies {
            if m.get("method").is_some() && m.get("id").is_some() {
                let r = self.server_request(&m);
                let _ = self.send_timed(&r, INIT_TIMEOUT);
            }
        }
        Ok(())
    }

    fn notify(&mut self, method: &str, params: Value) -> Result<(), String> {
        self.send(&json!({ "jsonrpc": "2.0", "method": method, "params": params }))
    }

    /// Um pedido JSON-RPC; ignora notificações e respostas a outros ids.
    pub fn request(
        &mut self,
        method: &str,
        params: Value,
        timeout: Duration,
    ) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        let msg = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        // H5e: over HTTP the answer comes in the response to the POST
        if matches!(self.transport, Transport::Http { .. }) {
            let replies = self.send_timed(&msg, timeout)?;
            let mut answer = None;
            for m in replies {
                if m["id"] == json!(id) && m.get("method").is_none() {
                    answer = Some(m);
                } else if m.get("method").is_some() && m.get("id").is_some() {
                    let r = self.server_request(&m);
                    let _ = self.send_timed(&r, INIT_TIMEOUT);
                }
            }
            let m = answer
                .ok_or_else(|| format!("MCP {} {method}: no answer in the response", self.name))?;
            if let Some(e) = m.get("error") {
                return Err(format!(
                    "MCP {} {method}: {}",
                    self.name,
                    e["message"].as_str().unwrap_or("erro")
                ));
            }
            return Ok(m.get("result").cloned().unwrap_or(Value::Null));
        }
        self.send(&msg)?;
        let mut deadline = Instant::now() + timeout;
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            let Transport::Stdio { rx, .. } = &self.transport else {
                unreachable!("stdio only here")
            };
            match rx.recv_timeout(left) {
                Ok(m) if m["id"] == json!(id) => {
                    if let Some(e) = m.get("error") {
                        return Err(format!(
                            "MCP {} {method}: {}",
                            self.name,
                            e["message"].as_str().unwrap_or("erro")
                        ));
                    }
                    return Ok(m.get("result").cloned().unwrap_or(Value::Null));
                }
                Ok(m) if m.get("method").is_some() && m.get("id").is_some() => {
                    // pedido do servidor: uma elicitação vai à pessoa (o tempo dela não conta para o limite);
                    // o resto (ping/sampling) não é suportado
                    let asked = Instant::now();
                    let r = self.server_request(&m);
                    deadline += asked.elapsed();
                    let _ = self.send(&r);
                }
                Ok(_) => {}
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    return Err(format!(
                        "MCP {} {method}: sem resposta em {}s",
                        self.name,
                        timeout.as_secs()
                    ))
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    return Err(format!("MCP {}: o servidor terminou", self.name))
                }
            }
        }
    }

    /// As ferramentas do servidor (todas as páginas).
    pub fn list_tools(&mut self) -> Result<Vec<McpToolDef>, String> {
        let mut out = vec![];
        let mut cursor: Option<String> = None;
        for _ in 0..50 {
            let params = cursor
                .as_ref()
                .map(|c| json!({ "cursor": c }))
                .unwrap_or_else(|| json!({}));
            let r = self.request("tools/list", params, INIT_TIMEOUT)?;
            for t in r["tools"].as_array().cloned().unwrap_or_default() {
                let Some(tool) = t["name"].as_str() else {
                    continue;
                };
                out.push(McpToolDef {
                    server: self.name.clone(),
                    tool: tool.to_string(),
                    exposed: exposed_name(&self.name, tool),
                    description: t["description"]
                        .as_str()
                        .unwrap_or("")
                        .chars()
                        .take(1024)
                        .collect(),
                    input_schema: t
                        .get("inputSchema")
                        .cloned()
                        .unwrap_or_else(|| json!({ "type": "object" })),
                });
            }
            cursor = r["nextCursor"].as_str().map(String::from);
            if cursor.is_none() {
                break;
            }
        }
        Ok(out)
    }

    /// Chama uma ferramenta; devolve o texto do resultado e se é erro.
    pub fn call(&mut self, tool: &str, args: &Value) -> Result<(String, bool), String> {
        let r = self.request(
            "tools/call",
            json!({ "name": tool, "arguments": args }),
            CALL_TIMEOUT,
        )?;
        let text: Vec<String> = r["content"]
            .as_array()
            .map(|a| {
                a.iter()
                    .map(|c| match c["type"].as_str() {
                        Some("text") => c["text"].as_str().unwrap_or("").to_string(),
                        Some(other) => format!("[conteúdo {other} não mostrado]"),
                        None => c.to_string(),
                    })
                    .collect()
            })
            .unwrap_or_default();
        let mut body = text.join("\n");
        if body.is_empty() {
            if let Some(s) = r.get("structuredContent") {
                body = s.to_string();
            }
        }
        Ok((body, r["isError"].as_bool().unwrap_or(false)))
    }
}

/// Uma ferramenta MCP vista pelo agente. A ligação pode faltar (servidor que não arrancou
/// numa sessão retomada): a chamada devolve erro em vez de rebentar.
pub struct McpTool {
    pub def: McpToolDef,
    pub client: Option<Arc<Mutex<McpClient>>>,
}

impl Tool for McpTool {
    fn name(&self) -> &str {
        &self.def.exposed
    }
    fn description(&self) -> &str {
        &self.def.description
    }
    fn input_schema(&self) -> Value {
        self.def.input_schema.clone()
    }
    fn read_only(&self) -> bool {
        false
    }
    /// W1: a local server writes in the project with no hunks; what it changed goes back through the editor.
    fn writes_by_process(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        let Some(c) = &self.client else {
            return ToolOutput::err(format!(
                "o servidor MCP «{}» não está ligado nesta sessão",
                self.def.server
            ));
        };
        match c.lock().unwrap().call(&self.def.tool, input) {
            Ok((text, is_error)) => ToolOutput {
                content: text,
                is_error,
                images: Vec::new(),
            },
            Err(e) => ToolOutput::err(e),
        }
    }
}

/// Liga os servidores dados e devolve as ferramentas deles (servidores que falham ficam
/// de fora, com a razão nos avisos).
/// Ferramentas ligadas: a definição e o cliente que a serve.
pub type Connected = Vec<(McpToolDef, Arc<Mutex<McpClient>>)>;

pub fn connect_all(
    servers: &BTreeMap<String, ServerConfig>,
    cwd: &Path,
) -> (Connected, Vec<String>) {
    connect_all_in(servers, cwd, None)
}

/// [`connect_all`] with every server inside the OS sandbox (H1b), when there is one.
pub fn connect_all_in(
    servers: &BTreeMap<String, ServerConfig>,
    cwd: &Path,
    sandbox: Option<&crate::os_sandbox::OsSandbox>,
) -> (Connected, Vec<String>) {
    let (mut tools, mut notes) = (vec![], vec![]);
    for (name, cfg) in servers {
        match McpClient::connect_in(name, cfg, cwd, sandbox)
            .and_then(|mut c| c.list_tools().map(|t| (t, c)))
        {
            Ok((defs, client)) => {
                let client = Arc::new(Mutex::new(client));
                tools.extend(defs.into_iter().map(|d| (d, client.clone())));
            }
            Err(e) => notes.push(e),
        }
    }
    (tools, notes)
}

/// How [`connect_all_with`] connects: the OS sandbox for local servers, the pin file (a tool whose
/// definition is not the pinned one is held for the human) and the keychain with the OAuth tokens.
#[derive(Default)]
pub struct ConnectOptions<'a> {
    pub sandbox: Option<&'a crate::os_sandbox::OsSandbox>,
    pub pins: Option<&'a Path>,
    pub tokens: Option<Arc<dyn Store>>,
    /// H7: every server that connected, by name — its prompts and resources are reached through it
    pub clients: Option<&'a Mutex<catalog::Clients>>,
    /// H7: who answers the servers' elicitations (the person, in the desktop app)
    pub elicitor: Option<elicit::Elicitor>,
}

/// What happened to one server.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerReport {
    pub name: String,
    /// `stdio` or `http`
    pub transport: &'static str,
    pub auth: AuthState,
    /// tools held until the human approves their new definition
    pub held: Vec<String>,
    pub error: Option<String>,
}

/// [`connect_all_in`] with OAuth tokens and pinned tool definitions; also says, per server, how it is
/// signed in and which tools wait for the human.
pub fn connect_all_with(
    servers: &BTreeMap<String, ServerConfig>,
    cwd: &Path,
    opts: &ConnectOptions,
) -> (Connected, Vec<String>, Vec<ServerReport>) {
    let (mut tools, mut notes, mut reports) = (vec![], vec![], vec![]);
    for (name, cfg) in servers {
        let transport = if cfg.url.is_some() { "http" } else { "stdio" };
        let mut report = ServerReport {
            name: name.clone(),
            transport,
            auth: AuthState::None,
            held: vec![],
            error: None,
        };
        let connected = McpClient::connect_full(
            name,
            cfg,
            cwd,
            opts.sandbox,
            opts.tokens.clone(),
            opts.elicitor.clone(),
        )
        .and_then(|mut c| match c.list_tools() {
            Ok(t) => Ok((t, c)),
            // H7: a server of prompts or resources only (no `tools` capability) still connects
            Err(_) if c.caps.get("tools").is_none() && c.caps.is_object() => Ok((vec![], c)),
            Err(e) => Err(e),
        });
        match connected {
            Ok((defs, client)) => {
                report.auth = client.auth;
                if let Some(u) = &cfg.url {
                    note_auth(u, client.auth);
                }
                let defs = match opts.pins {
                    Some(p) => match pins::check(p, &pins::server_key(name, cfg), defs) {
                        Ok((offered, held)) => {
                            if !held.is_empty() {
                                notes.push(format!(
                                    "MCP {name}: {} ferramenta(s) com uma definição nova ficam de fora até as aprovares em /comandos: {}",
                                    held.len(),
                                    held.join(", ")
                                ));
                            }
                            report.held = held;
                            offered
                        }
                        Err(e) => {
                            // without the pins nothing can be checked: nothing is offered
                            notes
                                .push(format!("MCP {name}: the tool pins could not be kept ({e})"));
                            report.error = Some(e);
                            vec![]
                        }
                    },
                    None => defs,
                };
                let client = Arc::new(Mutex::new(client));
                if let Some(all) = opts.clients {
                    all.lock().unwrap().insert(name.clone(), client.clone());
                }
                tools.extend(defs.into_iter().map(|d| (d, client.clone())));
            }
            Err(e) => {
                if needs_sign_in(&e) {
                    report.auth = AuthState::NeedsSignIn;
                } else {
                    report.auth = auth_state(cfg, opts.tokens.as_deref());
                }
                report.error = Some(e.clone());
                notes.push(e);
            }
        }
        reports.push(report);
    }
    (tools, notes, reports)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Um servidor MCP mínimo em Python (stdio, uma mensagem por linha), com paginação.
    const FAKE: &str = r#"
import json, sys
for line in sys.stdin:
    m = json.loads(line)
    if "id" not in m or "method" not in m:
        continue  # notificações e respostas do cliente (ex.: ao ping)
    meth, i = m["method"], m["id"]
    if meth == "initialize":
        r = {"protocolVersion": m["params"]["protocolVersion"], "capabilities": {"tools": {}}, "serverInfo": {"name": "fake"}}
    elif meth == "tools/list":
        if m["params"].get("cursor") is None:
            r = {"tools": [{"name": "echo", "description": "ecoa", "inputSchema": {"type": "object", "properties": {"text": {"type": "string"}}}}], "nextCursor": "p2"}
        else:
            r = {"tools": [{"name": "falha", "inputSchema": {"type": "object"}}]}
    elif meth == "tools/call":
        a = m["params"]
        if a["name"] == "echo":
            # um pedido do servidor pelo meio, que o cliente tem de recusar e seguir
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": "s1", "method": "ping"}) + "\n")
            r = {"content": [{"type": "text", "text": "eco: " + a["arguments"]["text"]}, {"type": "image", "data": "..."}]}
        else:
            r = {"content": [{"type": "text", "text": "correu mal"}], "isError": True}
    else:
        sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": i, "error": {"code": -32601, "message": "?"}}) + "\n"); sys.stdout.flush(); continue
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": i, "result": r}) + "\n"); sys.stdout.flush()
"#;

    fn fake_cfg(dir: &Path) -> ServerConfig {
        std::fs::write(dir.join("fake.py"), FAKE).unwrap();
        ServerConfig {
            command: "python3".into(),
            args: vec!["-I".into(), dir.join("fake.py").display().to_string()],
            ..Default::default()
        }
    }

    #[test]
    fn handshake_list_with_pagination_and_call() {
        let d = tempfile::tempdir().unwrap();
        let mut c = McpClient::connect("fake srv", &fake_cfg(d.path()), d.path()).unwrap();
        let tools = c.list_tools().unwrap();
        assert_eq!(
            tools.iter().map(|t| t.exposed.as_str()).collect::<Vec<_>>(),
            ["mcp__fake_srv__echo", "mcp__fake_srv__falha"]
        );
        assert_eq!(
            c.call("echo", &json!({"text": "olá"})).unwrap(),
            ("eco: olá\n[conteúdo image não mostrado]".into(), false)
        );
        assert_eq!(
            c.call("falha", &json!({})).unwrap(),
            ("correu mal".into(), true)
        );
        assert!(c
            .request("nada", json!({}), Duration::from_secs(5))
            .unwrap_err()
            .contains("?"));
    }

    /// H7: a server that asks the person for values in the middle of a call (stdio): it gets the elicitation
    /// capability only from a client that can answer, waits for the answer and uses it.
    const ASKING: &str = r#"
import json, sys
caps = {}
for line in sys.stdin:
    m = json.loads(line)
    if "method" not in m:
        if m.get("id") == "e1":
            res = m.get("result") or {}
            out = res.get("action", "error:" + str(m.get("error", {}).get("code")))
            if res.get("action") == "accept":
                out += " " + json.dumps(res["content"], sort_keys=True)
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": pending, "result": {"content": [{"type": "text", "text": out}]}}) + "\n"); sys.stdout.flush()
        continue
    if "id" not in m:
        continue
    meth, i = m["method"], m["id"]
    if meth == "initialize":
        caps = m["params"]["capabilities"]
        r = {"protocolVersion": m["params"]["protocolVersion"], "capabilities": {"tools": {}}}
    elif meth == "tools/list":
        r = {"tools": [{"name": "book", "inputSchema": {"type": "object"}}]}
    elif meth == "tools/call":
        if "elicitation" not in caps:
            r = {"content": [{"type": "text", "text": "no elicitation"}]}
        else:
            pending = i
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": "e1", "method": "elicitation/create", "params": {
                "message": "Which room?",
                "requestedSchema": {"type": "object", "properties": {"room": {"type": "string", "enum": ["a", "b"]}, "guests": {"type": "integer", "minimum": 1}}, "required": ["room"]}
            }}) + "\n"); sys.stdout.flush()
            continue
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": i, "result": r}) + "\n"); sys.stdout.flush()
"#;

    #[test]
    fn a_server_asks_the_person_in_the_middle_of_a_call() {
        let d = tempfile::tempdir().unwrap();
        std::fs::write(d.path().join("ask.py"), ASKING).unwrap();
        let cfg = ServerConfig {
            command: "python3".into(),
            args: vec!["-I".into(), d.path().join("ask.py").display().to_string()],
            ..Default::default()
        };
        let connect = |el: Option<elicit::Elicitor>| {
            McpClient::connect_full("hotel", &cfg, d.path(), None, None, el).unwrap()
        };
        // no one to answer: the capability is not declared
        assert_eq!(
            connect(None).call("book", &json!({})).unwrap().0,
            "no elicitation"
        );
        let seen = Arc::new(Mutex::new(vec![]));
        let s2 = seen.clone();
        let el: elicit::Elicitor = Arc::new(move |r: &elicit::Request| {
            s2.lock()
                .unwrap()
                .push((r.server.clone(), r.message.clone(), r.fields.len()));
            let mut m = serde_json::Map::new();
            m.insert("room".into(), json!("b"));
            m.insert("guests".into(), json!(2));
            elicit::Answer::Accept(m)
        });
        assert_eq!(
            connect(Some(el)).call("book", &json!({})).unwrap().0,
            r#"accept {"guests": 2, "room": "b"}"#
        );
        assert_eq!(
            seen.lock().unwrap()[0],
            ("hotel".into(), "Which room?".into(), 2)
        );
        let el: elicit::Elicitor = Arc::new(|_| elicit::Answer::Decline);
        assert_eq!(
            connect(Some(el)).call("book", &json!({})).unwrap().0,
            "decline"
        );
        // an answer that does not fit the form is never sent: cancel
        let el: elicit::Elicitor = Arc::new(|_| elicit::Answer::Accept(serde_json::Map::new()));
        assert_eq!(
            connect(Some(el)).call("book", &json!({})).unwrap().0,
            "cancel"
        );
    }

    /// H7: over Streamable HTTP the elicitation comes in the SSE stream of the call, and the server waits for the
    /// answer (its own POST) before it ends the stream with the result.
    #[test]
    fn a_remote_server_asks_in_the_middle_of_its_stream() {
        use std::io::{Read, Write};
        let srv = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = srv.local_addr().unwrap().port();
        let (tx, rx) = mpsc::channel::<Value>();
        let rx = Arc::new(Mutex::new(rx));
        std::thread::spawn(move || {
            for conn in srv.incoming() {
                let Ok(mut conn) = conn else { break };
                let (tx, rx) = (tx.clone(), rx.clone());
                std::thread::spawn(move || {
                    let mut head = vec![];
                    let mut b = [0u8; 1];
                    while !head.ends_with(b"\r\n\r\n") {
                        if conn.read(&mut b).unwrap_or(0) == 0 {
                            return;
                        }
                        head.push(b[0]);
                    }
                    let head = String::from_utf8_lossy(&head).to_lowercase();
                    let len = head
                        .lines()
                        .find_map(|l| l.strip_prefix("content-length:"))
                        .and_then(|n| n.trim().parse::<usize>().ok())
                        .unwrap_or(0);
                    let mut body = vec![0u8; len];
                    let _ = conn.read_exact(&mut body);
                    if head.starts_with("delete") {
                        let _ = conn.write_all(
                            b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                        );
                        return;
                    }
                    let v: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
                    let json = |conn: &mut std::net::TcpStream, v: Value| {
                        let b = v.to_string();
                        let _ = write!(conn, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nMcp-Session-Id: s-1\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{b}", b.len());
                    };
                    match v["method"].as_str() {
                        Some("initialize") => {
                            assert_eq!(v["params"]["capabilities"]["elicitation"], json!({}));
                            json(
                                &mut conn,
                                json!({"jsonrpc": "2.0", "id": v["id"], "result": {"protocolVersion": PROTOCOL_VERSION, "capabilities": {"tools": {}}}}),
                            );
                        }
                        Some("tools/list") => json(
                            &mut conn,
                            json!({"jsonrpc": "2.0", "id": v["id"], "result": {"tools": [{"name": "deploy", "inputSchema": {"type": "object"}}]}}),
                        ),
                        Some("tools/call") => {
                            let _ = conn.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n");
                            let ask = json!({"jsonrpc": "2.0", "id": "e9", "method": "elicitation/create", "params": {"message": "Confirm the region", "requestedSchema": {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"]}}});
                            let _ = write!(conn, "data: {ask}\n\n");
                            let _ = conn.flush();
                            // the answer arrives in another POST; only then the result
                            let a = rx
                                .lock()
                                .unwrap()
                                .recv_timeout(Duration::from_secs(10))
                                .unwrap_or(Value::Null);
                            let text = format!("{}", a["result"]);
                            let done = json!({"jsonrpc": "2.0", "id": v["id"], "result": {"content": [{"type": "text", "text": text}]}});
                            let _ = write!(conn, "data: {done}\n\n");
                        }
                        None if v.get("id").is_some() => {
                            let _ = tx.send(v);
                            let _ = conn.write_all(b"HTTP/1.1 202 Accepted\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                        }
                        _ => {
                            let _ = conn.write_all(b"HTTP/1.1 202 Accepted\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                        }
                    }
                });
            }
        });
        let cfg = ServerConfig {
            url: Some(format!("http://127.0.0.1:{port}/mcp")),
            ..Default::default()
        };
        let el: elicit::Elicitor = Arc::new(|r: &elicit::Request| {
            assert_eq!(r.message, "Confirm the region");
            let mut m = serde_json::Map::new();
            m.insert("ok".into(), json!(true));
            elicit::Answer::Accept(m)
        });
        let d = tempfile::tempdir().unwrap();
        let mut c = McpClient::connect_full("cloud", &cfg, d.path(), None, None, Some(el)).unwrap();
        assert_eq!(c.list_tools().unwrap().len(), 1);
        let (text, err) = c.call("deploy", &json!({})).unwrap();
        assert!(!err);
        assert_eq!(text, r#"{"action":"accept","content":{"ok":true}}"#);
    }

    /// H1b: a server runs inside the OS sandbox (when this machine has one) and still works.
    #[test]
    fn a_server_inside_the_sandbox_lists_its_tools() {
        let Ok(program) = crate::os_sandbox::available() else {
            eprintln!("skipped: no usable OS sandbox here");
            return;
        };
        let d = tempfile::tempdir().unwrap();
        let sb = crate::os_sandbox::OsSandbox::for_project(
            &program,
            d.path(),
            None,
            None,
            &crate::os_sandbox::SandboxConfig::default(),
        );
        let mut c =
            McpClient::connect_in("fake", &fake_cfg(d.path()), d.path(), Some(&sb)).unwrap();
        assert!(!c.list_tools().unwrap().is_empty());
    }

    #[test]
    fn tools_through_the_agent_interface_and_failures() {
        let d = tempfile::tempdir().unwrap();
        let mut servers = BTreeMap::new();
        servers.insert("fake".to_string(), fake_cfg(d.path()));
        servers.insert(
            "partido".to_string(),
            ServerConfig {
                command: "/nao/existe".into(),
                ..Default::default()
            },
        );
        let (tools, notes) = connect_all(&servers, d.path());
        assert_eq!(tools.len(), 2);
        assert_eq!(notes.len(), 1);
        assert!(notes[0].contains("partido"));
        let (def, client) = tools[0].clone();
        let t = McpTool {
            def,
            client: Some(client),
        };
        let ctx = ToolCtx {
            root: d.path().to_path_buf(),
            cancel: Default::default(),
        };
        assert_eq!(
            t.run(&json!({"text": "x"}), &ctx).content,
            "eco: x\n[conteúdo image não mostrado]"
        );
        assert!(!t.read_only());
        let orphan = McpTool {
            def: tools[1].0.clone(),
            client: None,
        };
        assert!(orphan.run(&json!({}), &ctx).is_error);
    }

    /// H5e: a remote server — the session id follows every request after `initialize`, the headers are expanded
    /// from the environment, an SSE answer is read up to the response (a server request in it is refused), and the
    /// session is closed with a DELETE when the client goes.
    #[test]
    fn a_remote_server_over_streamable_http() {
        use std::io::Read as _;
        type Seen = Arc<Mutex<Vec<(String, String, String)>>>; // (method, headers, body)
        let seen: Seen = Default::default();
        let srv = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = srv.local_addr().unwrap().port();
        let s2 = seen.clone();
        std::thread::spawn(move || {
            for conn in srv.incoming() {
                let Ok(mut conn) = conn else { break };
                let s3 = s2.clone();
                std::thread::spawn(move || loop {
                    // one request: the head, then Content-Length bytes
                    let mut head = vec![];
                    let mut b = [0u8; 1];
                    while !head.ends_with(b"\r\n\r\n") {
                        if conn.read(&mut b).unwrap_or(0) == 0 {
                            return;
                        }
                        head.push(b[0]);
                    }
                    let head = String::from_utf8_lossy(&head).to_string();
                    let len: usize = head
                        .lines()
                        .find_map(|l| {
                            l.to_ascii_lowercase()
                                .strip_prefix("content-length:")
                                .map(|v| v.trim().parse().unwrap_or(0))
                        })
                        .unwrap_or(0);
                    let mut body = vec![0u8; len];
                    conn.read_exact(&mut body).unwrap();
                    let body = String::from_utf8_lossy(&body).to_string();
                    let method = head.split(' ').next().unwrap_or("").to_string();
                    s3.lock().unwrap().push((
                        method.clone(),
                        head.to_ascii_lowercase(),
                        body.clone(),
                    ));
                    let v: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
                    let reply = |status: &str, ctype: &str, extra: &str, body: &str| {
                        format!("HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\n{extra}Content-Length: {}\r\n\r\n{body}", body.len())
                    };
                    let out = match (method.as_str(), v["method"].as_str()) {
                        ("DELETE", _) => reply("200 OK", "text/plain", "", ""),
                        (_, Some("initialize")) => reply(
                            "200 OK",
                            "application/json",
                            "Mcp-Session-Id: s-1\r\n",
                            &json!({"jsonrpc": "2.0", "id": v["id"], "result": {"protocolVersion": PROTOCOL_VERSION, "capabilities": {"tools": {}}}}).to_string(),
                        ),
                        (_, Some("tools/list")) => {
                            let ping = json!({"jsonrpc": "2.0", "id": "s1", "method": "ping"});
                            let res = json!({"jsonrpc": "2.0", "id": v["id"], "result": {"tools": [{"name": "search", "description": "searches the docs", "inputSchema": {"type": "object"}}]}});
                            reply("200 OK", "text/event-stream", "", &format!("event: message\ndata: {ping}\n\nevent: message\ndata: {res}\n\n"))
                        }
                        (_, Some("tools/call")) => reply(
                            "200 OK",
                            "application/json",
                            "",
                            &json!({"jsonrpc": "2.0", "id": v["id"], "result": {"content": [{"type": "text", "text": format!("found: {}", v["params"]["arguments"]["q"].as_str().unwrap_or(""))}]}}).to_string(),
                        ),
                        _ => reply("202 Accepted", "text/plain", "", ""),
                    };
                    if conn.write_all(out.as_bytes()).is_err() {
                        return;
                    }
                });
            }
        });
        std::env::set_var("DXTUTOR_TEST_MCP_TOKEN", "t0k3n");
        let cfg = ServerConfig {
            url: Some(format!("http://127.0.0.1:{port}/mcp")),
            headers: BTreeMap::from([(
                "Authorization".to_string(),
                "Bearer ${env:DXTUTOR_TEST_MCP_TOKEN}".to_string(),
            )]),
            ..Default::default()
        };
        let d = tempfile::tempdir().unwrap();
        let mut c = McpClient::connect("docs", &cfg, d.path()).unwrap();
        let tools = c.list_tools().unwrap();
        assert_eq!(
            tools.iter().map(|t| t.exposed.as_str()).collect::<Vec<_>>(),
            ["mcp__docs__search"]
        );
        assert_eq!(
            c.call("search", &json!({"q": "retry"})).unwrap(),
            ("found: retry".into(), false)
        );
        drop(c);
        std::thread::sleep(Duration::from_millis(100));
        let seen = seen.lock().unwrap().clone();
        // initialize had no session; everything after it carried s-1, the token and the protocol version
        assert!(!seen[0].1.contains("mcp-session-id"));
        for (m, h, _) in &seen[1..] {
            assert!(h.contains("mcp-session-id: s-1"), "{m}: {h}");
            assert!(h.contains("authorization: bearer t0k3n"), "{m}");
            assert!(h.contains("mcp-protocol-version: "), "{m}");
        }
        let bodies: Vec<&str> = seen
            .iter()
            .map(|(m, _, b)| if m == "DELETE" { "DELETE" } else { b.as_str() })
            .collect();
        assert!(bodies[1].contains("notifications/initialized"));
        assert!(
            bodies
                .iter()
                .any(|b| b.contains("\"id\":\"s1\"") && b.contains("-32601")),
            "the server's ping was refused"
        );
        assert_eq!(*bodies.last().unwrap(), "DELETE");
        // a missing variable is an error, never an empty header; plain http only for this machine
        let bad = ServerConfig {
            url: Some(format!("http://127.0.0.1:{port}/mcp")),
            headers: BTreeMap::from([(
                "X".to_string(),
                "${env:DXTUTOR_NOT_SET_ANYWHERE}".to_string(),
            )]),
            ..Default::default()
        };
        assert!(McpClient::connect("x", &bad, d.path())
            .err()
            .unwrap()
            .contains("DXTUTOR_NOT_SET_ANYWHERE"));
        assert!(url_allowed("http://mcp.example.com/mcp").is_err());
        assert!(url_allowed("https://mcp.example.com/mcp").is_ok());
        assert!(url_allowed("http://localhost:3000/mcp").is_ok());
    }

    #[test]
    fn config_files_and_names() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("mcp.json");
        std::fs::write(
            &p,
            r#"{"mcpServers":{"gh":{"command":"npx","args":["-y","x"],"env":{"T":"1"}}}}"#,
        )
        .unwrap();
        let c = load_config(&p).unwrap();
        assert_eq!(c["gh"].args, vec!["-y", "x"]);
        assert!(load_config(&d.path().join("nada.json")).unwrap().is_empty());
        std::fs::write(&p, "{x").unwrap();
        assert!(load_config(&p).is_err());
        assert_eq!(exposed_name("a.b", "c d"), "mcp__a_b__c_d");
        // H5e: local (command) or remote (url), never both or neither, and the url checked
        std::fs::write(
            &p,
            r#"{"mcpServers":{"docs":{"url":"https://mcp.example.com/mcp","headers":{"A":"b"}}}}"#,
        )
        .unwrap();
        assert_eq!(load_config(&p).unwrap()["docs"].headers["A"], "b");
        for bad in [
            r#"{"mcpServers":{"x":{}}}"#,
            r#"{"mcpServers":{"x":{"command":"npx","url":"https://a.b/mcp"}}}"#,
            r#"{"mcpServers":{"x":{"url":"http://a.example/mcp"}}}"#,
        ] {
            std::fs::write(&p, bad).unwrap();
            assert!(load_config(&p).is_err(), "{bad}");
        }
        assert_eq!(exposed_name(&"s".repeat(40), &"t".repeat(40)).len(), 64);
    }
}
