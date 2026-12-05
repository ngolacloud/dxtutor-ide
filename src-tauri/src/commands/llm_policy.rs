//! The model-call policy ([`crate::llm_policy`]): what the UI shows and the open folder the
//! backend uses for paths that get no project root.

use std::path::PathBuf;

/// The effective model-call policy for `root` — the organisation's file, the person's gateway
/// and the project's `.dxtutor/llm.json` — and remember `root` as the open folder (`None`
/// when the folder closes), so the chat, the streaming assistant and the study helpers apply
/// the project's policy too.
#[tauri::command]
pub async fn llm_policy_status(root: Option<String>) -> Result<tutor_llm::gateway::Policy, String> {
    let root = root
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty())
        .map(PathBuf::from);
    tauri::async_runtime::spawn_blocking(move || {
        crate::llm_policy::set_open_root(root.clone());
        crate::llm_policy::current(root.as_deref())
    })
    .await
    .map_err(|e| format!("policy task failed: {e}"))
}

/// The routes the effective gateway offers to this person's gateway key (`GET /v1/models`),
/// for the Settings card and the Co-Dev's model picker. Refused when the policy has no
/// gateway or there is no key; the key never leaves the backend.
#[tauri::command]
pub async fn llm_gateway_routes(
    app: tauri::AppHandle,
    root: Option<String>,
) -> Result<Vec<String>, String> {
    use tauri::Manager;
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    let root = root
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty())
        .map(PathBuf::from);
    tauri::async_runtime::spawn_blocking(move || {
        let (gateway, key) = crate::llm_policy::gateway_with_key(&dir, root.as_deref())?;
        tutor_llm::gateway::list_routes(&gateway, &key)
    })
    .await
    .map_err(|e| format!("gateway task failed: {e}"))?
}

/// The providers' quotas, as they said them: the rate-limit headers of the last answer each Co-Dev
/// provider gave in this process, and the plan limits the Codex CLI wrote in its newest session
/// (`$CODEX_HOME`, or `~/.codex`). Only reads; no credential of anyone is read and nothing is sent.
#[tauri::command]
pub async fn quota_status() -> Result<Vec<tutor_agent::quota::Snapshot>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut out = tutor_agent::quota::observed();
        let codex_home = std::env::var_os("CODEX_HOME")
            .filter(|h| !h.is_empty())
            .map(PathBuf::from)
            .or_else(|| {
                std::env::var_os("HOME")
                    .filter(|h| !h.is_empty())
                    .map(|h| PathBuf::from(h).join(".codex"))
            });
        if let Some(home) = codex_home {
            if let Some(s) = tutor_agent::quota::codex_latest(&home, tutor_agent::quota::now_secs())
            {
                out.push(s);
            }
        }
        out
    })
    .await
    .map_err(|e| format!("quota task failed: {e}"))
}
