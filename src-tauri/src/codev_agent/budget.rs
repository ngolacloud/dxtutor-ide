//! A Co-Dev session's budget in dollars (ADR-0012 B2): which limit applies to an issue or a sprint, and when the
//! spending of a turn warns or stops it. Moved from `codev_agent.rs` unchanged.

use super::*;

/// A Co-Dev budget in dollars (RF-T03, docs/v2/RF-DELONIX-PLANO.md F6.1).
#[derive(Debug, Clone, PartialEq)]
pub struct Budget {
    pub label: String,
    pub limit: f64,
    /// Spent before the current turn (real cost of the earlier turns, audit log).
    pub spent: f64,
    pub warned: bool,
}

impl Budget {
    pub(super) fn left(&self) -> f64 {
        self.limit - self.spent
    }
}

/// What a request on the issue may still spend: the tightest of the issue's and its
/// sprint's budget (`None`: neither has one).
pub(super) fn budget_for(s: &Session, key: &str) -> Option<Budget> {
    let db = s.change_log.as_ref()?;
    let st = tutor_board::project::ProjectStore::open(db).ok()?;
    let p = st
        .load(&s.board_root.display().to_string(), now_ms())
        .ok()?;
    let i = p.issues.iter().find(|i| i.key == key)?;
    let mut options = vec![];
    if let Some(limit) = i.budget_usd {
        options.push(Budget {
            label: key.to_string(),
            limit,
            spent: i.spent_usd,
            warned: false,
        });
    }
    if let Some(sp) = i
        .sprint
        .as_ref()
        .and_then(|id| p.sprints.iter().find(|x| &x.id == id))
    {
        if let Some(limit) = sp.budget_usd {
            options.push(Budget {
                label: sp.name.clone(),
                limit,
                spent: sp.spent_usd,
                warned: false,
            });
        }
    }
    options
        .into_iter()
        .min_by(|a, b| a.left().total_cmp(&b.left()))
}

/// RF-T03 after each request: at 80% the human is told; when the next request (as costly as
/// the last) would pass the limit, Co-Dev stops before it. Returns the notice, and whether to stop.
pub fn budget_check(b: &mut Budget, turn_cost: f64, last_request: f64) -> (Option<String>, bool) {
    let total = b.spent + turn_cost;
    if total + last_request > b.limit {
        return (
            Some(format!(
                "Orçamento de {} atingido (${total:.2} de ${:.2}): o Co-Dev parou antes de o ultrapassar. Para continuar, aumenta o orçamento e pede de novo.",
                b.label, b.limit
            )),
            true,
        );
    }
    if !b.warned && total >= 0.8 * b.limit {
        b.warned = true;
        return (
            Some(format!(
                "80% do orçamento de {}: ${total:.2} de ${:.2}.",
                b.label, b.limit
            )),
            false,
        );
    }
    (None, false)
}
