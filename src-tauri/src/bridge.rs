//! Compatibility bridge for the v7 desktop UI (`ui-app/src/bridge.ts`).
//!
//! The new single-file UI talks to the backend through 14 thin, generic commands
//! (folders, autosave, a real shell, LLM providers, VSIX). They are ported verbatim
//! from the standalone `dxtutor-ide` prototype and registered ALONGSIDE the rich
//! specialised commands already in `main.rs` — the backend is a superset. The richer
//! surfaces (git_*, lsp, assistant_*, debug…) stay available to deepen the prototype
//! wiring in later milestones.

use crate::{keys, llm, procs, vsix, workspace};
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    crate::config_dir(app).map_err(|e| e.to_string())
}

// `pick_folder` is NOT defined here: the existing `fsops::pick_folder` has the same
// signature (`AppHandle -> Option<String>`) and a non-blocking implementation that avoids
// freezing the window on Linux. It is registered in the handler instead.

// Adaptador IPC fino: delega ao caso de uso `workspace::open_workspace` (independente de Tauri,
// dono da política de limites e do erro tipado) e só mapeia `OpenError` → `String` na fronteira.
// A política e os limites deixam de viver aqui; o comando só traduz entre o mundo Tauri e o caso
// de uso. O `spawn_blocking` mantém o walk de disco fora da thread de UI.
#[tauri::command]
pub async fn load_workspace(app: AppHandle, root: String) -> Result<workspace::Loaded, String> {
    // S5: a folder the human has not opened yet is opened only after they say so (native dialog)
    let path = std::path::Path::new(&root);
    if path.is_absolute() && path.is_dir() {
        crate::grants::ask(&app, path, crate::grants::Purpose::Open).await?;
    } else if !path.is_absolute() {
        return Err(format!("{root}: not an absolute path"));
    }
    let loaded = tauri::async_runtime::spawn_blocking(move || {
        workspace::open_workspace(
            std::path::Path::new(&root),
            workspace::LoadPolicy::default(),
        )
        .map_err(|e| format!("{root}: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?;
    // the files and their JSON (tens of MB) are freed once the answer is sent: give them back to the system
    crate::trim_soon();
    loaded
}

#[tauri::command]
pub async fn write_file(root: String, rel: String, content: String) -> Result<(), String> {
    workspace::write(std::path::Path::new(&root), &rel, &content)
}

#[tauri::command]
pub async fn delete_file(root: String, rel: String) -> Result<(), String> {
    workspace::delete(std::path::Path::new(&root), &rel)
}

#[tauri::command]
pub fn expand_path(path: String) -> String {
    workspace::expand_home(&path)
}

/// ADR-0012 B3: git from the page goes through the `git_*` commands (the rules live in the backend), never through
/// `exec`. Only the self-test runs it raw, to check the repository the app changed with an independent reader. This is a
/// structure rule, not a security boundary (`sh -c` still runs anything; the barrier against a script is the CSP).
pub(crate) fn git_refused(program: &str, selftest: bool) -> bool {
    let name = program.rsplit(['/', '\\']).next().unwrap_or(program);
    let name = name.to_ascii_lowercase();
    !selftest && (name == "git" || name == "git.exe")
}

#[tauri::command]
pub async fn exec(
    program: String,
    args: Vec<String>,
    cwd: Option<String>,
    env: Option<HashMap<String, String>>,
    stdin: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<procs::ExecOut, String> {
    let _work = crate::awake::hold();
    if git_refused(&program, std::env::var_os("DXTUTOR_SELFTEST").is_some()) {
        return Err(
            "GIT_VIA_EXEC: git runs through the git_* commands (ADR-0012), not exec".into(),
        );
    }
    tauri::async_runtime::spawn_blocking(move || {
        // r23 F4a (X03): a `git commit` the UI runs (the pane, Ctrl+Enter, the board, an amend)
        // passes the secret scan first; blocked, it fails like git would, with the report
        if program == "git" && tutor_protect::scan::is_git_commit(&args) {
            let dir = args
                .windows(2)
                .find(|w| w[0] == "-C")
                .map(|w| w[1].clone())
                .or_else(|| cwd.clone())
                .unwrap_or_else(|| ".".into());
            if let Err(e) = tutor_protect::scan::guard_commit(
                std::path::Path::new(&dir),
                &tutor_protect::scan::commit_scope(&args),
            ) {
                return Ok(procs::ExecOut {
                    code: 1,
                    stdout: String::new(),
                    stderr: e,
                    timed_out: false,
                });
            }
        }
        procs::exec(
            &program,
            &args,
            cwd.as_deref(),
            &env.unwrap_or_default(),
            stdin.as_deref(),
            Duration::from_millis(timeout_ms.unwrap_or(120_000)),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn run_shell(
    app: AppHandle,
    procs_state: State<'_, procs::Procs>,
    id: String,
    line: String,
    cwd: Option<String>,
    env: Option<HashMap<String, String>>,
) -> Result<(), String> {
    let a1 = app.clone();
    procs::spawn_shell(
        &procs_state,
        id,
        &line,
        cwd.as_deref(),
        &env.unwrap_or_default(),
        move |l| {
            let _ = a1.emit("proc-line", l);
        },
        move |e| {
            let _ = app.emit("proc-exit", e);
        },
    )
}

#[tauri::command]
pub fn kill_shell(procs_state: State<'_, procs::Procs>, id: String) -> bool {
    procs::kill(&procs_state, &id)
}

/// Which providers have a key. Off the UI thread: it reads the OS keychain over D-Bus (measured: it was
/// synchronous and ran at start-up, before the folder opened, up to ~16 keychain reads with the window frozen).
#[tauri::command]
pub async fn keys_status(app: AppHandle) -> Result<HashMap<String, bool>, String> {
    let dir = config_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        ["claude", "codex", "gemini", "ollama", "gateway"]
            .iter()
            .map(|p| (p.to_string(), keys::resolve(&dir, p).is_some()))
            .collect()
    })
    .await
    .map_err(|e| format!("keys task failed: {e}"))
}

#[tauri::command]
pub async fn save_key(app: AppHandle, provider: String, key: String) -> Result<(), String> {
    let dir = config_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || keys::save(&dir, &provider, &key))
        .await
        .map_err(|e| format!("keys task failed: {e}"))?
}

/// A Co-Dev chat turn. Routed through the tutor brain: `mode` ("study" | "project",
/// unknown ⇒ project here, since the v7 shim is a workspace pair-programmer) selects the
/// governance in `tutor_llm::policy`, so this command is the governed assistant rather
/// than the old generic `llm::chat`. The reply carries `origin:"tutor-llm"`.
#[tauri::command]
pub async fn llm_chat(
    app: AppHandle,
    req: llm::ChatReq,
    mode: Option<String>,
) -> Result<llm::ChatResp, String> {
    let _work = crate::awake::hold();
    let dir = config_dir(&app)?;
    // The model-call policy decides first (organisation's file, the person's gateway, the open
    // project); the gateway's URL comes from the policy, never from the UI.
    let (req, key) = {
        let dir = dir.clone();
        tauri::async_runtime::spawn_blocking(
            move || -> Result<(llm::ChatReq, Option<String>), String> {
                let mut req = req;
                if req.provider == "gateway" {
                    let (gateway, key) = crate::llm_policy::gateway_with_key(&dir, None)?;
                    llm::route_to_gateway(&mut req, &gateway);
                    return Ok((req, Some(key)));
                }
                crate::llm_policy::check(&req.provider, Some(&req.endpoint), None)?;
                let key = keys::resolve(&dir, &req.provider);
                Ok((req, key))
            },
        )
        .await
        .map_err(|e| format!("policy task failed: {e}"))??
    };
    // Anthropic org-scoped keys carry a workspace id (from the legacy providers.json or
    // ANTHROPIC_WORKSPACE_ID); other providers — the gateway included — never get it.
    let workspace_id = if req.provider == "claude" {
        keys::anthropic_workspace_id()
    } else {
        None
    };
    let mode = tutor_llm::policy::Mode::parse(mode.as_deref().unwrap_or("project"));
    llm::chat_governed(req, key, mode, workspace_id).await
}

/// The governance the tutor brain would apply to a chat turn, computed WITHOUT calling any
/// model. Lets the headless selftest confirm the Co-Dev turn routes through tutor-llm
/// (origin) and that study mode imposes the tutor contract — sharing `govern_chat` with the
/// live `llm_chat`, so the probe reflects the real path rather than a reimplementation.
#[tauri::command]
pub fn llm_plan(req: llm::ChatReq, mode: Option<String>) -> serde_json::Value {
    let mode = tutor_llm::policy::Mode::parse(mode.as_deref().unwrap_or("project"));
    let g = tutor_llm::policy::govern_chat(mode, req.system.as_deref());
    let directive = tutor_llm::policy::tutor_directive();
    serde_json::json!({
        "origin": "tutor-llm",
        "tutored": g.tutored,
        "systemLeadsWithDirective": g.system.as_deref().is_some_and(|s| s.starts_with(directive)),
    })
}

#[tauri::command]
pub async fn vsix_manifest(b64: String) -> Result<serde_json::Value, String> {
    vsix::manifest_b64(&b64)
}

/// Descarrega do Open VSX o VSIX mais recente de `id` (`publisher.name`) e devolve-o em
/// base64, para a UI o instalar pelo mesmo caminho de um VSIX escolhido no disco (ADR-0005,
/// Fase 4). Só fala com open-vsx.org; valida que o ficheiro é mesmo um VSIX.
#[tauri::command]
pub async fn vsix_fetch_open_vsx(id: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = vsix::fetch_open_vsx(id.trim()).await?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

/// Pesquisa extensões no Open VSX (ADR-0006, R6b): o catálogo do pane «Extensions» deixa de ser
/// uma lista fixa. Só fala com open-vsx.org.
#[tauri::command]
pub async fn vsix_search_open_vsx(
    query: String,
    size: Option<u32>,
) -> Result<Vec<vsix::OvsxHit>, String> {
    vsix::search_open_vsx(&query, size).await
}

#[tauri::command]
pub fn app_info(app: AppHandle) -> serde_json::Value {
    serde_json::json!({
        "version": app.package_info().version.to_string(),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "home": workspace::expand_home("~"),
        "configDir": config_dir(&app).map(|p| p.to_string_lossy().to_string()).unwrap_or_default(),
        "selftest": std::env::var("DXTUTOR_SELFTEST").ok(),
        // só estes passos do auto-teste (separados por vírgulas; os outros ficam `skipped`)
        "selftestOnly": std::env::var("DXTUTOR_SELFTEST_ONLY").ok(),
        // the window of this run was never shown (the «pageAwake» step)
        "selftestUnseen": crate::awake::never_seen(),
        // «ephemeral»: this run's web storage lives in memory only (the self-test; `crate::ephemeral_web_store`)
        // the local data folder (the Project base…): the self-test's own when `DXTUTOR_DATA_DIR` is set
        "dataDir": crate::local_data_dir(&app).map(|p| p.to_string_lossy().to_string()).unwrap_or_default(),
        // the OS keychain service the keys and tokens go in: `dxtutor`, or the self-test's own
        "keychainService": tutor_protect::keychain::service(),
        "homeFromEnv": std::env::var_os("DXTUTOR_SELFTEST_HOME").is_some_and(|h| !h.is_empty() && Some(&h) == std::env::var_os("HOME").as_ref()),
        "providersConfigFromEnv": std::env::var_os("DXTUTOR_PROVIDERS_CONFIG").is_some_and(|p| !p.is_empty()),
        "configDirFromEnv": std::env::var_os("DXTUTOR_CONFIG_DIR").is_some_and(|d| !d.is_empty()),
        "dataDirFromEnv": std::env::var_os("DXTUTOR_DATA_DIR").is_some_and(|d| !d.is_empty()),
        "webStore": if crate::ephemeral_web_store() { "ephemeral" } else { "persistent" },
        "openAtStart": std::env::args().nth(1),
        "pairtest": std::env::var("DXTUTOR_PAIRTEST").ok(),
    })
}

/// Used by the smoke test: the UI reports what it saw, the app writes it to a file and quits.
#[tauri::command]
pub fn selftest_report(app: AppHandle, report: serde_json::Value) {
    if let Ok(path) = std::env::var("DXTUTOR_SELFTEST") {
        let _ = std::fs::write(
            path,
            serde_json::to_string_pretty(&report).unwrap_or_default(),
        );
        app.exit(0);
    }
}

#[cfg(test)]
mod tests {
    use super::git_refused;

    #[test]
    fn exec_refuses_git_outside_the_self_test() {
        for p in [
            "git",
            "/usr/bin/git",
            "C:\\Program Files\\Git\\cmd\\git.exe",
            "GIT",
            "Git.Exe",
        ] {
            assert!(git_refused(p, false), "{p}");
            assert!(!git_refused(p, true), "{p} in the self-test");
        }
        for p in [
            "sh",
            "gitleaks",
            "git-lfs",
            "kubectl",
            "/opt/git/bin/tofu",
            "cat",
        ] {
            assert!(!git_refused(p, false), "{p}");
        }
    }
}
