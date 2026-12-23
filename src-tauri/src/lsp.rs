// Multi-language LSP client (JSON-RPC over stdio) for the dxtutor IDE.
//
// ONE server per PROJECT, per language: a session is keyed by (languageId, project
// root), where the root is the NEAREST ancestor holding that language's marker
// (Cargo.toml for Rust, go.mod for Go, tsconfig/package.json for TS, pyproject for
// Python). Rooting the server at the file's own project keeps the index small, fast
// and correct, and makes a DETACHED project resolve — which a single server rooted
// at a huge monorepo never would. The language registry (`languages/registry.json`, through
// `tutor_eval::langreg`: languages, servers, root markers, init options, ready signals, quirks)
// is the ONLY language-specific part; everything below is protocol-generic.
//
// THREADING: every command is `async` and runs its blocking work (the LSP
// round-trip and the "wait for index" poll) on `spawn_blocking`, NEVER on the
// webview's main thread — otherwise a hover (which fires continuously) blocking on
// the index would freeze the whole app.
//
// Each session owns a child process and a reader thread that demultiplexes
// responses by id and forwards `publishDiagnostics` to the UI. A `ready` flag is
// set when the server finishes its first indexing pass; user-driven navigation
// waits (bounded) for it, hover does not.

use std::collections::{HashMap, HashSet};
use std::ffi::OsString;
use std::io::{BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};
use tutor_eval::langcontrib::{self, ContribLanguage, FileLanguage};
use tutor_eval::langreg::{self, Server};
use tutor_eval::lspconf::{self, Effective, TrustStore};
use tutor_eval::lspinstall;

// LSP P6: how a server ends (`shutdown`/`exit`, reaped), idle servers and the cap, its log
mod lifecycle;
pub use lifecycle::shutdown_all;
use lifecycle::{emitter, Emit, Reason};

// ADR-0012 B5a: this file keeps the session types, the language of a file and the commands
mod config;
pub use config::*;
mod diagnostics;
pub use diagnostics::*;
mod resolver;
pub(crate) use resolver::*;
mod sessions;
use sessions::*;
mod wire;
use wire::*;

struct Session {
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    next_id: i64,
    pending: HashMap<i64, Sender<Value>>,
    open: HashSet<String>,
    /// `initialize` respondido e `initialized` enviado. A sessão entra no mapa ANTES disso (o
    /// arranque bloqueia segundos); quem a encontrar lá espera por isto antes de lhe mandar
    /// pedidos — um pedido antes do `initialize` viola o protocolo, e o jdtls ficava a responder
    /// listas vazias ao completion e ao signatureHelp durante a sessão inteira.
    initialized: bool,
    /// As capacidades que o servidor anunciou no `initialize` (`ServerCapabilities`), para dizer
    /// «este servidor não tem isto» em vez de um erro ou de uma lista vazia.
    server_caps: Value,
    ready: bool,
    /// Substring marking the end-of-index `$/progress` for this server (see `Lang`).
    ready_signal: String,
    /// What the session was started with (`fingerprint`): when the effective entry changes (an
    /// override file), the session is stale and is restarted.
    fingerprint: String,
    /// The server's settings (`settings` of the effective entry, dotted keys nested): the answer to
    /// `workspace/configuration`.
    settings: Value,
    /// The open folder whose override files made this session's entry (`None`: outside them all).
    project: Option<String>,
    /// token → begin-title, so an `end` event (whose own title is empty) can be matched
    /// against `ready_signal` by the title announced when the work began.
    progress_titles: HashMap<String, String>,
    // ── LSP P6 (`lifecycle`) ──
    /// Its key in the session map ([`session_key`]).
    key: String,
    /// The server's label (`rust-analyzer`) and the root it runs at: the list of servers, the log.
    label: String,
    root: String,
    /// The process id (`None` once it has ended).
    pid: Option<u32>,
    started: Instant,
    /// The last time something was sent to it (a request, a notification, a document opened or
    /// closed) or it was handed out for one: a server with no open document is idle from here.
    last_used: Instant,
    /// `initialize` was answered: a stop sends `shutdown` first (before it, only `exit` is allowed).
    handshaken: bool,
    /// Being shut down (or ended): nothing new is sent to it.
    stopping: bool,
    /// Where its events go (`lsp://diagnostics`, `lsp://status`, `lsp://log`, …).
    emit: Emit,
}

