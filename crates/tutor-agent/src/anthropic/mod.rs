//! Provedor Anthropic (Messages API por HTTP directo — Rust não tem SDK oficial).
//!
//! - [`body`] e [`headers`]: puros, testados sem rede;
//! - [`Anthropic::stream`]: POST em streaming, com retry **antes do primeiro byte**
//!   (429/529/5xx/ligação; respeita `retry-after` e `x-should-retry`), e o parser SSE
//!   de [`sse`].

pub mod sse;

use crate::text;
use std::io::BufRead;
use std::sync::Arc;
use std::time::Duration;

use serde_json::{json, Value};

use crate::provider::{
    CacheTtl, Provider, ProviderError, Request, Response, StreamEvent, ThinkingDisplay,
};
use crate::retry;
use crate::types::Role;

pub const ENDPOINT: &str = "https://api.anthropic.com/v1/messages";
/// Versão da API. A `2026-10-21` rejeita `temperature`/`top_p`/`top_k` — não os enviamos.
pub const API_VERSION: &str = "2026-10-21";
/// Beta dos fallbacks do servidor em caso de recusa (`fallbacks: "default"`).
pub const BETA_FALLBACKS: &str = "server-side-fallback-2026-07-01";
/// Beta da compactação no servidor por limiar de tokens.
pub const BETA_COMPACTION: &str = "compact-2026-01-12";
/// The smallest threshold the server takes for the compaction trigger.
pub const MIN_COMPACTION_AT: u64 = 50_000;
/// Modelo por omissão do Co-Dev.
/// H7: the web search server tool. The basic variant on purpose: the dynamic-filtering ones (`_20260209` and
/// later) run in a code-execution container whose id would have to be carried across a `pause_turn` and the
/// turns of the conversation; this one needs nothing but the request.
pub const WEB_SEARCH_TOOL: &str = "web_search_20250305";
/// The name the model calls it by (`server_tool_use.name`).
pub const WEB_SEARCH_NAME: &str = "web_search";
/// H7: the tool search server tool (natural-language queries), present whenever a tool is deferred. GA, no beta.
pub const TOOL_SEARCH_TOOL: &str = "tool_search_tool_bm25_20251119";
/// The name the model calls it by (`server_tool_use.name`).
pub const TOOL_SEARCH_NAME: &str = "tool_search_tool_bm25";

pub const DEFAULT_MODEL: &str = "claude-opus-5-5";

/// Uma mensagem da pessoa ou do assistente no formato da API: os blocos tal como estão.
fn wire_message(m: &crate::types::Message) -> Value {
    json!({ "role": m.role, "content": m.content })
}

fn system_text(m: &crate::types::Message) -> String {
    let text: Vec<&str> = m
        .content
        .iter()
        .filter_map(|b| b["text"].as_str())
        .collect();
    text.join("\n")
}

/// The messages in the API's format. The transcript only grows, so the operator's notes stay where they were written;
/// the API takes a `system` message only after one of the person's and last or before an answer. Here, not in the
/// transcript (so conversations already saved go on too):
/// - notes in a row go as one, separated by a blank line (the mode, plan mode and a hook's note of the same turn);
/// - notes where the API takes no `system` — after an answer (the repair, the tasks left, the silent turn) or before
///   another message of the person (a turn stopped before its first answer) — go as text of the person's, inside
///   `<system-note>` (what the providers without `system` in the middle get);
/// - an answer with no content at all is left out (the API refuses it).
///
/// What was sent before an answer is sent the same way ever after: only a note no answer followed may change its form.
fn wire_messages(ms: &[crate::types::Message]) -> Vec<(Role, Value)> {
    let mut out: Vec<(Role, Value)> = Vec::with_capacity(ms.len());
    let mut it = ms
        .iter()
        .filter(|m| !(m.role == Role::Assistant && m.content.is_empty()))
        .peekable();
    while let Some(m) = it.next() {
        if m.role != Role::System {
            out.push((m.role, wire_message(m)));
            continue;
        }
        let mut note = system_text(m);
        while let Some(n) = it.next_if(|n| n.role == Role::System) {
            note = format!("{note}\n\n{}", system_text(n));
        }
        let after_person = out.last().is_some_and(|(r, _)| *r == Role::User);
        let before_person = it.peek().is_some_and(|n| n.role == Role::User);
        // a first note has no conversation to go with: `body` refuses it
        if out.is_empty() || (after_person && !before_person) {
            out.push((Role::System, json!({ "role": "system", "content": note })));
        } else {
            let text = format!("<system-note>{note}</system-note>");
            out.push((
                Role::User,
                json!({ "role": "user", "content": [{ "type": "text", "text": text }] }),
            ));
        }
    }
    out
}

