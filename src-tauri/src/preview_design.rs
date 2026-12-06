//! O modo de design da pré-visualização localhost (fase 9 da UI de agentes).
//!
//! A página da pré-visualização é de outra origem (um servidor desta máquina): a app não lhe chega ao documento. Para
//! escolher um elemento dela, um plugin sem comandos injecta o inspector (`preview_inspector.js`) em TODAS as molduras
//! da janela, no início de cada documento (`js_init_script_on_all_frames`; no Linux, um *user script* do WebKitGTK,
//! que corre antes dos scripts da página e fora do CSP dela). O inspector só acorda numa moldura filha directa da
//! janela da app e só fala com ela por `postMessage`; o IPC do Tauri continua a existir só na janela principal (os
//! scripts do Tauri são `for_main_frame_only`), por isso a página não ganha acesso a nada da app.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::Runtime;

/// O inspector, como corre (o Tauri embrulha-o numa função: o `return` do início é válido).
pub const INSPECTOR: &str = include_str!("preview_inspector.js");

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("dx-preview-design")
        .js_init_script_on_all_frames(INSPECTOR)
        .build()
}

#[cfg(test)]
mod tests {
    use super::INSPECTOR;

    #[test]
    fn the_inspector_publishes_nothing_and_only_answers_the_app() {
        // sai logo na janela da app e nas molduras que não são filhas directas dela
        assert!(INSPECTOR
            .contains("if (window.top === window || window.parent !== window.top) return;"));
        // só ouve mensagens da janela da app, e com a etiqueta do modo de design
        assert!(INSPECTOR.contains("if (e.source !== app) return;"));
        assert!(INSPECTOR.contains("\"dxtutor-design\""));
        // nada é publicado na página
        for bad in [
            "window.dxtutor",
            "globalThis.",
            "window.__",
            "eval(",
            "new Function",
        ] {
            assert!(!INSPECTOR.contains(bad), "{bad}");
        }
        // os valores dos campos escondidos e de palavra-passe não saem
        assert!(INSPECTOR.contains("removeAttribute(\"value\")"));
    }
}
