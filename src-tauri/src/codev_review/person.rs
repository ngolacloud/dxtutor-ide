//! ADR-0021 R3: the switch of the Co-Dev reviewer, and the review a person gives in its place.
//!
//! Both are a person's act, never the autonomy's: no function here takes a [`By`], so a delegation has no path
//! to them. Audited before (what cannot be recorded does not happen) and with the result.

use tutor_board::project::reviewer::{PersonReview, ReviewerSwitch};

use super::*;
use crate::board::text;

/// Who turns the reviewer on or off, with people in a `team.json`.
pub const SWITCH_ROLES: [&str; 2] = ["product_owner", "tech_lead"];
/// Who reads the code in the reviewer's place, with people in a `team.json` — and never the issue's assignee.
pub const REVIEW_ROLES: [&str; 3] = ["developer", "tech_lead", "architect"];

/// What the switch is set on: the project, or the sprint of the issue.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Scope {
    Project,
    Sprint,
}

impl Scope {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s.trim() {
            "project" => Ok(Scope::Project),
            "sprint" => Ok(Scope::Sprint),
            other => Err(text::unknown_scope(other)),
        }
    }
}

/// Is the reviewer on for issue `key` now?
pub fn reviewer_on(db: &Path, at: &Place, key: &str) -> Result<bool, String> {
    let s = store(db)?.reviewer_switch(&at.board, key);
    s.map(|s| s.on).map_err(|e| e.message)
}

/// Turns the reviewer on or off for the Project of issue `key`, or for its sprint (`on: None`: the sprint
/// follows the project again). Turning it off needs a reason.
pub fn set_reviewer(
    db: &Path,
    at: &Place,
    key: &str,
    scope: Scope,
    on: Option<bool>,
    reason: &str,
    decided_at: Option<i64>,
) -> Result<ReviewerSwitch, String> {
    crate::roles::require_on_issue(at, &SWITCH_ROLES, &text::act_reviewer_switch())?;
    let reason = reason.trim();
    if on == Some(false) && reason.chars().count() < 3 {
        return Err(text::reviewer_off_reason());
    }
    let mut st = store(db)?;
    let sprint = match (scope, on) {
        (Scope::Project, None) => return Err(text::reviewer_project_choice()),
        (Scope::Project, _) => None,
        (Scope::Sprint, _) => Some(
            st.reviewer_switch(&at.board, key)
                .map_err(|e| e.message)?
                .sprint
                .ok_or_else(|| text::issue_without_sprint(key))?
                .id,
        ),
    };
    let what = match on {
        Some(true) => "turn the Co-Dev reviewer on",
        Some(false) => "turn the Co-Dev reviewer off: a person reviews in its place",
        None => "let the sprint follow the project's reviewer switch",
    };
    let target = match &sprint {
        Some(id) => format!("sprint {id}"),
        None => "project".into(),
    };
    let by = By::human(decided_at);
    let row = |outcome: &str, why: Option<String>| {
        audit_as(
            db,
            at,
            &by,
            key,
            "review.reviewer",
            what,
            &target,
            outcome,
            why,
        )
    };
    row("sent", (!reason.is_empty()).then(|| reason.to_string()))
        .map_err(text::not_done_unaudited)?;
    let kept = st
        .set_reviewer(
            &at.board,
            sprint.as_deref(),
            on,
            &actor(&at.board),
            reason,
            now_ms(),
        )
        .map_err(|e| e.message);
    let _ = row(
        if kept.is_ok() { "ok" } else { "failed" },
        kept.as_ref().err().cloned(),
    );
    kept?;
    st.reviewer_switch(&at.board, key).map_err(|e| e.message)
}

/// May the person at the keyboard review issue `key`, of `assignee`? Asked of every team in force; without
/// people in a `team.json`, whoever is at the keyboard (nothing to go by).
fn may_review(at: &Place, assignee: &str) -> Result<(), String> {
    let me = crate::codev_autonomy::Identity::of(&at.board);
    crate::roles::each_team(at.dir(), at.board_dir(), |people| {
        let roles = people.map(|p| crate::roles::roles_of(p, &me.email, &me.name));
        crate::roles::check(roles.as_deref(), &REVIEW_ROLES, &text::act_person_review())?;
        let Some(people) = people else { return Ok(()) };
        // the assignee may be written as the team knows the person, not as git does
        let same = |a: &str| !a.trim().is_empty() && a.trim().eq_ignore_ascii_case(assignee.trim());
        let listed = people.iter().any(|p| {
            (same(&p.name) || same(&p.email))
                && ((!me.email.is_empty() && p.email.eq_ignore_ascii_case(&me.email))
                    || p.name.eq_ignore_ascii_case(&me.name))
        });
        if same(&me.name) || same(&me.email) || listed {
            return Err(text::own_review(assignee.trim()));
        }
        Ok(())
    })
}

/// The review a person gives of review `id` — the one the panel showed — in the reviewer's place: approved, or
/// not, with what is wrong. The gate is asked first: only a candidate whose checks hold now, for these tips and
/// criteria, waits for a person.
pub fn person_review(
    db: &Path,
    at: &Place,
    key: &str,
    id: i64,
    approved: bool,
    note: &str,
    decided_at: Option<i64>,
) -> Result<PersonReview, String> {
    let _serial = serial().lock().unwrap_or_else(|e| e.into_inner());
    let f = facts(db, at, key)?;
    let mut st = store(db)?;
    let assignee = st
        .issue_assignment(&at.board, key)
        .map_err(|e| e.message)?
        .map(|(a, _)| a)
        .unwrap_or_default();
    may_review(at, &assignee)?;
    let note = at.redactor().mask(note.trim());
    if !approved && note.chars().count() < 3 {
        return Err(text::refusal_needs_why());
    }
    let gate = gate_of(&f, is_running(at, key));
    let review = f
        .review
        .as_ref()
        .filter(|r| r.id == id)
        .ok_or_else(|| text::review_moved_on(key))?;
    let waits = matches!(
        gate.reviewer.code.as_str(),
        "awaiting_person" | "person_ok" | "person_refused"
    );
    if !gate.checks.ok || !waits || review.state == "integrated" {
        return Err(text::nothing_waits_for_a_person(key, gate_text(&gate)));
    }
    let by = By::human(decided_at);
    let what = format!(
        "{} the change of {key} in the reviewer's place",
        if approved { "approve" } else { "refuse" }
    );
    let scope = format!("review {id} · {}", review.candidate);
    let row = |outcome: &str, why: Option<String>| {
        audit_as(
            db,
            at,
            &by,
            key,
            "review.person",
            &what,
            &scope,
            outcome,
            why,
        )
    };
    row("sent", (!note.is_empty()).then(|| note.clone())).map_err(text::not_done_unaudited)?;
    let p = PersonReview {
        by: actor(&at.board),
        at: now_ms(),
        approved,
        note,
    };
    let kept = st
        .record_person_review(&at.board, key, id, &p)
        .map_err(|e| e.message);
    let _ = row(
        if kept.is_ok() { "ok" } else { "failed" },
        kept.as_ref().err().cloned(),
    );
    kept.map(|_| p)
}
