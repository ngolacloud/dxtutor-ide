//! S4: accepting a security risk of a review, and ending the acceptance.

use super::*;

/// Who may accept a security risk: with people in a `team.json`, a Tech Lead, an Architect or a Product
/// Owner (never the developer alone); without people, whoever is at the keyboard (nothing to go by).
pub const RISK_ROLES: [&str; 3] = ["tech_lead", "architect", "product_owner"];

/// Accepts a finding of the newest review of issue `key` (by its key — only one the analysis found),
/// with a reason, for `days` (1–30). A person's act only (the autonomy has no path here), audited BEFORE
/// it is kept (no audit, no acceptance) and with the result. The gate reads it at its next ask.
pub fn accept_risk(
    db: &Path,
    at: &Place,
    key: &str,
    finding: &str,
    reason: &str,
    days: i64,
    decided_at: Option<i64>,
) -> Result<AcceptedRisk, String> {
    crate::roles::require_on_issue(at, &RISK_ROLES, &crate::board::text::act_accept_risk())?;
    let reason = reason.trim();
    if reason.chars().count() < 3 {
        return Err("accepting a security risk needs a reason".into());
    }
    let mut st = store(db)?;
    let review = st
        .review_latest(&at.board, key)
        .map_err(|e| e.message)?
        .ok_or_else(|| format!("{key} has no review"))?;
    let f = review
        .security
        .as_ref()
        .and_then(|s| s.findings.iter().find(|f| f.key == finding))
        .cloned()
        .ok_or_else(|| format!("the newest review of {key} has no security finding {finding}"))?;
    let label = format!("{} — {}", f.label(), f.message);
    let days = days.clamp(1, tutor_board::project::risks::MAX_DAYS);
    let by = By::human(decided_at);
    let what = format!("accept {} for {days} day(s)", f.label());
    audit_as(
        db,
        at,
        &by,
        key,
        "review.risk.accept",
        &what,
        &f.key,
        "sent",
        Some(reason.to_string()),
    )?;
    let kept = st.accept_risk(
        &at.board,
        &f.key,
        "security",
        &label,
        reason,
        &actor(&at.board),
        now_ms(),
        days,
    );
    let _ = audit_as(
        db,
        at,
        &by,
        key,
        "review.risk.accept",
        &what,
        &f.key,
        if kept.is_ok() { "ok" } else { "failed" },
        kept.as_ref().err().map(|e| e.message.clone()),
    );
    kept.map_err(|e| e.message)
}

/// Ends an accepted security risk now (it blocks again at the gate's next ask). Audited.
pub fn revoke_risk(
    db: &Path,
    at: &Place,
    key: &str,
    id: i64,
    decided_at: Option<i64>,
) -> Result<bool, String> {
    let mut st = store(db)?;
    let Some(r) = accepted_security(&st, at).into_iter().find(|r| r.id == id) else {
        return Ok(false);
    };
    let by = By::human(decided_at);
    let what = format!("revoke the accepted risk #{id}");
    audit_as(
        db,
        at,
        &by,
        key,
        "review.risk.revoke",
        &what,
        &r.key,
        "sent",
        None,
    )?;
    let done = st
        .revoke_risk(&at.board, id, now_ms())
        .map_err(|e| e.message)?
        .is_some();
    let _ = audit_as(
        db,
        at,
        &by,
        key,
        "review.risk.revoke",
        &what,
        &r.key,
        if done { "ok" } else { "failed" },
        None,
    );
    Ok(done)
}
