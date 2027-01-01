//! Caso de uso «agente Co-Dev v2» — **independente de Tauri** (ADR-0003, F1).
//!
//! Gere as sessões do loop de agente do crate `tutor-agent`: cada sessão tem o seu
//! histórico (append-only), a sua flag de cancelamento e as aprovações pendentes. O
//! adaptador IPC (`commands::codev_agent`) só põe isto numa thread e traduz os eventos
//! para o Tauri; a regra de aprovação vive aqui.
//!
//! Estado: ferramentas reais (F2) e permissões decididas aqui, no backend (F3): a
//! `tutor_agent::permissions::Policy` (modo da modebar + regras do projecto/utilizador +
//! piso de segurança) decide cada chamada; só o que ela manda perguntar chega à UI, com a
//! razão e a regra que «permitir sempre» gravaria.

use std::cell::RefCell;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use tutor_agent::anthropic::{self, Anthropic, Config};
use tutor_agent::checkpoint::{Checkpoint, Checkpoints};
use tutor_agent::context::ReplyLang;
use tutor_agent::extensions::{self, Command as ProjectCommand, Skill};
use tutor_agent::hooks::{Hooks, HOOKS_FILE};
use tutor_agent::hunks::{self, Check, RejectedBy, ValidationStatus};
use tutor_agent::mcp::{self, McpTool};
use tutor_agent::openai::{self, OpenAiCompat};
use tutor_agent::permissions::{Gates, Mode, Origin, Policy, Rules, Verdict};
use tutor_agent::redact::Redactor;
use tutor_agent::session::{self, HistoryItem, SessionLog, SessionMeta, SessionSummary};
use tutor_agent::tools::flow::SubagentSpec;
use tutor_agent::tools::{agent_tools, FileState, FlowState, ToolsetOptions, TOOLSET_VERSION};
use tutor_agent::{trust, Tool};
use tutor_agent::{
    Agent, AgentConfig, AgentError, AgentEvent, CacheTtl, Decision, DeniedBy, Effort, Message,
    PendingCall, Provider, SystemBlock, ToolCtx, Transcript, TurnOutcome,
};

mod file_claims;
use file_claims::{bash_claims, claim_gate, release_claim, WRITERS};
pub(crate) use file_claims::{claim_abandoned, claim_scope};

/// Um pedido de aprovação à espera: o canal onde a UI responde e a regra sugerida.
type Pending = (mpsc::Sender<Decision>, Option<String>);

/// Com que configuração abrir uma sessão (args do `codev_agent_start`).
#[derive(Clone, Default)]
pub struct StartSpec {
    pub root: String,
    pub model: Option<String>,
    pub effort: Option<String>,
    /// Comandos de verificação detectados pela UI (`features/codev/domain/project-commands`).
    pub test_cmd: Option<String>,
    pub lint_cmd: Option<String>,
    /// Modo da modebar (`manual`/`assist`/`auto`; desconhecido → Manual, falha fechada).
    pub mode: Option<String>,
    /// Retomar a sessão gravada com este id (o prefixo do pedido vem do ficheiro, tal como
    /// foi gravado; `model`/`effort`/`test_cmd`/`lint_cmd` são ignorados).
    pub resume: Option<String>,
    /// Pasta das sessões (por omissão `~/.config/dxtutor/sessions`) — os testes usam outra.
    pub sessions_base: Option<PathBuf>,
    /// Ferramentas do anfitrião (ex.: `lsp_diagnostics`, que vive no Tauri). Entram no
    /// conjunto versão ≥ 3, sempre pela mesma ordem.
    pub host_tools: Vec<Arc<dyn Tool>>,
    /// Ferramentas do anfitrião que só entram no conjunto versão ≥ 4 (ex.: `arch_propose`):
    /// uma sessão gravada antes retoma sem elas (o prefixo do pedido não pode mudar). Desde o
    /// conjunto 9 são as ferramentas de arquitectura: só nas sessões com `architecture`.
    pub host_tools_v4: Vec<Arc<dyn Tool>>,
    /// Ferramentas do anfitrião do conjunto versão ≥ 8 (ex.: `outline`, RF-E04).
    pub host_tools_v8: Vec<Arc<dyn Tool>>,
    /// Toolset 11: as ferramentas das sessões de backlog (`backlog_propose`, `project_propose`),
    /// só nas sessões com `backlog`.
    pub host_tools_v11: Vec<Arc<dyn Tool>>,
    /// Toolset 18: in place of the v11 ones (same position), the backlog tools whose `backlog_propose`
    /// takes what is already built (`done`); only in the sessions with `backlog`.
    pub host_tools_v18: Vec<Arc<dyn Tool>>,
    /// Toolset 13 (H3): the host tools of the sessions of exactly this version (`ide` with its reads).
    pub host_tools_v13: Vec<Arc<dyn Tool>>,
    /// Toolset 14 (H4): in their place from this version (`ide` with the Platform/SRE/DevOps actions).
    pub host_tools_v14: Vec<Arc<dyn Tool>>,
    /// Toolset 20 (E2): in their place from this version (`ide` with the specification's reads, `spec.*`).
    pub host_tools_v20: Vec<Arc<dyn Tool>>,
    /// Toolset 21 (E4): in their place from this version (`ide` with `work.bind`, the guided gate).
    pub host_tools_v21: Vec<Arc<dyn Tool>>,
    /// Toolset 26: in their place from this version (`ide` with `project.next` / `project.start`).
    pub host_tools_v26: Vec<Arc<dyn Tool>>,
    /// E4: no guided gate for this session, whatever the project says — only where nobody can answer it (an
    /// evaluation, a run without a window).
    pub unguided: bool,
    /// Ficheiro de confiança (hooks/MCP do projecto). `None` = nada é confiado (o adaptador
    /// passa `~/.config/dxtutor/trusted.json`).
    pub trust_store: Option<PathBuf>,
    /// Configuração MCP do utilizador (o adaptador passa `~/.config/dxtutor/mcp.json`).
    pub user_mcp: Option<PathBuf>,
    /// Provedor da conversa (`claude`/`codex`/`gemini`/`ollama`, F8). `None` → `claude`.
    /// Numa retoma é ignorado: vale o gravado na sessão.
    pub provider: Option<String>,
    /// Endereço do Ollama (o adaptador passa o das definições/`OLLAMA_HOST`).
    pub ollama_host: Option<String>,
    /// Live hunks (docs/v2/RF-CODEV-STREAM.md, D1): `edit`/`write` stream hunks into the
    /// editor and only accepted hunks are written. Manual and Assist review every hunk;
    /// Auto applies provisionally and validates. Off: the old direct writes.
    pub review_edits: bool,
    /// The Project issue this conversation works on (e.g. opened from the board): accepted
    /// hunks are recorded as its change sets.
    pub issue_key: Option<String>,
    /// The project database where accepted hunks are recorded (`None`: not recorded).
    pub change_log: Option<PathBuf>,
    /// The interface language (`en`, `ptAO`): Co-Dev answers in it. Saved with the session,
    /// so a resume keeps the language it started with. `None` → Portuguese (older UIs).
    pub lang: Option<String>,
    /// Toolset 9: an architecture session (the UI says so when the Architecture Studio is open
    /// or the first request is about architecture): it gets `arch_propose`. The others do not
    /// pay for its ~5 KB definition on every request. Saved with the session (`scopes`).
    pub architecture: bool,
    /// Toolset 11: a backlog session (the UI opens one for `/backlog` and `/project`): it gets
    /// `backlog_propose` and `project_propose`. Saved with the session (`scopes`).
    pub backlog: bool,
    /// Toolset 22 (A1): a debugging session (the UI opens one for `/debug`): it gets the `debug` tool (the real
    /// debugger, inside the sandbox). Saved with the session (`scopes`).
    pub debug: bool,
    /// Toolset 23 (A2): a pricing session (the UI opens one for `/pricing`): it gets the `pricing` tool (measured
    /// facts, the estimate's arithmetic, the check of the estimate's sources). Saved with the session (`scopes`).
    pub pricing: bool,
    /// ADR-0022: a conversation that draws the project's workflows (`/workflow`): it gets `workflow_propose`. Saved
    /// with the session (`scopes`).
    pub workflow: bool,
    /// Where the workflows it proposes are shown (`None`: no window).
    pub workflow_show: Option<crate::workflows::Emit>,
    /// H7: the `preview` tool of the desktop app (it asks the window for a screenshot of a localhost page). `Some`
    /// gives a NEW session the scope `preview` (recorded); a session with the scope resumed without it (the headless
    /// agent) gets [`crate::preview_tool::PreviewTool::headless`], so its tool list stays the same.
    pub preview: Option<Arc<dyn Tool>>,
    /// ADR-0020 L1: the `debugger` tool of the desktop app (it drives the IDE's own debugging session, the one the
    /// person sees). `Some` gives a NEW debugging session (`debug`) the scope `live_debug` (recorded), which takes the
    /// place of the hidden `debug` probe; resumed without it (the headless agent) the session gets
    /// [`crate::live_debug_tool::LiveDebugTool::headless`], so its tool list stays the same.
    pub live_debug: Option<Arc<dyn Tool>>,
    /// H8: the `browser` tool (a Chromium of this machine the agent drives on localhost pages). `true` gives a NEW
    /// session the scope `browser` (recorded); a session with the scope keeps the tool on a resume, with or without
    /// a window (the browser needs none).
    pub browser: bool,
    /// H7: who answers the MCP servers' elicitations (the desktop app shows the form to the person); `None` (the
    /// headless agent, the eval): the capability is not declared.
    pub elicitor: Option<tutor_agent::mcp::elicit::Elicitor>,
    /// H7: the person asked for a long-context conversation (only with Claude): the server compacts at
    /// [`LONG_CONTEXT_COMPACT_AT`] instead of its 150k. Saved with the session (`scopes`).
    pub long_context: bool,
    /// Multi Co-Dev (phase 3): the folder the session works in — the project folder inside a linked
    /// git worktree of `root` on the issue's branch. The adapter resolves it from the app's Co-Dev
    /// worktrees (`tutor_eval::gitwork::codev::find`), never from a path the UI typed; only with
    /// `issue_key`. Ignored on a resume (the saved one counts). `None`: `root` itself, as always.
    pub worktree: Option<PathBuf>,
    /// H1: `Some(false)` runs the agent's commands without the OS sandbox (the tests that need it);
    /// `None`/`Some(true)`: the sandbox, when this machine has it.
    pub sandbox: Option<bool>,
    /// H2: the project of the workspace the session works in (relative to `root`; `None` or `"."`: the whole
    /// workspace). Its test/lint commands replace `test_cmd`/`lint_cmd`, its instruction files join the
    /// root's, and a chat request may change only its files without asking. Ignored on a resume.
    pub project: Option<String>,
    /// H7: the person turned web search on — the session gets Anthropic's web search server tool when its provider
    /// is Claude (the API key's own; never through the organisation's gateway, which may not have it). Saved with the
    /// session (`scopes`); ignored on a resume.
    pub web_search: bool,
    /// The person's choice (on by default in the app): the sub-agents that only investigate (`task` explorer, tester,
    /// architect) run on the provider's light model ([`crate::git_ai::light_model`]). Saved with the session (`scopes`)
    /// when the provider has a lighter model; ignored on a resume.
    pub light_subagents: bool,
    /// The person's cost and performance settings; saved with the session, ignored on a resume.
    pub tuning: session::Tuning,
}

