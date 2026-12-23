//! The integration: the gate asked again, then the default branch forwarded to exactly the reviewed commit.

use super::*;

/// What an integration did.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Integrated {
    pub key: String,
    pub target: String,
    /// the commit the default branch is at now (the reviewed candidate)
    pub commit: String,
    /// the undo snapshot taken before
    pub snapshot: u32,
    /// where the issue ended (the Project's move rules)
    pub state: String,
    /// the open Co-Dev session of the issue: the interface closes it (phase 3 releases)
    pub session: Option<String>,
    /// the issue's Co-Dev worktree: removed, or kept with these uncommitted files
    pub worktree_removed: bool,
    pub worktree_kept: Vec<String>,
}

pub(crate) fn gate_text(g: &Gate) -> String {
    [
        ("checks", &g.checks),
        ("reviewer", &g.reviewer),
        ("functional", &g.functional),
    ]
    .iter()
    .filter(|(_, c)| !c.ok)
    .map(|(n, c)| {
        if c.items.is_empty() {
            format!("{n}: {}", c.code)
        } else {
            format!("{n}: {} ({})", c.code, c.items.join(", "))
        }
    })
    .collect::<Vec<_>>()
    .join("; ")
}

/// Integrates issue `key` with the approved `command` (as [`ReviewState::integrate`] showed it):
/// the gate is asked again with the facts as they are now, and nothing happens unless all three
/// conditions hold. Audited before (a refusal to record stops it) and with the result.
pub fn integrate(
    db: &Path,
    wbase: &Path,
    at: &Place,
    key: &str,
    command: &str,
    decided_at: Option<i64>,
) -> Result<Integrated, String> {
    integrate_as(db, wbase, at, key, command, By::human(decided_at))
}

/// [`integrate`] as `by` decided it. A delegation (phase 5) goes the same way — the gate asked
/// again, the undo snapshot, the audit before and with the result, the Project's move rules without
/// overrides — except the secret scan: a finding always stops it ([`tutor_protect::scan::guard_strict`]:
/// a human's override is never taken), and a human integrates it by hand.
pub fn integrate_as(
    db: &Path,
    wbase: &Path,
    at: &Place,
    key: &str,
    command: &str,
    by: By,
) -> Result<Integrated, String> {
    let _serial = serial().lock().unwrap_or_else(|e| e.into_inner());
    let f = facts(db, at, key)?;
    let gate = gate_of(&f, is_running(at, key));
    let review = match (&f.review, gate.ok) {
        (Some(r), true) => r.clone(),
        _ => return Err(format!("the gate does not hold: {}", gate_text(&gate))),
    };
    let tips = f.tips.clone()?;
    at.learn();
    let session = session_of(&at.board, key);
    let plan = integrate_plan(db, wbase, at, key, &review, &session);
    if plan != command.trim() {
        return Err(format!(
            "the integration changed since the approval: it is now\n{plan}"
        ));
    }
    let scope = format!(
        "integrate {key} · {} into {} ({})",
        tips.branch, tips.target, review.candidate
    );
    audit_as(
        db,
        at,
        &by,
        key,
        "review.integrate",
        command,
        &scope,
        "sent",
        None,
    )
    .map_err(|e| format!("not done: the audit log did not record it ({e})"))?;
    let fail = |e: String| {
        let _ = audit_as(
            db,
            at,
            &by,
            key,
            "review.integrate",
            command,
            &scope,
            "failed",
            Some(tutor_protect::scan::summary(&e)),
        );
        e
    };
    let top = at.git_dir();
    let dir = top.as_path();
    let snap =
        tutor_eval::gitwork::undo_snapshot(dir, &format!("integrate {key} into {}", tips.target))
            .map_err(|e| fail(format!("no undo snapshot, nothing done: {e}")))?;
    let scan_scope = tutor_protect::scan::Scope::Between(&review.tips.base, &review.candidate);
    match &by {
        By::Human { .. } => {
            tutor_protect::scan::guard_commit_as(dir, at.dir(), &scan_scope).map(|_| ())
        }
        By::Delegation { .. } => tutor_protect::scan::guard_strict(dir, &scan_scope),
    }
    .map_err(fail)?;
    let gtips = gi::Tips {
        target: review.tips.target.clone(),
        base: review.tips.base.clone(),
        branch: review.tips.branch.clone(),
        head: review.tips.head.clone(),
    };
    let commit = gi::integrate(dir, &at.git_name(key), &gtips, &review.candidate).map_err(fail)?;
    let _ = audit_as(
        db,
        at,
        &by,
        key,
        "review.integrate",
        command,
        &scope,
        "ok",
        None,
    );
    let who = match &by {
        By::Human { .. } => actor(&at.board),
        By::Delegation { id, granted_by, .. } => {
            format!("{AUTONOMY_ACTOR} — delegação #{id} de {granted_by}")
        }
    };
    let state = store(db)?
        .record_integration(
            &at.board,
            &who,
            now_ms(),
            key,
            review.id,
            &commit,
            &tips.target,
        )
        .map_err(|e| {
            format!(
                "integrated as {commit}, but the Project did not record it: {}",
                e.message
            )
        })?;
    // phase 3: the issue's Co-Dev worktree goes if it is clean (an open session closes it itself)
    let (mut removed, mut kept) = (false, vec![]);
    if session.is_none() {
        // the reviewed branch's, as in the approved command (another one is the gate's `stale_branch`)
        if let Some(rm) = worktree_removal(db, wbase, at, key, &review.tips.branch, &session) {
            let wscope = format!("worktree of {key}");
            if audit_as(
                db,
                at,
                &by,
                key,
                "worktree.remove",
                &rm.command,
                &wscope,
                "sent",
                None,
            )
            .is_ok()
            {
                let r = wt::remove(dir, wbase, &rm.key, Some(&rm.command));
                let (outcome, reason) = match &r {
                    Ok(x) if x.removed => ("ok", None),
                    Ok(x) => (
                        "failed",
                        Some(format!(
                            "kept: uncommitted changes ({})",
                            x.dirty.join(", ")
                        )),
                    ),
                    Err(e) => ("failed", Some(e.clone())),
                };
                let _ = audit_as(
                    db,
                    at,
                    &by,
                    key,
                    "worktree.remove",
                    &rm.command,
                    &wscope,
                    outcome,
                    reason,
                );
                if let Ok(x) = r {
                    removed = x.removed;
                    kept = x.dirty;
                }
            }
        }
    }
    Ok(Integrated {
        key: key.to_string(),
        target: tips.target,
        commit,
        snapshot: snap.id,
        state,
        session,
        worktree_removed: removed,
        worktree_kept: kept,
    })
}
