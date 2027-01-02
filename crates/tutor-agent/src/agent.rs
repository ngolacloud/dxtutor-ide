//! O loop do agente: pede ao modelo, executa as ferramentas que ele pede, devolve os
//! resultados, e repete até o modelo terminar o turno (`stop_reason`).
//!
//! Garantias:
//! - o histórico só cresce, e fica **sempre válido** para continuar: um `tool_use` no
//!   histórico tem sempre o seu `tool_result` a seguir (mesmo em cancelamento);
//! - respostas que não se podem usar (recusa, `max_tokens` a meio de uma ferramenta)
//!   **não** entram no histórico — nunca foram enviadas, por isso não é uma edição;
//! - nenhuma ferramenta corre com input inválido, desconhecida ou sem aprovação;
//! - leituras do mesmo turno correm em paralelo; mutações em série, pela ordem pedida;
//! - todos os resultados de um turno voltam numa só mensagem.

use crate::text;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};

use crate::hunks::{
    Check, HunkOp, HunkTracker, LineCount, LineRange, RejectedBy, ValidationStatus,
};
use crate::provider::{
    CacheTtl, Effort, Provider, ProviderError, Request, Response, StopReason, StreamEvent,
    SystemBlock, ThinkingDisplay, Usage,
};
use crate::retry;
use crate::schema;
use crate::tool::{SubagentStep, Tool, ToolCtx, ToolOutput};
use crate::types::{Message, Role, ToolResult, Transcript};

/// Tamanho máximo de um resultado de ferramenta devolvido ao modelo (as ferramentas de
/// F2 truncam primeiro com critério próprio e dizem como pedir o resto; isto é a rede de
/// segurança do loop, para MCP, sub-agentes e o resto). Cada resultado fica no histórico e é
/// reenviado em todos os pedidos seguintes: ~30k caracteres (~8k tokens) chegam para um
/// excerto útil, e o modelo pede mais quando precisa.
pub const MAX_RESULT_CHARS: usize = 30_000;
/// Repetições de um pedido cujo stream falhou a meio (overloaded, rede).
pub const MID_STREAM_RETRIES: u32 = 2;
/// `max_tokens` usado para repetir uma resposta cortada a meio de uma ferramenta.
pub const MAX_TOKENS_CEILING: u32 = 128_000;

#[derive(Debug, Clone)]
pub struct AgentConfig {
    pub model: String,
    pub system: Vec<SystemBlock>,
    pub effort: Effort,
    pub thinking: ThinkingDisplay,
    pub max_tokens: u32,
    /// `max_tokens` of the retry of an answer cut in the middle of a call ([`MAX_TOKENS_CEILING`]); a run with a
    /// cost limit lowers it.
    pub max_tokens_ceiling: u32,
    pub fallbacks: bool,
    /// Pedidos ao modelo por turno do utilizador (decisão do plano: 60).
    pub max_iterations: u32,
    /// Compactação no servidor (Claude).
    pub compaction: bool,
    /// TTL dos breakpoints do system prompt (o Co-Dev do IDE usa 1 hora: as pausas de revisão).
    pub cache_ttl: CacheTtl,
    /// H5b: client compaction for the providers without it on the server — when a request's prompt passes this
    /// many tokens, the start of the conversation is summarized ([`COMPACTION_BLOCK`]). `None`: off (Claude).
    pub client_compaction_at: Option<u64>,
    /// H7: Anthropic's web search server tool, at most this many searches per request (`None`: off). Its calls and
    /// results reach the UI as `tool_start`/`tool_result` of `web_search` ([`web_search_events`]).
    pub web_search: Option<u32>,
    /// H7: the tools (by name) that load on demand through Anthropic's tool search ([`Request::deferred`]); the
    /// searches reach the UI as `tool_start`/`tool_result` of `tool_search` ([`server_tool_events`]).
    pub deferred: Vec<String>,
    /// H7: the server's compaction threshold (`None`: its default) — a long-context session ([`crate::session`]).
    pub compaction_at: Option<u64>,
    /// The most characters of a tool's result that enter the conversation, and are paid again in every request after
    /// it. `read` has its own limits, with a note that says how to go on, and is never cut by a lower one.
    pub max_result_chars: usize,
}

impl AgentConfig {
    pub fn new(model: impl Into<String>) -> Self {
        let base = Request::new(model, vec![]);
        AgentConfig {
            model: base.model,
            system: vec![],
            effort: base.effort,
            thinking: base.thinking,
            max_tokens: base.max_tokens,
            max_tokens_ceiling: MAX_TOKENS_CEILING,
            fallbacks: base.fallbacks,
            max_iterations: 60,
            compaction: base.compaction,
            cache_ttl: base.cache_ttl,
            client_compaction_at: None,
            web_search: None,
            deferred: vec![],
            compaction_at: None,
            max_result_chars: MAX_RESULT_CHARS,
        }
    }
}

/// H5b: the block of a client compaction, first in the assistant message that answered the compacted request:
/// `{type, summary, keep_from}` — every request from then on sends the summary (as the person's message) and the
/// transcript from `keep_from` on, never what came before. The transcript itself only grows (it is the record); the
/// block never reaches a provider ([`request_view`] takes it out).
pub const COMPACTION_BLOCK: &str = "dxtutor_compaction";

const SUMMARY_REQUEST: &str = "Your context is about to be compacted: everything before this point will be replaced \
by your summary. Write that summary now, for yourself, to continue the work without asking again: the person's requests \
and constraints (in their words where they matter), decisions taken and why, the files you read and changed (paths and \
what changed), commands and tests run and their results, errors and how they were fixed, and what remains to do, in \
order. Be concrete and complete; no greetings. Reply with the summary only — do not call a tool.";

fn summary_text(summary: &str) -> String {
    format!(
        "<summary of the conversation so far>\n{summary}\n</summary of the conversation so far>"
    )
}

/// Where a compaction cuts: the first message kept as it is. The last message of the person (or the last tool call
/// with its results — a result must follow its call) stays; mid-conversation `system` notes after it stay too.
pub fn compaction_cut(messages: &[Message]) -> Option<usize> {
    let k = messages.iter().rposition(|m| m.role != Role::System)?;
    let m = &messages[k];
    let j = if m.role == Role::User && m.content.iter().any(|b| b["type"] == "tool_result") {
        messages[..k]
            .iter()
            .rposition(|m| m.role == Role::Assistant)?
    } else {
        k
    };
    // nothing before the cut (other than a previous summary's tail) is nothing to compact
    (j > 0).then_some(j)
}

fn latest_compaction(messages: &[Message]) -> Option<(usize, String, usize)> {
    messages.iter().enumerate().rev().find_map(|(i, m)| {
        if m.role != Role::Assistant {
            return None;
        }
        m.content
            .iter()
            .find(|b| b["type"] == COMPACTION_BLOCK)
            .map(|b| {
                (
                    i,
                    b["summary"].as_str().unwrap_or_default().to_string(),
                    (b["keep_from"].as_u64().unwrap_or(0) as usize).min(i),
                )
            })
    })
}

/// What a request sends of the transcript: from the latest compaction on — its summary as the person's message,
/// then the messages kept — or everything. `pending` is a compaction whose answer has not arrived yet.
pub fn request_view(messages: &[Message], pending: Option<(&str, usize)>) -> Vec<Message> {
    let found = match pending {
        Some((s, j)) => Some((s.to_string(), j)),
        None => latest_compaction(messages).map(|(_, s, j)| (s, j)),
    };
    let strip = |m: &Message| -> Message {
        Message {
            role: m.role,
            content: m
                .content
                .iter()
                .filter(|b| b["type"] != COMPACTION_BLOCK)
                .cloned()
                .collect(),
        }
    };
    let Some((summary, j)) = found else {
        return messages.iter().map(strip).collect();
    };
    let j = j.min(messages.len());
    let head = json!({"type": "text", "text": summary_text(&summary)});
    let mut out: Vec<Message> = vec![];
    let mut rest = messages[j..].iter().map(strip).peekable();
    match rest.peek() {
        Some(m) if m.role == Role::User => {
            let mut first = rest.next().unwrap();
            first.content.insert(0, head);
            out.push(first);
        }
        _ => out.push(Message {
            role: Role::User,
            content: vec![head],
        }),
    }
    out.extend(rest);
    out
}