type SessionMap = Arc<Mutex<HashMap<String, Arc<Mutex<Session>>>>>;

#[derive(Default, Clone)]
pub struct LspState(SessionMap);

/// A session group — ONE server per (group, project root): its registry server entry plus what
/// a session needs. Everything language-specific comes from the language registry
/// (`languages/registry.json`, read through `tutor_eval::langreg`) with the user's and the
/// project's override files over it (`tutor_eval::lspconf`); this is only a view of it.
#[derive(Clone)]
struct Lang {
    /// The server id (`rust`, `typescript`, `cpp`, …) — the session-key prefix and the
    /// `language` the UI hears (`ServerStatus`, workspace symbols).
    id: String,
    /// Project-root markers: the session roots at the nearest ancestor holding ANY.
    markers: Vec<String>,
    /// Human label of the server, for the progress pill ("rust-analyzer", "gopls", …).
    server_label: String,
    /// Lowercase substring that, in the TOKEN or the BEGIN-title of a finishing `$/progress`,
    /// marks the symbol index as built (session becomes `ready`). MEASURED per server:
    /// rust-analyzer's token is `rustAnalyzer/cachePriming`; gopls titles its startup "Setting up
    /// workspace"; pyright sends nothing (empty ⇒ ready as soon as `initialized`).
    ready_signal: String,
    server: Server,
    /// The open folder whose override files apply (`None`: the file is outside every open folder).
    project: Option<String>,
    /// The registry this entry came from (bundled + user + project), with what it was made of.
    eff: Arc<Effective>,
}

impl Lang {
    fn of(server: &Server, project: Option<String>, eff: Arc<Effective>) -> Lang {
        Lang {
            id: server.id.clone(),
            markers: server.root_markers.clone(),
            server_label: server.label.clone(),
            ready_signal: server.ready_signal.clone(),
            server: server.clone(),
            project,
            eff,
        }
    }
}

/// Every session group of a project's effective registry (a server no language uses — an override
/// turned it off — is not one).
fn langs_for(project: Option<&str>) -> Vec<Lang> {
    let eff = effective(project);
    eff.registry
        .servers
        .iter()
        .filter(|s| serves_a_language(&eff.registry, &s.id))
        .map(|s| Lang::of(s, project.map(String::from), eff.clone()))
        .collect()
}

/// Does some language use this server?
fn serves_a_language(reg: &langreg::Registry, server_id: &str) -> bool {
    reg.languages
        .iter()
        .any(|l| l.server.as_deref() == Some(server_id))
}

/// The session group of a file: its language (by file name or extension, case-insensitive; by the
/// first line for a file whose name says nothing) and that language's server — in the registry of
/// the open folder the file is in (its override files included). A file the registry does not know
/// may be a language an installed VSIX contributes (LSP P4, [`file_language`]).
fn lang_for_path(path: &str) -> Option<Lang> {
    let project = project_of(path);
    let eff = effective(project.as_deref());
    let server = file_language(&eff.registry, path)?
        .server(&eff.registry)?
        .clone();
    Some(Lang::of(&server, project, eff))
}

/// The languages the installed VS Code extensions contribute (LSP P4), as the UI last sent them
/// (`lsp_contributions`). Only file routing: the server one of them gets comes from the registry
/// (`vscodeExtensions` + `vscodeLanguages`, see `tutor_eval::langcontrib`); a VSIX never brings a
/// command.
fn contributed() -> &'static Mutex<Vec<ContribLanguage>> {
    static C: OnceLock<Mutex<Vec<ContribLanguage>>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(Vec::new()))
}

/// The language of a file: the registry's rules first, then the VSIX languages
/// (`langcontrib::file_language`; the first line is read only when the name says nothing).
fn file_language<'a>(reg: &'a langreg::Registry, path: &str) -> Option<FileLanguage<'a>> {
    let langs = contributed().lock().unwrap().clone();
    langcontrib::file_language(reg, &langs, path, || {
        langreg::first_line_of(Path::new(path))
    })
}

/// The open folder a file belongs to (the deepest one), whose `.dxtutor/lsp.json` applies.
fn project_of(path: &str) -> Option<String> {
    fallback_root(path, &workspace_roots().lock().unwrap())
}