/// The light model of the session's read-only sub-agents: the provider's (Haiku, a Flash) when the session recorded the
/// person's choice and it is not the session's own model.
pub(crate) fn subagent_light_model(meta: &SessionMeta) -> Option<String> {
    if !meta.has_light_subagents() {
        return None;
    }
    let m = crate::git_ai::light_model(&meta.provider, Some(&meta.model));
    (m != meta.model).then_some(m)
}

/// H1: the OS sandbox of a session (`None`: off by the spec, by a trusted project file, or not
/// available on this machine — then a notice says so). A project file that loosens it (network on,
/// sandbox off, a folder outside the project writable) counts only when the person trusted it, as it
/// is — in a worktree, only when its copy is the trusted one byte for byte.
pub(crate) fn session_sandbox(
    root: &Path,
    work_root: &Path,
    spec: &StartSpec,
    notes: &mut Vec<String>,
    web_domains: &mut Vec<String>,
) -> (
    Option<Arc<tutor_agent::os_sandbox::OsSandbox>>,
    Option<tutor_agent::net_proxy::Proxy>,
) {
    use tutor_agent::os_sandbox::{self, SandboxConfig, CONFIG_FILE};
    if spec.sandbox == Some(false) {
        return (None, None);
    }
    let mut cfg = match SandboxConfig::load(work_root) {
        Ok(c) => c.unwrap_or_default(),
        Err(e) => {
            notes.push(text::sandbox_defaults(e));
            SandboxConfig::default()
        }
    };
    if cfg.loosens(work_root) {
        let trusted = spec
            .trust_store
            .as_deref()
            .is_some_and(|st| trust::is_trusted(st, root, CONFIG_FILE))
            && (work_root == root
                || std::fs::read(root.join(CONFIG_FILE)).ok()
                    == std::fs::read(work_root.join(CONFIG_FILE)).ok());
        if !trusted {
            notes.push(text::sandbox_untrusted(CONFIG_FILE));
            cfg = SandboxConfig {
                writable: cfg
                    .writable
                    .into_iter()
                    .filter(|w| !w.contains("..") && !Path::new(w).is_absolute())
                    .collect(),
                ..Default::default()
            };
        }
    }
    // H5a: the trusted list is also what `web_fetch` reads without asking (an untrusted file was reset above)
    if cfg.network.as_deref() == Some("allowlist") {
        *web_domains = cfg.allow_domains.clone();
    }
    if cfg.enabled == Some(false) {
        notes.push(text::sandbox_off(CONFIG_FILE));
        return (None, None);
    }
    match os_sandbox::available() {
        Ok(program) => {
            let home = std::env::var_os("HOME").map(PathBuf::from);
            let runtime = std::env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from);
            let sb = os_sandbox::OsSandbox::for_project(
                &program,
                work_root,
                home.as_deref(),
                runtime.as_deref(),
                &cfg,
            );
            if sb.network {
                notes.push(text::network_on(CONFIG_FILE));
            }
            // H1b: only the allowed domains, through a proxy outside the sandbox
            if cfg.network.as_deref() == Some("allowlist") && !cfg.allow_domains.is_empty() {
                let dir = std::env::temp_dir().join(format!("dxtutor-net-{}", new_id()));
                let allow = tutor_agent::net_proxy::Allowlist::new(&cfg.allow_domains, &[]);
                match (
                    tutor_agent::net_proxy::Proxy::start(&dir, allow),
                    std::env::current_exe(),
                ) {
                    (Ok(proxy), Ok(exe)) => {
                        notes.push(text::network_only(
                            cfg.allow_domains.join(", "),
                            CONFIG_FILE,
                        ));
                        let net = os_sandbox::NetBridge {
                            dir,
                            bridge: vec![exe.into_os_string()],
                            denied: proxy.denied_log(),
                        };
                        return (Some(Arc::new(sb.with_net(net))), Some(proxy));
                    }
                    (Err(e), _) | (_, Err(e)) => {
                        notes.push(text::network_list_failed(CONFIG_FILE, e))
                    }
                }
            }
            (Some(Arc::new(sb)), None)
        }
        Err(why) => {
            notes.push(text::no_sandbox(why));
            (None, None)
        }
    }
}

