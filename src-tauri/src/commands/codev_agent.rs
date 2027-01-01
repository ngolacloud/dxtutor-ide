//! Comandos IPC do agente Co-Dev v2 (ADR-0003) — adaptadores finos sobre o caso de uso
//! Tauri-free `crate::codev_agent`.
//!
//! Nenhuma regra vive aqui: resolve-se a chave (`keys::resolve`, que conhece a pasta de
//! configuração da app), corre-se o turno numa thread (o HTTP e as ferramentas nunca
//! travam a janela) e traduzem-se os eventos do loop para o Tauri:
//! - `codev-agent://event` `{session, event}` — eventos do loop (`AgentEvent`, serde);
//! - `codev-agent://approval` `{session, request}` — uma chamada à espera de decisão
//!   (`request`: `call`, `reason`, `dangerous`, `suggestedRule`);
//! - `codev-agent://error` `{session, error}` — o turno falhou (o histórico fica pronto
//!   para `codev_agent_send` com `text: null`, «tentar de novo»).

use tauri::Emitter;

use crate::codev_agent::{self, StartSpec};
use crate::keys;

/// Multi Co-Dev (fase 3): a worktree da issue `key` em `root` — a que a app criou (com aprovação), nunca um
/// caminho vindo da interface. `wanted` falso: nenhuma. Também a do agente da conta (ADR-0010 G2b).
pub(crate) async fn issue_worktree(
    app: &tauri::AppHandle,
    root: &str,
    project: Option<&str>,
    wanted: Option<bool>,
    issue: Option<&str>,
) -> Result<Option<std::path::PathBuf>, String> {
    match (wanted.unwrap_or(false), issue) {
        (false, _) => Ok(None),
        (true, None) => Err(crate::codev_agent::text::worktree_needs_issue()),
        (true, Some(key)) => {
            let base = super::codev_worktree::base(app)?;
            let at = crate::place::Place::of(root, project)?;
            let (db, k) = (crate::board::db_path(app)?, key.to_string());
            let found = tauri::async_runtime::spawn_blocking(move || {
                let name = crate::codev_worktree::worktree_name(&db, &base, &at, &k);
                let found = tutor_eval::gitwork::codev::find(at.dir(), &base, &name)?;
                if let Some(w) = &found {
                    crate::codev_worktree::keep_issue(&db, &at.board, &k, w)?;
                }
                Ok::<_, String>(found)
            })
            .await
            .map_err(|e| format!("worktree task failed: {e}"))??;
            match found {
                Some(w) => Ok(Some(std::path::PathBuf::from(w.dir))),
                None => Err(crate::codev_agent::text::no_issue_worktree(key)),
            }
        }
    }
}