/// Pastas abertas na app (registadas por `lsp_start`). São a raiz de reserva de um ficheiro
/// que não está dentro de nenhum projecto com marcador — um `Main.java` solto, um `.sql`
/// (o SQL não tem marcador nenhum) — para o servidor arrancar à mesma.
fn workspace_roots() -> &'static Mutex<HashSet<String>> {
    static W: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    W.get_or_init(|| Mutex::new(HashSet::new()))
}

/// A pasta aberta mais funda que contém `path` (`None` se o ficheiro está fora de todas).
fn fallback_root(path: &str, roots: &HashSet<String>) -> Option<String> {
    roots
        .iter()
        .filter(|r| {
            let r = r.trim_end_matches('/');
            path.strip_prefix(r)
                .is_some_and(|rest| rest.starts_with('/'))
        })
        .max_by_key(|r| r.len())
        .map(|r| r.trim_end_matches('/').to_string())
}

/// Nearest ancestor directory of `path` holding any of `markers` (the file's project root).
fn project_root_for(path: &str, markers: &[String]) -> Option<String> {
    let mut dir = std::path::Path::new(path).parent();
    while let Some(d) = dir {
        if markers.iter().any(|m| d.join(m).exists()) {
            return Some(d.to_string_lossy().to_string());
        }
        dir = d.parent();
    }
    None
}

/// Se o servidor de linguagem de um ficheiro está instalado: sem servidor, `session_for` não abre
/// sessão e não dá erro — o editor ficaria calado. A UI pergunta isto para avisar o que falta e
/// como o instalar.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerStatus {
    /// O id da linguagem (`java`, `kotlin`, …).
    pub language: String,
    /// O servidor que o dxtutor procura (`jdtls`, `kotlin-language-server`, …).
    pub server: String,
    pub installed: bool,
    /// Porque não foi encontrado (a mensagem de `server_cmd`).
    pub problem: Option<String>,
    /// Onde foi encontrado: o programa que arranca (LSP P3).
    pub found_at: Option<String>,
    /// Foi o dxtutor que o instalou (`<dados da app>/lsp-servers`).
    pub managed: bool,
    /// O `.dxtutor/lsp.json` do projecto pede um comando que o humano ainda não aprovou: o servidor
    /// não arranca até lá (o editor mostra o pedido com o comando exacto).
    pub approval: Option<lspconf::Approval>,
}

/// O estado do servidor da linguagem de `path` (`None` se o ficheiro não tem servidor conhecido).
/// Resolve-o exactamente como uma sessão o resolveria (`server_cmd`: PATH aumentado + pistas), com
/// os ficheiros de overrides do utilizador e do projecto.
pub fn server_status(path: &str) -> Option<ServerStatus> {
    let lang = lang_for_path(path)?;
    let (installed, problem, approval, found_at) = match server_cmd(&lang.server) {
        Ok((program, _)) => {
            let cwd = project_root_for(path, &lang.markers)
                .or_else(|| lang.project.clone())
                .unwrap_or_default();
            let approval = pending_approval(&lang, &program, &cwd);
            (true, None, approval, Some(program))
        }
        Err(e) => (false, Some(e), None, None),
    };
    let managed = match (&found_at, managed_root()) {
        (Some(p), Some(m)) => Path::new(p).starts_with(m),
        _ => false,
    };
    Some(ServerStatus {
        language: lang.id.clone(),
        server: lang.server_label.clone(),
        installed,
        problem,
        found_at,
        managed,
        approval,
    })
}

/// What the install commands (LSP P3, `commands/lsp_install.rs`) need for a file: the server the
/// editor uses for it and the registries it came from (the trusted one = bundled + the user's file).
pub(crate) fn install_target(path: &str) -> Option<(Server, Arc<Effective>)> {
    let lang = lang_for_path(path)?;
    Some((lang.server, lang.eff))
}

// ── Commands — all async: the blocking work runs on spawn_blocking, off the UI thread. ──

/// Se o servidor de linguagem do ficheiro está instalado (para a UI avisar quando falta).
#[tauri::command]
pub async fn lsp_server_status(path: String) -> Result<Option<ServerStatus>, String> {
    tauri::async_runtime::spawn_blocking(move || server_status(&path))
        .await
        .map_err(|e| e.to_string())
}