/// O corpo JSON do pedido. Recusa, antes de sair, pedidos que a API rejeitaria.
pub fn body(req: &Request) -> Result<Value, ProviderError> {
    let first = req
        .messages
        .first()
        .ok_or_else(|| ProviderError::InvalidRequest("conversa vazia".into()))?;
    if first.role != Role::User {
        return Err(ProviderError::InvalidRequest(text::first_not_user()));
    }
    let wire = wire_messages(&req.messages);
    // mensagens `system` a meio: depois de uma do utilizador, e últimas ou seguidas do assistente
    for (i, (role, _)) in wire.iter().enumerate() {
        if *role != Role::System {
            continue;
        }
        if i == 0 || wire[i - 1].0 != Role::User {
            return Err(ProviderError::InvalidRequest(text::system_after_user()));
        }
        if wire.get(i + 1).is_some_and(|n| n.0 != Role::Assistant) {
            return Err(ProviderError::InvalidRequest(
                text::system_before_assistant(),
            ));
        }
    }
    if !req.resume_paused && req.messages.last().map(|m| m.role) == Some(Role::Assistant) {
        return Err(ProviderError::InvalidRequest(text::prefill()));
    }
    if req.model.trim().is_empty() {
        return Err(ProviderError::InvalidRequest(text::no_model()));
    }

    let mut b = json!({
        "model": req.model,
        "max_tokens": req.max_tokens,
        "stream": true,
        "messages": wire.into_iter().map(|(_, m)| m).collect::<Vec<_>>(),
        "thinking": {
            "type": "adaptive",
            "display": match req.thinking { ThinkingDisplay::Summarized => "summarized", ThinkingDisplay::Omitted => "omitted" },
        },
        "output_config": { "effort": req.effort.as_str() },
        // cache automática no fim da conversa (os breakpoints do system prompt vão nos blocos)
        "cache_control": { "type": "ephemeral" },
    });

    if !req.system.is_empty() {
        b["system"] = Value::Array(
            req.system
                .iter()
                .map(|s| {
                    let mut blk = json!({ "type": "text", "text": s.text });
                    if s.cache {
                        blk["cache_control"] = match req.cache_ttl {
                            CacheTtl::FiveMinutes => json!({ "type": "ephemeral" }),
                            // GA, sem beta; vem antes da entrada de 5 min da cauda (a ordem exigida)
                            CacheTtl::OneHour => json!({ "type": "ephemeral", "ttl": "1h" }),
                        };
                    }
                    blk
                })
                .collect(),
        );
    }
    let mut tools: Vec<Value> = req
        .tools
        .iter()
        .map(|t| {
            let mut d = json!({ "name": t.name, "description": t.description, "input_schema": t.input_schema });
            if t.eager {
                d["eager_input_streaming"] = Value::Bool(true);
            }
            if req.deferred.contains(&t.name) {
                d["defer_loading"] = Value::Bool(true);
            }
            d
        })
        .collect();
    // after the client tools, always in the same place: the request prefix does not move. The tool search comes
    // only when something is deferred (a request with every tool deferred is refused), and is never deferred itself
    if tools.iter().any(|t| t["defer_loading"] == true) {
        tools.push(json!({ "type": TOOL_SEARCH_TOOL, "name": TOOL_SEARCH_NAME }));
    }
    if let Some(n) = req.web_search {
        tools.push(
            json!({ "type": WEB_SEARCH_TOOL, "name": WEB_SEARCH_NAME, "max_uses": n.max(1) }),
        );
    }
    if !tools.is_empty() {
        b["tools"] = Value::Array(tools);
    }
    if req.fallbacks {
        b["fallbacks"] = json!("default");
    }
    if req.compaction {
        // limiar por omissão do servidor (150k tokens de entrada); H7: uma sessão de contexto longo pede outro (o
        // servidor não aceita menos de 50k)
        let mut edit = json!({ "type": "compact_20260112" });
        if let Some(at) = req.compaction_at {
            edit["trigger"] = json!({ "type": "input_tokens", "value": at.max(MIN_COMPACTION_AT) });
        }
        b["context_management"] = json!({ "edits": [edit] });
    }
    Ok(b)
}

