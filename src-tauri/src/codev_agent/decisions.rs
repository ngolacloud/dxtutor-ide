//! The person's decisions on a Co-Dev session (ADR-0012 B2): an approval, the verdicts on the proposed hunks, a
//! broken architect's rule let through with a reason, and the mode and plan switches. Moved from `codev_agent.rs`
//! unchanged.

use super::*;

/// A UI responde a um pedido de aprovação. Com `remember` (e `allow`), a regra sugerida
/// passa a valer nesta sessão e fica gravada em `.dxtutor/permissions.json`. Pedidos do
/// piso de segurança não trazem regra sugerida, por isso não há «permitir sempre» para
/// eles. `false` se não havia nada pendente com esse id.
pub fn approve(
    id: &str,
    tool_use_id: &str,
    allow: bool,
    reason: Option<String>,
    remember: bool,
) -> bool {
    approve_as(id, tool_use_id, allow, reason, remember, DeniedBy::Human)
}

/// O mesmo, dizendo QUEM recusa. Uma corrida sem ninguém ao teclado (o Co-Dev sem janela, as
/// medições do harness) responde por uma regra, não por uma pessoa: chamar-lhe «o humano»
/// mandava o modelo pedir outra vez a quem não está lá.
pub fn approve_as(
    id: &str,
    tool_use_id: &str,
    allow: bool,
    reason: Option<String>,
    remember: bool,
    by: DeniedBy,
) -> bool {
    let Ok(s) = get(id) else { return false };
    let Some((tx, rule)) = s.pending.lock().unwrap().remove(tool_use_id) else {
        return false;
    };
    if allow && remember {
        if let Some(rule) = rule {
            let mut p = s.policy.lock().unwrap();
            if !p.rules.allow.contains(&rule) {
                p.rules.allow.push(rule.clone());
            }
            // the user's rules for this folder, never the repository's file (it would go in a commit)
            if let Some(st) = &s.trust_store {
                let _ = Rules::remember(&Rules::folder_file(st), &s.project_root, &rule);
            }
        }
    }
    let d = if allow {
        Decision::Allow
    } else {
        Decision::Deny(by, reason.unwrap_or_else(|| "a pessoa recusou".into()))
    };
    tx.send(d).is_ok()
}

/// One decision of a `hunk_review` (args of `codev_agent_review`).
#[derive(Debug, Clone, serde::Deserialize)]
pub struct HunkVerdict {
    pub hunk: String,
    pub accept: bool,
    #[serde(default)]
    pub reason: Option<String>,
}

/// The UI decides the hunks of a `hunk_review` (RF-CODEV-STREAM §4). Only the accepted
/// hunks are written; a hunk without a decision counts as rejected. An unknown hunk is an
/// error and leaves the review pending.
pub fn review(id: &str, call: &str, decisions: &[HunkVerdict]) -> Result<(), String> {
    let s = get(id)?;
    let hunks = s
        .review
        .lock()
        .unwrap()
        .get(call)
        .cloned()
        .ok_or_else(|| format!("nenhuma alteração à espera de revisão com o id {call}"))?;
    if let Some(d) = decisions.iter().find(|d| !hunks.contains(&d.hunk)) {
        return Err(format!("hunk desconhecido nesta revisão: {}", d.hunk));
    }
    // RF-A03/A04: a change that breaks the rules is accepted only after the architect's override
    let violating = s
        .violating
        .lock()
        .unwrap()
        .get(call)
        .cloned()
        .unwrap_or_default();
    if !violating.is_empty()
        && !s.overrides.lock().unwrap().contains_key(call)
        && decisions.iter().any(|d| d.accept)
    {
        return Err(format!(
            "esta alteração viola as regras do arquitecto ({}): aceitá-la pede o override do Arquitecto com um ADR aceite",
            violation_text(&violating)
        ));
    }
    let broke = (!violating.is_empty()).then(|| violation_text(&violating));
    let mut accepted = vec![];
    let mut rejected = vec![];
    for h in &hunks {
        // the last decision about a hunk wins
        match decisions.iter().rev().find(|d| &d.hunk == h) {
            Some(d) if d.accept => accepted.push(h.clone()),
            Some(d) => {
                let why = d
                    .reason
                    .clone()
                    .filter(|r| !r.trim().is_empty())
                    .unwrap_or_else(|| "recusado".into());
                // the model learns which rule it broke
                let why = match &broke {
                    Some(b) => format!("{why} — viola as regras do arquitecto: {b}"),
                    None => why,
                };
                rejected.push((h.clone(), why))
            }
            None => rejected.push((h.clone(), "sem decisão".into())),
        }
    }
    let Some((tx, _)) = s.pending.lock().unwrap().remove(call) else {
        return Err(format!(
            "nenhuma alteração à espera de revisão com o id {call}"
        ));
    };
    s.review.lock().unwrap().remove(call);
    tx.send(Decision::Hunks {
        accepted,
        rejected,
        provisional: false,
    })
    .map_err(|_| "o turno já não está à espera desta decisão".to_string())
}