/// LSP P4: the languages the installed VS Code extensions contribute (merged by id), sent by the UI
/// when the app starts and after each install or uninstall — the whole list each time, so an
/// uninstalled VSIX's languages are gone. A file the registry knows never changes language; a
/// VSIX-only language reaches a server only as `tutor_eval::langcontrib` says.
#[tauri::command]
pub async fn lsp_contributions(languages: Vec<ContribLanguage>) -> Result<(), String> {
    set_contributions(languages);
    Ok(())
}

fn set_contributions(languages: Vec<ContribLanguage>) {
    let clean = languages
        .into_iter()
        .filter(|l| !l.id.trim().is_empty())
        .map(|mut l| {
            l.from = l.from.iter().map(|x| x.to_ascii_lowercase()).collect();
            l
        })
        .collect();
    *contributed().lock().unwrap() = clean;
}

// ── Overrides (LSP P2): the user file, the project's `.dxtutor/lsp.json`, approvals, reload ──

/// The override files of the open folder `root` (their errors, if they were ignored) and the
/// registry the editor uses there (bundled + user + project), with the approvals still missing.
/// Reads any file that changed first.
#[tauri::command]
pub async fn lsp_config(
    app: AppHandle,
    state: State<'_, LspState>,
    root: Option<String>,
) -> Result<LspConfigView, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let project = root.as_deref().map(register_root);
        reload_changed(&app, &map);
        config_view(project.as_deref())
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn lsp_config_file(kind: String, root: Option<String>) -> Result<ConfigFile, String> {
    tauri::async_runtime::spawn_blocking(move || config_file(&kind, root.as_deref()))
        .await
        .map_err(|e| e.to_string())?
}

/// Save the user's override file (only that file: the path is decided here) and apply it at once.
/// An invalid file is saved too — it is being edited — and its report says why it is ignored.
#[tauri::command]
pub async fn lsp_user_config_save(
    app: AppHandle,
    state: State<'_, LspState>,
    text: String,
) -> Result<lspconf::FileReport, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if text.len() as u64 > lspconf::MAX_FILE_BYTES {
            return Err("an override file is at most 512 KiB".to_string());
        }
        let path = user_file().ok_or("dxtutor has no config folder here")?;
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        }
        std::fs::write(&path, text).map_err(|e| format!("{}: {e}", path.display()))?;
        // every open folder sees the user file: all of them are read again
        let mut keys: Vec<String> = conf().lock().unwrap().cache.keys().cloned().collect();
        if !keys.iter().any(|k| k.is_empty()) {
            keys.push(String::new());
        }
        reload(&app, &map, &keys);
        Ok(effective(None).user.clone().unwrap_or_default())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The human's decision on a server the project's `.dxtutor/lsp.json` asks for. `hash` is the one