mod providers;
pub use providers::*;

/// Os servidores MCP desta sessão: os do utilizador e os do projecto, se confiado.
fn mcp_servers(
    root: &Path,
    spec: &StartSpec,
    notes: &mut Vec<String>,
) -> std::collections::BTreeMap<String, mcp::ServerConfig> {
    let mut servers = std::collections::BTreeMap::new();
    let user = spec.user_mcp.clone();
    if let Some(u) = user {
        match mcp::load_config(&u) {
            Ok(m) => servers.extend(m),
            Err(e) => notes.push(e),
        }
    }
    if root.join(mcp::PROJECT_FILE).exists() {
        let store = spec.trust_store.clone();
        if store
            .as_deref()
            .is_some_and(|st| trust::is_trusted(st, root, mcp::PROJECT_FILE))
        {
            match mcp::load_config(&root.join(mcp::PROJECT_FILE)) {
                Ok(m) => servers.extend(m),
                Err(e) => notes.push(e),
            }
        } else {
            notes.push(text::mcp_untrusted(mcp::PROJECT_FILE));
        }
    }
    servers
}

/// O que a UI recebe quando uma chamada precisa de decisão humana.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalRequest {
    pub call: PendingCall,
    /// Porque é que se pergunta (modo, comando desconhecido, perigoso, ficheiro protegido).
    pub reason: String,
    /// Piso de segurança: a UI não oferece «permitir sempre».
    pub dangerous: bool,
    /// A regra que «permitir sempre» gravaria em `.dxtutor/permissions.json`.
    pub suggested_rule: Option<String>,
}

struct Session {
    /// The session's id (claims and the Agent map name it).
    id: String,
    /// The folder that is open (the workspace): roles, permissions, the architect's rules and the
    /// claims are keyed by it. The tools work in `agent.ctx.root` — the same folder, or the session's
    /// worktree (Multi Co-Dev, phase 3).
    project_root: PathBuf,
    /// The folder whose Project (board, issues, budgets) and audit log are this session's: the
    /// workspace's current project (H2, [`board_root`]), or `project_root` without one. File paths
    /// (scopes, change sets, claims) stay relative to `project_root`.
    board_root: PathBuf,
    /// The worktree's project folder when the session works in one (= `agent.ctx.root`).
    worktree: Option<PathBuf>,
    /// The user's trust store (`trusted.json`); «Allow always» keeps its rules beside it, per folder.
    trust_store: Option<PathBuf>,
    /// H2: the project of the workspace (relative), from the session's meta.
    project: Option<String>,
    /// The provider of the conversation (`claude`, `ollama`…), from the session's meta.
    provider: String,
    agent: Agent,
    transcript: Mutex<Transcript>,
    busy: AtomicBool,
    policy: Mutex<Policy>,
    /// tool_use_id → (canal onde a UI responde, regra sugerida para «permitir sempre»)
    pending: Mutex<HashMap<String, Pending>>,
    /// O registo em disco (`None` se não foi possível criá-lo — a sessão funciona na mesma).
    log: Arc<Mutex<Option<SessionLog>>>,
    /// O último modo anunciado ao modelo (mensagem `system` a meio da conversa).
    announced: Mutex<Option<Mode>>,
    /// Modo plano e lista de tarefas (partilhados com as ferramentas e a política).
    flow: FlowState,
    /// The last turn did not get to its end: the next message goes on with its plan ([`course::carry_plan`]).
    interrupted: AtomicBool,
    /// Avisos para o modelo na próxima mensagem (rewind, modo plano) — a conversa nunca é
    /// editada, por isso o que muda entre turnos vai como mensagem `system`.
    notes: Mutex<Vec<String>>,
    /// Avisos do arranque para o humano (MCP que falhou, hooks por confiar…).
    /// H1b: the allowlist proxy of this session's sandbox (stops with the session).
    _net_proxy: Option<tutor_agent::net_proxy::Proxy>,
    startup_notices: Vec<String>,
    /// H7: the MCP servers this session connected, by name — their prompts (`/mcp__…`) and resources (`@mcp:…`)
    mcp_clients: mcp::catalog::Clients,
    /// Live hunks on ([`StartSpec::review_edits`]).
    review_edits: bool,
    /// The project's test/lint commands: Auto mode validates provisional hunks with them.
    checks: Vec<String>,
    /// Which of `checks` is the tests (the other is the lint).
    test_cmd: Option<String>,
    /// Whether each check passed the last time a turn of this session ended with it ([`verify`]).
    last_checks: Mutex<HashMap<String, bool>>,
    /// The person was told that the project has no tests or lint to check a change with.
    told_no_checks: AtomicBool,
    /// W1: the session's OS sandbox — the Auto validation runs the checks in it, like `run_tests`/`lint`.
    sandbox: Option<Arc<tutor_agent::os_sandbox::OsSandbox>>,
    /// tool_use_id → the hunks of a call waiting in `hunk_review`.
    review: Mutex<HashMap<String, Vec<String>>>,
    /// Where accepted hunks are recorded, and for which issue (A5, RF-CODEV-STREAM §9).
    change_log: Option<PathBuf>,
    issue_key: Mutex<Option<String>>,
    /// checkpoint id → how many messages the conversation had when that turn started, so
    /// "Rewind to here" can take the conversation back too (A3, HARNESS-03). Only for the
    /// turns of this run of the app: a resumed session rewinds the files only.
    cp_marks: Mutex<HashMap<u32, usize>>,
    /// The human request of the current turn (RF-G01); «try again» keeps the last one.
    origin: Mutex<Option<Origin>>,
    /// Masks secrets in what is written to disk: session log and audit log (RF-T05).
    redactor: Redactor,
    /// The budget of the current issue request (RF-T03): the tightest of the issue's and the
    /// sprint's, with what was spent before this turn.
    budget: Mutex<Option<Budget>>,
    /// The person's limit for each turn (USD).
    turn_usd: Option<f64>,
    /// ADR-0022: what the workflow the person turned on says for this conversation, when it is news.
    workflow: Option<crate::workflows::Teller>,
    /// Who drove the PairCode session at the last human decision (RF-P04; `None` outside one).
    driver: Mutex<Option<String>>,
    /// RF-A03/A04: tool_use_id → the architect's rules a call under review breaks …
    violating: Mutex<HashMap<String, Vec<tutor_agent::conformance::Violation>>>,
    /// … and → the accepted ADR the architect overrode them with.
    overrides: Mutex<HashMap<String, String>>,
    /// RF-G03: tool_use_id of a running `bash` → the working tree's dirty files before it.
    bash_snaps: Mutex<HashMap<String, DirtyState>>,
    /// Board B (XP test-first): what this session changed for its issue, in order, until the first
    /// failing `run_tests` — the proof the Project checks before Review.
    tdd: Mutex<TddTrace>,
    /// When the session was opened in this run of the app (ms since the epoch; the Agent map).
    opened: u64,
    /// The toolset the session runs with (saved in its meta).
    toolset: u32,
    /// The language Co-Dev answers in (the session's): what the harness itself says in the chat uses it.
    lang: ReplyLang,
    /// E4: never guided ([`StartSpec::unguided`]).
    unguided: bool,
    /// E4: what `work.bind` tied the conversation to, once the person approved it (a trivial change only for the
    /// request it was approved in).
    bound: Mutex<Option<crate::ide_tool::WorkBinding>>,
}

