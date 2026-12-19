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
use tutor_agent::permissions::{Gates, Mode, Origin, Policy, Rules, Verdict, NO_REQUEST};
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
    /// H7: the `preview` tool of the desktop app (it asks the window for a screenshot of a localhost page). `Some`
    /// gives a NEW session the scope `preview` (recorded); a session with the scope resumed without it (the headless
    /// agent) gets [`crate::preview_tool::PreviewTool::headless`], so its tool list stays the same.
    pub preview: Option<Arc<dyn Tool>>,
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
            notes.push(format!("{e} — a sandbox fica com as regras por omissão"));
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
            notes.push(format!(
                "o {CONFIG_FILE} do projecto afrouxa a sandbox (rede, desligar ou pastas de fora) e ainda não o confiaste — vale a sandbox por omissão; vê /comandos"
            ));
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
        notes.push(format!("sandbox desligada pelo {CONFIG_FILE} do projecto (confiado): os comandos correm sem ela"));
        return (None, None);
    }
    match os_sandbox::available() {
        Ok(bwrap) => {
            let home = std::env::var_os("HOME").map(PathBuf::from);
            let runtime = std::env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from);
            let sb = os_sandbox::OsSandbox::for_project(
                &bwrap,
                work_root,
                home.as_deref(),
                runtime.as_deref(),
                &cfg,
            );
            if sb.network {
                notes.push(format!(
                    "a rede está ligada para os comandos deste projecto ({CONFIG_FILE})"
                ));
            }
            // H1b: only the allowed domains, through a proxy outside the sandbox
            if cfg.network.as_deref() == Some("allowlist") && !cfg.allow_domains.is_empty() {
                let dir = std::env::temp_dir().join(format!("dxtutor-net-{}", new_id()));
                let allow = tutor_agent::net_proxy::Allowlist::new(&cfg.allow_domains, &[]);
                match (tutor_agent::net_proxy::Proxy::start(&dir, allow), std::env::current_exe()) {
                    (Ok(proxy), Ok(exe)) => {
                        notes.push(format!(
                            "a rede dos comandos deste projecto só chega a: {} ({CONFIG_FILE})",
                            cfg.allow_domains.join(", ")
                        ));
                        let net = os_sandbox::NetBridge {
                            dir,
                            bridge: vec![exe.into_os_string()],
                            denied: proxy.denied_log(),
                        };
                        return (Some(Arc::new(sb.with_net(net))), Some(proxy));
                    }
                    (Err(e), _) | (_, Err(e)) => notes.push(format!(
                        "a lista de domínios do {CONFIG_FILE} não arrancou ({e}): a rede fica desligada"
                    )),
                }
            }
            (Some(Arc::new(sb)), None)
        }
        Err(why) => {
            notes.push(format!("sem sandbox do sistema nesta máquina ({why}): os comandos do Co-Dev correm sem ela"));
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
            notes.push(format!(
                "o projecto define servidores MCP ({}) que ainda não confiaste — vê /comandos",
                mcp::PROJECT_FILE
            ));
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
    agent: Agent,
    transcript: Mutex<Transcript>,
    busy: AtomicBool,
    policy: Mutex<Policy>,
    /// tool_use_id → (canal onde a UI responde, regra sugerida para «permitir sempre»)
    pending: Mutex<HashMap<String, Pending>>,
    /// O registo em disco (`None` se não foi possível criá-lo — a sessão funciona na mesma).
    log: Mutex<Option<SessionLog>>,
    /// O último modo anunciado ao modelo (mensagem `system` a meio da conversa).
    announced: Mutex<Option<Mode>>,
    /// Modo plano e lista de tarefas (partilhados com as ferramentas e a política).
    flow: FlowState,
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
use budget::budget_for;
pub use budget::{budget_check, Budget};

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
}