/// Uma chamada à espera de decisão.
#[derive(Debug, Clone, Serialize)]
pub struct PendingCall {
    pub id: String,
    pub name: String,
    pub input: Value,
    pub read_only: bool,
    /// O comando de shell que a chamada vai correr (bash, run_tests, lint), para o
    /// classificador de permissões.
    pub command: Option<String>,
    /// The hunks this `edit`/`write` would apply, when the host turned hunks on
    /// ([`Agent::hunks`]); the host may decide them one by one ([`Decision::Hunks`]).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hunks: Vec<String>,
    /// H5d: what the project's `pre_tool` hooks said before the human is asked (`None`: nothing).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hook: Option<HookAdvice>,
    /// W3: why the model makes this call, in its own words — the prose it wrote just before it in the same
    /// response ([`call_reasons`]); the host shows it on the call's hunks. `None`: it wrote nothing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}

/// The longest `why` kept for a call (the start of the prose, cut at a word).
const WHY_MAX: usize = 400;

/// W3: for each `tool_use` of a response, the text the model wrote before it (since the previous call, or the
/// last text before it when it wrote nothing in between — a batch of calls after one explanation shares it),
/// trimmed and at most [`WHY_MAX`] characters.
pub fn call_reasons(content: &[Value]) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let mut last = String::new();
    let mut since = String::new();
    for b in content {
        match b["type"].as_str() {
            Some("text") => {
                if let Some(t) = b["text"].as_str() {
                    since.push_str(t);
                }
            }
            Some("tool_use") => {
                let fresh = since.trim();
                if !fresh.is_empty() {
                    last = clip_why(fresh);
                }
                since.clear();
                if let (Some(id), false) = (b["id"].as_str(), last.is_empty()) {
                    out.insert(id.to_string(), last.clone());
                }
            }
            _ => {}
        }
    }
    out
}

fn clip_why(t: &str) -> String {
    let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.chars().count() <= WHY_MAX {
        return t;
    }
    let cut: String = t.chars().take(WHY_MAX).collect();
    let at = cut.rfind(' ').unwrap_or(cut.len());
    format!("{}…", &cut[..at])
}

/// H5d: a `pre_tool` hook's advice on a call: ask the human (every mode), or no need to ask (never over a
/// dangerous ask or a refusal — the policy keeps those).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "decision", rename_all = "lowercase")]
pub enum HookAdvice {
    Ask { reason: String },
    Allow { reason: String },
}

/// Quem recusou uma chamada. Uma regra nunca se diz «o humano»: a pessoa pode não ter sido
/// sequer perguntada (a porta guiada, a política, um ficheiro reservado por outra sessão, o
/// modo plano, uma corrida sem ninguém ao teclado), e dizer-lhe o contrário manda-a — e manda o
/// modelo — pedir outra vez em vez de seguir o caminho que a recusa indica.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeniedBy {
    /// A pessoa respondeu que não (ou cancelou).
    Human,
    /// Uma regra do projecto ou da app; ninguém foi perguntado.
    Rule,
}

impl DeniedBy {
    /// Como se regista um hunk que foi recusado assim.
    pub fn rejected_by(self) -> RejectedBy {
        match self {
            DeniedBy::Human => RejectedBy::Human,
            DeniedBy::Rule => RejectedBy::Rule,
        }
    }
}

/// A decisão sobre uma chamada (modo de aprovação: F3; aqui é o anfitrião que decide).
#[derive(Debug, Clone, PartialEq)]
pub enum Decision {
    Allow,
    Deny(DeniedBy, String),
    /// For a call with hunks: apply only `accepted`; the others are rejected, with the
    /// reason in `rejected` when there is one. `provisional`: Auto mode, which validation
    /// may still undo (RF-CODEV-STREAM §5).
    Hunks {
        accepted: Vec<String>,
        rejected: Vec<(String, String)>,
        provisional: bool,
    },
}

/// Como acabou um turno.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum TurnOutcome {
    /// O modelo terminou. `truncated`: a resposta de texto foi cortada por `max_tokens`.
    Done {
        truncated: bool,
    },
    /// O modelo (e os fallbacks) recusaram. Nada desta resposta entrou no histórico.
    Refused {
        details: Option<Value>,
    },
    Cancelled,
    /// Limite de pedidos atingido; o histórico está pronto para continuar.
    IterationLimit,
    /// The agent kept repeating a call that fails ([`crate::repeats`]); the transcript is ready to go on.
    Stuck {
        tool: String,
        times: u32,
    },
}

/// Eventos do loop para a UI.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AgentEvent {
    /// Evento em tempo real do modelo (texto, thinking, input de ferramenta…).
    Stream {
        event: StreamEvent,
    },
    /// O stream falhou a meio e o pedido vai ser repetido: a UI descarta o parcial.
    Retrying {
        attempt: u32,
        reason: String,
    },
    /// RF-G07: o humano parou o turno e ficaram ficheiros alterados — o IDE oferece mantê-los ou
    /// descartá-los (voltar ao `checkpoint` do turno).
    StopReview {
        checkpoint: u32,
        files: Vec<String>,
    },
    /// Phase 3: what the turn changed, from its checkpoint to the tree written when it ended (emitted by the host
    /// before `done`, only when the turn changed files and was not stopped — then it is [`AgentEvent::StopReview`]).
    TurnDiff {
        checkpoint: u32,
        tree: String,
        files: Vec<crate::checkpoint::FileStat>,
        more: usize,
    },
    /// Uma ferramenta vai correr (já validada e aprovada).
    ToolStart {
        id: String,
        name: String,
        input: Value,
    },
    /// O resultado de uma ferramenta (também para recusas, inválidos e cancelamentos).
    ToolResult {
        id: String,
        name: String,
        is_error: bool,
        content: String,
    },
    /// Progresso de uma ferramenta que o conta enquanto corre (o sub-agente de um `task`):
    /// `call` é o id da chamada (o mesmo do `tool_start`/`tool_result`).
    Subagent {
        call: String,
        step: SubagentStep,
    },
    /// Tokens do último pedido e o total do turno.
    Usage {
        request: Usage,
        turn: Usage,
    },
    /// O modelo que respondeu, quando difere do pedido (fallback do servidor).
    ServedBy {
        model: String,
    },
    /// Checkpoint dos ficheiros tirado antes da primeira alteração deste turno.
    Checkpoint {
        id: u32,
        label: String,
    },
    /// Aviso para o humano (ex.: não foi possível tirar o checkpoint).
    Notice {
        text: String,
    },
    /// The agent asked the human instead of choosing (`ask_human`, RF-G06); sent by the host
    /// when the turn ends. The issue of the turn, if any, is blocked with the question.
    Question {
        text: String,
        /// Toolset 27: the questions with their choices (`[{question, header?, multi_select?, options: [{label,
        /// description?}]}]`), for the card the person answers; `text` says the same in words.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        questions: Option<serde_json::Value>,
    },
    /// A hunk of an `edit`/`write` starts streaming (docs/v2/RF-CODEV-STREAM.md §3).
    /// `range` is in the file as it was at `base`; `old` is the text it replaces.
    HunkStart {
        hunk: String,
        call: String,
        path: String,
        op: HunkOp,
        range: LineRange,
        base: Option<String>,
        old: String,
    },
    /// New text for the hunk, in order.
    HunkChunk {
        hunk: String,
        text: String,
    },
    /// The hunk is complete; `text` is the concatenation of its chunks.
    HunkEnd {
        hunk: String,
        text: String,
        lines: LineCount,
    },
    /// The host waits for a decision on these hunks (all of the same call).
    HunkReview {
        call: String,
        hunks: Vec<String>,
        reason: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        why: Option<String>,
        /// RF-A03/A04: the architect's rules the change breaks — the IDE shows it in red and it is
        /// accepted only after the architect's override with an accepted ADR.
        #[serde(skip_serializing_if = "Vec::is_empty")]
        violations: Vec<crate::conformance::Violation>,
    },
    /// The hunk was written to disk (`provisional`: Auto, pending validation).
    HunkApplied {
        hunk: String,
        provisional: bool,
        fingerprint: String,
    },
    HunkRejected {
        hunk: String,
        by: RejectedBy,
        reason: String,
    },
    /// The file changed before the decision; the hunk was not applied.
    HunkStale {
        hunk: String,
        path: String,
    },
    /// The report of the turn, built from its events (HARNESS-07; emitted by the host
    /// before `done`).
    Report {
        title: String,
        markdown: String,
    },
    /// Validation of the turn's provisional changes (Auto mode; emitted by the host).
    /// `baseline`: the same commands before the first change of the turn.
    Validation {
        status: ValidationStatus,
        checks: Vec<Check>,
        baseline: Vec<Check>,
        /// The final check of changes the person accepted (Manual, Assisted): nothing is undone, whatever it says.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        accepted: bool,
    },
    Done {
        outcome: TurnOutcome,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub enum AgentError {
    /// Falha do provedor depois dos retries. O histórico termina numa mensagem do
    /// utilizador: chamar [`Agent::run_turn`] com `None` repete a partir daí.
    Provider(ProviderError),
    /// Resposta cortada a meio de uma ferramenta mesmo com o tecto de `max_tokens`.
    MaxTokensExhausted,
    /// `stop_reason` que o loop não sabe tratar.
    UnexpectedStop(String),
    /// `run_turn(None)` com um histórico que não termina no utilizador.
    NothingToContinue,
}

impl std::fmt::Display for AgentError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AgentError::Provider(e) => write!(f, "{e}"),
            AgentError::MaxTokensExhausted => f.write_str(&text::max_tokens_in_tool()),
            AgentError::UnexpectedStop(s) => f.write_str(&text::unexpected_stop(s)),
            AgentError::NothingToContinue => f.write_str(&text::nothing_to_continue()),
        }
    }
}