/// A session open in this run of the app, as the Agent map lists it (`codev_agent_live`): the
/// map shows each one — today the chat's, later one per issue of a sprint — with its sub-agents.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveSession {
    pub id: String,
    pub root: String,
    /// The folder of the Project its issue is in (H2: a project of the workspace; else `root`).
    pub board: String,
    pub model: String,
    pub issue: Option<String>,
    pub busy: bool,
    pub opened: u64,
    /// Multi Co-Dev (phase 3): the worktree folder the session works in, and its branch.
    pub worktree: Option<String>,
    pub branch: Option<String>,
}

/// The open sessions, oldest first (read-only: nothing changes).
pub fn live_sessions() -> Vec<LiveSession> {
    let mut v: Vec<LiveSession> = sessions()
        .lock()
        .unwrap()
        .iter()
        .map(|(id, s)| LiveSession {
            id: id.clone(),
            root: s.project_root.display().to_string(),
            board: s.board_root.display().to_string(),
            model: s.agent.cfg.model.clone(),
            issue: s.issue_key.lock().unwrap().clone(),
            busy: s.busy.load(Ordering::Relaxed),
            opened: s.opened,
            worktree: s.worktree.as_ref().map(|w| w.display().to_string()),
            branch: s
                .worktree
                .as_deref()
                .and_then(tutor_eval::git::current_branch),
        })
        .collect();
    v.sort_by(|a, b| a.opened.cmp(&b.opened).then_with(|| a.id.cmp(&b.id)));
    v
}

/// RF-P04: the UI says who drives a PairCode session when the human decides; the audit log
/// keeps it with every decision from then on (`None`: no session).
pub fn set_driver(id: &str, driver: Option<String>) {
    if let Ok(s) = get(id) {
        *s.driver.lock().unwrap() = driver.filter(|d| d == "host" || d == "guest");
    }
}

mod budget;
pub use budget::{budget_check, Budget};
use budget::{budget_for, budget_refusal, priced_model};

/// A checkpoint as the UI lists it: whether the conversation can go back with the files.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointView {
    #[serde(flatten)]
    pub checkpoint: Checkpoint,
    pub conversation: bool,
}

/// What the host keeps of a hunk to record it once accepted.
#[derive(Clone, Default)]
struct HunkMeta {
    /// The new text of the hunk (for the architect's rules, RF-A03).
    text: String,
    call: String,
    path: String,
    start: u32,
    end: u32,
    added: u32,
    removed: u32,
}

mod hunk_gate;
pub(crate) mod text;
use hunk_gate::record_change_sets;
pub use hunk_gate::{hunk_gate, HunkGate};

/// What the host tracks during one turn for Auto mode's validation.
#[derive(Default)]
struct AutoTurn {
    /// The checks run before the first provisional change.
    baseline: Option<Vec<Check>>,
    /// Hunks written provisionally this turn.
    provisional: Vec<String>,
    /// The turn's checkpoint (rollback target).
    checkpoint: Option<u32>,
    /// The "Auto degrades to review" notice was shown this turn.
    degraded: bool,
    /// Provisional hunks, recorded as change sets only if validation passes.
    provisional_meta: Vec<(String, HunkMeta)>,
    /// The checks after the changes, when the repair already ran them ([`validate`] does not repeat them).
    checked: Option<Vec<Check>>,
    /// How many times the agent tried to fix what its changes broke.
    repairs: u32,
}

/// O texto que anuncia o modo ao modelo (vai como mensagem `system` a meio da conversa,
/// para não mexer no system prompt de topo — que invalidaria a cache).
///
/// `reviews`: the person accepts each change in the editor (the IDE). There Assisted runs safe commands alone, but no
/// edit: saying otherwise made the model expect changes to be written that were still waiting for the person (D1).
pub fn mode_note(m: Mode, reviews: bool) -> String {
    let d = match m {
        Mode::Assist if reviews => {
            "Assistido — os comandos seguros correm sozinhos; cada alteração de ficheiros só fica escrita quando o \
             humano a aceita no editor, e só depois de ele aprovar o plano (exit_plan); o resto pede aprovação"
        }
        Mode::Manual => "Manual — cada edição e comando é aprovado pelo humano antes de correr",
        Mode::Assist => {
            "Assistido — edições e comandos seguros correm sozinhos; o resto pede aprovação"
        }
        Mode::Auto => "Auto — só as acções perigosas pedem aprovação",
    };
    format!("Modo de autonomia: {d}.")
}

fn sessions_dir(base: Option<&Path>, root: &str) -> Option<PathBuf> {
    let base = base.map(Path::to_path_buf).or_else(session::default_base)?;
    Some(session::project_dir(&base, root))
}

fn sessions() -> &'static Mutex<HashMap<String, Arc<Session>>> {
    static S: OnceLock<Mutex<HashMap<String, Arc<Session>>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(HashMap::new()))
}

fn new_id() -> String {
    static N: AtomicU64 = AtomicU64::new(0);
    let t = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    format!("cda-{t:x}-{}", N.fetch_add(1, Ordering::Relaxed))
}

/// `effort` da UI → enum (desconhecido → o valor por omissão do harness, `high`).
pub fn parse_effort(s: Option<&str>) -> Effort {
    match s.map(|x| x.trim().to_ascii_lowercase()).as_deref() {
        Some("low") => Effort::Low,
        Some("medium") => Effort::Medium,
        Some("xhigh") => Effort::Xhigh,
        Some("max") => Effort::Max,
        _ => Effort::High,
    }
}