/// Configuração do transporte.
#[derive(Clone)]
pub struct Config {
    pub api_key: String,
    /// Necessário para chaves de organização com vários workspaces.
    pub workspace_id: Option<String>,
    pub endpoint: String,
    /// Tempo máximo sem receber bytes (o servidor manda `ping` regularmente).
    pub read_timeout: Duration,
    pub max_retries: u32,
}

impl Config {
    pub fn new(api_key: impl Into<String>) -> Self {
        Config {
            api_key: api_key.into(),
            workspace_id: None,
            endpoint: ENDPOINT.to_string(),
            read_timeout: Duration::from_secs(60),
            max_retries: 4,
        }
    }
}

/// Os cabeçalhos do pedido.
pub fn headers(cfg: &Config, req: &Request) -> Vec<(&'static str, String)> {
    let mut h = vec![
        ("x-api-key", cfg.api_key.clone()),
        ("anthropic-version", API_VERSION.to_string()),
        ("content-type", "application/json".to_string()),
        ("accept", "text/event-stream".to_string()),
    ];
    let betas: Vec<&str> = [
        (req.fallbacks, BETA_FALLBACKS),
        (req.compaction, BETA_COMPACTION),
    ]
    .into_iter()
    .filter_map(|(on, b)| on.then_some(b))
    .collect();
    if !betas.is_empty() {
        h.push(("anthropic-beta", betas.join(",")));
    }
    if let Some(ws) = cfg.workspace_id.as_deref().filter(|w| !w.trim().is_empty()) {
        h.push(("anthropic-workspace-id", ws.trim().to_string()));
    }
    h
}

type Sleeper = Arc<dyn Fn(Duration) + Send + Sync>;

/// O provedor Anthropic.
pub struct Anthropic {
    cfg: Config,
    agent: ureq::Agent,
    sleep: Sleeper,
    /// a fonte com que os cabeçalhos de limite de cada resposta vão para o registo de quotas
    quota: Option<String>,
}

impl Anthropic {
    pub fn new(cfg: Config) -> Self {
        let agent = crate::http::config()
            .timeout_connect(Some(Duration::from_secs(15)))
            .timeout_per_read(Some(cfg.read_timeout))
            .build()
            .into();
        Anthropic {
            cfg,
            agent,
            sleep: Arc::new(std::thread::sleep),
            quota: None,
        }
    }

    /// Os cabeçalhos de limite de cada resposta vão para o registo de quotas com esta fonte
    /// ([`crate::quota::observe`]).
    pub fn with_quota(mut self, source: &str) -> Self {
        self.quota = Some(source.to_string());
        self
    }

    fn note_quota(&self, status: u16, resp: &crate::http::Resp) {
        if let Some(src) = &self.quota {
            crate::quota::observe(src, status, &|h| {
                crate::http::header(resp, h).map(str::to_string)
            });
        }
    }

    /// Substitui a espera entre tentativas (testes).
    pub fn with_sleeper(mut self, f: impl Fn(Duration) + Send + Sync + 'static) -> Self {
        self.sleep = Arc::new(f);
        self
    }

    /// Envia o POST, repetindo falhas antes do primeiro byte. Devolve a resposta HTTP 200.
    fn send(&self, req: &Request, body: &str) -> Result<crate::http::Resp, ProviderError> {
        // r23 F4a (X02): no secret leaves for the model (once, before the retries)
        let body = &tutor_protect::redact::guard_body("codev", body);
        let mut attempt = 0u32;
        loop {
            let mut r = self.agent.post(&self.cfg.endpoint);
            for (k, v) in headers(&self.cfg, req) {
                r = r.header(k, &v);
            }
            let (err, retry_after) = match r.send(body.as_str()) {
                Ok(resp) if resp.status().as_u16() < 400 => {
                    self.note_quota(200, &resp);
                    return Ok(resp);
                }
                Ok(resp) => {
                    let status = resp.status().as_u16();
                    self.note_quota(status, &resp);
                    let should =
                        retry::should_retry(status, crate::http::header(&resp, "x-should-retry"));
                    let after = retry::parse_retry_after(crate::http::header(&resp, "retry-after"));
                    let text = crate::http::text(resp);
                    let (kind, message) = api_error(&text);
                    let e = ProviderError::Http {
                        status,
                        kind,
                        message,
                    };
                    if !should {
                        return Err(e);
                    }
                    (e, after)
                }
                Err(t) => (ProviderError::Transport(t.to_string()), None),
            };
            if attempt >= self.cfg.max_retries {
                return Err(err);
            }
            (self.sleep)(retry::backoff(attempt, retry_after));
            attempt += 1;
        }
    }
}