impl std::error::Error for AgentError {}

type Sleeper = Arc<dyn Fn(Duration) + Send + Sync>;

/// A call whose accepted hunks are applied in place of running `edit`/`write`.
struct HunkJob {
    plan: crate::hunks::Plan,
    accepted: std::collections::HashSet<String>,
    reasons: HashMap<String, String>,
    provisional: bool,
}

/// Estado de um turno partilhado entre os pedidos ao modelo desse turno.
/// The slips in a call's input that leave no doubt (a number written as text, …: [`schema::repair`]) are repaired
/// before the call is checked, so it runs instead of coming back refused. Only an input that would be refused is
/// touched; the transcript keeps the repaired call, as the model will see it next.
fn repair_inputs(
    content: &mut [Value],
    by_name: &HashMap<&str, &Arc<dyn Tool>>,
    invalid: &HashMap<String, String>,
) {
    for b in content.iter_mut().filter(|b| b["type"] == "tool_use") {
        let (Some(id), Some(name)) = (b["id"].as_str(), b["name"].as_str()) else {
            continue;
        };
        if invalid.contains_key(id) {
            continue;
        }
        let Some(tool) = by_name.get(name) else {
            continue;
        };
        let schema = tool.input_schema();
        if schema::validate(&schema, &b["input"]).is_ok() {
            continue;
        }
        let mut input = b["input"].clone();
        if !schema::repair(&schema, &mut input).is_empty() {
            b["input"] = input;
        }
    }
}

struct TurnState {
    /// O pedido do utilizador que abriu o turno (rótulo do checkpoint).
    label: String,
    /// Já se tirou o checkpoint deste turno?
    checkpointed: bool,
    /// W3: why the model makes each call of the response being run ([`call_reasons`]).
    why: HashMap<String, String>,
    /// The calls that keep failing in this turn.
    repeats: crate::repeats::Repeats,
}

/// What must survive a compaction of the context, as text for the model (the approved plan and the task list).
pub type Anchor = Arc<dyn Fn() -> Option<String> + Send + Sync>;

/// S4b: given a call that ran without error (its name and input), a note for its result ([`Agent::advisor`]).
pub type Advisor = Arc<dyn Fn(&str, &Value) -> Option<String> + Send + Sync>;

/// Keeps the transcript somewhere safe while a turn runs ([`Agent::journal`]).
pub type Journal = Arc<dyn Fn(&Transcript) + Send + Sync>;

pub struct Agent {
    provider: Arc<dyn Provider>,
    tools: Vec<Arc<dyn Tool>>,
    pub cfg: AgentConfig,
    pub ctx: ToolCtx,
    sleep: Sleeper,
    /// Checkpoints dos ficheiros (só em repositórios git).
    pub checkpoints: Option<Arc<crate::checkpoint::Checkpoints>>,
    /// Hooks do projecto (só se o humano confiou neles).
    pub hooks: Option<Arc<crate::hooks::Hooks>>,
    /// Live hunks (RF-CODEV-STREAM): with the tools' read/edit/write state, `edit` and
    /// `write` stream hunks and apply only what is accepted. `None`: they write directly.
    pub hunks: Option<Arc<crate::tools::FileState>>,
    /// S4b: a note on the result of a call that ran (the host's security analysis of what a write put in a
    /// file), appended for the model to see while it writes. `None`: nothing.
    pub advisor: Option<Advisor>,
    /// The state the harness keeps by itself (the approved plan, the task list): it goes with every summary of the
    /// context, so what is left to do never depends on what the summary remembered. `None`: nothing.
    pub anchor: Option<Anchor>,
    /// Called before each request of a turn, when every call in the transcript has its result: what it saves can be
    /// resumed, so a crash in a long turn loses at most the step being run. `None`: nothing.
    pub journal: Option<Journal>,
    /// The next [`Agent::run_turn`] goes on with a turn that already has its checkpoint (the host gave the model one more
    /// go): no other is taken, so undoing the turn undoes all of it. Each run clears it.
    pub has_checkpoint: AtomicBool,
    /// H5b: the prompt tokens of the last request (when to compact on the client).
    last_prompt: std::sync::atomic::AtomicU64,
    /// H7: what the person wrote while the turn ran. Each message enters the turn in progress — after the results
    /// of the calls being answered, or, when the model had just finished, as a new message that keeps the turn
    /// going — instead of waiting for the turn to end.
    pub inbox: Arc<Mutex<Vec<String>>>,
}

/// H7: how a message written during the turn reaches the model (so it knows it came mid-turn).
pub const INTERJECTION: &str =
    "[A pessoa escreveu isto enquanto trabalhavas — tem-no em conta a partir de agora:]";

/// H7: the web searches the server ran inside a response, as the UI shows any tool — a `tool_start` with the query
/// and a `tool_result` with the results (title — address), or the error code. They already ran: nothing here
/// runs them, and the blocks stay in the history as they came.
pub fn web_search_events(content: &[Value]) -> Vec<AgentEvent> {
    let mut out = vec![];
    for b in content {
        match b["type"].as_str() {
            Some("server_tool_use") if b["name"] == "web_search" => {
                out.push(AgentEvent::ToolStart {
                    id: b["id"].as_str().unwrap_or_default().to_string(),
                    name: "web_search".into(),
                    input: b["input"].clone(),
                })
            }
            Some("web_search_tool_result") => {
                let id = b["tool_use_id"].as_str().unwrap_or_default().to_string();
                let (is_error, text) = match &b["content"] {
                    Value::Array(results) => {
                        let mut lines = vec![format!("{} resultados", results.len())];
                        lines.extend(results.iter().map(|r| {
                            format!(
                                "- {} — {}",
                                r["title"].as_str().unwrap_or("").trim(),
                                r["url"].as_str().unwrap_or("")
                            )
                        }));
                        (false, lines.join("\n"))
                    }
                    other => (
                        true,
                        text::web_search_failed(
                            other["error_code"]
                                .as_str()
                                .map_or_else(text::unknown_error, String::from),
                        ),
                    ),
                };
                out.push(AgentEvent::ToolResult {
                    id,
                    name: "web_search".into(),
                    is_error,
                    content: text,
                });
            }
            _ => {}
        }
    }
    out
}

/// H7: the tool searches the server ran inside a response, as the UI shows any tool — a `tool_start` of `tool_search`
/// with the query and a `tool_result` with the tools it loaded, or the error code. They already ran: nothing here
/// runs them, and the blocks stay in the history as they came.
pub fn server_tool_events(content: &[Value]) -> Vec<AgentEvent> {
    let mut out = vec![];
    for b in content {
        match b["type"].as_str() {
            Some("server_tool_use") if b["name"] == "tool_search_tool_bm25" => {
                out.push(AgentEvent::ToolStart {
                    id: b["id"].as_str().unwrap_or_default().to_string(),
                    name: "tool_search".into(),
                    input: b["input"].clone(),
                })
            }
            Some("tool_search_tool_result") => {
                let c = &b["content"];
                let (is_error, text) = match c["tool_references"].as_array() {
                    Some(refs) if c["type"] == "tool_search_tool_search_result" => {
                        let names: Vec<&str> = refs
                            .iter()
                            .filter_map(|r| r["tool_name"].as_str())
                            .collect();
                        (
                            false,
                            if names.is_empty() {
                                "nenhuma ferramenta".to_string()
                            } else {
                                format!("{} ferramentas: {}", names.len(), names.join(", "))
                            },
                        )
                    }
                    _ => (
                        true,
                        text::tool_search_failed(
                            c["error_code"]
                                .as_str()
                                .map_or_else(text::unknown_error, String::from),
                        ),
                    ),
                };
                out.push(AgentEvent::ToolResult {
                    id: b["tool_use_id"].as_str().unwrap_or_default().to_string(),
                    name: "tool_search".into(),
                    is_error,
                    content: text,
                });
            }
            _ => {}
        }
    }
    out
}