/// Abre uma sessão. `key_for(provedor)` dá a chave desse provedor (o adaptador usa
/// `keys::resolve`, que conhece a pasta de configuração da app) — numa retoma o provedor
/// só se sabe depois de ler a sessão.
pub fn start(
    spec: StartSpec,
    key_for: &dyn Fn(&str) -> Option<String>,
    workspace_id: Option<String>,
) -> Result<String, String> {
    // a session that works in a worktree is checked and opened while no close removes one
    let _guard = (spec.worktree.is_some() || spec.resume.is_some())
        .then(|| worktree_lock().lock().unwrap_or_else(|p| p.into_inner()));
    let root = PathBuf::from(spec.root.trim());
    if !root.is_dir() {
        return Err(text::no_project_folder(root.display()));
    }
    let root_s = root.display().to_string();
    let dir = sessions_dir(spec.sessions_base.as_deref(), &root_s);

    // sessão nova: monta o prefixo; retoma: lê-o do ficheiro, tal como foi gravado
    let (meta, transcript, log) = match spec.resume.as_deref().filter(|r| !r.trim().is_empty()) {
        Some(rid) => {
            let dir = dir.as_ref().ok_or_else(text::no_sessions_folder)?;
            if let Some(live) = sessions().lock().unwrap().get(rid) {
                // já aberta nesta execução: reutiliza (o modo segue a modebar)
                live.policy.lock().unwrap().mode =
                    Mode::parse(spec.mode.as_deref().unwrap_or("manual"));
                return Ok(rid.to_string());
            }
            let (meta, t, log) = SessionLog::open(dir, rid)?;
            if Path::new(&meta.root) != root {
                return Err(text::session_of_another(rid, &meta.root));
            }
            (meta, t, Some(log))
        }
        None => {
            let provider = spec
                .provider
                .as_deref()
                .map(|p| p.trim().to_ascii_lowercase())
                .filter(|p| !p.is_empty())
                .unwrap_or_else(|| "claude".into());
            if !PROVIDERS.contains(&provider.as_str()) {
                return Err(text::unknown_provider(provider));
            }
            let worktree = match &spec.worktree {
                Some(w) => Some(worktree_of(&root, w, spec.issue_key.as_deref())?),
                None => None,
            };
            // H2: the project of the workspace, with its commands
            let base = worktree.clone().unwrap_or_else(|| root.clone());
            let ws = tutor_agent::workspace::detect(&base);
            let project = session_project(&base, spec.project.as_deref())?;
            let wsp = project
                .as_deref()
                .and_then(|p| ws.projects.iter().find(|x| x.path == p));
            let in_project = |c: &Option<String>| -> Option<String> {
                let p = project.as_deref()?;
                c.as_deref()
                    .map(|c| format!("cd {} && {c}", shell_quote(p)))
            };
            let (test_cmd, lint_cmd) = match &project {
                Some(_) => (
                    in_project(&wsp.and_then(|w| w.test.clone())),
                    in_project(&wsp.and_then(|w| w.lint.clone())),
                ),
                None => (
                    // with the Python of the folder the tools work in (a worktree has no `.venv` of its own)
                    spec.test_cmd
                        .as_deref()
                        .filter(|c| !c.trim().is_empty())
                        .map(|c| tutor_agent::workspace::with_project_python(&base, c)),
                    spec.lint_cmd.clone().filter(|c| !c.trim().is_empty()),
                ),
            };
            let mut scopes = session_scopes(&spec);
            if spec.web_search && provider == "claude" {
                scopes.push(session::SCOPE_WEB_SEARCH.to_string());
            }
            if spec.preview.is_some() {
                scopes.push(session::SCOPE_PREVIEW.to_string());
            }
            if spec.debug && spec.live_debug.is_some() {
                scopes.push(session::SCOPE_LIVE_DEBUG.to_string());
            }
            if spec.browser {
                scopes.push(session::SCOPE_BROWSER.to_string());
            }
            // H7: a long-context conversation, when the person asked for it and the provider compacts on the server
            let model = resolve_model(&provider, spec.model.as_deref());
            // the read-only sub-agents on the light model, when the provider has one lighter than the session's
            if spec.light_subagents && crate::git_ai::light_model(&provider, Some(&model)) != model
            {
                scopes.push(session::SCOPE_LIGHT_SUBAGENTS.to_string());
            }
            if spec.long_context && provider == "claude" && million_context(&model) {
                scopes.push(session::SCOPE_LONG_CONTEXT.to_string());
            }
            let meta = SessionMeta {
                id: new_id(),
                root: root_s.clone(),
                model,
                effort: parse_effort(spec.effort.as_deref()).as_str().to_string(),
                system: session_system_for(
                    &base,
                    spec.review_edits,
                    ReplyLang::from_ui(spec.lang.as_deref()),
                    &ws,
                    project.as_deref(),
                ),
                test_cmd,
                lint_cmd,
                compaction: provider_features(&provider).compaction,
                created: session::now(),
                toolset: TOOLSET_VERSION,
                mcp_tools: vec![], // preenchido abaixo, depois de ligar os servidores
                provider,
                lang: spec.lang.clone().filter(|l| !l.trim().is_empty()),
                scopes,
                worktree: worktree.map(|w| w.display().to_string()),
                project,
                issue: None, // below, with the Project of the session's folder
                tuning: spec.tuning.clone().within_limits(),
            };
            (meta, Transcript::new(), None)
        }
    };
    // ADR-0022 W1: the issue the session works on — the request's, or, on a resume, the one it was saved with
    let mut meta = meta;
    let mut log = log;
    let work = resumed_issue(&spec, &meta, log.is_some())?;
    if let (Some(l), Some(i)) = (log.as_mut(), &work.issue) {
        // its key may be another one today (an issue that is not in the Project stays written: it may come back)
        if let Err(e) = l.set_issue(Some(i.clone())) {
            eprintln!(
                "[codev] the issue of session {} was not saved: {e}",
                meta.id
            );
        }
    }
    meta.issue = work.issue.clone();
    // Multi Co-Dev (phase 3): the tools work in the session's worktree, when it has one; the
    // project (database, audit log, roles, permissions, claims) stays `root`
    let work_root = match meta.worktree.as_deref() {
        Some(w) => {
            let p = PathBuf::from(w);
            if !p.is_dir() {
                return Err(text::worktree_gone(w));
            }
            p
        }
        None => root.clone(),
    };

    // The model-call policy (organisation's file, the person's gateway, this project): a
    // refused provider never starts — a resumed session included.
    let policy = crate::llm_policy::current(Some(&root));
    policy.check(&meta.provider, spec.ollama_host.as_deref())?;
    if meta.provider == "gateway" && meta.model.trim().is_empty() {
        return Err(text::choose_route());
    }
    let provider = make_provider(
        &meta.provider,
        key_for(&meta.provider),
        spec.ollama_host.as_deref(),
        workspace_id,
        policy.gateway.as_ref(),
    )?;

    // servidores MCP: ligam-se sempre; numa sessão nova as definições anunciadas ficam
    // gravadas, numa retoma usam-se as gravadas (o prefixo do pedido não pode mudar)
    let mut notes = vec![];
    // H1: what the agent runs (bash, run_tests/lint, hooks, MCP servers) runs in the OS sandbox of the
    // folder it works in; H1b: with the project's domain allowlist, through a proxy kept by the session
    let mut web_domains = vec![];
    let (sandbox, net_proxy) =
        session_sandbox(&root, &work_root, &spec, &mut notes, &mut web_domains);
    let new_session = log.is_none();
    let mcp_clients = Mutex::new(mcp::catalog::Clients::new());
    let connected = if meta.toolset >= 3 {
        // a remote server signs in with the OAuth tokens in the keychain; a tool whose definition is
        // not the pinned one (next to the trust store) stays out until the human approves it
        let pin_file = spec.trust_store.as_deref().map(mcp::pins::beside);
        let opts = mcp::ConnectOptions {
            sandbox: sandbox.as_deref(),
            pins: pin_file.as_deref(),
            tokens: Some(crate::codev_mcp::os_tokens()),
            clients: Some(&mcp_clients),
            elicitor: spec.elicitor.clone(),
        };
        let (tools, mut n, _) =
            mcp::connect_all_with(&mcp_servers(&root, &spec, &mut notes), &work_root, &opts);
        notes.append(&mut n);
        tools
    } else {
        vec![]
    };
    if new_session && meta.toolset >= 3 {
        meta.mcp_tools = connected.iter().map(|(d, _)| d.clone()).collect();
        // H7: many MCP tools would weigh on every request — with Claude they load when the model looks them up
        if meta.provider == "claude" && meta.mcp_tools.len() >= DEFER_MCP_TOOLS_AT {
            meta.scopes.push(session::SCOPE_DEFERRED_TOOLS.to_string());
        }
    }
    let mcp_tools: Vec<Arc<dyn Tool>> = meta
        .mcp_tools
        .iter()
        .map(|d| {
            let client = connected
                .iter()
                .find(|(c, _)| c.server == d.server && c.tool == d.tool)
                .map(|(_, cl)| cl.clone());
            Arc::new(McpTool {
                def: d.clone(),
                client,
            }) as Arc<dyn Tool>
        })
        .collect();
    // sem registo em disco a sessão funciona na mesma (só não se retoma)
    let mut log = match log {
        Some(l) => Some(l),
        None => dir.as_ref().and_then(|d| SessionLog::create(d, &meta).ok()),
    };

    let mut acfg = AgentConfig::new(meta.model.clone());
    acfg.effort = parse_effort(Some(&meta.effort));
    acfg.compaction = meta.compaction;
    acfg.client_compaction_at = client_compaction_at(&meta.provider);
    if meta.has_long_context() {
        acfg.compaction_at = Some(LONG_CONTEXT_COMPACT_AT);
    }
    let tuning = &meta.tuning;
    if let Some(at) = tuning.compact_at {
        // on the server with Claude, here with the others: the same setting
        match &mut acfg.client_compaction_at {
            Some(here) => *here = at,
            None => acfg.compaction_at = Some(at),
        }
    }
    if let Some(n) = tuning.max_requests {
        acfg.max_iterations = n;
    }
    if let Some(n) = tuning.result_chars {
        acfg.max_result_chars = n;
    }
    // the human's review pauses often pass 5 minutes: the prefix (tools + system) lives an hour
    if meta.provider == "claude" {
        acfg.cache_ttl = CacheTtl::OneHour;
    }
    if meta.has_web_search() {
        acfg.web_search = Some(WEB_SEARCHES_PER_REQUEST);
    }
    if meta.has_deferred_tools() {
        acfg.deferred = meta.mcp_tools.iter().map(|d| d.exposed.clone()).collect();
    }
    acfg.system = meta
        .system
        .iter()
        .map(|(text, cache)| SystemBlock {
            text: text.clone(),
            cache: *cache,
        })
        .collect();
    let flow = FlowState::default();
    // a resumed conversation: the task list and the approved plan it left
    let interrupted = course::restore(&flow, &transcript);
    let mode = Mode::parse(spec.mode.as_deref().unwrap_or("manual"));
    let mut policy = Policy::new(
        mode,
        Rules::load(
            &root,
            Rules::user_file().as_deref(),
            spec.trust_store.as_deref(),
        ),
        work_root.clone(),
    );
    policy.plan = flow.plan_mode.clone();
    policy.web_domains = web_domains;
    // S1 #6: without the OS sandbox a command that reads outside the project asks
    policy.sandboxed = sandbox.is_some();
    // RF-G01: in the IDE every action answers a human request (the UI sends its origin)
    policy.require_origin = true;
    // toolset 6: plan before changing files in Manual/Assist, and a question stops changes
    if meta.toolset >= 6 {
        policy.gates = Some(Gates {
            plan_approved: flow.plan_approved.clone(),
            plan: flow.plan.clone(),
            question: flow.question.clone(),
            finished: flow.finished.clone(),
        });
    }
    let place = crate::place::Place {
        root: root_s.clone(),
        board: board_root(&root, meta.project.as_deref())?
            .display()
            .to_string(),
    };
    place.learn();
    let redactor = place.redactor();
    if let Some(l) = log.as_mut() {
        l.set_redactor(redactor.clone());
    }
    let checkpoints = Checkpoints::new(&work_root, &meta.id).map(Arc::new);
    // live hunks: the read/edit/write state is shared between the tools and the loop
    let files = spec.review_edits.then(|| Arc::new(FileState::default()));
    let checks: Vec<String> = [meta.test_cmd.clone(), meta.lint_cmd.clone()]
        .into_iter()
        .flatten()
        .map(|c| c.trim().to_string())
        .filter(|c| !c.is_empty())
        .collect();
    let ctx = ToolCtx {
        root: work_root.clone(),
        cancel: Arc::new(AtomicBool::new(false)),
    };
    let subagent = SubagentSpec {
        provider: provider.clone(),
        model: meta.model.clone(),
        light_model: subagent_light_model(&meta),
        effort: match tuning.subagent_effort.as_deref() {
            Some(e) => parse_effort(Some(e)),
            None => acfg.effort,
        },
        lang: meta.lang(),
    };
    let tools = agent_tools(
        &ToolsetOptions {
            test_cmd: meta.test_cmd.clone(),
            lint_cmd: meta.lint_cmd.clone(),
            files: files.clone(),
            issue: meta.has_scope(session::SCOPE_ISSUE),
            sandbox: sandbox.clone(),
            // toolset 25: a long file read whole gives its start and its symbols (older sessions keep their read)
            outliner: Some(crate::codeintel::read_outliner()),
            ..Default::default()
        },
        meta.toolset,
        &flow,
        Some(subagent),
        session_host_tools(&spec, &meta)
            .into_iter()
            .chain(session_debug_tool(
                &meta,
                &sandbox,
                spec.live_debug.as_ref(),
            ))
            .chain(session_pricing_tool(
                &meta,
                Path::new(&place.board),
                spec.change_log.as_deref(),
            ))
            .chain(session_workflow_tool(
                &meta,
                spec.change_log.as_deref(),
                spec.workflow_show.as_ref(),
            ))
            .chain(session_preview_tool(&meta, spec.preview.as_ref()))
            .chain(session_browser_tool(&meta))
            .chain(mcp_tools)
            .collect(),
    );
    let mut agent = Agent::new(provider, tools, acfg, ctx);
    agent.checkpoints = checkpoints;
    agent.hunks = files;
    agent.anchor = Some(course::anchor(&flow));
    // the conversation is saved as the turn goes, not only when it ends (a turn may wait hours for a review)
    let log = Arc::new(Mutex::new(log));
    let journal = log.clone();
    agent.journal = Some(Arc::new(move |t| {
        if let Some(l) = journal.lock().unwrap().as_mut() {
            let _ = l.sync(t);
        }
    }));
    // S4b: what a write puts in a file goes through our security rules, and the model sees the findings; an
    // issue ends (finish_issue) only without a high finding in its work that no person accepted
    agent.advisor = Some(crate::codev_security::advisor(work_root.clone()));
    // toolset 26: any session may work on an issue (`ide project.next`), so any may end one
    if meta.has_scope(session::SCOPE_ISSUE) || meta.toolset >= 26 {
        *flow.finish_gate.lock().unwrap() = Some(crate::codev_security::finish_gate(
            work_root.clone(),
            root.clone(),
            board_root(&root, meta.project.as_deref())?,
            spec.change_log.clone(),
        ));
    }
    // hooks do projecto: só se o humano confiou neste ficheiro, tal como está. Numa worktree
    // (fase 3) correm lá, e só se o ficheiro de lá — e os scripts que ele nomeia — for byte a byte o que foi confiado
    if root.join(HOOKS_FILE).exists() {
        let store = spec.trust_store.clone();
        if store
            .as_deref()
            .is_some_and(|st| trust::is_trusted(st, &root, HOOKS_FILE))
        {
            let same = work_root == root
                || tutor_agent::integrity::fingerprint_of(&root, HOOKS_FILE)
                    == tutor_agent::integrity::fingerprint_of(&work_root, HOOKS_FILE);
            if same {
                match Hooks::load(&work_root) {
                    Ok(h) => agent.hooks = h.map(|h| Arc::new(h.sandboxed(sandbox.clone()))),
                    Err(e) => notes.push(e),
                }
            } else {
                notes.push(text::hooks_differ(HOOKS_FILE));
            }
        } else {
            notes.push(text::hooks_untrusted(HOOKS_FILE));
        }
    }

    if let Some(n) = features_notice(&meta.provider, &meta.model) {
        notes.insert(0, n);
    }
    // H5d: the project's session_start hooks — their output goes to the model with the first request
    let mut first_notes = vec![];
    if let Some(h) = &agent.hooks {
        let (context, failed) = h.session_start(if new_session { "new" } else { "resume" });
        notes.extend(failed);
        if let Some(c) = context {
            first_notes.push(format!("[hook session_start do projecto]\n{c}"));
        }
    }
    // ADR-0022 W1: whoever takes up an issue goes on from what is recorded, not from what the model remembers
    first_notes.extend(work.note);
    let id = meta.id.clone();
    let board_dir = board_root(&root, meta.project.as_deref())?;
    let s = Session {
        id: id.clone(),
        project_root: root.clone(),
        board_root: board_dir.clone(),
        worktree: meta.worktree.as_ref().map(PathBuf::from),
        trust_store: spec.trust_store.clone(),
        project: meta.project.clone(),
        agent,
        transcript: Mutex::new(transcript),
        busy: AtomicBool::new(false),
        policy: Mutex::new(policy),
        pending: Mutex::new(HashMap::new()),
        log,
        provider: meta.provider.clone(),
        announced: Mutex::new(None),
        flow,
        interrupted: AtomicBool::new(interrupted),
        notes: Mutex::new(first_notes),
        startup_notices: notes,
        mcp_clients: mcp_clients.into_inner().unwrap_or_default(),
        _net_proxy: net_proxy,
        review_edits: spec.review_edits,
        checks,
        test_cmd: meta.test_cmd.as_deref().map(|c| c.trim().to_string()),
        last_checks: Mutex::new(HashMap::new()),
        told_no_checks: AtomicBool::new(false),
        sandbox: sandbox.clone(),
        review: Mutex::new(HashMap::new()),
        change_log: spec.change_log.clone(),
        issue_key: Mutex::new(work.issue.map(|i| i.key)),
        cp_marks: Mutex::new(HashMap::new()),
        origin: Mutex::new(None),
        redactor,
        budget: Mutex::new(None),
        turn_usd: meta.tuning.turn_usd,
        // a conversation that draws the workflows does not follow the ones it is changing
        workflow: (!meta.has_workflow()).then(|| {
            crate::workflows::teller(
                root.clone(),
                board_dir,
                spec.change_log.clone(),
                spec.trust_store.clone(),
            )
        }),
        driver: Mutex::new(None),
        violating: Mutex::new(HashMap::new()),
        overrides: Mutex::new(HashMap::new()),
        bash_snaps: Mutex::new(HashMap::new()),
        tdd: Mutex::new(TddTrace::default()),
        opened: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0),
        toolset: meta.toolset,
        lang: meta.lang(),
        unguided: spec.unguided,
        bound: Mutex::new(work.bound),
    };
    sessions().lock().unwrap().insert(id.clone(), Arc::new(s));
    Ok(id)
}

