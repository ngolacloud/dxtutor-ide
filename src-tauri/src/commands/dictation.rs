//! Adaptador IPC do ditado local (whisper.cpp) — fino sobre `crate::dictation`.
//!
//! Tudo corre numa thread de bloqueio: o whisper leva segundos, parar um gravador até 3 s, e a procura pode esperar pela
//! shell de login. Um comando síncrono correria na thread principal e congelava a janela. A ordem dos cliques é da UI
//! (um estado de cada vez) e a gravação activa está atrás de um lock.

use crate::dictation::{self, Status};

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("dictation task failed: {e}"))
}

/// O que está instalado (whisper.cpp, modelo, gravador) e se há gravação em curso.
#[tauri::command]
pub async fn dictation_status() -> Result<Status, String> {
    blocking(|| dictation::status(&dictation::detect())).await
}

/// Começa a gravar do microfone.
#[tauri::command]
pub async fn dictation_start() -> Result<(), String> {
    blocking(|| dictation::start(&dictation::detect())).await?
}

/// Pára a gravação e devolve o texto transcrito (`lang`: `pt`, `en`, … ou `auto`).
#[tauri::command]
pub async fn dictation_stop(lang: Option<String>) -> Result<String, String> {
    blocking(move || dictation::stop(&dictation::detect(), lang.as_deref().unwrap_or("auto")))
        .await?
}

/// Pára e deita fora a gravação.
#[tauri::command]
pub async fn dictation_cancel() -> Result<(), String> {
    blocking(dictation::cancel).await
}