/// Abre uma sessão do agente no projecto `root`, com os comandos de verificação que a UI
/// detectou (`test_cmd`/`lint_cmd`, opcionais), ou retoma uma gravada (`resume`: o id).
/// Liga os servidores MCP (pode demorar): corre fora da thread da janela. Devolve o id.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn codev_agent_start(
    app: tauri::AppHandle,
    root: String,
    model: Option<String>,
    effort: Option<String>,
    test_cmd: Option<String>,
    lint_cmd: Option<String>,
    mode: Option<String>,
    resume: Option<String>,
    provider: Option<String>,
    review_edits: Option<bool>,
    issue: Option<String>,
    language: Option<String>,
    architecture: Option<bool>,
    backlog: Option<bool>,
    debug: Option<bool>,
    pricing: Option<bool>,
    workflow: Option<bool>,
    project: Option<String>,
    worktree: Option<bool>,
    web_search: Option<bool>,
    long_context: Option<bool>,
    light_subagents: Option<bool>,
    tuning: Option<tutor_agent::session::Tuning>,
) -> Result<String, String> {
    let dir = crate::config_dir(&app).map_err(|e| e.to_string())?;
    // Multi Co-Dev (fase 3): a sessão da issue trabalha na worktree dela — a que a app criou (com
    // aprovação), nunca um caminho vindo da interface
    let worktree =
        issue_worktree(&app, &root, project.as_deref(), worktree, issue.as_deref()).await?;
    // `arch_propose` (Studio, F6): a proposta chega à UI pelo evento `arch://proposal`
    let emitter = app.clone();
    let arch_propose = crate::agent::ArchProposeTool {
        emit: std::sync::Arc::new(move |p| {
            let _ = emitter.emit("arch://proposal", p);
        }),
    };
    // `/backlog` and `/project` (toolset 11): the chat shows the proposal of the session that made it
    // (`backlog://proposal`); the session id is known once the session starts
    let session_id: std::sync::Arc<std::sync::OnceLock<String>> = Default::default();
    let (em, sid) = (app.clone(), session_id.clone());
    let emit: crate::backlog::Emit = std::sync::Arc::new(move |p| {
        let _ = em.emit(
            "backlog://proposal",
            serde_json::json!({ "session": sid.get(), "proposal": p }),
        );
    });
    let (em, sid) = (app.clone(), session_id.clone());
    let workflow_show: crate::workflows::Emit = std::sync::Arc::new(move |mut p| {
        p["session"] = serde_json::json!(sid.get());
        let _ = em.emit(crate::workflows::EVENT, p);
    });
    // H7: the `preview` tool asks this window for a screenshot of a localhost page (`codev-agent://preview`); the
    // capture is WebKitGTK's or WKWebView's, so only on Linux and macOS
    let preview: Option<std::sync::Arc<dyn tutor_agent::tool::Tool>> =
        cfg!(any(target_os = "linux", target_os = "macos")).then(|| {
            let em = app.clone();
            std::sync::Arc::new(crate::preview_tool::PreviewTool::new(
                std::sync::Arc::new(move |v| {
                    let _ = em.emit("codev-agent://preview", v);
                }),
                session_id.clone(),
            )) as std::sync::Arc<dyn tutor_agent::tool::Tool>
        });
    // ADR-0020 L1: the `debugger` tool asks this window to act on its debugging session (`codev-agent://debug`):
    // the Run and Debug engine does it, the person sees it, and the state comes back (`codev_agent_debug_reply`)
    let live_debug: Option<std::sync::Arc<dyn tutor_agent::tool::Tool>> = {
        let em = app.clone();
        Some(
            std::sync::Arc::new(crate::live_debug_tool::LiveDebugTool::new(
                std::sync::Arc::new(move |v| {
                    let _ = em.emit("codev-agent://debug", v);
                }),
                session_id.clone(),
            )) as std::sync::Arc<dyn tutor_agent::tool::Tool>,
        )
    };
    // H7: an MCP server may ask the person for values in the middle of a call: the form is shown in this window
    let em = app.clone();
    let elicitor = crate::codev_elicit::elicitor(
        std::sync::Arc::new(move |v| {
            let _ = em.emit("codev-agent://elicit", v);
        }),
        session_id.clone(),
        crate::codev_elicit::WAIT,
    );
    // H2: the Project the `ide` tool reads is the session's (known once it starts: a resume keeps its own)
    let board: std::sync::Arc<std::sync::OnceLock<std::path::PathBuf>> = Default::default();
    let project_root = std::path::PathBuf::from(root.trim());
    let spec = StartSpec {
        root,
        model,
        effort,
        test_cmd,
        lint_cmd,
        mode,
        resume,
        host_tools: vec![std::sync::Arc::new(crate::lsp::LspDiagnosticsTool)],
        host_tools_v4: vec![std::sync::Arc::new(arch_propose)],
        host_tools_v8: vec![std::sync::Arc::new(crate::codeintel::OutlineTool)],
        host_tools_v11: vec![
            std::sync::Arc::new(crate::backlog::BacklogProposeTool {
                emit: emit.clone(),
                built: false,
            }),
            std::sync::Arc::new(crate::backlog::ProjectProposeTool { emit: emit.clone() }),
        ],
        // toolset 18: `backlog_propose` takes what is already built, with its evidence
        host_tools_v18: vec![
            std::sync::Arc::new(crate::backlog::BacklogProposeTool {
                emit: emit.clone(),
                built: true,
            }),
            std::sync::Arc::new(crate::backlog::ProjectProposeTool { emit }),
        ],
        // H3: `ide` — what the IDE knows, read by action (the Project of `board`)
        host_tools_v13: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: project_root.clone(),
            board: board.clone(),
            db: crate::board::db_path(&app).ok(),
            ops: false,
            spec: false,
            work: false,
            next: false,
        })],
        // H4: the same, with the Platform/SRE/DevOps actions (each with its level)
        host_tools_v14: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: project_root.clone(),
            board: board.clone(),
            db: crate::board::db_path(&app).ok(),
            ops: true,
            spec: false,
            work: false,
            next: false,
        })],
        // E2: the same, with the specification's reads (`spec.*`)
        host_tools_v20: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: project_root.clone(),
            board: board.clone(),
            db: crate::board::db_path(&app).ok(),
            ops: true,
            spec: true,
            work: false,
            next: false,
        })],
        // E4: the same, with `work.bind` (the guided gate)
        host_tools_v21: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: project_root.clone(),
            board: board.clone(),
            db: crate::board::db_path(&app).ok(),
            ops: true,
            spec: true,
            work: true,
            next: false,
        })],
        // toolset 26: the same, with project.next / project.start (Co-Dev governs the backlog)
        host_tools_v26: vec![std::sync::Arc::new(crate::ide_tool::IdeTool {
            root: project_root,
            board: board.clone(),
            db: crate::board::db_path(&app).ok(),
            ops: true,
            spec: true,
            work: true,
            next: true,
        })],
        trust_store: tutor_agent::trust::default_store(),
        user_mcp: tutor_agent::mcp::user_config(),
        provider,
        ollama_host: Some(tutor_llm::chat::ollama_host()),
        review_edits: review_edits.unwrap_or(false),
        issue_key: issue,
        change_log: crate::board::db_path(&app).ok(),
        lang: language,
        architecture: architecture.unwrap_or(false),
        backlog: backlog.unwrap_or(false),
        // A1 (toolset 22): `/debug` opens a debugging session, with the `debug` tool
        debug: debug.unwrap_or(false),
        // A2 (toolset 23): `/pricing` opens a pricing session, with the `pricing` tool
        pricing: pricing.unwrap_or(false),
        workflow: workflow.unwrap_or(false),
        workflow_show: Some(workflow_show),
        // H2: the workspace's current project (its commands, instructions and boundaries)
        project,
        worktree,
        // H7: the person's switch (kept only with the Claude provider; saved with the session)
        web_search: web_search.unwrap_or(false),
        preview,
        live_debug,
        // H8: every new session of the desktop app can drive a browser on localhost (on every system)
        browser: true,
        elicitor: Some(elicitor),
        // H7: the person's choice in the composer — the server compacts later (most of the 1M window)
        long_context: long_context.unwrap_or(false),
        // the person's choice in the composer (on by default): the read-only sub-agents on the light model
        light_subagents: light_subagents.unwrap_or(false),
        tuning: tuning.unwrap_or_default(),
        ..Default::default()
    };
    let id = tauri::async_runtime::spawn_blocking(move || {
        let key_for = |p: &str| keys::resolve(&dir, p);
        codev_agent::start(spec, &key_for, keys::anthropic_workspace_id())
    })
    .await
    .map_err(|e| format!("agent start task failed: {e}"))??;
    let _ = session_id.set(id.clone());
    if let Some(b) = codev_agent::session_board(&id) {
        let _ = board.set(b);
    }
    Ok(id)
}