/// O texto que anuncia o modo ao modelo (vai como mensagem `system` a meio da conversa,
/// para não mexer no system prompt de topo — que invalidaria a cache).
pub fn mode_note(m: Mode) -> String {
    let d = match m {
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
        return Err(format!(
            "a pasta do projecto não existe: {}",
            root.display()
        ));
    }
    let root_s = root.display().to_string();
    let dir = sessions_dir(spec.sessions_base.as_deref(), &root_s);

    // sessão nova: monta o prefixo; retoma: lê-o do ficheiro, tal como foi gravado
    let (meta, transcript, log) = match spec.resume.as_deref().filter(|r| !r.trim().is_empty()) {
        Some(rid) => {
            let dir = dir
                .as_ref()
                .ok_or("sem pasta de sessões (HOME por definir)")?;
            if let Some(live) = sessions().lock().unwrap().get(rid) {
                // já aberta nesta execução: reutiliza (o modo segue a modebar)
                live.policy.lock().unwrap().mode =
                    Mode::parse(spec.mode.as_deref().unwrap_or("manual"));
                return Ok(rid.to_string());
            }
            let (meta, t, log) = SessionLog::open(dir, rid)?;
            if Path::new(&meta.root) != root {
                return Err(format!(
                    "a sessão {rid} pertence a outro projecto ({})",
                    meta.root
                ));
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
                return Err(format!("provedor desconhecido para o agente: {provider}"));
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
                    spec.test_cmd.clone().filter(|c| !c.trim().is_empty()),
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
            };
            (meta, Transcript::new(), None)
        }
    };
    // Multi Co-Dev (phase 3): the tools work in the session's worktree, when it has one; the
    // project (database, audit log, roles, permissions, claims) stays `root`
    let work_root = match meta.worktree.as_deref() {
        Some(w) => {
            let p = PathBuf::from(w);
            if !p.is_dir() {
                return Err(format!(
                    "a worktree desta sessão já não existe ({w}): começa a issue de novo para a criar"
                ));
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
        return Err("escolhe a rota do gateway (o «modelo» de uma conversa pelo gateway)".into());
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
    let mut meta = meta;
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
    let log = match log {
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
    let mut log = log;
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
        effort: acfg.effort,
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
            .chain(session_debug_tool(&meta, &sandbox))
            .chain(session_pricing_tool(
                &meta,
                Path::new(&place.board),
                spec.change_log.as_deref(),
            ))
            .chain(session_preview_tool(&meta, spec.preview.as_ref()))
            .chain(mcp_tools)
            .collect(),
    );
    let mut agent = Agent::new(provider, tools, acfg, ctx);
    agent.checkpoints = checkpoints;
    agent.hunks = files;
    // S4b: what a write puts in a file goes through our security rules, and the model sees the findings; an
    // issue ends (finish_issue) only without a high finding in its work that no person accepted
    agent.advisor = Some(crate::codev_security::advisor(work_root.clone()));
    if meta.has_scope(session::SCOPE_ISSUE) {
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
                notes.push(format!(
                    "os hooks ({HOOKS_FILE}) da worktree desta sessão não são os que confiaste: ficam desligados nela"
                ));
            }
        } else {
            notes.push(format!(
                "o projecto define hooks ({HOOKS_FILE}) que ainda não confiaste — vê /comandos"
            ));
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
    let id = meta.id.clone();
    let s = Session {
        id: id.clone(),
        project_root: root.clone(),
        board_root: board_root(&root, meta.project.as_deref())?,
        worktree: meta.worktree.as_ref().map(PathBuf::from),
        trust_store: spec.trust_store.clone(),
        project: meta.project.clone(),
        agent,
        transcript: Mutex::new(transcript),
        busy: AtomicBool::new(false),
        policy: Mutex::new(policy),
        pending: Mutex::new(HashMap::new()),
        log: Mutex::new(log),
        announced: Mutex::new(None),
        flow,
        notes: Mutex::new(first_notes),
        startup_notices: notes,
        mcp_clients: mcp_clients.into_inner().unwrap_or_default(),
        _net_proxy: net_proxy,
        review_edits: spec.review_edits,
        checks,
        sandbox: sandbox.clone(),
        review: Mutex::new(HashMap::new()),
        change_log: spec.change_log.clone(),
        issue_key: Mutex::new(spec.issue_key.clone().filter(|k| !k.trim().is_empty())),
        cp_marks: Mutex::new(HashMap::new()),
        origin: Mutex::new(None),
        redactor,
        budget: Mutex::new(None),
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
        unguided: spec.unguided,
        bound: Mutex::new(None),
    };
    sessions().lock().unwrap().insert(id.clone(), Arc::new(s));
    Ok(id)
}

mod session_tools;
pub use session_tools::{million_context, LONG_CONTEXT_COMPACT_AT};
use session_tools::{
    session_debug_tool, session_host_tools, session_preview_tool, session_pricing_tool,
    session_scopes, worktree_of,
};

fn get(id: &str) -> Result<Arc<Session>, String> {
    sessions()
        .lock()
        .unwrap()
        .get(id)
        .cloned()
        .ok_or_else(|| format!("sessão desconhecida: {id}"))
}

/// Corre um turno **de forma bloqueante** (o adaptador chama isto numa thread).
/// `text: None` repete a partir do histórico actual (botão «tentar de novo»).
/// `on_event` recebe os eventos do loop; `on_approval` é chamado quando uma chamada
/// precisa de decisão humana — a resposta chega por [`approve`].
pub fn send(
    id: &str,
    text: Option<String>,
    origin: Option<Origin>,
    on_event: &mut dyn FnMut(AgentEvent),
    on_approval: &mut dyn FnMut(&ApprovalRequest),
) -> Result<TurnOutcome, String> {
    send_with_images(id, text, vec![], origin, on_event, on_approval)
}

/// H5c: [`send`] with the images the person attached to the message (already sized: `Image::from_bytes`).
pub fn send_with_images(
    id: &str,
    text: Option<String>,
    images: Vec<tutor_agent::types::Image>,
    origin: Option<Origin>,
    on_event: &mut dyn FnMut(AgentEvent),
    on_approval: &mut dyn FnMut(&ApprovalRequest),
) -> Result<TurnOutcome, String> {
    let s = get(id)?;
    if s.busy.swap(true, Ordering::SeqCst) {
        return Err("a sessão já está a correr um turno".into());
    }
    // H5d: the project's prompt_submit hooks see the request before anything else (an issue is not started, the
    // model is not asked): exit 2 refuses it; their output goes with it as an operator note
    let mut hook_note = None;
    if let (Some(q), Some(h)) = (text.as_deref(), s.agent.hooks.as_ref()) {
        if q.trim() != extensions::COMPACT_COMMAND_LINE
            && q.trim() != mcp::catalog::LIST_COMMAND_LINE
        {
            let (outcome, failed) = h.prompt_submit(q);
            for text in failed {
                (*on_event)(AgentEvent::Notice { text });
            }
            match outcome {
                tutor_agent::hooks::PromptOutcome::Block(why) => {
                    (*on_event)(AgentEvent::Notice {
                        text: format!("um hook do projecto recusou este pedido: {why}"),
                    });
                    let outcome = TurnOutcome::Done { truncated: false };
                    (*on_event)(AgentEvent::Done {
                        outcome: outcome.clone(),
                    });
                    s.busy.store(false, Ordering::SeqCst);
                    return Ok(outcome);
                }
                tutor_agent::hooks::PromptOutcome::Allow(note) => hook_note = note,
            }
        }
    }
    // RF-G01: the turn's human request. A new message brings its own (none → its actions are
    // blocked); «try again» (`text: None`) answers the same request as before.
    if text.is_some() {
        let o = origin.map(|mut o| {
            o.by = crate::board::actor(&s.project_root.display().to_string());
            o.scope.retain(|p| !p.trim().is_empty());
            // H2: a chat (or editor) request in a project's session changes that project's files; outside
            // it, the policy asks (RF-G03)
            if o.scope.is_empty() && o.issue.is_none() {
                if let Some(p) = &s.project {
                    o.scope = vec![format!("{p}/**")];
                }
            }
            o
        });
        // a new request needs its own plan, answers the last question and starts a new issue run
        s.flow.plan_approved.store(false, Ordering::SeqCst);
        // E4: a trivial change was approved for the request it came with; a requirement stays
        {
            let mut b = s.bound.lock().unwrap();
            if matches!(*b, Some(crate::ide_tool::WorkBinding::Trivial { .. })) {
                *b = None;
            }
        }
        *s.flow.question.lock().unwrap() = None;
        *s.flow.finished.lock().unwrap() = None;
        s.flow.criteria.lock().unwrap().clear();
        s.flow.dod.lock().unwrap().clear();
        let mut o = o;
        if let Some(k) = o.as_ref().and_then(|o| o.issue.clone()) {
            *s.issue_key.lock().unwrap() = Some(k.clone());
            // RF-B02/G01: an issue request counts only when the issue is Ready
            let project = project_of(&s);
            let issue = project
                .as_ref()
                .and_then(|p| p.issues.iter().find(|i| i.key == k).cloned());
            // Board B: starting work moves a Ready issue to In progress by the normal move (WIP,
            // readiness); refused, the request does nothing until the human moves it
            let started = match &issue {
                Some(i) if i.missing.is_empty() && i.state == "todo" => {
                    start_work(&s, &k, o.as_ref())
                }
                _ => Ok(()),
            };
            match issue {
                Some(i) if !i.missing.is_empty() => {
                    (*on_event)(AgentEvent::Notice {
                        text: format!(
                            "{k} ainda não está Ready (falta: {}): as acções deste pedido ficam bloqueadas.",
                            i.missing.join("; ")
                        ),
                    });
                    o = None;
                }
                Some(_) if started.is_err() => {
                    let why = started.err().unwrap_or_default();
                    (*on_event)(AgentEvent::Notice {
                        text: format!(
                            "{k} não passou a Em curso ({why}): as acções deste pedido ficam bloqueadas. Move-a no quadro — com um motivo, se for uma excepção — e pede de novo."
                        ),
                    });
                    o = None;
                }
                Some(i) => {
                    *s.flow.criteria.lock().unwrap() =
                        i.acceptance.iter().map(|c| c.text.clone()).collect();
                    *s.flow.dod.lock().unwrap() =
                        project.as_ref().map(|p| p.dod.clone()).unwrap_or_default();
                    if let Some(origin) = o.as_mut() {
                        if origin.scope.is_empty() {
                            origin.scope = i.scope.clone();
                        }
                    }
                }
                None => {}
            }
        }
        // RF-T03: the budget of the issue (or its sprint) this request may spend
        let budget = o
            .as_ref()
            .and_then(|o| o.issue.as_deref())
            .and_then(|k| budget_for(&s, k));
        if let Some(b) = &budget {
            if b.left() <= 0.0 {
                s.busy.store(false, Ordering::SeqCst);
                return Err(format!(
                    "O orçamento de {} está esgotado (${:.2} de ${:.2}): aumenta-o para o Co-Dev continuar.",
                    b.label, b.spent, b.limit
                ));
            }
        }
        *s.budget.lock().unwrap() = budget;
        *s.origin.lock().unwrap() = o;
    }
    s.policy.lock().unwrap().origin = s.origin.lock().unwrap().clone();
    s.agent.ctx.cancel.store(false, Ordering::Relaxed);
    let session = s.clone();
    // one sink for the loop's events and the host's own (hunk_review, validation): one
    // channel, in the order things happen (RF-CODEV-STREAM I4)
    let sink = RefCell::new(on_event);
    // the turn's report is built from every event the UI sees (HARNESS-07)
    let turn_log: RefCell<Option<tutor_agent::report::TurnLog>> = RefCell::new(None);
    let turn_start = std::cell::Cell::new(0usize);
    let emit = |e: AgentEvent| {
        if let Some(l) = turn_log.borrow_mut().as_mut() {
            l.observe(&e);
        }
        (**sink.borrow_mut())(e)
    };
    let auto = RefCell::new(AutoTurn::default());
    let held_done: RefCell<Option<AgentEvent>> = RefCell::new(None);
    let metas: RefCell<HashMap<String, HunkMeta>> = RefCell::new(HashMap::new());
    // the turn's tokens and model, for the audit log
    let turn_usage: RefCell<Option<tutor_agent::provider::Usage>> = RefCell::new(None);
    let served_by: RefCell<Option<String>> = RefCell::new(None);
    let mut on_loop_event = |e: AgentEvent| {
        match &e {
            AgentEvent::Usage { turn, request } => {
                *turn_usage.borrow_mut() = Some(*turn);
                // RF-T03: warn at 80%, stop before the limit
                let model = served_by
                    .borrow()
                    .clone()
                    .unwrap_or_else(|| session.agent.cfg.model.clone());
                if let (Some(tc), Some(rc)) = (
                    tutor_agent::cost::cost_usd(&model, turn),
                    tutor_agent::cost::cost_usd(&model, request),
                ) {
                    let check = session
                        .budget
                        .lock()
                        .unwrap()
                        .as_mut()
                        .map(|b| budget_check(b, tc, rc));
                    if let Some((Some(text), stop)) = check {
                        emit(AgentEvent::Notice { text: text.clone() });
                        if stop {
                            session.agent.ctx.cancel.store(true, Ordering::Relaxed);
                            let mut e = audit_entry(&session, "budget");
                            e.reason = Some(text);
                            e.outcome = Some("stopped".into());
                            audit(&session, e);
                        }
                    }
                }
            }
            AgentEvent::ServedBy { model } => *served_by.borrow_mut() = Some(model.clone()),
            AgentEvent::Checkpoint { id, .. } => {
                auto.borrow_mut().checkpoint = Some(*id);
                session
                    .cp_marks
                    .lock()
                    .unwrap()
                    .insert(*id, turn_start.get());
            }
            AgentEvent::HunkStart {
                hunk,
                call,
                path,
                range,
                ..
            } => {
                metas.borrow_mut().insert(
                    hunk.clone(),
                    HunkMeta {
                        call: call.clone(),
                        path: path.clone(),
                        start: range.start as u32,
                        end: range.end as u32,
                        ..Default::default()
                    },
                );
            }
            AgentEvent::HunkEnd { hunk, lines, text } => {
                if let Some(m) = metas.borrow_mut().get_mut(hunk) {
                    m.text = text.clone();
                    m.added = lines.added as u32;
                    m.removed = lines.removed as u32;
                }
            }
            AgentEvent::HunkApplied {
                hunk, provisional, ..
            } => {
                let m = metas.borrow().get(hunk).cloned().unwrap_or_default();
                tdd_observe(&session, &e, Some((&m.path, &m.text)));
                if *provisional {
                    let mut a = auto.borrow_mut();
                    a.provisional.push(hunk.clone());
                    a.provisional_meta.push((hunk.clone(), m));
                } else {
                    record_change_sets(&session, &[(hunk.clone(), m)], "human", &emit);
                }
            }
            // `done` waits for Auto's validation and the turn's report (sent after the turn)
            AgentEvent::Done { .. } => {
                *held_done.borrow_mut() = Some(e);
                return;
            }
            // RF-G03: a `bash` command may write outside the issue's scope without the policy seeing
            // the files — the working tree before and after it says what it changed
            AgentEvent::ToolStart { id, name, .. } if name == "bash" => {
                bash_scope_start(&session, id)
            }
            AgentEvent::ToolResult { id, name, .. } if name == "bash" => {
                bash_scope_end(&session, id, &mut |n| emit(n))
            }
            // Board B: a failing run_tests with only tests changed is the red step of TDD
            AgentEvent::ToolResult { .. } => {
                if let Some(tests) = tdd_observe(&session, &e, None) {
                    let mut a = audit_entry(&session, "tdd");
                    a.tool = Some("run_tests".into());
                    a.path = Some(tests);
                    a.outcome = Some("red".into());
                    audit(&session, a);
                }
            }
            _ => {}
        }
        emit(e);
    };
    // did the last decision wait for the human? (who decided, for the audit log)
    let asked_human = std::cell::Cell::new(false);
    let mut decide_call = |call: &PendingCall, verdict: Verdict| -> Decision {
        if session.review_edits && !call.hunks.is_empty() {
            let mode = session.policy.lock().unwrap().mode;
            let can_validate = !session.checks.is_empty() && session.agent.checkpoints.is_some();
            let reason = match hunk_gate(verdict, mode, can_validate) {
                HunkGate::Deny(reason) => return Decision::Deny(DeniedBy::Rule, reason),
                HunkGate::Provisional => {
                    // the baseline: the checks before the turn's first change
                    if auto.borrow().baseline.is_none() {
                        emit(AgentEvent::Validation {
                            status: ValidationStatus::Running,
                            checks: vec![],
                            baseline: vec![],
                        });
                        let b = hunks::run_checks(
                            &session.checks,
                            &session.agent.ctx,
                            session.sandbox.as_deref(),
                        );
                        auto.borrow_mut().baseline = Some(b);
                    }
                    return Decision::Hunks {
                        accepted: call.hunks.clone(),
                        rejected: vec![],
                        provisional: true,
                    };
                }
                HunkGate::Review { reason, degraded } => {
                    if degraded && !std::mem::replace(&mut auto.borrow_mut().degraded, true) {
                        emit(AgentEvent::Notice {
                            text: reason.clone(),
                        });
                    }
                    reason
                }
            };
            // E1/W1: a change a command, an MCP tool or a hook wrote (put back and proposed): the review says who
            let reason = match call.input.get("via").and_then(|v| v.as_str()) {
                Some(via) => format!(
                    "{} — {reason}",
                    via_label(call.input.get("via_kind").and_then(|v| v.as_str()), via)
                ),
                None => reason,
            };
            let (tx, rx) = mpsc::channel();
            session
                .pending
                .lock()
                .unwrap()
                .insert(call.id.clone(), (tx, None));
            session
                .review
                .lock()
                .unwrap()
                .insert(call.id.clone(), call.hunks.clone());
            let violations = session
                .violating
                .lock()
                .unwrap()
                .get(&call.id)
                .cloned()
                .unwrap_or_default();
            notify_hooks(&session, format!("o Co-Dev espera que revejas: {reason}"));
            emit(AgentEvent::HunkReview {
                call: call.id.clone(),
                hunks: call.hunks.clone(),
                reason,
                // W3: the model's own words for the change, so the Dev sees why each block, not only what
                why: call.why.clone(),
                violations,
            });
            asked_human.set(true);
            let d = wait_decision(&rx, &session.agent.ctx.cancel);
            session.pending.lock().unwrap().remove(&call.id);
            session.review.lock().unwrap().remove(&call.id);
            session.violating.lock().unwrap().remove(&call.id);
            session.overrides.lock().unwrap().remove(&call.id);
            return d;
        }
        let (reason, dangerous, suggested_rule) = match verdict {
            Verdict::Allow => return Decision::Allow,
            Verdict::Deny { reason } => return Decision::Deny(DeniedBy::Rule, reason),
            Verdict::Ask {
                reason,
                dangerous,
                suggested_rule,
            } => (reason, dangerous, suggested_rule),
        };
        let (tx, rx) = mpsc::channel();
        session
            .pending
            .lock()
            .unwrap()
            .insert(call.id.clone(), (tx, suggested_rule.clone()));
        notify_hooks(
            &session,
            format!("o Co-Dev espera pela tua decisão ({}): {reason}", call.name),
        );
        on_approval(&ApprovalRequest {
            call: call.clone(),
            reason,
            dangerous,
            suggested_rule,
        });
        asked_human.set(true);
        let d = wait_decision(&rx, &session.agent.ctx.cancel);
        session.pending.lock().unwrap().remove(&call.id);
        d
    };
    // every decision on an action goes to the audit log (RF-T01)
    let mut approve = |call: &PendingCall| -> Decision {
        let verdict = rewrite_gate(
            session.policy.lock().unwrap().decide(call),
            call,
            &session.agent.ctx.root,
            &metas.borrow(),
        );
        // RF-A03/A04: in the IDE's review a change that breaks the rules reaches the human, in red,
        // and is accepted only with the architect's override; elsewhere (CLI/TUI) it is refused
        let verdict = if session.review_edits && !call.hunks.is_empty() {
            match violations_of(
                call,
                &session.project_root,
                &session.agent.ctx.root,
                &metas.borrow(),
            ) {
                Ok(v) => {
                    let verdict = review_conformance(verdict, &v);
                    if !v.is_empty() && !matches!(verdict, Verdict::Deny { .. }) {
                        session.violating.lock().unwrap().insert(call.id.clone(), v);
                    }
                    verdict
                }
                Err(reason) => Verdict::Deny { reason },
            }
        } else {
            conformance_gate(
                verdict,
                call,
                &session.project_root,
                &session.agent.ctx.root,
                &metas.borrow(),
            )
        };
        let verdict = role_gate(
            verdict,
            call,
            &session.project_root,
            &session.agent.ctx.root,
        );
        // E4: the guided gate — production code only for an issue or a requirement
        let verdict = guided_gate(&session, call, verdict, &metas.borrow());
        // Multi Co-Dev (phase 3): a file another open session claimed is refused here
        let (verdict, claimed_now) = claim_gate(&session, call, verdict);
        asked_human.set(false);
        let d = decide_call(call, verdict.clone());
        if matches!(d, Decision::Allow) {
            if let Some(b) = binding_asked(&session, call) {
                *session.bound.lock().unwrap() = Some(b);
            }
        }
        if let Some(path) = &claimed_now {
            // the write did not happen: the claim it took goes back
            let refused = match &d {
                Decision::Deny(..) => true,
                Decision::Hunks { accepted, .. } => accepted.is_empty(),
                _ => false,
            };
            if refused {
                release_claim(&session, path);
            }
        }
        let mut e = audit_entry(&session, "call");
        e.tool = Some(call.name.clone());
        e.call = Some(call.id.clone());
        e.path = call
            .input
            .get("path")
            .and_then(|p| p.as_str())
            .map(str::to_string);
        let ranges: Vec<String> = call
            .hunks
            .iter()
            .filter_map(|h| {
                metas
                    .borrow()
                    .get(h)
                    .map(|m| format!("{}-{}", m.start, m.end))
            })
            .collect();
        e.lines = (!ranges.is_empty()).then(|| ranges.join(","));
        e.command = call.command.clone().or_else(|| {
            // H4: an `ide` call keeps its action and arguments (compact) in the log
            (call.name == crate::ide_tool::IDE_TOOL).then(|| {
                let a = call.input["action"].as_str().unwrap_or("?");
                let mut s = format!(
                    "ide {a} {}",
                    call.input
                        .get("args")
                        .map(|v| v.to_string())
                        .unwrap_or_default()
                );
                if s.chars().count() > 500 {
                    s = s.chars().take(499).collect::<String>() + "…";
                }
                s.trim_end().to_string()
            })
        });
        let (verdict_s, reason) = match &verdict {
            Verdict::Allow => ("allow", None),
            Verdict::Ask { reason, .. } => ("ask", Some(reason.clone())),
            Verdict::Deny { reason } => ("deny", Some(reason.clone())),
        };
        e.verdict = Some(verdict_s.into());
        e.outcome = Some(outcome_of(&d).into());
        e.decided_by = Some(if session.agent.ctx.cancel.load(Ordering::Relaxed) {
            "cancel".to_string()
        } else if asked_human.get() {
            format!("human:{}", e.actor)
        } else {
            "policy".to_string()
        });
        e.decided_at = Some(now_ms());
        e.reason = match &d {
            Decision::Deny(_, r) => Some(r.clone()),
            _ => reason,
        };
        audit(&session, e);
        d
    };
    let mut t = s.transcript.lock().unwrap();
    turn_start.set(t.len());
    *turn_log.borrow_mut() = Some(tutor_agent::report::TurnLog::new(
        text.as_deref().unwrap_or("(repetição do último pedido)"),
        now_ms() as u64,
    ));
    // H7: an MCP prompt of the session (`/mcp__<server>__<prompt> args`), asked of its server once
    let mut mcp_prompt = text
        .as_deref()
        .and_then(|q| mcp::catalog::expand_prompt(&s.mcp_clients, q));
    let r = match text {
        // H5b: `/compact` summarizes the conversation now (no request to answer)
        Some(q) if q.trim() == extensions::COMPACT_COMMAND_LINE => {
            s.agent.compact_now(&mut t, &mut on_loop_event)
        }
        // H7: `/mcp` lists the prompts and resources of the session's MCP servers (for the person)
        Some(q) if q.trim() == mcp::catalog::LIST_COMMAND_LINE => {
            emit(AgentEvent::Notice {
                text: mcp::catalog::listing(&s.mcp_clients),
            });
            let outcome = TurnOutcome::Done { truncated: false };
            emit(AgentEvent::Done {
                outcome: outcome.clone(),
            });
            Ok(outcome)
        }
        // H7: an MCP prompt the server could not give is said, and nothing goes to the model
        Some(_) if matches!(mcp_prompt, Some(Err(_))) => {
            if let Some(Err(e)) = mcp_prompt.take() {
                emit(AgentEvent::Notice { text: e });
            }
            let outcome = TurnOutcome::Done { truncated: false };
            emit(AgentEvent::Done {
                outcome: outcome.clone(),
            });
            Ok(outcome)
        }
        Some(q) => {
            // slash commands do projecto (.dxtutor/commands): o modelo recebe o prompt expandido. Um que a análise de
            // integridade retém não se expande (o do IDE com o mesmo nome, se houver, sim): a pessoa sabe porquê
            if let Some(name) = withheld_command(&s.project_root, &q) {
                emit(AgentEvent::Notice {
                    text: format!(
                        "o comando /{name} do projecto tem achados altos na análise de integridade e não foi usado \
                         até confiares nele (separador «Co-Dev run» ou /comandos)"
                    ),
                });
            }
            // H7: an MCP prompt of the session (`/mcp__<server>__<prompt> args`) is the request
            let q = match mcp_prompt.take() {
                Some(Ok(prompt)) => prompt,
                _ => q,
            };
            // H7: the resources the person mentioned (`@mcp:<server>:<uri>`) go with it, as data
            let q = {
                let (blocks, failed) = mcp::catalog::attach_resources(&s.mcp_clients, &q);
                for text in failed {
                    emit(AgentEvent::Notice { text });
                }
                format!("{q}{blocks}")
            };
            let q = match extensions::expand(&s.project_root, &q) {
                // E3: the host computes the plan from the folder as it is and gives it with the request
                Some((name, prompt)) if name == extensions::REVERSE_COMMAND => {
                    format!("{prompt}{}", reverse_plan_note(&spec_folder(&s)))
                }
                Some((_, prompt)) => prompt,
                None => q,
            };
            if t.is_empty() {
                for text in &s.startup_notices {
                    emit(AgentEvent::Notice { text: text.clone() });
                }
            }
            // H5c: the person's images go with the message, after its text
            let mut m = Message::user_text(q);
            m.content.extend(images.iter().map(|i| i.block()));
            t.push(m);
            if let Some(n) = hook_note.take() {
                t.push(Message::system(format!(
                    "[hook prompt_submit do projecto]\n{n}"
                )));
            }
            // anuncia o modo no primeiro turno e quando muda (mensagem system a meio)
            let mode = s.policy.lock().unwrap().mode;
            let mut announced = s.announced.lock().unwrap();
            if *announced != Some(mode) {
                *announced = Some(mode);
                t.push(Message::system(mode_note(mode)));
            }
            drop(announced);
            for n in std::mem::take(&mut *s.notes.lock().unwrap()) {
                t.push(Message::system(n));
            }
            s.agent
                .run_turn(&mut t, None, &mut on_loop_event, &mut approve)
        }
        // «tentar de novo»: continua do histórico, sem nota nova
        None => s
            .agent
            .run_turn(&mut t, None, &mut on_loop_event, &mut approve),
    };
    if let Some(log) = s.log.lock().unwrap().as_mut() {
        let _ = log.sync(&t); // append-only: só as mensagens novas
    }
    drop(t);
    let stopped = matches!(&r, Ok(TurnOutcome::Cancelled));
    // Auto: validate the provisional changes, then tell the UI the turn is done
    let turn = auto.take();
    let turn_checkpoint = turn.checkpoint;
    if !turn.provisional.is_empty() {
        validate(&s, turn, &emit);
    }
    // RF-G07: after Stop, what was already written stays (after Auto's validation, which may have
    // undone it) — the human keeps it or drops it, from the chat
    if stopped {
        stop_review(&s, turn_checkpoint, &emit);
    } else {
        turn_diff(&s, turn_checkpoint, &emit);
    }
    settle_flow(&s, &emit);
    if let Some(log) = turn_log.take() {
        report_turn(&s, log, &emit);
    }
    let usage = turn_usage.take().unwrap_or_default();
    let model = served_by
        .take()
        .unwrap_or_else(|| s.agent.cfg.model.clone());
    let mut e = audit_entry(&s, "turn");
    e.tokens_in = Some(
        (usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens)
            as i64,
    );
    e.tokens_out = Some(usage.output_tokens as i64);
    // RF-T04: the cost from the provider's real tokens
    e.cost_usd = tutor_agent::cost::cost_usd(&model, &usage);
    e.model = Some(model);
    e.outcome = Some(
        match &r {
            Ok(TurnOutcome::Done { .. }) => "done",
            Ok(TurnOutcome::Cancelled) => "cancelled",
            Ok(TurnOutcome::Refused { .. }) => "refused",
            Ok(TurnOutcome::IterationLimit) => "iteration_limit",
            Err(_) => "error",
        }
        .into(),
    );
    audit(&s, e);
    // H7: a message that arrived after the turn's last request never reached the model: say so
    let late = s.agent.take_inbox();
    if !late.is_empty() {
        emit(AgentEvent::Notice {
            text: format!(
                "o turno acabou antes de ler: «{}» — envia-o outra vez",
                late.join(" · ")
            ),
        });
    }
    if let Some(done) = held_done.take() {
        emit(done);
    }
    s.busy.store(false, Ordering::SeqCst);
    r.map_err(|e: AgentError| match &e {
        AgentError::Provider(p) if openai::is_tools_unsupported(p) => format!("{NO_TOOLS_MARK}{e}"),
        _ => e.to_string(),
    })
}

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

/// The working tree's changed files (path relative to the project → size and modification time;
/// a deleted file has none). What `git status` lists, untracked files one by one.
type DirtyState = HashMap<String, Option<(u64, i128)>>;

/// RF-G03 (sessão de fecho dos RF, bloco 5): the dirty files of the working tree now, or `None`
/// without git (then a `bash` command cannot be checked against the scope).
fn dirty_state(root: &Path) -> Option<DirtyState> {
    let out = std::process::Command::new("git")
        .args(["status", "--porcelain=v1", "-z", "-uall"])
        .current_dir(root)
        .output()
        .ok()
        .filter(|o| o.status.success())?;
    let text = String::from_utf8_lossy(&out.stdout);
    let mut parts = text.split('\0');
    let mut state = DirtyState::new();
    while let Some(entry) = parts.next() {
        if entry.len() < 4 {
            continue;
        }
        let (xy, path) = (&entry[..2], &entry[3..]);
        if xy.starts_with('R') || xy.starts_with('C') {
            parts.next(); // the old path of a rename or copy
        }
        let meta = std::fs::metadata(root.join(path)).ok().map(|m| {
            let t = m
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_nanos() as i128);
            (m.len(), t)
        });
        state.insert(path.to_string(), meta);
    }
    Some(state)
}

/// The files a command changed: dirty now and not before, dirty before and changed again, or dirty
/// before and clean now (reverting a file is writing it too). Sorted.
fn changed_files(before: &DirtyState, after: &DirtyState) -> Vec<String> {
    let mut out: Vec<String> = after
        .iter()
        .filter(|(p, m)| before.get(*p) != Some(m))
        .map(|(p, _)| p.clone())
        .chain(before.keys().filter(|p| !after.contains_key(*p)).cloned())
        .collect();
    out.sort();
    out.dedup();
    out
}

/// Before a `bash` of a request with a scope, or of a session that claims files (phase 3): the
/// working tree as it is.
fn bash_scope_start(s: &Session, call: &str) {
    let scoped = s
        .origin
        .lock()
        .unwrap()
        .as_ref()
        .is_some_and(|o| !o.scope.is_empty());
    if !scoped && s.change_log.is_none() {
        return;
    }
    if let Some(snap) = dirty_state(&s.agent.ctx.root) {
        s.bash_snaps.lock().unwrap().insert(call.to_string(), snap);
    }
}

/// After it: what it changed outside the scope goes to the chat (a notice), to the model (a note in
/// the next request) and to the audit log. The command already ran — this cannot refuse it; the
/// human keeps or undoes it («Rewind to here»), and the model is told not to do it again.
fn bash_scope_end(s: &Session, call: &str, emit: &mut dyn FnMut(AgentEvent)) {
    let Some(before) = s.bash_snaps.lock().unwrap().remove(call) else {
        return;
    };
    let Some(after) = dirty_state(&s.agent.ctx.root) else {
        return;
    };
    let changed = changed_files(&before, &after);
    bash_claims(s, call, &changed, emit);
    let Some(origin) = s.origin.lock().unwrap().clone() else {
        return;
    };
    if origin.scope.is_empty() {
        return;
    }
    let outside: Vec<String> = changed
        .into_iter()
        .filter(|p| !origin.in_scope(p))
        .collect();
    if outside.is_empty() {
        return;
    }
    let scope = origin.scope.join(", ");
    let files = outside.join(", ");
    emit(AgentEvent::Notice {
        text: format!(
            "O `bash` alterou ficheiros fora do âmbito do pedido ({scope}): {files}. Confirma que ficam, ou desfaz com «Rewind to here»."
        ),
    });
    s.notes.lock().unwrap().push(format!(
        "O teu último comando bash alterou ficheiros fora do âmbito do pedido ({scope}): {files}. Não escrevas fora do âmbito: se for preciso, pede autorização com ask_human ou sugere-o com suggest."
    ));
    let mut e = audit_entry(s, "scope");
    e.tool = Some("bash".into());
    e.call = Some(call.to_string());
    e.path = Some(files);
    e.verdict = Some("warn".into());
    e.outcome = Some("outside_scope".into());
    e.reason = Some(format!("o bash escreveu fora do âmbito ({scope})"));
    audit(s, e);
}

/// E4: the folder the session reads the specification of — the Project's folder, inside the worktree the session
/// works in (Multi Co-Dev).
fn spec_folder(s: &Session) -> PathBuf {
    match s.board_root.strip_prefix(&s.project_root) {
        Ok(rel) => s.agent.ctx.root.join(rel),
        Err(_) => s.board_root.clone(),
    }
}

/// E4: whether the guided gate holds for this session now: a session of toolset 21 or later (an older one cannot
/// answer it), not unguided, and the project's setting (on when the project has none, or its store does not open).
fn guided_on(s: &Session) -> bool {
    if s.unguided || s.toolset < 21 {
        return false;
    }
    let Some(db) = &s.change_log else {
        return true;
    };
    tutor_board::project::ProjectStore::open(db)
        .and_then(|st| {
            st.guided(&s.board_root.display().to_string())
                .map_err(|e| e.to_string())
        })
        .unwrap_or(true)
}

/// The binding an `ide work.bind` call asks for, when the call is one and its arguments hold.
fn binding_asked(s: &Session, call: &PendingCall) -> Option<crate::ide_tool::WorkBinding> {
    (call.name == crate::ide_tool::IDE_TOOL && call.input["action"].as_str() == Some("work.bind"))
        .then(|| {
            crate::ide_tool::work_binding(
                &spec_folder(s),
                call.input.get("args").unwrap_or(&serde_json::Value::Null),
            )
            .ok()
        })
        .flatten()
}

/// E4 — the guided gate (decision of the owner, 2026-12-04). With it on, Co-Dev changes production code
/// (`reverse::is_production`: source that is not a test, a document or vendored) only for an issue (the request's)
/// or a requirement the person tied the conversation to (`work.bind`); a trivial change asks with its reason.
/// Documents, the specification and tests change as before, so the questions and the mini-requirement come first.
/// It also asks the person a `work.bind` in words they can judge (the requirement's title and criteria), and
/// refuses one whose requirement does not hold. Explain and the Learning Track never come here.
fn guided_gate(
    s: &Session,
    call: &PendingCall,
    verdict: Verdict,
    metas: &HashMap<String, HunkMeta>,
) -> Verdict {
    if matches!(verdict, Verdict::Deny { .. }) || s.toolset < 21 {
        return verdict;
    }
    if call.name == crate::ide_tool::IDE_TOOL && call.input["action"].as_str() == Some("work.bind")
    {
        let args = call.input.get("args").unwrap_or(&serde_json::Value::Null);
        return match crate::ide_tool::work_binding(&spec_folder(s), args) {
            Err(reason) => Verdict::Deny { reason },
            Ok(b) => Verdict::Ask {
                reason: b.question(),
                dangerous: false,
                suggested_rule: None,
            },
        };
    }
    // the files this call changes: a writer's path, or the files of its hunks (what a `bash` changed)
    let mut paths: Vec<String> = call
        .hunks
        .iter()
        .filter_map(|h| metas.get(h).map(|m| m.path.clone()))
        .collect();
    if WRITERS.contains(&call.name.as_str()) {
        if let Some(given) = call.input.get("path").and_then(|p| p.as_str()) {
            if let Ok(abs) = tutor_agent::sandbox::resolve(&s.agent.ctx.root, given) {
                paths.push(tutor_agent::sandbox::rel(&s.agent.ctx.root, &abs));
            }
        }
    }
    let production: Vec<String> = paths
        .into_iter()
        .filter(|p| tutor_board::project::reverse::is_production(p))
        .collect();
    if production.is_empty() {
        return verdict;
    }
    let for_issue = s
        .policy
        .lock()
        .unwrap()
        .origin
        .as_ref()
        .is_some_and(|o| o.issue.is_some());
    if for_issue || s.bound.lock().unwrap().is_some() || !guided_on(s) {
        return verdict;
    }
    Verdict::Deny {
        reason: format!(
            "porta guiada do projecto: {} é código de produção, e este pedido não é de uma issue nem está ligado a um \
             requisito. Primeiro: `ide` spec.trace e spec.show (talvez já exista o requisito); se não existe, pergunta \
             à pessoa o que quer (ask_human: o comportamento, os casos, o que fica de fora), escreve o requisito em \
             docs/spec/requirements.md (## RF-n — título, Critérios: em Dado/Quando/Então) e liga-o com `ide` \
             work.bind {{\"requirement\": \"RF-n\"}} — a pessoa aprova-o. Uma mudança realmente trivial (gralha, \
             nome, comentário) pede-se com work.bind {{\"trivial\": \"<motivo>\"}}. Testes e documentos mudam sem isto.",
            production.join(", ")
        ),
    }
}

/// RF-E05 (docs/v2/RF-DELONIX-PLANO.md F2.4): a `write` over an existing file is turned into
/// line hunks (RF-CODEV-STREAM I2); when they replace more than 60% of the file it is a rewrite,
/// which always asks — in Auto too — with the percentage. Otherwise the percentage goes into
/// the reason of an approval that was asked anyway.
fn rewrite_gate(
    verdict: Verdict,
    call: &PendingCall,
    root: &Path,
    metas: &HashMap<String, HunkMeta>,
) -> Verdict {
    if call.name != "write" || call.hunks.is_empty() || matches!(verdict, Verdict::Deny { .. }) {
        return verdict;
    }
    let Some(path) = call.input.get("path").and_then(|p| p.as_str()) else {
        return verdict;
    };
    let Ok(text) = std::fs::read_to_string(root.join(path)) else {
        return verdict; // a new file: writing it whole is what `write` is for
    };
    let total = text.lines().count().max(1);
    let removed: usize = call
        .hunks
        .iter()
        .filter_map(|h| metas.get(h))
        .map(|m| m.removed as usize)
        .sum();
    let pct = (removed * 100 / total).min(100);
    if pct > 60 {
        return Verdict::Ask {
            reason: format!(
                "write reescreve {pct}% de {path} (mais de 60%): só para ficheiros novos, gerados \
                 ou reescritas justificadas — confirma, ou pede alterações por linhas"
            ),
            dangerous: true,
            suggested_rule: None,
        };
    }
    match verdict {
        Verdict::Ask {
            reason,
            dangerous,
            suggested_rule,
        } => Verdict::Ask {
            reason: format!("{reason} (write: {pct}% de {path})"),
            dangerous,
            suggested_rule,
        },
        v => v,
    }
}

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
        .ok_or("checkpoints só existem em repositórios git")?
        .file_diff(cp, tree, path)
}

mod issue_flow;
pub use issue_flow::is_red_run;
use issue_flow::{project_of, settle_flow, start_work, tdd_observe, TddTrace};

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
        Decision::Deny(_, r) if r == NO_REQUEST => "blocked",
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
use turn_report::{report_turn, validate};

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
        Some("mcp") => format!("a ferramenta MCP `{}` mudou este ficheiro", clip_cmd(via)),
        Some("hook") => format!("o hook do projecto `{}` mudou este ficheiro", clip_cmd(via)),
        _ => format!("o comando `{}` mudou este ficheiro", clip_cmd(via)),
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
            Err(_) => return Decision::Deny(DeniedBy::Human, "cancelado pelo utilizador".into()),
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
        return Err("espera que o turno em curso termine (ou pára-o) antes de voltar atrás".into());
    }
    let cps = s
        .agent
        .checkpoints
        .as_ref()
        .ok_or("checkpoints só existem em repositórios git")?;
    let mark = s.cp_marks.lock().unwrap().get(&cp).copied();
    if conversation && mark.is_none() {
        return Err("a conversa deste checkpoint não pode voltar atrás (a sessão foi retomada): volta só os ficheiros".into());
    }
    let msg = cps.restore(cp)?;
    match (conversation, mark) {
        (true, Some(n)) => {
            let mut t = s.transcript.lock().unwrap();
            let cut = t.truncated(n);
            if let Some(log) = s.log.lock().unwrap().as_mut() {
                log.rewrite(&cut)?;
            }
            *t = cut;
            drop(t);
            // the later turns are gone: their marks too, and the mode is announced again
            s.cp_marks.lock().unwrap().retain(|k, _| *k < cp);
            *s.announced.lock().unwrap() = None;
            s.notes.lock().unwrap().clear();
            Ok(format!("{msg}; a conversa voltou a antes desse pedido"))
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
fn worktree_lock() -> &'static Mutex<()> {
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
    });
    if shared {
        e.outcome = Some("kept".into());
        e.reason = Some("outra sessão aberta trabalha nesta worktree".into());
    } else if s.busy.load(Ordering::SeqCst) {
        e.outcome = Some("kept".into());
        e.reason = Some("um turno ainda corria ao fechar".into());
    } else {
        match tutor_eval::gitwork::codev::remove_at(
            &crate::place::git_top(&s.project_root).unwrap_or_else(|| s.project_root.clone()),
            wt,
        ) {
            Ok(r) => {
                e.command = Some(r.command.clone());
                e.outcome = Some(if r.removed { "removed" } else { "kept" }.into());
                if !r.removed {
                    e.reason = Some(format!("alterações por commitar: {}", r.dirty.join(", ")));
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