fn add_usage(t: &mut Usage, u: &Usage) {
    t.input_tokens += u.input_tokens;
    t.output_tokens += u.output_tokens;
    t.cache_read_input_tokens += u.cache_read_input_tokens;
    t.cache_creation_input_tokens += u.cache_creation_input_tokens;
    t.cache_creation_1h_input_tokens += u.cache_creation_1h_input_tokens;
    t.web_search_requests += u.web_search_requests;
}

/// Corta um resultado demasiado grande, mantendo o início e o fim, e diz ao modelo como
/// pedir menos de cada vez.
pub fn clip(s: String) -> String {
    clip_to(s, MAX_RESULT_CHARS)
}

pub fn clip_to(s: String, max: usize) -> String {
    let n = s.chars().count();
    if n <= max {
        return s;
    }
    let head: String = s.chars().take(max * 4 / 5).collect();
    let tail: String = s.chars().skip(n - max / 5).collect();
    format!(
        "{head}\n…[resultado truncado: {} de {n} caracteres omitidos do meio. Pede menos de cada \
         vez: `read` com offset/limit, `grep` com path/glob ou mode=\"count\", ou filtra a saída do \
         comando (`| tail -n 80`, `| grep erro`)]…\n{tail}",
        n - max
    )
}

impl Agent {
    pub fn new(
        provider: Arc<dyn Provider>,
        tools: Vec<Arc<dyn Tool>>,
        cfg: AgentConfig,
        ctx: ToolCtx,
    ) -> Self {
        Agent {
            provider,
            tools,
            cfg,
            ctx,
            sleep: Arc::new(std::thread::sleep),
            checkpoints: None,
            hooks: None,
            hunks: None,
            advisor: None,
            anchor: None,
            journal: None,
            has_checkpoint: AtomicBool::new(false),
            last_prompt: Default::default(),
            inbox: Default::default(),
        }
    }

    /// As definições das ferramentas tal como vão em cada pedido (pela ordem fixa da sessão).
    pub fn tool_defs(&self) -> Vec<crate::provider::ToolDef> {
        self.tools.iter().map(|x| x.def()).collect()
    }

    /// Substitui a espera entre repetições (testes).
    pub fn with_sleeper(mut self, f: impl Fn(Duration) + Send + Sync + 'static) -> Self {
        self.sleep = Arc::new(f);
        self
    }

    fn cancelled(&self) -> bool {
        self.ctx.cancel.load(Ordering::Relaxed)
    }

    fn request(
        &self,
        t: &Transcript,
        max_tokens: u32,
        resume_paused: bool,
        pending: Option<(&str, usize)>,
    ) -> Request {
        Request {
            model: self.cfg.model.clone(),
            system: self.cfg.system.clone(),
            messages: request_view(t.messages(), pending),
            tools: self.tools.iter().map(|x| x.def()).collect(),
            max_tokens,
            effort: self.cfg.effort,
            thinking: self.cfg.thinking,
            fallbacks: self.cfg.fallbacks,
            resume_paused,
            compaction: self.cfg.compaction,
            compaction_at: self.cfg.compaction_at,
            cache_ttl: self.cfg.cache_ttl,
            web_search: self.cfg.web_search,
            deferred: self.cfg.deferred.clone(),
        }
    }

    /// Um pedido ao modelo, com repetição se o stream falhar a meio.
    fn ask(
        &self,
        req: &Request,
        events: &mut dyn FnMut(AgentEvent),
        mut tracker: Option<&mut HunkTracker>,
    ) -> Result<Response, ProviderError> {
        let mut attempt = 0;
        loop {
            let cancel = self.ctx.cancel.clone();
            let r = self.provider.stream(req, &mut |e| {
                if let Some(t) = tracker.as_deref_mut() {
                    t.on_stream(&e, events);
                }
                events(AgentEvent::Stream { event: e });
                !cancel.load(Ordering::Relaxed)
            });
            let retryable = match &r {
                Err(ProviderError::Stream { kind, .. }) => {
                    matches!(
                        kind.as_str(),
                        "overloaded_error" | "api_error" | "rate_limit_error"
                    )
                }
                Err(ProviderError::Transport(_)) | Err(ProviderError::Protocol(_)) => true,
                _ => false,
            };
            if !retryable || attempt >= MID_STREAM_RETRIES || self.cancelled() {
                return r;
            }
            let reason = r.err().map(|e| e.to_string()).unwrap_or_default();
            if let Some(t) = tracker.as_deref_mut() {
                t.discard(
                    RejectedBy::Cancel,
                    "the response was interrupted and is being repeated",
                    events,
                );
            }
            attempt += 1;
            events(AgentEvent::Retrying { attempt, reason });
            (self.sleep)(retry::backoff(attempt - 1, None));
        }
    }

    /// H5b: the summary of `messages[..cut]` (as a request would send them), by the session's own model, with no
    /// stream to the UI. `None` when the model gave no text. It is a request like the others: its tokens go into `turn`
    /// and to the UI, or the cost and the limits of the turn would miss the dearest prompt of a long conversation.
    fn summarize(
        &self,
        messages: &[Message],
        cut: usize,
        keep: Option<&str>,
        turn: &mut Usage,
        events: &mut dyn FnMut(AgentEvent),
    ) -> Result<Option<String>, ProviderError> {
        let mut msgs = request_view(&messages[..cut], None);
        // H7: what the project's `pre_compact` hooks say the summary must keep
        let ask = match keep {
            Some(k) => {
                format!("{SUMMARY_REQUEST}\n\nThe project also asks the summary to keep:\n{k}")
            }
            None => SUMMARY_REQUEST.to_string(),
        };
        match msgs.last_mut() {
            Some(m) if m.role == Role::User => m.content.push(json!({"type": "text", "text": ask})),
            _ => msgs.push(Message::user_text(ask)),
        }
        let req = Request {
            model: self.cfg.model.clone(),
            system: self.cfg.system.clone(),
            messages: msgs,
            tools: self.tools.iter().map(|x| x.def()).collect(),
            max_tokens: 8_000.min(self.cfg.max_tokens.max(2_000)),
            effort: self.cfg.effort,
            thinking: self.cfg.thinking,
            fallbacks: self.cfg.fallbacks,
            resume_paused: false,
            compaction: false,
            compaction_at: None,
            cache_ttl: self.cfg.cache_ttl,
            web_search: self.cfg.web_search,
            deferred: self.cfg.deferred.clone(),
        };
        let cancel = self.ctx.cancel.clone();
        let r = self
            .provider
            .stream(&req, &mut |_| !cancel.load(Ordering::Relaxed))?;
        add_usage(turn, &r.usage);
        events(AgentEvent::Usage {
            request: r.usage,
            turn: *turn,
        });
        let text = Message::assistant(r.content).text();
        Ok((!text.trim().is_empty()).then(|| {
            let text = text.trim();
            match self.anchor.as_ref().and_then(|a| a()) {
                Some(a) => format!("{text}\n\n{a}"),
                None => text.to_string(),
            }
        }))
    }

    /// H5b: compacts before the next request when the last one passed the limit: `Some((summary, cut))` to send
    /// with it (and to keep in the answer), or `None` (not needed, nothing to cut, or the summary failed — said).
    fn maybe_compact(
        &self,
        t: &Transcript,
        turn: &mut Usage,
        events: &mut dyn FnMut(AgentEvent),
    ) -> Option<(String, usize)> {
        let limit = self.cfg.client_compaction_at?;
        let last = self.last_prompt.load(Ordering::Relaxed);
        if last < limit {
            return None;
        }
        let cut = compaction_cut(t.messages())?;
        if latest_compaction(t.messages()).is_some_and(|(_, _, j)| j >= cut) {
            return None; // nothing new since the last compaction
        }
        let keep = match self.pre_compact("auto", events) {
            Ok(k) => k,
            Err(why) => {
                events(AgentEvent::Notice {
                    text: text::compaction_postponed(why),
                });
                return None;
            }
        };
        match self.summarize(t.messages(), cut, keep.as_deref(), turn, events) {
            Ok(Some(s)) => {
                self.last_prompt.store(0, Ordering::Relaxed);
                events(AgentEvent::Notice {
                    text: text::compacted_start(cut, last / 1000),
                });
                Some((s, cut))
            }
            Ok(None) => {
                events(AgentEvent::Notice {
                    text: text::compaction_empty(),
                });
                None
            }
            Err(e) => {
                events(AgentEvent::Notice {
                    text: text::compaction_failed(e),
                });
                None
            }
        }
    }