/// H5c: an image the person attached in the composer — the bytes in base64 (the type is read from them).
#[derive(serde::Deserialize, Debug, Clone)]
pub struct ImageIn {
    pub name: Option<String>,
    pub data: String,
}

/// At most 8 images per message, each a PNG/JPEG/GIF/WebP of at most `MAX_IMAGE_BYTES`.
pub(super) fn images_in(v: Vec<ImageIn>) -> Result<Vec<tutor_agent::types::Image>, String> {
    if v.len() > 8 {
        return Err("at most 8 images per message".into());
    }
    v.iter()
        .map(|i| {
            let name = i.name.as_deref().unwrap_or("image");
            let bytes = tutor_agent::types::base64_decode(i.data.trim())
                .ok_or_else(|| format!("{name}: not base64"))?;
            tutor_agent::types::Image::from_bytes(&bytes).map_err(|e| format!("{name}: {e}"))
        })
        .collect()
}

/// Envia uma mensagem (ou, com `text: null`, repete a partir do histórico). Devolve logo;
/// o turno corre numa thread e responde por eventos. `origin`: o pedido humano a que o turno
/// responde (`{kind: "chat"|"editor"|"issue", issue?, scope?}`, RF-G01); sem ele, as acções
/// do turno são bloqueadas («bloqueada: sem pedido»). Quem pediu vem do git do projecto.
/// `images` (H5c): the images attached to the message.
#[tauri::command]
pub fn codev_agent_send(
    app: tauri::AppHandle,
    session_id: String,
    text: Option<String>,
    origin: Option<tutor_agent::permissions::Origin>,
    images: Option<Vec<ImageIn>>,
) {
    // the whole turn: what it asks this window to do (the debugger, a screenshot) and what comes after it
    let work = crate::awake::hold();
    std::thread::spawn(move || {
        let _work = work;
        let (a1, a2, sid) = (app.clone(), app.clone(), session_id.clone());
        // H5c: each image checked here (a known type, decoded, at most MAX_IMAGE_BYTES) — none is sent otherwise
        let images = match images_in(images.unwrap_or_default()) {
            Ok(v) => v,
            Err(e) => {
                let _ = app.emit(
                    "codev-agent://error",
                    serde_json::json!({ "session": session_id, "error": e }),
                );
                return;
            }
        };
        let r = codev_agent::send_with_images(
            &session_id,
            text,
            images,
            origin,
            &mut |event| {
                let _ = a1.emit(
                    "codev-agent://event",
                    serde_json::json!({ "session": sid, "event": event }),
                );
            },
            &mut |req| {
                let _ = a2.emit(
                    "codev-agent://approval",
                    serde_json::json!({ "session": sid, "request": req }),
                );
            },
        );
        if let Err(e) = r {
            let _ = app.emit(
                "codev-agent://error",
                serde_json::json!({ "session": session_id, "error": e }),
            );
        }
    });
}

