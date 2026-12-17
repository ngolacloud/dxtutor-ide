//! The rule gates of a Co-Dev write (ADR-0012 B2): who may change the architect's rules, an ADR or a prompt template
//! (`.dxtutor/team.json` roles), and the architect's rules checked against what a call would write, with the text
//! the model and the human read. Moved from `codev_agent.rs` unchanged; only what the session uses widened to
//! `pub(super)`.

use super::*;

/// The project-relative path of a tool's `path` (relative already, or absolute inside the folder
/// the session works in — its worktree — or the project folder).
fn project_rel<'a>(path: &'a str, root: &Path, work: &Path) -> &'a str {
    path.strip_prefix(&format!("{}/", work.display()))
        .or_else(|| path.strip_prefix(&format!("{}/", root.display())))
        .unwrap_or(path)
}

/// RF-A06/A04 (docs/v2/RF-DELONIX-PLANO.md F5.7): a change to the architect's rules or to an
/// ADR is approved only by an architect, and to a prompt template by an architect or the tech
/// lead (`.dxtutor/team.json`). Such a change always asks — in Auto too, so the agent never
/// accepts an ADR on its own — and when the person here lacks the role it is refused.
pub(super) fn role_gate(verdict: Verdict, call: &PendingCall, root: &Path, work: &Path) -> Verdict {
    if matches!(verdict, Verdict::Deny { .. }) {
        return verdict;
    }
    let Some(path) = call.input.get("path").and_then(|p| p.as_str()) else {
        return verdict;
    };
    let rel = project_rel(path, root, work);
    let Some((folder, need)) = crate::roles::approvers_in(root, rel) else {
        return verdict;
    };
    let at = crate::place::Place {
        root: root.display().to_string(),
        board: if folder.is_empty() {
            root.to_path_buf()
        } else {
            root.join(folder)
        }
        .display()
        .to_string(),
    };
    if let Err(reason) =
        crate::roles::require_on_issue(&at, need, &format!("aprovar uma alteração a {rel}"))
    {
        return Verdict::Deny { reason };
    }
    match verdict {
        Verdict::Allow => Verdict::Ask {
            reason: format!(
                "{rel}: alteração às regras, a um ADR ou ao template — aprovação humana"
            ),
            dangerous: true,
            suggested_rule: None,
        },
        v => v,
    }
}

/// RF-A03/A04 (docs/v2/RF-DELONIX-PLANO.md F5.3): every change of the agent goes through the
/// architect's rules (`.dxtutor/architecture.toml`) before it can be accepted. A forbidden or
/// unapproved library, a layer dependency that is not allowed or a broken naming rule refuses
/// the change — in every mode — unless an accepted ADR excuses that rule in `[[exceptions]]`.
/// Only the lines the change adds are checked (what was already there is the drift, F5.5).
pub(super) fn conformance_gate(
    verdict: Verdict,
    call: &PendingCall,
    root: &Path,
    work: &Path,
    metas: &HashMap<String, HunkMeta>,
) -> Verdict {
    if matches!(verdict, Verdict::Deny { .. }) {
        return verdict;
    }
    match violations_of(call, root, work, metas) {
        Err(reason) => Verdict::Deny { reason },
        Ok(left) if left.is_empty() => verdict,
        Ok(left) => Verdict::Deny {
            reason: format!(
                "viola as regras do arquitecto (RF-A03): {} — um desvio só com um ADR aceite em [[exceptions]] de {} (pede-o com ask_human; podes redigir o ADR, não o aprovas)",
                left.iter().map(|v| v.message.clone()).collect::<Vec<_>>().join("; "),
                tutor_agent::conformance::RULES_FILE
            ),
        },
    }
}

/// RF-A03/A04 (sessão de fecho, bloco 3): in the IDE's review, a change that breaks the rules is
/// not refused before the human sees it — it asks (in Auto too: `dangerous`), drawn in red, and
/// `review` accepts it only after `override_violation`.
pub(super) fn review_conformance(
    verdict: Verdict,
    violations: &[tutor_agent::conformance::Violation],
) -> Verdict {
    if violations.is_empty() || matches!(verdict, Verdict::Deny { .. }) {
        return verdict;
    }
    Verdict::Ask {
        reason: format!(
            "viola as regras do arquitecto (RF-A03): {} — só se aceita com o override do Arquitecto e um ADR aceite",
            violation_text(violations)
        ),
        dangerous: true,
        suggested_rule: None,
    }
}

pub(super) fn violation_text(v: &[tutor_agent::conformance::Violation]) -> String {
    v.iter()
        .map(|x| x.message.clone())
        .collect::<Vec<_>>()
        .join("; ")
}

/// The architect's rules a call breaks and no accepted ADR excuses; `Err` when the rules file
/// cannot be read. Empty when there are no rules or the call writes no file.
pub(super) fn violations_of(
    call: &PendingCall,
    root: &Path,
    work: &Path,
    metas: &HashMap<String, HunkMeta>,
) -> Result<Vec<tutor_agent::conformance::Violation>, String> {
    let Some(path) = call.input.get("path").and_then(|p| p.as_str()) else {
        return Ok(vec![]);
    };
    let text = if call.hunks.is_empty() {
        ["new_string", "new_text", "content"]
            .iter()
            .find_map(|k| call.input.get(*k).and_then(|v| v.as_str()))
            .unwrap_or("")
            .to_string()
    } else {
        call.hunks
            .iter()
            .filter_map(|h| metas.get(h).map(|m| m.text.clone()))
            .collect::<Vec<_>>()
            .join("\n")
    };
    let rules = match tutor_agent::conformance::Rules::load(root) {
        Ok(Some(r)) => r,
        Ok(None) => return Ok(vec![]),
        Err(e) => {
            return Err(format!(
                "as regras do arquitecto não se lêem ({e}): pede ao humano para as corrigir"
            ))
        }
    };
    let rel = project_rel(path, root, work);
    let found = tutor_agent::conformance::check(&rules, rel, &text);
    Ok(tutor_agent::conformance::unexcused(&rules, root, found))
}
