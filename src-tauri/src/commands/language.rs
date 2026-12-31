//! ADR-0023: the page tells the backend the interface's language, before anything else it asks.

use tutor_text::{set, Lang};

/// The language of what the backend says to the person from now on (`en`, `ptAO`; another code is English). Changing it
/// reloads the page, which says it again.
#[tauri::command]
pub async fn ui_language_set(lang: String) {
    set(Lang::from_ui(&lang));
}