    /// H7: the project's `pre_compact` hooks: `Ok(what to keep)`, or `Err(why)` when one asks to wait.
    fn pre_compact(
        &self,
        trigger: &str,
        events: &mut dyn FnMut(AgentEvent),
    ) -> Result<Option<String>, String> {
        let Some(h) = &self.hooks else {
            return Ok(None);
        };
        let (outcome, notes) = h.pre_compact(trigger);
        for text in notes {
            events(AgentEvent::Notice { text });
        }
        match outcome {
            crate::hooks::PromptOutcome::Allow(keep) => Ok(keep),
            crate::hooks::PromptOutcome::Block(why) => Err(why),
        }
    }

    /// H5b, `/compact`: summarizes the whole conversation now (the providers without server compaction). The
    /// transcript gets an assistant message with the summary's block; the next request starts from it.
    pub fn compact_now(
        &self,
        t: &mut Transcript,
        events: &mut dyn FnMut(AgentEvent),
    ) -> Result<TurnOutcome, AgentError> {
        let outcome = TurnOutcome::Done { truncated: false };
        if self.cfg.client_compaction_at.is_none() {
            events(AgentEvent::Notice {
                text: text::compaction_on_server(),
            });
            events(AgentEvent::Done {
                outcome: outcome.clone(),
            });
            return Ok(outcome);
        }
        let n = t.len();
        if latest_compaction(t.messages()).is_some_and(|(i, _, _)| i + 1 == n) || n == 0 {
            events(AgentEvent::Notice {
                text: text::nothing_to_compact(),
            });
            events(AgentEvent::Done {
                outcome: outcome.clone(),
            });
            return Ok(outcome);
        }
        let keep = match self.pre_compact("manual", events) {
            Ok(k) => k,
            Err(why) => {
                events(AgentEvent::Notice {
                    text: text::compaction_refused(why),
                });
                events(AgentEvent::Done {
                    outcome: outcome.clone(),
                });
                return Ok(outcome);
            }
        };
        let summary = self
            .summarize(
                t.messages(),
                n,
                keep.as_deref(),
                &mut Usage::default(),
                events,
            )
            .map_err(AgentError::Provider)?
            .ok_or_else(|| AgentError::UnexpectedStop("the summary came back empty".into()))?;
        t.push(Message::assistant(vec![
            json!({"type": COMPACTION_BLOCK, "summary": summary, "keep_from": n}),
            json!({"type": "text", "text": "(contexto compactado: a conversa até aqui está resumida)"}),
        ]));
        self.last_prompt.store(0, Ordering::Relaxed);
        events(AgentEvent::Notice {
            text: text::compacted(n),
        });
        events(AgentEvent::Done {
            outcome: outcome.clone(),
        });
        Ok(outcome)
    }

    /// Corre um turno: acrescenta `user` (se houver) e conversa com o modelo até ele
    /// terminar. `approve` decide cada chamada de ferramenta, pela ordem pedida.
    pub fn run_turn(
        &self,
        transcript: &mut Transcript,
        user: Option<Message>,
        events: &mut dyn FnMut(AgentEvent),
        approve: &mut dyn FnMut(&PendingCall) -> Decision,
    ) -> Result<TurnOutcome, AgentError> {
        match user {
            Some(m) => transcript.push(m),
            None if matches!(
                transcript.last().map(|m| m.role),
                Some(Role::User | Role::System)
            ) => {}
            None => return Err(AgentError::NothingToContinue),
        }
        let by_name: HashMap<&str, &Arc<dyn Tool>> =
            self.tools.iter().map(|t| (t.name(), t)).collect();
        let mut turn = Usage::default();
        let mut resume_paused = false;
        let mut max_tokens = self.cfg.max_tokens;
        // checkpoint: no máximo um por turno, antes da primeira alteração de ficheiros
        let label = transcript
            .messages()
            .iter()
            .rev()
            .find(|m| m.role == Role::User && !m.text().trim().is_empty())
            .map(|m| m.text())
            .unwrap_or_default();
        let mut turn_state = TurnState {
            label,
            checkpointed: self.has_checkpoint.swap(false, Ordering::SeqCst),
            why: HashMap::new(),
            repeats: Default::default(),
        };
        let mut pending: Option<(String, usize)> = None;
        let mut tracker = self
            .hunks
            .as_ref()
            .map(|f| HunkTracker::new(&self.ctx.root, f.clone()));

        for _ in 0..self.cfg.max_iterations {
            if self.cancelled() {
                return Ok(self.finish(TurnOutcome::Cancelled, events, &mut tracker, approve));
            }
            if let Some(save) = &self.journal {
                save(transcript);
            }
            // H5b: a compaction found now stays pending until its answer arrives (it goes into that message)
            if pending.is_none() {
                pending = self.maybe_compact(transcript, &mut turn, events);
            }
            let req = self.request(
                transcript,
                max_tokens,
                resume_paused,
                pending.as_ref().map(|(s, j)| (s.as_str(), *j)),
            );
            resume_paused = false;
            let resp = match self.ask(&req, events, tracker.as_mut()) {
                Ok(r) => r,
                Err(ProviderError::Cancelled) => {
                    return Ok(self.finish(TurnOutcome::Cancelled, events, &mut tracker, approve))
                }
                Err(e) => {
                    drop_hunks(&mut tracker, "the request to the model failed", events);
                    return Err(AgentError::Provider(e));
                }
            };
            add_usage(&mut turn, &resp.usage);
            let u = &resp.usage;
            self.last_prompt.store(
                u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens,
                Ordering::Relaxed,
            );
            let mut resp = resp;
            let answered = matches!(
                resp.stop_reason,
                StopReason::EndTurn
                    | StopReason::StopSequence
                    | StopReason::ToolUse
                    | StopReason::PauseTurn
                    | StopReason::Compaction
            ) || (resp.stop_reason == StopReason::MaxTokens
                && !resp.content.iter().any(|b| b["type"] == "tool_use"));
            if answered {
                if let Some((summary, j)) = pending.take() {
                    resp.content.insert(
                        0,
                        json!({"type": COMPACTION_BLOCK, "summary": summary, "keep_from": j}),
                    );
                }
            }
            events(AgentEvent::Usage {
                request: resp.usage,
                turn,
            });
            if !resp.model.is_empty() && resp.model != self.cfg.model {
                events(AgentEvent::ServedBy {
                    model: resp.model.clone(),
                });
            }
            if resp.stop_reason != StopReason::Refusal {
                web_search_events(&resp.content)
                    .into_iter()
                    .chain(server_tool_events(&resp.content))
                    .collect::<Vec<_>>()
                    .into_iter()
                    .for_each(&mut *events);
            }
            let has_tools = resp.content.iter().any(|b| b["type"] == "tool_use");

            match resp.stop_reason {
                StopReason::Refusal => {
                    // pode trazer um tool_use cortado: não entra no histórico, nada corre
                    let details = resp.stop_details.clone();
                    return Ok(self.finish(
                        TurnOutcome::Refused { details },
                        events,
                        &mut tracker,
                        approve,
                    ));
                }
                StopReason::MaxTokens if has_tools => {
                    drop_hunks(&mut tracker, "the response was cut short", events);
                    if max_tokens >= self.cfg.max_tokens_ceiling {
                        return Err(AgentError::MaxTokensExhausted);
                    }
                    max_tokens = self.cfg.max_tokens_ceiling; // repete com mais espaço, sem anexar
                    continue;
                }
                StopReason::MaxTokens => {
                    transcript.push(Message::assistant(resp.content));
                    return Ok(self.finish(
                        TurnOutcome::Done { truncated: true },
                        events,
                        &mut tracker,
                        approve,
                    ));
                }
                StopReason::EndTurn | StopReason::StopSequence => {
                    transcript.push(Message::assistant(resp.content));
                    // H7: the person wrote while the model answered: the turn goes on with it
                    let late = self.interjections(events);
                    if !late.is_empty() {
                        transcript.push(Message {
                            role: Role::User,
                            content: late,
                        });
                        continue;
                    }
                    return Ok(self.finish(
                        TurnOutcome::Done { truncated: false },
                        events,
                        &mut tracker,
                        approve,
                    ));
                }
                StopReason::PauseTurn | StopReason::Compaction => {
                    transcript.push(Message::assistant(resp.content));
                    resume_paused = true;
                    continue;
                }
                StopReason::ToolUse => {
                    let invalid: HashMap<String, String> =
                        resp.invalid_tool_inputs.iter().cloned().collect();
                    turn_state.why = call_reasons(&resp.content);
                    // the server summarized the start of the conversation inside this response
                    let compacted = resp.content.iter().any(|b| b["type"] == "compaction");
                    let mut content = resp.content;
                    repair_inputs(&mut content, &by_name, &invalid);
                    let msg = Message::assistant(content);
                    let calls = msg.tool_uses();
                    transcript.push(msg);
                    let results = self.run_tools(
                        &calls,
                        &invalid,
                        &by_name,
                        events,
                        approve,
                        &mut turn_state,
                        tracker.as_mut(),
                    );
                    let mut answer = Message::tool_results(&results);
                    if compacted {
                        if let Some(a) = self.anchor.as_ref().and_then(|a| a()) {
                            answer.content.push(json!({"type": "text", "text": a}));
                        }
                    }
                    // H7: what the person wrote meanwhile goes with the results
                    let said = self.interjections(events);
                    if !said.is_empty() {
                        // the person changed something or asks for another go: the count starts again
                        turn_state.repeats = Default::default();
                    }
                    answer.content.extend(said);
                    transcript.push(answer);
                    if self.cancelled() {
                        return Ok(self.finish(
                            TurnOutcome::Cancelled,
                            events,
                            &mut tracker,
                            approve,
                        ));
                    }
                    if let Some((tool, times)) = turn_state.repeats.stuck() {
                        return Ok(self.finish(
                            TurnOutcome::Stuck { tool, times },
                            events,
                            &mut tracker,
                            approve,
                        ));
                    }
                    max_tokens = self.cfg.max_tokens;
                }
                StopReason::Other(s) => {
                    drop_hunks(&mut tracker, "the model stopped unexpectedly", events);
                    return Err(AgentError::UnexpectedStop(s));
                }
            }
        }
        Ok(self.finish(TurnOutcome::IterationLimit, events, &mut tracker, approve))
    }

