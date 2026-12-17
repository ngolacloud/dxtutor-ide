//! What the host says when a turn ends (ADR-0012 B2): after Stop, the files the turn left changed and how to drop
//! them; at the end of every turn, the turn's diff for the chat. Moved from `codev_agent.rs` unchanged.

use super::*;

/// What the human is told after Stop when the turn already changed files (RF-G07): the
/// changes stay as they are, and the turn's checkpoint takes them back.
pub(super) fn stop_notice(checkpoint: Option<u32>) -> Option<String> {
    checkpoint.map(|cp| {
        format!(
            "Parado a teu pedido: nada mais é escrito. O que o Co-Dev já alterou neste turno ficou \
             nos ficheiros — revê no Source Control; para descartar tudo, «Rewind to here» no \
             checkpoint {cp} (separador Co-Dev run) ou /reverter."
        )
    })
}

/// RF-G07 (sessão de fecho dos RF, bloco 6): after Stop, the files the turn left changed — the
/// notice says how to drop them, and the `stop_review` event gives the chat its «keep / discard»
/// bar (discard = back to the turn's checkpoint). Nothing changed: nothing to say.
pub(super) fn stop_review(s: &Session, checkpoint: Option<u32>, emit: &dyn Fn(AgentEvent)) {
    let Some(cp) = checkpoint else {
        return;
    };
    let files = s
        .agent
        .checkpoints
        .as_ref()
        .and_then(|c| c.changed_since(cp).ok())
        .unwrap_or_default();
    if files.is_empty() {
        return;
    }
    if let Some(text) = stop_notice(Some(cp)) {
        emit(AgentEvent::Notice { text });
    }
    emit(AgentEvent::StopReview {
        checkpoint: cp,
        files,
    });
}

/// Phase 3: the turn's diff at its end (after Auto's validation, which may have undone a change), for the chat's
/// «N files changed» line and the diff panel. Nothing when the turn changed no file (or there is no git).
pub(super) fn turn_diff(s: &Session, checkpoint: Option<u32>, emit: &dyn Fn(AgentEvent)) {
    let (Some(cp), Some(cps)) = (checkpoint, s.agent.checkpoints.as_ref()) else {
        return;
    };
    match cps.turn_diff(cp) {
        Ok(Some(d)) => emit(AgentEvent::TurnDiff {
            checkpoint: d.checkpoint,
            tree: d.tree,
            files: d.files,
            more: d.more,
        }),
        Ok(None) => {}
        Err(e) => emit(AgentEvent::Notice {
            text: format!("não foi possível calcular as alterações do turno: {e}"),
        }),
    }
}