/// H7: the window answers the `preview` tool's request `request` — the PNG of the page (base64, with its size) or
/// why there is none (`error`). `false` when nothing waits for it any more (answered, timed out, cancelled).
#[tauri::command]
pub async fn codev_agent_preview_reply(
    request: String,
    data: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    error: Option<String>,
) -> bool {
    crate::preview_tool::reply(
        &request,
        crate::preview_tool::Reply {
            data,
            width,
            height,
            error,
        },
    )
}

/// ADR-0020 L1: the window answers the `debugger` tool's request `request` — the debugging session's state after
/// the action (`state`), and why the action failed (`error`). `false` when nothing waits for it any more (answered,
/// timed out, cancelled).
#[tauri::command]
pub async fn codev_agent_debug_reply(
    request: String,
    state: Option<serde_json::Value>,
    error: Option<String>,
) -> bool {
    crate::live_debug_tool::reply(&request, crate::live_debug_tool::Reply { state, error })
}

/// H7: the person answers the form an MCP server opened (`request`): `accept` with `content`, `decline` or `cancel`.
/// The answer is checked against the form in Rust (one that does not fit is refused with the reason, and the form
/// stays open); the decision goes to the audit log of `root` — the server and the field names, never the values.
/// `false` when no form waits any more.
#[tauri::command]
pub async fn codev_agent_elicit_reply(
    app: tauri::AppHandle,
    root: String,
    request: String,
    action: String,
    content: Option<serde_json::Value>,
) -> Result<bool, String> {
    let Some(d) = crate::codev_elicit::reply(&request, &action, content.as_ref())? else {
        return Ok(false);
    };
    tauri::async_runtime::spawn_blocking(move || {
        let entry = crate::board::IdeAudit {
            feature: if d.agent { "agents" } else { "mcp" }.into(),
            action: format!(
                "{}elicit.{}",
                if d.agent { "agents.acp." } else { "" },
                d.action
            ),
            command: if d.fields.is_empty() {
                format!("{}: {}", d.server, d.action)
            } else {
                format!("{}: {} ({})", d.server, d.action, d.fields.join(", "))
            },
            scope: Some(d.server.clone()),
            approved: d.action == "accept",
            reason: None,
            outcome: Some("ok".into()),
            decided_at: None,
        };
        let _ = crate::board::record_ide_audit(&app, &root, &entry);
    })
    .await
    .map_err(|e| format!("audit task failed: {e}"))?;
    Ok(true)
}

