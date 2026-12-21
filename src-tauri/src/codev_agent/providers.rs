//! The model providers of the Co-Dev v2 agent (ADR-0012 B2): which providers exist, what each supports, their default
//! and resolved models, the client-side compaction threshold, and building one (or the organisation's gateway). Moved
//! from `codev_agent.rs` unchanged.

use super::*;

/// Prefixo do erro de um modelo sem tool calling nativo: a UI reconhece-o e recua para o
/// protocolo de texto (blocos) do harness antigo.
pub const NO_TOOLS_MARK: &str = "[sem-ferramentas] ";

/// Os provedores que o agente v2 conhece.
pub const PROVIDERS: [&str; 5] = ["claude", "codex", "gemini", "ollama", "gateway"];

/// O que cada provedor suporta no agente v2 (a matriz da F8). As ferramentas, permissões,
/// checkpoints, hooks, MCP, skills e sessões são do harness — iguais para todos; o resto
/// depende da API.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
pub struct ProviderFeatures {
    pub tools: bool,
    pub thinking: bool,
    pub prompt_cache: bool,
    pub compaction: bool,
    pub server_fallbacks: bool,
    pub effort: bool,
}

pub fn provider_features(provider: &str) -> ProviderFeatures {
    let claude = provider == "claude";
    // The organisation's gateway gets none of the provider-specific extras (betas, server
    // compaction, fallbacks, thinking): a gateway may refuse fields it does not know.
    ProviderFeatures {
        tools: true,
        thinking: claude,
        prompt_cache: claude || provider == "codex" || provider == "gemini", // automática nestes
        compaction: claude,
        server_fallbacks: claude,
        effort: claude,
    }
}

/// H7: at most this many web searches in one request to the model (the server tool's `max_uses`): enough to look
/// a question up from a few angles, not an open-ended crawl ($0.01 each, plus the tokens of their results).
pub const WEB_SEARCHES_PER_REQUEST: u32 = 5;
/// H7: from this many MCP tools a new Claude session defers them (Anthropic's tool search loads the ones the model looks
/// up): below it, their definitions cost less than a search round; at it, they start to crowd the choice of tools.
pub const DEFER_MCP_TOOLS_AT: usize = 10;

/// H5b: when a provider without server compaction compacts on the client (prompt tokens of the last request): a
/// bit over half of Ollama's largest `num_ctx`, and well before the large contexts of the hosted models fill up.
pub fn client_compaction_at(provider: &str) -> Option<u64> {
    match provider {
        "claude" => None,
        "ollama" => Some(80_000),
        _ => Some(150_000),
    }
}

/// O aviso mostrado no primeiro turno de uma sessão que não é Claude.
pub fn features_notice(provider: &str, model: &str) -> Option<String> {
    if provider == "claude" {
        return None;
    }
    let f = provider_features(provider);
    let mut missing = vec![];
    if !f.thinking {
        missing.push("raciocínio visível");
    }
    if !f.server_fallbacks {
        missing.push("fallback do servidor");
    }
    if !f.effort {
        missing.push("nível de esforço");
    }
    if !f.prompt_cache {
        missing.push("cache de prompt");
    }
    Some(format!(
        "{} ({model}): ferramentas, permissões, checkpoints, hooks, MCP e sessões funcionam \
         como com o Claude; sem {} (só Claude). Conversas muito longas: começa uma nova.",
        provider_label(provider),
        missing.join(", ")
    ))
}

fn provider_label(p: &str) -> &str {
    match p {
        "codex" => "Codex/OpenAI",
        "gemini" => "Gemini",
        "ollama" => "Ollama (local)",
        "gateway" => "Gateway da organização",
        _ => "Claude",
    }
}