/// RF-A03/A04 (sessão de fecho, bloco 3): the architect overrides the rules a call under review
/// breaks, naming an accepted ADR. Only the architect (`.dxtutor/team.json`, F5.7), only an ADR
/// that is accepted (`conformance::adr_accepted`); the override goes to the audit log. After it,
/// the human may accept the call's hunks.
pub fn override_violation(id: &str, call: &str, adr: &str) -> Result<(), String> {
    let s = get(id)?;
    let violating = s
        .violating
        .lock()
        .unwrap()
        .get(call)
        .cloned()
        .ok_or_else(|| format!("nenhuma alteração que viole as regras à espera com o id {call}"))?;
    let root = s.project_root.clone();
    crate::roles::require(
        &root,
        &["architect"],
        "aprovar um desvio às regras do arquitecto",
    )?;
    let adr = adr.trim();
    if adr.is_empty() || !tutor_agent::conformance::adr_accepted(&root, adr) {
        return Err(format!(
            "o ADR «{adr}» não está aceite (docs/adr, docs/architecture ou docs/decisions, com Status: accepted / Estado: aceite)"
        ));
    }
    s.overrides
        .lock()
        .unwrap()
        .insert(call.to_string(), adr.to_string());
    let mut e = audit_entry(&s, "override");
    e.actor = crate::board::actor(&root.display().to_string());
    e.call = Some(call.to_string());
    e.verdict = Some("override".into());
    e.outcome = Some("allowed".into());
    e.reason = Some(format!("{adr}: {}", violation_text(&violating)));
    e.decided_by = Some(format!("human:{}", e.actor));
    e.decided_at = Some(e.at);
    audit(&s, e);
    Ok(())
}

/// Muda o modo da sessão (a modebar). Vale a partir da próxima decisão.
pub fn set_mode(id: &str, mode: &str) -> bool {
    match get(id) {
        Ok(s) => {
            let new = Mode::parse(mode);
            let old = std::mem::replace(&mut s.policy.lock().unwrap().mode, new);
            if old != new {
                // RF-G04: the mode change is in the audit log
                let mut e = audit_entry(&s, "mode");
                e.actor = crate::board::actor(&s.project_root.display().to_string());
                e.reason = Some(format!("{} → {}", old.as_str(), new.as_str()));
                e.decided_by = Some(format!("human:{}", e.actor));
                e.decided_at = Some(e.at);
                audit(&s, e);
            }
            true
        }
        Err(_) => false,
    }
}

/// Liga/desliga o modo plano. O modelo é avisado na próxima mensagem.
pub fn set_plan(id: &str, on: bool) -> Result<(), String> {
    let s = get(id)?;
    let was = s.flow.plan_mode.swap(on, Ordering::SeqCst);
    if was != on {
        s.notes.lock().unwrap().push(if on {
            "Modo plano activo: investiga só com leitura e propõe o plano com exit_plan antes \
             de alterar alguma coisa (as alterações são recusadas até o plano ser aprovado)."
                .into()
        } else {
            "Modo plano desligado pelo humano: podes executar.".into()
        });
    }
    Ok(())
}