/// Responde a um pedido de aprovação. `false` se não havia nada pendente com esse id.
#[tauri::command]
pub fn codev_agent_approve(
    session_id: String,
    tool_use_id: String,
    allow: bool,
    reason: Option<String>,
    remember: Option<bool>,
    driver: Option<String>,
) -> bool {
    // RF-P04: who drives a PairCode session when the human decides (the audit log records it)
    codev_agent::set_driver(&session_id, driver);
    codev_agent::approve(
        &session_id,
        &tool_use_id,
        allow,
        reason,
        remember.unwrap_or(false),
    )
}

/// Decide os hunks de um `hunk_review` (docs/v2/RF-CODEV-STREAM.md §4): só os aceites são
/// escritos; um hunk sem decisão conta como recusado. Erro se a sessão, a chamada ou um
/// hunk não existirem (a revisão continua à espera).
#[tauri::command]
pub fn codev_agent_review(
    session_id: String,
    call: String,
    decisions: Vec<codev_agent::HunkVerdict>,
    driver: Option<String>,
) -> Result<(), String> {
    codev_agent::set_driver(&session_id, driver);
    codev_agent::review(&session_id, &call, &decisions)
}

/// RF-A03/A04: o override do Arquitecto a uma alteração que viola as regras, com o número de um
/// ADR aceite (fica no registo de auditoria). Depois disso, os hunks da chamada podem ser aceites.
#[tauri::command]
pub fn codev_agent_override(session_id: String, call: String, adr: String) -> Result<(), String> {
    codev_agent::override_violation(&session_id, &call, &adr)
}

/// Muda o modo da sessão (Manual/Assistido/Auto) — a modebar.
#[tauri::command]
pub fn codev_agent_set_mode(session_id: String, mode: String) -> bool {
    codev_agent::set_mode(&session_id, &mode)
}

/// H7: uma mensagem escrita com o turno a correr entra nesse turno. `false`: nenhum turno corre (a UI manda-a
/// como um turno seu).
#[tauri::command]
pub async fn codev_agent_interject(session_id: String, text: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || codev_agent::interject(&session_id, &text))
        .await
        .unwrap_or(false)
}

/// Cancela o turno em curso (botão Parar).
#[tauri::command]
pub fn codev_agent_cancel(session_id: String) -> bool {
    codev_agent::cancel(&session_id)
}

/// Fecha a sessão. Multi Co-Dev (fase 3): as reservas de ficheiros dela voltam e a worktree sai
/// se não tiver alterações por commitar (com `keep_worktree`, fica: a mesma issue recomeça nela) —
/// fora da thread da interface (espera que o turno pare).
#[tauri::command]
pub async fn codev_agent_close(session_id: String, keep_worktree: Option<bool>) -> bool {
    tauri::async_runtime::spawn_blocking(move || {
        codev_agent::close_keeping(&session_id, keep_worktree.unwrap_or(false))
    })
    .await
    .unwrap_or(false)
}

/// As sessões gravadas do projecto `root` (mais recentes primeiro).
#[tauri::command]
pub async fn codev_agent_sessions(root: String) -> Vec<tutor_agent::session::SessionSummary> {
    codev_agent::list_sessions(&root, None)
}

/// As sessões abertas nesta execução da app (o mapa de agentes do Co-Dev): id, pasta, modelo,
/// issue e se há um turno a correr. Só leitura.
#[tauri::command]
pub fn codev_agent_live() -> Vec<codev_agent::LiveSession> {
    codev_agent::live_sessions()
}

/// O histórico simplificado de uma sessão aberta (para redesenhar a conversa retomada).
#[tauri::command]
pub async fn codev_agent_history(
    session_id: String,
) -> Result<Vec<tutor_agent::session::HistoryItem>, String> {
    codev_agent::history(&session_id)
}

/// Liga/desliga o modo plano da sessão (só leitura até o plano ser aprovado).
#[tauri::command]
pub fn codev_agent_set_plan(session_id: String, on: bool) -> Result<(), String> {
    codev_agent::set_plan(&session_id, on)
}

/// Os checkpoints de ficheiros da sessão (um por turno que alterou ficheiros); cada um diz se
/// a conversa também pode voltar a esse ponto (`conversation`).
#[tauri::command]
pub async fn codev_agent_checkpoints(
    session_id: String,
) -> Result<Vec<codev_agent::CheckpointView>, String> {
    codev_agent::checkpoints(&session_id)
}