    /// The project's `post_tool` hooks after a call that ran: their feedback (exit 2) goes with the result,
    /// and (W1) what they write in the project goes back through the editor, like a `bash`'s.
    fn post_hooks(
        &self,
        call: &crate::types::ToolUse,
        out: &mut ToolOutput,
        tracker: Option<&mut HunkTracker>,
        approve: &mut dyn FnMut(&PendingCall) -> Decision,
        events: &mut dyn FnMut(AgentEvent),
    ) {
        let Some(h) = &self.hooks else { return };
        let commands = h.post_commands(&call.name);
        if commands.is_empty() {
            return;
        }
        let before = match (&tracker, &self.hunks) {
            (Some(_), Some(_)) => crate::bash_review::Before::capture(&self.ctx.root),
            _ => None,
        };
        let (feedback, notes) = h.post_tool(&call.name, &call.input, &out.content, out.is_error);
        for text in notes {
            events(AgentEvent::Notice { text });
        }
        if let Some(fb) = feedback {
            out.content.push_str(&crate::text::hook_feedback(&fb));
        }
        if let (Some(before), Some(t), Some(files)) = (before, tracker, self.hunks.as_deref()) {
            let writer = crate::bash_review::Writer::Hook;
            if let Some((reviewed, kept)) = review_writes(
                &before,
                &format!("{}~h", call.id),
                writer,
                &commands.join(" ; "),
                t,
                files,
                &self.ctx.root,
                approve,
                events,
            ) {
                out.content
                    .push_str(&crate::bash_review::note(writer, &reviewed, &kept));
            }
        }
    }

    /// H7: the messages the person wrote during the turn, taken (each once).
    pub fn take_inbox(&self) -> Vec<String> {
        std::mem::take(&mut *self.inbox.lock().unwrap())
            .into_iter()
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .collect()
    }

    /// H7: the text blocks of the messages taken, and the notice that they entered the turn.
    fn interjections(&self, events: &mut dyn FnMut(AgentEvent)) -> Vec<Value> {
        let got = self.take_inbox();
        if !got.is_empty() {
            events(AgentEvent::Notice {
                text: text::messages_entered(got.len()),
            });
        }
        got.into_iter()
            .map(|t| json!({"type": "text", "text": format!("{INTERJECTION}\n{t}")}))
            .collect()
    }

