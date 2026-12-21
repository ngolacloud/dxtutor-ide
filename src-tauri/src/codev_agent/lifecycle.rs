//! Driving a session after it starts (ADR-0012 B2): its history, a message in the middle of a turn, cancelling
//! and closing it. Moved from `codev_agent.rs` unchanged.

use super::*;

/// O histórico simplificado de uma sessão aberta, para a UI redesenhar a conversa.
pub fn history(id: &str) -> Result<Vec<HistoryItem>, String> {
    let s = get(id)?;
    let t = s.transcript.lock().unwrap();
    Ok(session::history(&t))
}

/// Cancela o turno em curso (o loop pára no próximo ponto de verificação).
/// H7: a message the person wrote while the session's turn runs. It enters that turn (with the results of the
/// calls being answered, or as a new message when the model had just finished). `false`: no turn runs — the UI
/// sends it as a turn of its own.
pub fn interject(id: &str, text: &str) -> bool {
    let Ok(s) = get(id) else { return false };
    let text = text.trim();
    if text.is_empty() || !s.busy.load(Ordering::SeqCst) {
        return false;
    }
    s.agent.inbox.lock().unwrap().push(text.to_string());
    true
}

pub fn cancel(id: &str) -> bool {
    // H7: a form an MCP server opened for this session closes with it
    crate::codev_elicit::cancel_session(id);
    match get(id) {
        Ok(s) => {
            tutor_agent::agent::cancel(&s.agent.ctx.cancel);
            true
        }
        Err(_) => false,
    }
}

/// Fecha a sessão (cancela o que estiver a correr e esquece o histórico em memória). Multi Co-Dev
/// (fase 3): as reservas de ficheiros da sessão voltam; a sua worktree sai se não tiver alterações
/// por commitar (o ramo fica) — senão fica, e a faixa lista-a. Quem chama deve correr isto fora da
/// thread da interface: espera (pouco) que um turno cancelado pare antes de tocar na worktree.
pub fn close(id: &str) -> bool {
    crate::codev_elicit::cancel_session(id);
    close_keeping(id, false)
}

/// [`close`]; with `keep_worktree`, the session's worktree stays whatever it holds (the same issue
/// starts over in it right away — the UI's «start again»).
pub fn close_keeping(id: &str, keep_worktree: bool) -> bool {
    cancel(id);
    let Some(s) = sessions().lock().unwrap().remove(id) else {
        return false;
    };
    // H7: the project's session_end hooks (they decide nothing; off the caller's thread)
    if let Some(h) = s.agent.hooks.clone() {
        std::thread::spawn(move || {
            for n in h.session_end("closed") {
                eprintln!("{n}");
            }
        });
    }
    if let Some(db) = &s.change_log {
        if let Ok(mut st) = tutor_board::project::ProjectStore::open(db) {
            let _ = st.release_session_claims(&claim_scope(&s.project_root).0, &s.id);
        }
    }
    if let Some(wt) = s.worktree.as_ref().filter(|_| !keep_worktree) {
        close_worktree(&s, wt);
    }
    true
}