/// Phase 3: one file of a turn's diff — the patch and both versions, from the turn's checkpoint to the tree its
/// `turn_diff` event named (only a tree, only a path inside the project).
#[tauri::command]
pub async fn codev_agent_turn_file(
    session_id: String,
    checkpoint: u32,
    tree: String,
    path: String,
) -> Result<tutor_agent::checkpoint::FileDiff, String> {
    tauri::async_runtime::spawn_blocking(move || {
        codev_agent::turn_file(&session_id, checkpoint, &tree, &path)
    })
    .await
    .map_err(|e| format!("turn diff task failed: {e}"))?
}

/// Repõe os ficheiros como estavam no checkpoint (antes do turno que o criou); com
/// `conversation: true` («Rewind to here»), a conversa volta também a esse ponto.
#[tauri::command]
pub async fn codev_agent_rewind(
    session_id: String,
    checkpoint: u32,
    conversation: Option<bool>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        codev_agent::rewind(&session_id, checkpoint, conversation.unwrap_or(false))
    })
    .await
    .map_err(|e| format!("rewind task failed: {e}"))?
}

/// As regras de permissões do projecto e do utilizador (painel de permissões, A3 HARNESS-05).
#[tauri::command]
pub async fn codev_agent_permissions(root: String) -> codev_agent::PermissionsView {
    codev_agent::permissions(&root, tutor_agent::trust::default_store().as_deref())
}

/// Grava as regras do projecto (`.dxtutor/permissions.json`), confia nelas tal como gravadas e aplica-as às
/// sessões abertas.
#[tauri::command]
pub async fn codev_agent_save_permissions(
    root: String,
    rules: tutor_agent::permissions::Rules,
) -> Result<(), String> {
    codev_agent::save_permissions(&root, rules, tutor_agent::trust::default_store().as_deref())
}

/// O que o projecto define para o agente: comandos, skills, hooks e servidores MCP (com o
/// estado de confiança dos que fazem correr comandos).
#[tauri::command]
pub async fn codev_agent_extensions(root: String) -> codev_agent::ExtensionsStatus {
    codev_agent::extensions_status(
        &root,
        tutor_agent::trust::default_store().as_deref(),
        tutor_agent::mcp::user_config().as_deref(),
    )
}

/// Confia nos hooks (`kind: "hooks"`), nos servidores MCP (`"mcp"`), na sandbox, no `llm.json` ou nas
/// permissões (`"permissions"`) do projecto, tal como estão agora (deixa de valer se o ficheiro mudar).
/// Valem para as sessões novas; as permissões também para as abertas.
///
/// S1: a skill (`"skill:<pasta>"`) or command (`"command:<nome>"`) of the project too. With a high finding of the
/// integrity scan, a reason is required; `fingerprint` is what the person reviewed (a change since is refused).
/// Audited before and with the result.
#[tauri::command]
pub async fn codev_agent_trust(
    app: tauri::AppHandle,
    root: String,
    kind: String,
    ask: Option<codev_agent::TrustAsk>,
) -> Result<(), String> {
    mcp_blocking(move || {
        let audit = mcp_audit(&app, &root);
        codev_agent::trust_reviewed(
            &root,
            &kind,
            tutor_agent::trust::default_store().as_deref(),
            &ask.unwrap_or_default(),
            &audit,
        )
    })
    .await
}

fn mcp_env() -> crate::codev_mcp::McpEnv {
    crate::codev_mcp::McpEnv {
        user_mcp: tutor_agent::mcp::user_config(),
        trust_store: tutor_agent::trust::default_store(),
        tokens: crate::codev_mcp::os_tokens(),
    }
}

fn mcp_audit(
    app: &tauri::AppHandle,
    root: &str,
) -> impl Fn(&crate::board::IdeAudit) -> Result<(), String> {
    let (app, root) = (app.clone(), root.to_string());
    move |row| crate::board::record_ide_audit(&app, &root, row).map_err(|e| e.message)
}

async fn mcp_blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("MCP task failed: {e}"))?
}

/// Signs in to a remote MCP server (OAuth): the browser opens at its authorization server and comes
/// back to a loopback address; the tokens go to the OS keychain (never to the UI). A human action:
/// audited before and with the result. Waits up to 3 minutes.
#[tauri::command]
pub async fn codev_mcp_sign_in(
    app: tauri::AppHandle,
    root: String,
    server: String,
) -> Result<tutor_agent::mcp::oauth::SignedIn, String> {
    mcp_blocking(move || {
        let audit = mcp_audit(&app, &root);
        crate::codev_mcp::sign_in(
            std::path::Path::new(root.trim()),
            &mcp_env(),
            &server,
            &crate::commands::vault::open_browser,
            tutor_agent::mcp::oauth::SIGN_IN_WAIT,
            &audit,
        )
    })
    .await
}