    fn finish(
        &self,
        outcome: TurnOutcome,
        events: &mut dyn FnMut(AgentEvent),
        tracker: &mut Option<HunkTracker>,
        approve: &mut dyn FnMut(&PendingCall) -> Decision,
    ) -> TurnOutcome {
        // no hunk outlives its turn: the UI must not wait on one
        let reason = match &outcome {
            TurnOutcome::Cancelled => "stopped by the user",
            TurnOutcome::Refused { .. } => "the model refused the response",
            _ => "the turn ended before the change was decided",
        };
        drop_hunks(tracker, reason, events);
        if let (Some(h), TurnOutcome::Done { .. }) = (&self.hooks, &outcome) {
            let commands = h.stop_commands();
            // W1: what a stop hook writes goes back through the editor too
            let before = match (commands.is_empty(), tracker.is_some(), &self.hunks) {
                (false, true, Some(_)) => crate::bash_review::Before::capture(&self.ctx.root),
                _ => None,
            };
            for text in h.stop() {
                events(AgentEvent::Notice { text });
            }
            if let (Some(before), Some(t), Some(files)) =
                (before, tracker.as_mut(), self.hunks.as_deref())
            {
                let stamp = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_nanos())
                    .unwrap_or_default();
                if let Some((reviewed, kept)) = review_writes(
                    &before,
                    &format!("stop-{stamp}~h"),
                    crate::bash_review::Writer::Hook,
                    &commands.join(" ; "),
                    t,
                    files,
                    &self.ctx.root,
                    approve,
                    events,
                ) {
                    events(AgentEvent::Notice {
                        text: crate::bash_review::hook_notice("stop", &reviewed, &kept),
                    });
                }
            }
        }
        events(AgentEvent::Done {
            outcome: outcome.clone(),
        });
        outcome
    }

    /// Valida, pede aprovação e executa as chamadas de um turno. Devolve um resultado
    /// por chamada, pela ordem original.
    #[allow(clippy::too_many_arguments)]
    fn run_tools(
        &self,
        calls: &[crate::types::ToolUse],
        invalid: &HashMap<String, String>,
        by_name: &HashMap<&str, &Arc<dyn Tool>>,
        events: &mut dyn FnMut(AgentEvent),
        approve: &mut dyn FnMut(&PendingCall) -> Decision,
        turn: &mut TurnState,
        mut tracker: Option<&mut HunkTracker>,
    ) -> Vec<ToolResult> {
        // 1) validação + aprovação (sequencial: a UI pergunta uma de cada vez)
        let mut out: Vec<Option<ToolOutput>> = vec![None; calls.len()];
        let mut runnable: Vec<(usize, Arc<dyn Tool>)> = vec![];
        let mut ran = vec![false; calls.len()];
        let mut repeated = vec![false; calls.len()];
        // calls whose accepted hunks are applied instead of running the tool
        let mut hunk_jobs: HashMap<usize, HunkJob> = HashMap::new();
        for (i, c) in calls.iter().enumerate() {
            if self.cancelled() {
                out[i] = Some(ToolOutput::err(text::cancelled_before()));
                continue;
            }
            if let Some(raw) = invalid.get(&c.id) {
                out[i] = Some(ToolOutput::err(json!({ "INVALID_JSON": raw }).to_string()));
                continue;
            }
            let Some(tool) = by_name.get(c.name.as_str()) else {
                out[i] = Some(ToolOutput::err(text::unknown_tool(&c.name)));
                continue;
            };
            if let Err(e) = schema::validate(&tool.input_schema(), &c.input) {
                out[i] = Some(ToolOutput::err(text::invalid_input(e)));
                continue;
            }
            // the same call failed too many times: neither run nor asked about again
            if let Some(why) = turn.repeats.refuse(&c.name, &c.input) {
                out[i] = Some(ToolOutput::err(why));
                repeated[i] = true;
                continue;
            }
            // a question that only repeats the request stops the work with nothing to decide: refused, and the
            // model is told to carry on (the question never reaches the human, nothing is blocked)
            if c.name == crate::tools::flow::ASK_HUMAN
                && crate::tools::flow::echoes_request(
                    crate::tools::flow::only_question(&c.input),
                    &turn.label,
                )
            {
                out[i] = Some(ToolOutput::err(crate::tools::flow::echo_refusal(
                    &turn.label,
                )));
                continue;
            }
            // live hunks: the call's plan (same checks as the tool) before asking
            let plan = match tracker
                .as_deref_mut()
                .and_then(|t| t.take_plan(&c.id, &c.name, &c.input, events))
            {
                Some(Err(e)) => {
                    out[i] = Some(ToolOutput::err(e));
                    continue;
                }
                Some(Ok(p)) => Some(p),
                None => None,
            };
            // H5d: the project's pre_tool hooks decide before the human is asked — a block stops the call here
            let mut hook = None;
            if let Some(h) = &self.hooks {
                let (outcome, notes) = h.pre_tool(&c.name, &c.input);
                for text in notes {
                    events(AgentEvent::Notice { text });
                }
                match outcome {
                    crate::hooks::PreOutcome::Block(why) => {
                        if let (Some(p), Some(t)) = (&plan, tracker.as_deref_mut()) {
                            t.reject(p, RejectedBy::Validation, &why, events);
                        }
                        out[i] = Some(ToolOutput::err(text::blocked_by_hook(why)));
                        continue;
                    }
                    crate::hooks::PreOutcome::Ask(reason) => {
                        hook = Some(HookAdvice::Ask { reason })
                    }
                    crate::hooks::PreOutcome::Approve(reason) => {
                        hook = Some(HookAdvice::Allow { reason })
                    }
                    crate::hooks::PreOutcome::Allow => {}
                }
            }
            let pending = PendingCall {
                id: c.id.clone(),
                name: c.name.clone(),
                input: c.input.clone(),
                read_only: tool.read_only_for(&c.input),
                command: tool.command_preview(&c.input),
                hunks: plan.as_ref().map(|p| p.ids()).unwrap_or_default(),
                hook,
                why: turn.why.get(&c.id).cloned(),
            };
            let allowed: Result<(), (DeniedBy, String)> = match (approve(&pending), plan) {
                (Decision::Deny(denied_by, why), plan) => {
                    if let (Some(p), Some(t)) = (&plan, tracker.as_deref_mut()) {
                        let by = if self.cancelled() {
                            RejectedBy::Cancel
                        } else {
                            denied_by.rejected_by()
                        };
                        t.reject(p, by, &why, events);
                    }
                    Err((denied_by, why))
                }
                (Decision::Allow, Some(plan)) => {
                    let accepted = plan.ids().into_iter().collect();
                    hunk_jobs.insert(
                        i,
                        HunkJob {
                            plan,
                            accepted,
                            reasons: HashMap::new(),
                            provisional: false,
                        },
                    );
                    Ok(())
                }
                (Decision::Allow, None) => Ok(()),
                (
                    Decision::Hunks {
                        accepted,
                        rejected,
                        provisional,
                    },
                    Some(plan),
                ) => {
                    hunk_jobs.insert(
                        i,
                        HunkJob {
                            plan,
                            accepted: accepted.into_iter().collect(),
                            reasons: rejected.into_iter().collect(),
                            provisional,
                        },
                    );
                    Ok(())
                }
                // a per-hunk answer for a call without hunks: all or nothing
                (
                    Decision::Hunks {
                        accepted, rejected, ..
                    },
                    None,
                ) => {
                    if accepted.is_empty() {
                        Err((
                            DeniedBy::Human,
                            rejected
                                .into_iter()
                                .next()
                                .map(|(_, r)| r)
                                .unwrap_or_else(|| "recusado".into()),
                        ))
                    } else {
                        Ok(())
                    }
                }
            };
            match allowed {
                Ok(()) => runnable.push((i, Arc::clone(tool))),
                Err((by, why)) => {
                    out[i] = Some(ToolOutput::err(match by {
                        DeniedBy::Human => text::denied_by_person(why),
                        // dizer que foi o humano mandava o modelo pedir outra vez em vez de
                        // seguir o caminho que a própria recusa indica
                        DeniedBy::Rule => text::denied_by_rule(why),
                    }));
                }
            }
        }

        // 2) execução: grupos consecutivos de leituras em paralelo, mutações em série
        let mut k = 0;
        while k < runnable.len() {
            if self.cancelled() {
                for (i, _) in &runnable[k..] {
                    out[*i] = Some(ToolOutput::err(text::cancelled_before()));
                }
                break;
            }
            let ro = runnable[k].1.read_only_for(&calls[runnable[k].0].input);
            let end = if ro {
                runnable[k..]
                    .iter()
                    .position(|(i, t)| !t.read_only_for(&calls[*i].input))
                    .map(|p| k + p)
                    .unwrap_or(runnable.len())
            } else {
                k + 1
            };
            if !turn.checkpointed && runnable[k..end].iter().any(|(_, t)| t.mutates_files()) {
                turn.checkpointed = true;
                if let Some(cps) = &self.checkpoints {
                    match cps.snapshot(&turn.label) {
                        Ok(cp) => events(AgentEvent::Checkpoint {
                            id: cp.id,
                            label: cp.label,
                        }),
                        Err(e) => events(AgentEvent::Notice {
                            text: text::checkpoint_failed(e),
                        }),
                    }
                }
            }
            for (i, t) in &runnable[k..end] {
                events(AgentEvent::ToolStart {
                    id: calls[*i].id.clone(),
                    name: t.name().to_string(),
                    input: calls[*i].input.clone(),
                });
            }
            let group = &runnable[k..end];
            // E1/W1: with live hunks, the tree before a call that runs a process (`bash`, `run_tests`, `lint`,
            // an MCP tool) — what it writes goes back through the editor
            let bash_before = if group.len() == 1
                && group[0].1.writes_by_process()
                && self.hunks.is_some()
                && tracker.is_some()
            {
                crate::bash_review::Before::capture(&self.ctx.root)
            } else {
                None
            };
            let job = if group.len() == 1 {
                hunk_jobs.remove(&group[0].0)
            } else {
                None
            };
            let mut results: Vec<ToolOutput> = if let (Some(job), Some(files)) = (job, &self.hunks)
            {
                let r = crate::hunks::apply(
                    &job.plan,
                    &job.accepted,
                    &job.reasons,
                    job.provisional,
                    files,
                    &self.ctx.root,
                    events,
                );
                if let Some(t) = tracker.as_deref_mut() {
                    t.settle(&job.plan);
                }
                vec![r]
            } else if group.iter().any(|(_, t)| t.reports_progress()) {
                run_observed_group(group, calls, &self.ctx, events)
            } else if group.len() == 1 {
                vec![group[0].1.run(&calls[group[0].0].input, &self.ctx)]
            } else {
                std::thread::scope(|s| {
                    let hs: Vec<_> = group
                        .iter()
                        .map(|(i, t)| {
                            let input = &calls[*i].input;
                            let ctx = &self.ctx;
                            s.spawn(move || t.run(input, ctx))
                        })
                        .collect();
                    hs.into_iter()
                        .map(|h| {
                            h.join()
                                .unwrap_or_else(|_| ToolOutput::err(text::tool_panicked()))
                        })
                        .collect()
                })
            };
            if let (Some(before), Some(t), Some(files)) =
                (bash_before, tracker.as_deref_mut(), self.hunks.as_deref())
            {
                let (call, tool) = (&calls[group[0].0], &group[0].1);
                let writer = crate::bash_review::Writer::of_tool(&call.name);
                let via = tool
                    .command_preview(&call.input)
                    .unwrap_or_else(|| call.name.clone());
                let prefix = format!("{}~", call.id);
                if let Some((reviewed, kept)) = review_writes(
                    &before,
                    &prefix,
                    writer,
                    &via,
                    t,
                    files,
                    &self.ctx.root,
                    approve,
                    events,
                ) {
                    results[0]
                        .content
                        .push_str(&crate::bash_review::note(writer, &reviewed, &kept));
                }
            }
            // the project's post_tool hooks: their feedback goes with the result, what they write through the editor
            for ((i, _), r) in group.iter().zip(results.iter_mut()) {
                self.post_hooks(&calls[*i], r, tracker.as_deref_mut(), approve, events);
            }
            for ((i, _), r) in group.iter().zip(results) {
                out[*i] = Some(r);
                ran[*i] = true;
            }
            k = end;
        }

        // calls that did not get to run (cancelled): their hunks are rejected
        if let Some(t) = tracker {
            t.discard(RejectedBy::Cancel, "the call did not run", events);
        }

        calls
            .iter()
            .zip(out)
            .zip(ran)
            .zip(repeated)
            .map(|(((c, o), ran), repeated)| {
                let mut o = o.unwrap_or_else(|| ToolOutput::err(text::not_run()));
                if !repeated && !self.cancelled() {
                    let changed = by_name
                        .get(c.name.as_str())
                        .is_some_and(|t| !t.read_only_for(&c.input));
                    if let Some(note) = turn
                        .repeats
                        .observe(&c.name, &c.input, &o.content, o.is_error, changed)
                    {
                        o.content.push_str("\n\n");
                        o.content.push_str(&note);
                    }
                }
                // H7: a sub-agent ended — the project's subagent_stop hooks (the post_tool ones ran above, W1)
                if let (true, Some(h), "task") = (ran, &self.hooks, c.name.as_str()) {
                    let role = c.input["role"].as_str().unwrap_or("explorer");
                    let (feedback, notes) = h.subagent_stop(role, &o.content, o.is_error);
                    for text in notes {
                        events(AgentEvent::Notice { text });
                    }
                    if let Some(fb) = feedback {
                        o.content.push_str(&crate::text::hook_feedback(&fb));
                    }
                }
                // S4b: what the host's security analysis says of the lines a write put in a file
                if let (true, false, Some(a)) = (ran, o.is_error, &self.advisor) {
                    if let Some(note) = a(&c.name, &c.input) {
                        o.content.push_str("\n\n");
                        o.content.push_str(&note);
                    }
                }
                let max = if c.name == "read" {
                    MAX_RESULT_CHARS
                } else {
                    self.cfg.max_result_chars
                };
                let content = clip_to(o.content, max);
                events(AgentEvent::ToolResult {
                    id: c.id.clone(),
                    name: c.name.clone(),
                    is_error: o.is_error,
                    content: content.clone(),
                });
                ToolResult {
                    tool_use_id: c.id.clone(),
                    content,
                    is_error: o.is_error,
                    // H5c: a result's images go back inside its `tool_result` (a refused call has none)
                    images: o.images,
                }
            })
            .collect()
    }
}

