//! ADR-0021 R3: the switch of the Co-Dev reviewer, and the review a person gives in its place.
//!
//! - **The switch** (`reviewer_switch`, migration 29): on or off for the whole project, and for one sprint. A
//!   sprint with a choice of its own follows it; the others follow the project; a project that never chose has
//!   it on. Only a person sets it (`crate`'s callers check the role and audit it): it is never an
//!   [`Op`](super::Op), so no proposal, imported file or agent tool can carry it.
//! - **The person's review** (`integration_reviews.person`): with the reviewer off, a review whose checks passed
//!   stops at `awaiting_person`; a person approves or refuses that exact candidate, and the gate's second
//!   condition reads it, with the name. The gate never goes without a review.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::said::Said;
use super::{err, log, text, ProjectError, ProjectStore};

/// The state of a review whose checks passed with the reviewer off.
pub const AWAITING_PERSON: &str = "awaiting_person";

/// The review a person gave of a candidate.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonReview {
    pub by: String,
    pub at: i64,
    pub approved: bool,
    #[serde(default)]
    pub note: String,
}

/// One choice recorded: on or off, who, when and why.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Choice {
    pub on: bool,
    pub by: String,
    pub at: i64,
    pub reason: String,
}

/// The reviewer's switch as an issue sees it.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReviewerSwitch {
    /// what counts for the issue
    pub on: bool,
    /// the project's choice (`None`: nobody chose, it is on)
    pub project: Option<Choice>,
    /// the issue's sprint
    pub sprint: Option<SprintSwitch>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SprintSwitch {
    pub id: String,
    pub name: String,
    /// its own choice (`None`: as the project)
    pub own: Option<Choice>,
}

fn choice(
    c: &Connection,
    root: &str,
    scope: &str,
    target: &str,
) -> Result<Option<Choice>, ProjectError> {
    Ok(c.query_row(
        "SELECT on_, by, at, reason FROM reviewer_switch WHERE root = ?1 AND scope = ?2 AND target = ?3",
        params![root, scope, target],
        |r| {
            Ok(Choice {
                on: r.get::<_, i64>(0)? != 0,
                by: r.get(1)?,
                at: r.get(2)?,
                reason: r.get(3)?,
            })
        },
    )
    .optional()?)
}

/// The switch as issue `key` sees it now.
pub fn switch_of(c: &Connection, root: &str, key: &str) -> Result<ReviewerSwitch, ProjectError> {
    let project = choice(c, root, "project", "")?;
    let row: Option<(String, String)> = c
        .query_row(
            "SELECT s.id, s.name FROM issues i JOIN sprints s ON s.root = i.root AND s.id = i.sprint
             WHERE i.root = ?1 AND i.key = ?2",
            params![root, key],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let sprint = match row {
        Some((id, name)) => Some(SprintSwitch {
            own: choice(c, root, "sprint", &id)?,
            id,
            name,
        }),
        None => None,
    };
    let on = sprint
        .as_ref()
        .and_then(|s| s.own.as_ref())
        .or(project.as_ref())
        .is_none_or(|x| x.on);
    Ok(ReviewerSwitch {
        on,
        project,
        sprint,
    })
}

impl ProjectStore {
    /// The reviewer's switch as issue `key` sees it now.
    pub fn reviewer_switch(&self, root: &str, key: &str) -> Result<ReviewerSwitch, ProjectError> {
        switch_of(&self.conn, root, key)
    }

    /// Turns the reviewer on or off for the project (`sprint`: `None`) or for one sprint; `on: None` drops a
    /// sprint's choice (it follows the project again). The caller checked who may, and audits it.
    pub fn set_reviewer(
        &mut self,
        root: &str,
        sprint: Option<&str>,
        on: Option<bool>,
        who: &str,
        reason: &str,
        now: i64,
    ) -> Result<(), ProjectError> {
        let tx = self.conn.transaction()?;
        let (scope, target) = match sprint {
            Some(id) => {
                let known: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM sprints WHERE root = ?1 AND id = ?2)",
                    params![root, id],
                    |r| r.get(0),
                )?;
                if !known {
                    return Err(err("not_found", text::no_such_sprint(id)));
                }
                ("sprint", id)
            }
            None => ("project", ""),
        };
        match on {
            Some(on) => tx.execute(
                "INSERT INTO reviewer_switch (root, scope, target, on_, by, at, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(root, scope, target) DO UPDATE SET on_ = ?4, by = ?5, at = ?6, reason = ?7",
                params![root, scope, target, on as i64, who, now, reason.trim()],
            )?,
            None => tx.execute(
                "DELETE FROM reviewer_switch WHERE root = ?1 AND scope = ?2 AND target = ?3",
                params![root, scope, target],
            )?,
        };
        tx.commit()?;
        Ok(())
    }

    /// Records the review a person gave of review `id`, the newest of issue `key` and one that waited for a
    /// person (given again, the last one counts); the activity says it. The caller asked the gate first.
    pub fn record_person_review(
        &mut self,
        root: &str,
        key: &str,
        id: i64,
        p: &PersonReview,
    ) -> Result<(), ProjectError> {
        let tx = self.conn.transaction()?;
        let n = tx.execute(
            "UPDATE integration_reviews SET person = ?4, state = 'reviewed', updated = ?5
             WHERE root = ?1 AND key = ?2 AND id = ?3
               AND id = (SELECT MAX(id) FROM integration_reviews WHERE root = ?1 AND key = ?2)
               AND (state = 'awaiting_person' OR (state = 'reviewed' AND person <> 'null'))",
            params![
                root,
                key,
                id,
                serde_json::to_string(p).unwrap_or_else(|_| "null".into()),
                p.at
            ],
        )?;
        if n == 0 {
            return Err(err("invalid", text::review_not_waiting(id, key)));
        }
        let said = if p.approved {
            Said::PersonApproved { review: id }
        } else {
            Said::PersonRefused {
                review: id,
                why: p.note.clone(),
            }
        };
        log(
            &tx,
            root,
            key,
            p.at,
            &p.by,
            "person_review",
            None,
            None,
            said,
        )?;
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests;