/// O modelo por omissão de cada provedor (quando a UI não manda um utilizável) — os mesmos
/// que o `bridge.ts` do desktop põe no lugar dos nomes de exemplo.
pub fn default_model(provider: &str) -> &'static str {
    match provider {
        "codex" => "gpt-4.1",
        "gemini" => "gemini-2.5-flash",
        // a Qwen with native tool calls: `qwen2.5-coder` writes the call as JSON text and the agent never acts
        "ollama" => "qwen3.5:9b",
        // the gateway has routes, not models: the person picks one (no default)
        "gateway" => "",
        _ => anthropic::DEFAULT_MODEL,
    }
}

/// O modelo a usar: o da UI, excepto os nomes de exemplo do protótipo (`gpt-codex`,
/// `gemini-pro`) que nenhuma API aceita.
pub fn resolve_model(provider: &str, model: Option<&str>) -> String {
    match model.map(str::trim).filter(|m| !m.is_empty()) {
        Some("gpt-codex") | Some("gemini-pro") | None => default_model(provider).to_string(),
        Some(m) => m.to_string(),
    }
}

/// Constrói o provedor. `key` é a chave desse provedor (o Ollama não precisa). `gateway` é o
/// gateway da organização que a política resolveu (só para o provedor `gateway`).
pub fn make_provider(
    provider: &str,
    key: Option<String>,
    ollama_host: Option<&str>,
    workspace_id: Option<String>,
    gateway: Option<&tutor_llm::gateway::GatewaySpec>,
) -> Result<Arc<dyn Provider>, String> {
    let key = key.map(|k| k.trim().to_string()).filter(|k| !k.is_empty());
    let need = |what: &str, env: &str| {
        format!(
            "sem chave da {what}: guarda-a em Definições → Modelos e provedores, ou define {env}"
        )
    };
    Ok(match provider {
        "claude" => {
            let mut cfg = Config::new(key.ok_or_else(|| need("Anthropic", "ANTHROPIC_API_KEY"))?);
            cfg.workspace_id = workspace_id;
            Arc::new(Anthropic::new(cfg).with_quota("claude"))
        }
        "codex" => Arc::new(
            OpenAiCompat::new(openai::Config::openai(
                key.ok_or_else(|| need("OpenAI", "OPENAI_API_KEY"))?,
            ))
            .with_quota("codex"),
        ),
        "gemini" => Arc::new(
            OpenAiCompat::new(openai::Config::gemini(
                key.ok_or_else(|| need("Google (Gemini)", "GEMINI_API_KEY"))?,
            ))
            .with_quota("gemini"),
        ),
        "ollama" => Arc::new(OpenAiCompat::new(openai::Config::ollama(
            ollama_host.unwrap_or(""),
        ))),
        "gateway" => {
            let gw = gateway.ok_or("sem gateway da organização configurado")?;
            let key = key.ok_or_else(|| need("chave do gateway", "DXTUTOR_GATEWAY_KEY"))?;
            gateway_provider(gw, key)
        }
        other => return Err(format!("provedor desconhecido para o agente: {other}")),
    })
}

/// The organisation's gateway as an agent provider, in the API it speaks. The gateway key
/// goes where a provider key would (`x-api-key` / `Authorization: Bearer`); no Anthropic
/// workspace id, no betas.
pub fn gateway_provider(gw: &tutor_llm::gateway::GatewaySpec, key: String) -> Arc<dyn Provider> {
    match gw.api {
        tutor_llm::gateway::GatewayApi::Anthropic => {
            let mut cfg = Config::new(key);
            cfg.endpoint = gw.chat_endpoint();
            Arc::new(Anthropic::new(cfg).with_quota("gateway"))
        }
        tutor_llm::gateway::GatewayApi::Openai => {
            let mut cfg = openai::Config::openai(key);
            cfg.endpoint = gw.chat_endpoint();
            // gateways (and the models behind them) read `max_tokens`
            cfg.max_tokens_field = "max_tokens";
            Arc::new(OpenAiCompat::new(cfg).with_quota("gateway"))
        }
    }
}