mod session_tools;
pub use session_tools::{million_context, LONG_CONTEXT_COMPACT_AT};
use session_tools::{
    session_browser_tool, session_debug_tool, session_host_tools, session_preview_tool,
    session_pricing_tool, session_scopes, session_workflow_tool, worktree_of,
};

/// Do the commands of the session `id` run without the OS sandbox (turned off, or none on this machine)?
pub fn unsandboxed(id: &str) -> bool {
    get(id).is_ok_and(|s| s.sandbox.is_none())
}

fn get(id: &str) -> Result<Arc<Session>, String> {
    sessions()
        .lock()
        .unwrap()
        .get(id)
        .cloned()
        .ok_or_else(|| text::unknown_session(id))
}

mod turn;
pub use turn::{send, send_with_images};

/// Appends one row to the project's audit log (RF-T01), with the secrets masked (RF-T05).
/// Without a project database (tests, no folder) nothing is recorded.
fn audit(s: &Session, mut e: tutor_board::project::AuditEntry) {
    let Some(db) = &s.change_log else { return };
    let mask = |v: &mut Option<String>| {
        if let Some(x) = v.as_mut() {
            *x = s.redactor.mask(x);
        }
    };
    mask(&mut e.command);
    mask(&mut e.path);
    mask(&mut e.reason);
    let root = s.board_root.display().to_string();
    if let Ok(mut st) = tutor_board::project::ProjectStore::open(db) {
        let _ = st.record_audit(&root, &e);
    }
}

