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

/// Why work under this budget does not start: it is spent, or nothing here can price the session's model, so the limit
/// could not be kept. A local model costs nothing.
pub(super) fn budget_refusal(s: &Session, b: &Budget) -> Option<String> {
    if b.left() <= 0.0 {
        return Some(text::budget_spent(
            &b.label,
            format!("{:.2}", b.spent),
            format!("{:.2}", b.limit),
        ));
    }
    let model = &s.agent.cfg.model;
    (s.provider != "ollama" && tutor_agent::cost::cost_usd(model, &Default::default()).is_none())
        .then(|| text::budget_unpriced(&b.label, format!("{:.2}", b.limit), model))
}

/// The model whose price counts for a request: the one that answered or, when it has no price here (a server fallback),
/// the session's — a fallback never counts as nothing.
pub(super) fn priced_model(s: &Session, served: Option<&str>) -> String {
    served
        .filter(|m| tutor_agent::cost::cost_usd(m, &Default::default()).is_some())
        .unwrap_or(&s.agent.cfg.model)
        .to_string()
}

/// RF-T03 after each request: at 80% the human is told; when the next request (as costly as
/// the last) would pass the limit, Co-Dev stops before it. Returns the notice, and whether to stop.
pub fn budget_check(b: &mut Budget, turn_cost: f64, last_request: f64) -> (Option<String>, bool) {
    let total = b.spent + turn_cost;
    if total + last_request > b.limit {
        return (
            Some(text::budget_reached(
                &b.label,
                format!("{total:.2}"),
                format!("{:.2}", b.limit),
            )),
            true,
        );
    }
    if !b.warned && total >= 0.8 * b.limit {
        b.warned = true;
        return (
            Some(text::budget_warning(
                &b.label,
                format!("{total:.2}"),
                format!("{:.2}", b.limit),
            )),
            false,
        );
    }
    (None, false)
}