/// the dialog showed (`ServerStatus.approval`): if the project's command changed since, nothing is
/// approved. The decision goes to the audit log FIRST (no audit, no approval); an approval is kept
/// for this project and this exact command, and the server starts for the open files.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn lsp_approve_server(
    app: AppHandle,
    state: State<'_, LspState>,
    root: String,
    server: String,
    hash: String,
    approved: bool,
    reason: Option<String>,
    decided_at: Option<i64>,
) -> Result<(), String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let project = register_root(&root);
        reload_changed(&app, &map);
        let eff = effective(Some(&project));
        let entry = eff
            .registry
            .server(&server)
            .cloned()
            .ok_or_else(|| format!("no language server `{server}` in this project"))?;
        let (program, _) = server_cmd(&entry)?;
        let lang = Lang::of(&entry, Some(project.clone()), eff.clone());
        let req = pending_approval(&lang, &program, &project)
            .ok_or("this language server needs no approval (or it is approved already)")?;
        if req.hash != hash {
            return Err(
                "the project's command changed since it was shown — review it again".to_string(),
            );
        }
        crate::board::record_ide_audit(
            &app,
            &project,
            &crate::board::IdeAudit {
                feature: "lsp".into(),
                action: "lsp.server.approve".into(),
                command: req.audit_text(),
                scope: Some(format!(
                    "{} · asked by {} · cwd {}",
                    req.label, req.file, req.cwd
                )),
                approved,
                reason,
                outcome: None,
                decided_at,
            },
        )
        .map_err(|e| format!("not approved: the audit log failed ({})", e.message))?;
        if !approved {
            return Ok(());
        }
        trust().approve(&project, &server, &hash, crate::board::now_ms())?;
        // running sessions of this project get what was approved (a settings-only approval: the
        // project's settings; initOptions: a restart)
        reconcile(&app, &map, &HashMap::from([(project.clone(), eff.clone())]));
        // the open files of this language start their server now
        let paths: Vec<String> = docs().lock().unwrap().keys().cloned().collect();
        for p in paths {
            if locate(&p)
                .is_some_and(|(l, _)| l.id == server && l.project.as_deref() == Some(&project))
            {
                let _ = open_session(&map, &app, &p);
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lsp_start(
    app: AppHandle,
    state: State<'_, LspState>,
    root: String,
) -> Result<(), String> {
    let map = state.0.clone();
    workspace_roots()
        .lock()
        .unwrap()
        .insert(root.trim_end_matches('/').to_string());
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        // Warm up every language whose project marker sits AT the opened folder, so the
        // (possibly minutes-long) first index starts before the student navigates. A server the
        // project's `.dxtutor/lsp.json` asks for without an approval does not start.
        let project = root.trim_end_matches('/').to_string();
        for lang in langs_for(Some(&project)) {
            if lang
                .markers
                .iter()
                .any(|m| std::path::Path::new(&root).join(m).exists())
            {
                if let Ok((program, args)) = server_cmd(&lang.server) {
                    let Ok(lang) = gate(&lang, &program, &root) else {
                        continue;
                    };
                    let key = session_key(&lang, &root);
                    let _ = get_or_start(&map, &emitter(&app), &key, &root, &lang, &program, &args);
                }
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lsp_did_open(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    text: String,
    language_id: String,
) -> Result<(), String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        // remembered, so a server that starts later gets it too; sent once per session
        docs().lock().unwrap().insert(
            path.clone(),
            OpenDoc {
                language_id,
                version: 1,
                text,
            },
        );
        open_session(&map, &app, &path)?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lsp_did_change(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    text: String,
    version: i64,
) -> Result<(), String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        {
            let mut d = docs().lock().unwrap();
            match d.get_mut(&path) {
                Some(doc) => {
                    doc.version = version;
                    doc.text = text.clone();
                }
                None => {
                    let language_id = lang_for_path(&path)
                        .and_then(|l| {
                            file_language(&l.eff.registry, &path).map(|x| x.lsp_id().to_string())
                        })
                        .unwrap_or_default();
                    d.insert(
                        path.clone(),
                        OpenDoc {
                            language_id,
                            version,
                            text: text.clone(),
                        },
                    );
                }
            }
        }
        let uri = path_to_uri(&path);
        diag_stamps()
            .lock()
            .unwrap()
            .0
            .insert(uri.clone(), Instant::now());
        let Some((session, opened)) = open_session(&map, &app, &path)? else { return Ok(()); };
        if opened {
            return Ok(()); // a server that had not seen the file got it whole in the didOpen
        }
        session_notify(
            &session,
            "textDocument/didChange",
            json!({ "textDocument": { "uri": uri, "version": version }, "contentChanges": [{ "text": text }] }),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lsp_definition(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    line: u32,
    character: u32,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        semantic(
            &session,
            "textDocument/definition",
            pos(&path, line, character),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lsp_references(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    line: u32,
    character: u32,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        let mut p = pos(&path, line, character);
        p["context"] = json!({ "includeDeclaration": true });
        semantic(&session, "textDocument/references", p)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lsp_hover(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    line: u32,
    character: u32,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        // Hover fires continuously — NEVER block on readiness: always ask the server and let
        // it answer (it returns null fast while still indexing). Gating on `ready` here was a
        // bug: a server whose end-of-index signal we don't yet recognise would never hover.
        session_request(&session, "textDocument/hover", pos(&path, line, character))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Sugestões de completion na posição (`textDocument/completion`). Como o hover, nunca espera
/// pelo fim da indexação: chega enquanto se escreve, e o servidor responde com o que tiver.
/// `trigger_character` (ex. `.`) quando foi esse carácter que abriu a lista.
#[tauri::command]
pub async fn lsp_completion(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    line: u32,
    character: u32,
    trigger_character: Option<String>,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        let mut p = pos(&path, line, character);
        p["context"] = match trigger_character {
            Some(c) if !c.is_empty() => json!({ "triggerKind": 2, "triggerCharacter": c }),
            _ => json!({ "triggerKind": 1 }),
        };
        session_request(&session, "textDocument/completion", p)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A assinatura da chamada em que está o cursor (`textDocument/signatureHelp`). Como o hover,
/// não espera pelo fim da indexação. `trigger_character` (`(` ou `,`) quando foi esse carácter
/// que a pediu; `is_retrigger` quando a assinatura já estava à vista (o servidor pode manter a
/// escolhida entre sobrecargas).
#[tauri::command]
pub async fn lsp_signature_help(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    line: u32,
    character: u32,
    trigger_character: Option<String>,
    is_retrigger: Option<bool>,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        let mut p = pos(&path, line, character);
        let retrigger = is_retrigger.unwrap_or(false);
        p["context"] = match trigger_character {
            Some(c) if !c.is_empty() => {
                json!({ "triggerKind": 2, "triggerCharacter": c, "isRetrigger": retrigger })
            }
            _ => json!({ "triggerKind": if retrigger { 3 } else { 1 }, "isRetrigger": retrigger }),
        };
        session_request(&session, "textDocument/signatureHelp", p)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Os diagnósticos publicados (`diagnostics`, a lista de um ficheiro) nas LINHAS do intervalo
/// `sl..=el` — o contexto que o servidor quer para propor correcções. Por linha, não pela
/// posição exacta (como o VS Code): com o cursor em `broken` e o erro marcado no `42` da mesma
/// linha, sem isto o jdtls não recebia o diagnóstico e não propunha a correcção.
fn diagnostics_in_range(diagnostics: &Value, sl: u32, el: u32) -> Vec<Value> {
    let line = |v: &Value| v["line"].as_u64().unwrap_or(0);
    let (s, e) = (sl as u64, el as u64);
    diagnostics
        .as_array()
        .into_iter()
        .flatten()
        .filter(|d| line(&d["range"]["start"]) <= e && s <= line(&d["range"]["end"]))
        .cloned()
        .collect()
}

/// As code actions (correcções e refactorings) para o intervalo, com os diagnósticos já
/// publicados que o tocam (`textDocument/codeAction`). Não espera pela indexação.
#[tauri::command]
pub async fn lsp_code_action(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    start_line: u32,
    start_character: u32,
    end_line: u32,
    end_character: u32,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        let uri = path_to_uri(&path);
        // logo depois de uma edição, os diagnósticos em cache são do texto antigo
        wait_fresh_diagnostics(&uri, Duration::from_secs(2));
        let diagnostics = diag_cache()
            .lock()
            .unwrap()
            .get(&uri)
            .map(|d| diagnostics_in_range(d, start_line, end_line))
            .unwrap_or_default();
        session_request(
            &session,
            "textDocument/codeAction",
            json!({
                "textDocument": { "uri": uri },
                "range": {
                    "start": { "line": start_line, "character": start_character },
                    "end": { "line": end_line, "character": end_character }
                },
                "context": { "diagnostics": diagnostics, "triggerKind": 1 }
            }),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Executa no servidor o comando de uma code action (`workspace/executeCommand`). As
/// edições que daí resultem chegam à UI pelo evento `lsp://apply-edit`.
#[tauri::command]
pub async fn lsp_execute_command(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    command: String,
    arguments: Option<Value>,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        let mut params = json!({ "command": command });
        if let Some(a) = arguments.filter(|a| !a.is_null()) {
            params["arguments"] = a;
        }
        session_request(&session, "workspace/executeCommand", params)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Os parâmetros de `textDocument/formatting` (sem intervalo) ou `textDocument/rangeFormatting`.
fn format_request(
    uri: &str,
    tab_size: u32,
    insert_spaces: bool,
    range: Option<(u32, u32, u32, u32)>,
) -> (&'static str, Value) {
    let mut params = json!({
        "textDocument": { "uri": uri },
        "options": { "tabSize": tab_size, "insertSpaces": insert_spaces }
    });
    match range {
        Some((sl, sc, el, ec)) => {
            params["range"] = json!({
                "start": { "line": sl, "character": sc },
                "end": { "line": el, "character": ec }
            });
            ("textDocument/rangeFormatting", params)
        }
        None => ("textDocument/formatting", params),
    }
}

/// Formata o documento (ou só o intervalo, se vier) — devolve as `TextEdit` do servidor,
/// `null` se ele não formatou (sem suporte ou erro: o kotlin-language-server, por exemplo,
/// falha a formatar um fragmento, porque o ktfmt analisa o intervalo sozinho).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn lsp_format(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    tab_size: u32,
    insert_spaces: bool,
    start_line: Option<u32>,
    start_character: Option<u32>,
    end_line: Option<u32>,
    end_character: Option<u32>,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        let range = match (start_line, start_character, end_line, end_character) {
            (Some(sl), Some(sc), Some(el), Some(ec)) => Some((sl, sc, el, ec)),
            _ => None,
        };
        let (method, params) = format_request(&path_to_uri(&path), tab_size, insert_spaces, range);
        session_request(&session, method, params)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Os símbolos do ficheiro (`textDocument/documentSymbol`): `DocumentSymbol[]` hierárquico
/// (jdtls, kotlin-language-server) ou `SymbolInformation[]`. Como o hover, não espera pela
/// indexação: o servidor responde com o que tem do ficheiro aberto.
#[tauri::command]
pub async fn lsp_document_symbols(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        session_request(
            &session,
            "textDocument/documentSymbol",
            json!({ "textDocument": { "uri": path_to_uri(&path) } }),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

/// As sessões vivas e inicializadas cuja raiz se sobrepõe à pasta `root` (a mesma, uma
/// subpasta com marcador de projecto, ou uma pasta acima), com a linguagem de cada uma.
fn sessions_under(map: &SessionMap, root: &str) -> Vec<(String, Arc<Mutex<Session>>)> {
    let root = root.trim_end_matches('/');
    let Ok(m) = map.lock() else {
        return Vec::new();
    };
    m.iter()
        .filter_map(|(key, s)| {
            let (lang, r) = split_key(key)?;
            let ok = roots_overlap(root, r) && s.lock().map(|g| g.initialized).unwrap_or(false);
            ok.then(|| (lang.to_string(), s.clone()))
        })
        .collect()
}

/// A raiz de uma sessão `r` pertence à pasta aberta `root`: a mesma, uma subpasta, ou uma acima.
fn roots_overlap(root: &str, r: &str) -> bool {
    let (root, r) = (root.trim_end_matches('/'), r.trim_end_matches('/'));
    r == root || r.starts_with(&format!("{root}/")) || root.starts_with(&format!("{r}/"))
}

/// Os símbolos da pasta inteira (`workspace/symbol`) que servem para `query`, perguntados a
/// cada servidor que já está a correr nessa pasta (em paralelo, até 5 s cada; um servidor que
/// não responde fica de fora). Devolve `[{ language, result }]`. Não arranca servidores: os
/// que existem são os das linguagens abertas (ou aquecidas pelo `lsp_start`).
/// Medido: o jdtls não devolve nada a uma consulta vazia, e o kotlin-language-server devolve
/// só o URI do ficheiro (sem linha) — a UI procura a posição no ficheiro depois de o abrir.
#[tauri::command]
pub async fn lsp_workspace_symbols(
    state: State<'_, LspState>,
    root: String,
    query: String,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let sessions = sessions_under(&map, &root);
        let out: Vec<Value> = thread::scope(|sc| {
            let jobs: Vec<_> = sessions
                .iter()
                .map(|(lang, s)| {
                    let q = query.clone();
                    sc.spawn(move || {
                        session_request_within(
                            s,
                            "workspace/symbol",
                            json!({ "query": q }),
                            Duration::from_secs(5),
                        )
                        .ok()
                        .map(|result| json!({ "language": lang, "result": result }))
                    })
                })
                .collect();
            jobs.into_iter()
                .filter_map(|j| j.join().ok().flatten())
                .collect()
        });
        Ok(Value::Array(out))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// O servidor anunciou a capacidade `name` (`true` ou um objecto de opções)?
fn server_supports(session: &Arc<Mutex<Session>>, name: &str) -> bool {
    session
        .lock()
        .map(|g| caps_support(&g.server_caps, name))
        .unwrap_or(false)
}

fn caps_support(caps: &Value, name: &str) -> bool {
    match caps.get(name) {
        Some(Value::Bool(b)) => *b,
        Some(Value::Object(_)) => true,
        _ => false,
    }
}

/// O tipo no cursor para a hierarquia de tipos (`textDocument/prepareTypeHierarchy`):
/// `{ supported, items }`. Medido: o jdtls suporta-a; o kotlin-language-server não a anuncia e
/// responde com erro (`UnsupportedOperationException`) — daí o `supported: false`, para a UI o dizer.
#[tauri::command]
pub async fn lsp_prepare_type_hierarchy(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    line: u32,
    character: u32,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        if !server_supports(&session, "typeHierarchyProvider") {
            return Ok(json!({ "supported": false, "items": [] }));
        }
        let items = session_request(
            &session,
            "textDocument/prepareTypeHierarchy",
            pos(&path, line, character),
        )?;
        Ok(json!({ "supported": true, "items": if items.is_null() { json!([]) } else { items } }))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Os supertipos ou subtipos de um item da hierarquia (`typeHierarchy/supertypes|subtypes`). O
/// `item` volta ao servidor tal como veio (com o `data` dele). `path` escolhe a sessão.
#[tauri::command]
pub async fn lsp_type_hierarchy(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    item: Value,
    direction: String,
) -> Result<Value, String> {
    let method = match direction.as_str() {
        "supertypes" => "typeHierarchy/supertypes",
        "subtypes" => "typeHierarchy/subtypes",
        other => return Err(format!("unknown direction: {other}")),
    };
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        session_request(&session, method, json!({ "item": item }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lsp_rename(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    line: u32,
    character: u32,
    new_name: String,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        let mut p = pos(&path, line, character);
        p["newName"] = json!(new_name);
        semantic(&session, "textDocument/rename", p)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lsp_prepare_rename(
    app: AppHandle,
    state: State<'_, LspState>,
    path: String,
    line: u32,
    character: u32,
) -> Result<Value, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let Some(session) = session_for(&map, &app, &path)? else {
            return Ok(Value::Null);
        };
        session_request(
            &session,
            "textDocument/prepareRename",
            pos(&path, line, character),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

// ── Resources (LSP P6, `lifecycle`): documents closed, folders closed, the live servers ──

/// The editor closed a file (its tab, or the file was deleted or renamed): `didClose` to the
/// servers that have it open, and it is forgotten (a server that starts later does not get it).
#[tauri::command]
pub async fn lsp_did_close(state: State<'_, LspState>, path: String) -> Result<(), String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        lifecycle::close_document(&map, &path);
    })
    .await
    .map_err(|e| e.to_string())
}

/// The folder `root` was closed or another one opened: its servers are shut down (`shutdown`,
/// `exit`, reaped), its documents and override files forgotten.
#[tauri::command]
pub async fn lsp_folder_closed(state: State<'_, LspState>, root: String) -> Result<(), String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        lifecycle::close_folder(&map, &root);
    })
    .await
    .map_err(|e| e.to_string())
}

/// The live language servers (pid, root, open documents, idle time, memory) and the limits.
#[tauri::command]
pub async fn lsp_servers(state: State<'_, LspState>) -> Result<lifecycle::ServersView, String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        lifecycle::list(&map, lifecycle::Limits::current())
    })
    .await
    .map_err(|e| e.to_string())
}

/// The log of one server (`key`) or of all of them: its stderr and `window/logMessage` (masked)
/// and what happened to it (started, stopped, crashed), oldest first.
#[tauri::command]
pub async fn lsp_server_log(key: Option<String>) -> Result<Vec<lifecycle::LogLine>, String> {
    Ok(lifecycle::log_of(key.as_deref()))
}

/// «Stop» in the list of servers: shut it down now; it starts again when a file needs it.
#[tauri::command]
pub async fn lsp_server_stop(state: State<'_, LspState>, key: String) -> Result<(), String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || lifecycle::stop_key(&map, &key))
        .await
        .map_err(|e| e.to_string())?
}

/// «Restart» in the list of servers: shut it down and start it again with the open documents.
#[tauri::command]
pub async fn lsp_server_restart(
    app: AppHandle,
    state: State<'_, LspState>,
    key: String,
) -> Result<(), String> {
    let map = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || lifecycle::restart_key(&map, &emitter(&app), &key))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod diag_tests;
#[cfg(test)]
mod override_tests;
#[cfg(test)]
mod phase4_lang_tests;
#[cfg(test)]
mod registry_resolution_tests;