mod rule_gates;
use rule_gates::{conformance_gate, review_conformance, role_gate, violation_text, violations_of};

mod write_gates;
use write_gates::{
    bash_scope_end, bash_scope_start, binding_asked, guided_gate, rewrite_gate, spec_folder,
    DirtyState,
};
#[cfg(test)]
use write_gates::{changed_files, dirty_state, guided_on};

mod course;
pub(crate) mod verify;

mod turn_end;
#[cfg(test)]
use turn_end::stop_notice;
use turn_end::{stop_review, turn_diff};

/// Phase 3: one file of a turn's diff (the session's checkpoint `cp` against the turn's `tree`).
pub fn turn_file(
    id: &str,
    cp: u32,
    tree: &str,
    path: &str,
) -> Result<tutor_agent::checkpoint::FileDiff, String> {
    let s = get(id)?;
    s.agent
        .checkpoints
        .as_ref()
        .ok_or_else(text::only_in_git)?
        .file_diff(cp, tree, path)
}

mod issue_flow;
pub use issue_flow::is_red_run;
use issue_flow::{
    adopt_issue, project_of, resumed_issue, settle_flow, start_work, tdd_observe, work_on, TddTrace,
};

/// A new audit row with the session, the current request and the mode filled in.
fn audit_entry(s: &Session, event: &str) -> tutor_board::project::AuditEntry {
    let origin = s.origin.lock().unwrap().clone();
    tutor_board::project::AuditEntry {
        at: now_ms(),
        session: s
            .log
            .lock()
            .unwrap()
            .as_ref()
            .map(|l| {
                l.path()
                    .file_stem()
                    .map(|x| x.to_string_lossy().to_string())
                    .unwrap_or_default()
            })
            .unwrap_or_default(),
        event: event.into(),
        origin: origin
            .as_ref()
            .map(|o| o.kind.as_str())
            .unwrap_or("none")
            .into(),
        issue_key: origin
            .as_ref()
            .and_then(|o| o.issue.clone())
            .or_else(|| s.issue_key.lock().unwrap().clone()),
        actor: origin.map(|o| o.by).unwrap_or_default(),
        mode: s.policy.lock().unwrap().mode.as_str().into(),
        driver: s.driver.lock().unwrap().clone(),
        ..Default::default()
    }
}

/// How a decision on a call ended, for the audit log.
fn outcome_of(d: &Decision) -> &'static str {
    match d {
        Decision::Allow => "allowed",
        Decision::Deny(_, r) if tutor_agent::permissions::text::is_no_request(r) => "blocked",
        Decision::Deny(..) => "denied",
        Decision::Hunks {
            accepted, rejected, ..
        } => match (accepted.is_empty(), rejected.is_empty()) {
            (true, _) => "denied",
            (false, true) => "allowed",
            (false, false) => "partial",
        },
    }
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

mod turn_report;
use turn_report::{repair_note, report_turn, validate, MAX_REPAIRS};

/// What the model is told when edits stream into the editor (RF-CODEV-STREAM §7, I6).
pub const REVIEW_EDITS_NOTE: &str = "No IDE, as tuas alterações aparecem no editor enquanto as \
     escreves e o humano aceita ou rejeita cada bloco. Nunca ponhas na resposta código que queres \
     aplicar: altera os ficheiros com `edit`/`write`. Referências curtas entre crases na prosa são \
     aceitáveis. Num ficheiro que existe muda só as linhas que mudam (`edit`/`edit_lines`), nunca o \
     ficheiro inteiro nem pela shell: o que um comando escrever volta ao humano como proposta.";

mod session_setup;
#[cfg(test)]
use session_setup::session_system;
pub use session_setup::{board_folder, board_root, reverse_plan_note, session_board};
use session_setup::{session_project, session_system_for, shell_quote, withheld_command};

/// E1/W1: who changed a file that comes back for review (`via_kind`: `command`, `mcp`, `hook`; a session from
/// before W1 has none — it was a `bash`).
fn via_label(kind: Option<&str>, via: &str) -> String {
    match kind {
        Some("mcp") => text::changed_by_mcp(clip_cmd(via)),
        Some("hook") => text::changed_by_hook(clip_cmd(via)),
        _ => text::changed_by_command(clip_cmd(via)),
    }
}