/// Corre um grupo em que alguma ferramenta conta o progresso: cada chamada numa thread, e o
/// progresso chega por um canal que esta thread despeja em `events` enquanto elas correm (o
/// `events` não atravessa threads). Os resultados voltam pela ordem do grupo.
fn run_observed_group(
    group: &[(usize, Arc<dyn Tool>)],
    calls: &[crate::types::ToolUse],
    ctx: &ToolCtx,
    events: &mut dyn FnMut(AgentEvent),
) -> Vec<ToolOutput> {
    let (tx, rx) = std::sync::mpsc::channel::<AgentEvent>();
    std::thread::scope(|s| {
        let hs: Vec<_> = group
            .iter()
            .map(|(i, t)| {
                let input = &calls[*i].input;
                let call = calls[*i].id.clone();
                let tx = tx.clone();
                s.spawn(move || {
                    let progress = move |step: SubagentStep| {
                        let _ = tx.send(AgentEvent::Subagent {
                            call: call.clone(),
                            step,
                        });
                    };
                    t.run_observed(input, ctx, &progress)
                })
            })
            .collect();
        drop(tx);
        // termina quando todas as threads acabam (e largam o seu `tx`)
        for e in rx {
            events(e);
        }
        hs.into_iter()
            .map(|h| {
                h.join()
                    .unwrap_or_else(|_| ToolOutput::err(text::tool_panicked()))
            })
            .collect()
    })
}

/// What [`review_writes`] did: each reviewed file's outcome, and the files kept as they were written.
type Reviewed = (Vec<String>, Vec<(String, crate::bash_review::Kept)>);

/// E1/W1: what a call or a hook wrote in the project's text files is put back and proposed as hunks, one
/// review per file (a `write` call `<prefix>n` for the policy, the host and the editor, with `via` — the
/// command, the tool or the hook — and `via_kind`); only what the human accepts is written. Returns what
/// happened to each reviewed file and the files kept as they were written (`None`: nothing changed).
#[allow(clippy::too_many_arguments)]
fn review_writes(
    before: &crate::bash_review::Before,
    prefix: &str,
    writer: crate::bash_review::Writer,
    via: &str,
    tracker: &mut HunkTracker,
    files: &crate::tools::FileState,
    root: &std::path::Path,
    approve: &mut dyn FnMut(&PendingCall) -> Decision,
    events: &mut dyn FnMut(AgentEvent),
) -> Option<Reviewed> {
    use crate::bash_review as br;
    let mut changes = br::changes(before, root)?;
    let mut reviewed = br::refuse_brief(&mut changes, root);
    let sorted = br::sort(changes);
    if sorted.review.is_empty() && sorted.kept.is_empty() && reviewed.is_empty() {
        return None;
    }
    // every file goes back first: nothing of the writer's is on disk while the human decides (I1)
    let mut back = vec![];
    for (path, old, new) in sorted.review {
        let abs = match crate::sandbox::resolve(root, &path) {
            Ok(a) => a,
            Err(e) => {
                reviewed.push(format!("{path}: {e}"));
                continue;
            }
        };
        match br::restore(&abs, old.as_deref()) {
            Ok(()) => back.push((path, abs, old, new)),
            Err(e) => reviewed.push(format!(
                "{path}: não foi possível repô-lo ({e}); ficou como foi escrito"
            )),
        }
    }
    for (n, (path, abs, old, new)) in back.into_iter().enumerate() {
        let id = format!("{prefix}{}", n + 1);
        let plan = tracker.propose(&id, &abs, old.as_deref(), &new, events);
        let pending = PendingCall {
            id,
            name: "write".into(),
            // `via`: who wrote it (the host says so in the review)
            input: json!({ "path": path, "content": new, "via": via, "via_kind": writer.kind() }),
            read_only: false,
            command: None,
            hunks: plan.ids(),
            hook: None,
            why: None,
        };
        let (accepted, reasons, provisional) = match approve(&pending) {
            Decision::Allow => (plan.ids().into_iter().collect(), HashMap::new(), false),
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
                tracker.reject(&plan, by.rejected_by(), &why, events);
                reviewed.push(format!("{path}: recusado, ficou como estava ({why})"));
                continue;
            }
        };
        let r = crate::hunks::apply(&plan, &accepted, &reasons, provisional, files, root, events);
        tracker.settle(&plan);
        reviewed.push(r.content);
    }
    Some((reviewed, sorted.kept))
}

/// Rejects every hunk still open (`by: cancel`).
fn drop_hunks(tracker: &mut Option<HunkTracker>, reason: &str, events: &mut dyn FnMut(AgentEvent)) {
    if let Some(t) = tracker.as_mut() {
        t.discard(RejectedBy::Cancel, reason, events);
    }
}

/// Atalho para hosts: cancela uma sessão (o loop pára no próximo ponto de verificação).
pub fn cancel(flag: &AtomicBool) {
    flag.store(true, Ordering::Relaxed);
}

#[cfg(test)]
mod why_tests {
    use super::call_reasons;
    use serde_json::json;

    #[test]
    fn each_call_gets_the_prose_written_before_it() {
        let content = vec![
            json!({"type": "text", "text": "The cache evicts the newest entry.\n\nI'll fix `pop_back`."}),
            json!({"type": "tool_use", "id": "a", "name": "edit", "input": {}}),
            json!({"type": "tool_use", "id": "b", "name": "edit", "input": {}}),
            json!({"type": "text", "text": "  Now a test that guards it.  "}),
            json!({"type": "tool_use", "id": "c", "name": "write", "input": {}}),
        ];
        let w = call_reasons(&content);
        assert_eq!(
            w["a"],
            "The cache evicts the newest entry. I'll fix `pop_back`."
        );
        // a batch after one explanation shares it
        assert_eq!(w["b"], w["a"]);
        assert_eq!(w["c"], "Now a test that guards it.");
    }

    #[test]
    fn no_prose_no_why_and_a_long_one_is_cut_at_a_word() {
        let w =
            call_reasons(&[json!({"type": "tool_use", "id": "a", "name": "edit", "input": {}})]);
        assert!(w.is_empty());
        let long = "word ".repeat(200);
        let w = call_reasons(&[
            json!({"type": "text", "text": long}),
            json!({"type": "tool_use", "id": "a", "name": "edit", "input": {}}),
        ]);
        assert!(w["a"].ends_with('…'));
        assert!(w["a"].chars().count() <= 401);
        assert!(!w["a"].contains("wor…"));
    }
}