/// `(tipo, mensagem)` do corpo de erro da API (`{"type":"error","error":{…}}`).
fn api_error(text: &str) -> (String, String) {
    match serde_json::from_str::<Value>(text) {
        Ok(v) if v["error"].is_object() => (
            v["error"]["type"].as_str().unwrap_or("error").to_string(),
            v["error"]["message"].as_str().unwrap_or("").to_string(),
        ),
        _ => ("error".to_string(), text.chars().take(300).collect()),
    }
}

impl Provider for Anthropic {
    fn stream(
        &self,
        req: &Request,
        on_event: &mut dyn FnMut(StreamEvent) -> bool,
    ) -> Result<Response, ProviderError> {
        let b = body(req)?;
        crate::provider::restoring(on_event, |on_event| {
            let resp = self.send(req, &b.to_string())?;
            let reader = std::io::BufReader::new(resp.into_body().into_reader());
            sse::parse_stream(reader.lines(), on_event)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::provider::{Effort, SystemBlock, ToolDef};
    use crate::types::Message;

    fn req() -> Request {
        let mut r = Request::new(DEFAULT_MODEL, vec![Message::user_text("olá")]);
        r.system = vec![
            SystemBlock {
                text: "núcleo".into(),
                cache: false,
            },
            SystemBlock {
                text: "projecto".into(),
                cache: true,
            },
        ];
        r.tools = vec![
            ToolDef {
                name: "read".into(),
                description: "lê".into(),
                input_schema: json!({"type":"object"}),
                eager: false,
            },
            ToolDef {
                name: "write".into(),
                description: "escreve".into(),
                input_schema: json!({"type":"object"}),
                eager: true,
            },
        ];
        r
    }

    #[test]
    fn body_has_the_v2_defaults_and_nothing_the_api_rejects() {
        let b = body(&req()).unwrap();
        assert_eq!(b["model"], "claude-opus-5-5");
        assert_eq!(b["max_tokens"], 64000);
        assert_eq!(b["stream"], true);
        assert_eq!(
            b["thinking"],
            json!({"type":"adaptive","display":"summarized"})
        );
        assert_eq!(b["output_config"]["effort"], "high");
        assert_eq!(b["cache_control"]["type"], "ephemeral");
        assert_eq!(b["fallbacks"], "default");
        for k in ["temperature", "top_p", "top_k"] {
            assert!(b.get(k).is_none(), "{k} não pode ir no pedido");
        }
        // breakpoint só no bloco marcado; ordem das ferramentas preservada
        assert!(b["system"][0].get("cache_control").is_none());
        assert_eq!(b["system"][1]["cache_control"]["type"], "ephemeral");
        assert_eq!(b["tools"][0]["name"], "read");
        assert!(b["tools"][0].get("eager_input_streaming").is_none());
        assert_eq!(b["tools"][1]["eager_input_streaming"], true);
        // por omissão, 5 minutos (sem `ttl`)
        assert!(b["system"][1]["cache_control"].get("ttl").is_none());
    }

    #[test]
    fn web_search_is_the_last_tool_only_when_the_session_has_it() {
        let b = body(&req()).unwrap();
        assert!(b["tools"]
            .as_array()
            .unwrap()
            .iter()
            .all(|t| t.get("type").is_none()));
        let mut r = req();
        r.web_search = Some(5);
        let b = body(&r).unwrap();
        let tools = b["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 3);
        assert_eq!(tools[0]["name"], "read");
        assert_eq!(
            tools[2],
            json!({"type": WEB_SEARCH_TOOL, "name": "web_search", "max_uses": 5})
        );
        // no beta: the server tool is GA
        assert!(!headers(&Config::new("k"), &r)
            .iter()
            .any(|(k, v)| *k == "anthropic-beta" && v.contains("web")));
        // without client tools it is the only one
        r.tools.clear();
        let b = body(&r).unwrap();
        assert_eq!(b["tools"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn deferred_tools_carry_defer_loading_and_bring_the_search_tool() {
        let b = body(&req()).unwrap();
        assert!(b["tools"]
            .as_array()
            .unwrap()
            .iter()
            .all(|t| t.get("defer_loading").is_none() && t.get("type").is_none()));
        let mut r = req();
        r.deferred = vec!["write".into(), "not_a_tool".into()];
        let b = body(&r).unwrap();
        let tools = b["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 3);
        assert!(tools[0].get("defer_loading").is_none());
        assert_eq!(tools[1]["name"], "write");
        assert_eq!(tools[1]["defer_loading"], true);
        // every definition still goes; the search tool comes last and is never deferred itself
        assert!(tools[1].get("input_schema").is_some());
        assert_eq!(
            tools[2],
            json!({"type": TOOL_SEARCH_TOOL, "name": "tool_search_tool_bm25"})
        );
        assert!(!headers(&Config::new("k"), &r)
            .iter()
            .any(|(k, v)| *k == "anthropic-beta" && v.contains("tool")));
        // nothing that exists deferred: no search tool
        r.deferred = vec!["not_a_tool".into()];
        assert_eq!(body(&r).unwrap()["tools"].as_array().unwrap().len(), 2);
        // with both server tools: the tool search, then the web search
        r.deferred = vec!["write".into()];
        r.web_search = Some(5);
        let b = body(&r).unwrap();
        let names: Vec<&str> = b["tools"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t["name"].as_str().unwrap())
            .collect();
        assert_eq!(
            names,
            ["read", "write", "tool_search_tool_bm25", "web_search"]
        );
    }

    #[test]
    fn the_system_breakpoint_can_live_an_hour_and_the_tail_stays_at_five_minutes() {
        let mut r = req();
        r.cache_ttl = CacheTtl::OneHour;
        let b = body(&r).unwrap();
        assert_eq!(
            b["system"][1]["cache_control"],
            json!({"type": "ephemeral", "ttl": "1h"})
        );
        assert!(b["system"][0].get("cache_control").is_none());
        // a cauda automática fica nos 5 min: a entrada de 1 h vem antes (a ordem que a API exige)
        assert_eq!(b["cache_control"], json!({"type": "ephemeral"}));
        // o TTL de 1 h é GA: não acrescenta beta nenhum
        let h = headers(&Config::new("k"), &r);
        let beta = h
            .iter()
            .find(|(k, _)| *k == "anthropic-beta")
            .map(|(_, v)| v.clone())
            .unwrap_or_default();
        assert!(!beta.contains("cache"), "{beta}");
    }

    #[test]
    fn body_refuses_prefill_and_bad_conversations() {
        let mut r = req();
        r.messages.push(Message::assistant(vec![
            json!({"type":"text","text":"Claro, aqui"}),
        ]));
        assert!(matches!(body(&r), Err(ProviderError::InvalidRequest(m)) if m.contains("prefill")));
        let mut r = req();
        r.messages.clear();
        assert!(body(&r).is_err());
        let mut r = req();
        r.messages = vec![Message::assistant(vec![])];
        assert!(body(&r).is_err());
    }

    #[test]
    fn effort_display_and_fallbacks_are_configurable() {
        let mut r = req();
        r.effort = Effort::Low;
        r.thinking = ThinkingDisplay::Omitted;
        r.fallbacks = false;
        r.compaction = false;
        let b = body(&r).unwrap();
        assert_eq!(b["output_config"]["effort"], "low");
        assert_eq!(b["thinking"]["display"], "omitted");
        assert!(b.get("fallbacks").is_none());
        assert!(b.get("context_management").is_none());
        let h = headers(&Config::new("k"), &r);
        assert!(!h.iter().any(|(k, _)| *k == "anthropic-beta"));
    }

    #[test]
    fn headers_carry_version_beta_and_workspace() {
        let mut c = Config::new("sk-test");
        c.workspace_id = Some(" ws_1 ".into());
        let h = headers(&c, &req());
        let get = |k: &str| h.iter().find(|(n, _)| *n == k).map(|(_, v)| v.clone());
        assert_eq!(get("anthropic-version").as_deref(), Some("2026-10-21"));
        assert_eq!(
            get("anthropic-beta").as_deref(),
            Some("server-side-fallback-2026-07-01,compact-2026-01-12")
        );
        assert_eq!(get("anthropic-workspace-id").as_deref(), Some("ws_1"));
        assert_eq!(get("x-api-key").as_deref(), Some("sk-test"));
    }

    #[test]
    fn compaction_is_requested_with_the_server_default_threshold() {
        let b = body(&req()).unwrap();
        assert_eq!(
            b["context_management"],
            json!({"edits": [{"type": "compact_20260112"}]})
        );
    }

    #[test]
    fn a_long_context_session_moves_the_compaction_threshold() {
        let mut r = req();
        r.compaction_at = Some(800_000);
        assert_eq!(
            body(&r).unwrap()["context_management"],
            json!({"edits": [{"type": "compact_20260112", "trigger": {"type": "input_tokens", "value": 800_000}}]})
        );
        // never under the server's minimum
        r.compaction_at = Some(10);
        assert_eq!(
            body(&r).unwrap()["context_management"]["edits"][0]["trigger"]["value"],
            50_000
        );
        // without compaction, no threshold either
        r.compaction = false;
        assert!(body(&r).unwrap().get("context_management").is_none());
    }

    #[test]
    fn mid_conversation_system_messages_follow_the_api_rules() {
        let mut r = req();
        r.messages.push(Message::system("O modo passou a Auto."));
        let b = body(&r).unwrap();
        assert_eq!(
            b["messages"][1],
            json!({"role": "system", "content": "O modo passou a Auto."})
        );
        // seguida do assistente: aceite
        r.messages
            .push(Message::assistant(vec![json!({"type":"text","text":"ok"})]));
        r.messages.push(Message::user_text("continua"));
        assert!(body(&r).is_ok());
        // a primeira: recusada antes de sair
        let mut bad = req();
        bad.messages = vec![Message::system("x"), Message::user_text("olá")];
        assert!(body(&bad).is_err());
    }

    fn said(t: &str) -> Message {
        Message::assistant(vec![json!({"type": "text", "text": t})])
    }

    fn note(t: &str) -> Value {
        json!({"role": "user", "content": [{"type": "text", "text": format!("<system-note>{t}</system-note>")}]})
    }

    #[test]
    fn a_note_after_an_answer_goes_as_the_persons_text_and_keeps_its_form() {
        // the harness asks for one more go (a repair, tasks left, a silent turn) right after the model's answer
        let mut r = req();
        r.messages.push(said("feito"));
        r.messages.push(Message::system("os testes falham"));
        let first = body(&r).unwrap()["messages"].clone();
        assert_eq!(first[2], note("os testes falham"));
        // the answer and the person's next message: what was sent does not change
        r.messages.push(said("corrigido"));
        r.messages.push(Message::user_text("e agora?"));
        r.messages.push(Message::system("Modo: Auto."));
        let b = body(&r).unwrap();
        let ms = b["messages"].as_array().unwrap();
        assert_eq!(ms[..3], first.as_array().unwrap()[..]);
        assert_eq!(ms[5], json!({"role": "system", "content": "Modo: Auto."}));
    }

    #[test]
    fn a_turn_stopped_before_its_first_answer_leaves_a_conversation_that_goes_on() {
        let mut r = req();
        r.messages.push(Message::system("Modo: Auto."));
        r.messages.push(Message::user_text("afinal, outra coisa"));
        let b = body(&r).unwrap();
        assert_eq!(b["messages"][1], note("Modo: Auto."));
        assert_eq!(b["messages"].as_array().unwrap().len(), 3);
    }

    #[test]
    fn an_answer_with_no_content_is_not_sent() {
        let mut r = req();
        r.messages.push(Message::assistant(vec![]));
        r.messages.push(Message::system("acabaste sem escrever"));
        let b = body(&r).unwrap();
        assert_eq!(
            b["messages"][1],
            json!({"role": "system", "content": "acabaste sem escrever"})
        );
    }

    #[test]
    fn system_notes_of_one_turn_go_as_one_message() {
        // o modo e o modo plano (ou uma nota de hook) no primeiro turno: antes, a segunda `system`
        // não vinha depois de uma do utilizador e o pedido era recusado antes de sair
        let mut r = req();
        r.messages.push(Message::system("Modo: Auto."));
        r.messages.push(Message::system("Modo plano activo."));
        let b = body(&r).unwrap();
        let ms = b["messages"].as_array().unwrap();
        assert_eq!(ms.len(), 2);
        assert_eq!(
            ms[1],
            json!({"role": "system", "content": "Modo: Auto.\n\nModo plano activo."})
        );
        // seguidas do assistente e de um turno novo: continua válida
        r.messages
            .push(Message::assistant(vec![json!({"type":"text","text":"ok"})]));
        r.messages.push(Message::user_text("continua"));
        r.messages.push(Message::system("nota"));
        let b = body(&r).unwrap();
        assert_eq!(b["messages"].as_array().unwrap().len(), 5);
    }

    #[test]
    fn api_error_bodies_are_parsed() {
        assert_eq!(
            api_error(
                r#"{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}"#
            ),
            ("overloaded_error".into(), "Overloaded".into())
        );
        assert_eq!(api_error("<html>bad gateway</html>").0, "error");
    }
}