/// A command as it goes in a review's reason: one line, at most 80 characters.
fn clip_cmd(cmd: &str) -> String {
    let line = cmd.lines().next().unwrap_or_default();
    let mut s: String = line.chars().take(80).collect();
    if s.len() < cmd.len() {
        s.push('…');
    }
    s
}

/// Espera pela decisão da UI, desistindo se a sessão for cancelada.
/// H7: the project's `notification` hooks — the Co-Dev waits for the person. Off the turn's thread: they decide
/// nothing and must not delay the question.
fn notify_hooks(s: &Session, message: String) {
    let Some(h) = s.agent.hooks.clone().filter(|h| h.has_notification()) else {
        return;
    };
    std::thread::spawn(move || {
        for n in h.notification(&message) {
            eprintln!("{n}");
        }
    });
}

fn wait_decision(rx: &mpsc::Receiver<Decision>, cancel: &AtomicBool) -> Decision {
    loop {
        match rx.recv_timeout(Duration::from_millis(200)) {
            Ok(d) => return d,
            Err(mpsc::RecvTimeoutError::Timeout) if !cancel.load(Ordering::Relaxed) => continue,
            Err(_) => return Decision::Deny(DeniedBy::Human, text::cancelled()),
        }
    }
}

mod decisions;
pub use decisions::*;

/// Os checkpoints da sessão (vazio fora de repositórios git).
pub fn checkpoints(id: &str) -> Result<Vec<CheckpointView>, String> {
    let s = get(id)?;
    let marks = s.cp_marks.lock().unwrap().clone();
    Ok(s.agent
        .checkpoints
        .as_ref()
        .map(|c| c.list())
        .unwrap_or_default()
        .into_iter()
        .map(|cp| CheckpointView {
            conversation: marks.contains_key(&cp.id),
            checkpoint: cp,
        })
        .collect())
}

/// Repõe os ficheiros como estavam no checkpoint `cp` (antes do turno que o criou). Com
/// `conversation` («Rewind to here», A3 HARNESS-03), a conversa também volta a esse ponto: o
/// histórico fica com as mensagens de antes desse turno e o ficheiro da sessão é reescrito.
/// Sem isso (ou numa sessão retomada, que não sabe onde cada turno começou), a conversa
/// fica e o modelo é avisado na próxima mensagem.
pub fn rewind(id: &str, cp: u32, conversation: bool) -> Result<String, String> {
    let s = get(id)?;
    if s.busy.load(Ordering::SeqCst) {
        return Err(text::rewind_busy());
    }
    let cps = s.agent.checkpoints.as_ref().ok_or_else(text::only_in_git)?;
    let mark = s.cp_marks.lock().unwrap().get(&cp).copied();
    if conversation && mark.is_none() {
        return Err(text::rewind_files_only());
    }
    let msg = cps.restore(cp)?;
    if let Some(db) = &s.change_log {
        let session = audit_entry(&s, "rewind").session;
        let root = s.board_root.display().to_string();
        // «Cost & quality»: the work of those turns was thrown away
        let undone = tutor_board::project::ProjectStore::open(db).and_then(|mut st| {
            st.undo_agent_turns(&root, &session, cp)
                .map_err(|e| e.message)
        });
        if let Err(e) = undone {
            eprintln!("agent_turns: {e}");
        }
    }
    match (conversation, mark) {
        (true, Some(n)) => {
            let mut t = s.transcript.lock().unwrap();
            let cut = t.truncated(n);
            if let Some(log) = s.log.lock().unwrap().as_mut() {
                log.rewrite(&cut)?;
            }
            *t = cut;
            // the plan and the tasks of that moment
            let interrupted = course::restore(&s.flow, &t);
            s.interrupted.store(interrupted, Ordering::SeqCst);
            drop(t);
            // the later turns are gone: their marks too, and the mode is announced again
            s.cp_marks.lock().unwrap().retain(|k, _| *k < cp);
            *s.announced.lock().unwrap() = None;
            s.notes.lock().unwrap().clear();
            Ok(text::rewound(msg))
        }
        _ => {
            s.notes.lock().unwrap().push(format!(
                "O humano reverteu os ficheiros do projecto: {msg}. O que fizeste depois desse ponto \
                 já não está no disco — volta a ler os ficheiros antes de continuar."
            ));
            Ok(msg)
        }
    }
}

/// As sessões gravadas do projecto `root`, das mais recentes para as mais antigas.
pub fn list_sessions(root: &str, base: Option<&Path>) -> Vec<SessionSummary> {
    let root = PathBuf::from(root.trim()).display().to_string();
    sessions_dir(base, &root)
        .map(|d| session::list(&d))
        .unwrap_or_default()
}

mod lifecycle;
pub use lifecycle::{cancel, close, close_keeping, history, interject};

/// Starting a session in a worktree and removing a closing session's worktree never interleave: a
/// worktree another open session works in is never removed.
pub(crate) fn worktree_lock() -> &'static Mutex<()> {
    static L: OnceLock<Mutex<()>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(()))
}

/// How long `close` waits for a cancelled turn to stop before it leaves the worktree alone.
const CLOSE_WAIT: Duration = Duration::from_secs(10);

/// The worktree a folder is in: two sessions of it may work in different folders (a project's, the whole).
pub(crate) fn worktree_top(dir: &Path) -> PathBuf {
    let dir = std::fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    crate::place::git_top(&dir).unwrap_or(dir)
}

/// The worktree of a closing session: removed when clean (the branch stays), kept otherwise; both
/// go to the audit log. A turn still running after [`CLOSE_WAIT`] keeps it (a write in flight
/// could otherwise recreate files under a removed folder).
fn close_worktree(s: &Session, wt: &Path) {
    let t0 = std::time::Instant::now();
    while s.busy.load(Ordering::SeqCst) && t0.elapsed() < CLOSE_WAIT {
        std::thread::sleep(Duration::from_millis(50));
    }
    let mut e = audit_entry(s, "worktree");
    e.tool = Some("git".into());
    e.path = Some(wt.display().to_string());
    e.decided_by = Some("policy".into());
    e.decided_at = Some(now_ms());
    let _guard = worktree_lock().lock().unwrap_or_else(|p| p.into_inner());
    let shared = sessions().lock().unwrap().values().any(|o| {
        o.worktree
            .as_deref()
            .is_some_and(|w| worktree_top(w) == worktree_top(wt))
    }) || crate::acp_host::running_in(wt).is_some();
    if shared {
        e.outcome = Some("kept".into());
        e.reason = Some(text::worktree_shared());
    } else if s.busy.load(Ordering::SeqCst) {
        e.outcome = Some("kept".into());
        e.reason = Some(text::worktree_busy());
    } else {
        match tutor_eval::gitwork::codev::remove_at(
            &crate::place::git_top(&s.project_root).unwrap_or_else(|| s.project_root.clone()),
            wt,
        ) {
            Ok(r) => {
                e.command = Some(r.command.clone());
                e.outcome = Some(if r.removed { "removed" } else { "kept" }.into());
                if !r.removed {
                    e.reason = Some(text::uncommitted(r.dirty.join(", ")));
                }
            }
            Err(err) => {
                e.outcome = Some("failed".into());
                e.reason = Some(err);
            }
        }
    }
    audit(s, e);
}

mod project_trust;
pub use project_trust::*;

#[cfg(test)]
mod gateway_tests;
#[cfg(test)]
mod worktree_tests;

#[cfg(test)]
mod tests;
