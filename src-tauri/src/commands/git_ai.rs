//! AI in the git actions (UI phase 7a): the commit message drafted by the cheap model of the provider in use, from
//! the diff the backend reads itself (`crate::git_ai`). Read-only: nothing is committed, staged or written.

use tauri::Manager;

/// The commit message for what would be committed in `root`: the index, or — empty index — the `paths` the Source
/// Control would commit. `provider`/`model` are the Co-Dev's; the backend picks the provider's cheap model.
#[tauri::command]
pub async fn git_ai_commit_message(
    app: tauri::AppHandle,
    root: String,
    paths: Vec<String>,
    provider: String,
    model: Option<String>,
) -> Result<crate::git_ai::Draft, String> {
    let config = app.path().app_config_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::git_ai::commit_message(
            &config,
            std::path::Path::new(&root),
            &paths,
            &provider,
            model.as_deref(),
        )
    })
    .await
    .map_err(|e| format!("git ai task failed: {e}"))?
}