/// Signs out of a remote MCP server: its tokens leave the keychain (audited).
#[tauri::command]
pub async fn codev_mcp_sign_out(
    app: tauri::AppHandle,
    root: String,
    server: String,
) -> Result<(), String> {
    mcp_blocking(move || {
        let audit = mcp_audit(&app, &root);
        crate::codev_mcp::sign_out(
            std::path::Path::new(root.trim()),
            &mcp_env(),
            &server,
            &audit,
        )
    })
    .await
}

/// Approves the changed definition of an MCP tool — only the one the human reviewed (`hash`); it is
/// offered to the model from the next conversation. Audited before and with the result.
#[tauri::command]
pub async fn codev_mcp_approve_tool(
    app: tauri::AppHandle,
    root: String,
    server: String,
    tool: String,
    hash: String,
) -> Result<(), String> {
    mcp_blocking(move || {
        let audit = mcp_audit(&app, &root);
        crate::codev_mcp::approve_tool(
            std::path::Path::new(root.trim()),
            &mcp_env(),
            &server,
            &tool,
            &hash,
            &audit,
        )
    })
    .await
}

/// H7: the person's plugins (`~/.config/dxtutor/plugins`), as installed, with what each brings and whether its files
/// are still the ones installed. Read only.
#[tauri::command]
pub async fn codev_plugins() -> Result<serde_json::Value, String> {
    mcp_blocking(move || {
        let user = tutor_agent::context::user_dir();
        let list = user
            .as_deref()
            .map(tutor_agent::plugins::status)
            .unwrap_or_default();
        Ok(serde_json::json!({
            "dir": user.map(|u| u.join(tutor_agent::plugins::DIR).display().to_string()),
            "plugins": list,
        }))
    })
    .await
}

fn plugin_user_dir() -> Result<std::path::PathBuf, String> {
    tutor_agent::context::user_dir().ok_or_else(|| "no HOME for the person's plugins".to_string())
}

/// H7: fetches a plugin (`https://` git URL or `owner/repo`; `path` = its folder in a marketplace) into the app's
/// staging folder and answers with its manifest, contents and integrity report — nothing is installed. Audited.
#[tauri::command]
pub async fn codev_plugin_fetch(
    app: tauri::AppHandle,
    root: String,
    source: String,
    path: Option<String>,
    git_ref: Option<String>,
) -> Result<crate::codev_plugins::Fetched, String> {
    let staging = crate::local_data_dir(&app)
        .map_err(|e| e.to_string())?
        .join("plugin-staging");
    mcp_blocking(move || {
        let audit = mcp_audit(&app, &root);
        let user = tutor_agent::context::user_dir();
        crate::codev_plugins::fetch(
            &source,
            path.as_deref(),
            git_ref.as_deref(),
            &staging,
            user.as_deref(),
            &crate::codev_plugins::git_clone,
            &audit,
        )
    })
    .await
}

/// H7: installs a fetched plugin — only the files the person reviewed (`fingerprint`); a high finding needs
/// `reason`. Audited before and with the result.
#[tauri::command]
pub async fn codev_plugin_install(
    app: tauri::AppHandle,
    root: String,
    staging: String,
    fingerprint: String,
    reason: Option<String>,
) -> Result<tutor_agent::plugins::Installed, String> {
    mcp_blocking(move || {
        let audit = mcp_audit(&app, &root);
        crate::codev_plugins::install(
            &plugin_user_dir()?,
            &staging,
            &fingerprint,
            reason.as_deref(),
            &audit,
        )
    })
    .await
}

/// H7: removes an installed plugin. Audited before and with the result.
#[tauri::command]
pub async fn codev_plugin_remove(
    app: tauri::AppHandle,
    root: String,
    name: String,
) -> Result<bool, String> {
    mcp_blocking(move || {
        let audit = mcp_audit(&app, &root);
        crate::codev_plugins::remove(&plugin_user_dir()?, &name, &audit)
    })
    .await
}
