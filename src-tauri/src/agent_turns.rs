//! One row per turn of an agent, for «Cost & quality» (`tutor_board::project::turns`): what the turn cost, and whether
//! its work had to be done again. The Co-Dev and the agents of the person's account count with the same [`Tally`].

use std::path::Path;
use std::sync::Arc;

use serde_json::Value;
use tauri::AppHandle;
use tutor_agent::cost::Meter;
use tutor_agent::hunks::{RejectedBy, ValidationStatus};
use tutor_agent::tool::SubagentStep;
use tutor_agent::AgentEvent;
use tutor_board::project::turns::{AgentCosts, AgentTurn};
use tutor_board::project::{ProjectError, ProjectStore};

/// The Co-Dev's own name in the rows (the others are the catalogue's ids).
pub const CODEV: &str = "co-dev";

/// What a turn did so far, from the events the person sees.
#[derive(Default)]
pub struct Tally {
    pub meter: Meter,
    accepted: u32,
    rejected: u32,
    checks: String,
    repairs: u32,
    checkpoint: Option<u32>,
}

impl Tally {
    /// `model`: the one that answers the conversation now.
    pub fn observe(&mut self, e: &AgentEvent, model: &str) {
        match e {
            AgentEvent::Usage { request, .. } => self.meter.request_on(request, model),
            AgentEvent::Subagent {
                call,
                step: SubagentStep::Usage { turn, model: own },
            } => self
                .meter
                .subagent_on(call, turn, Some(own.as_deref().unwrap_or(model))),
            // the first one: a turn that goes on after a repair keeps the point before it
            AgentEvent::Checkpoint { id, .. } => {
                self.checkpoint.get_or_insert(*id);
            }
            AgentEvent::HunkApplied {
                provisional: false, ..
            } => self.accepted += 1,
            AgentEvent::HunkRejected {
                by: RejectedBy::Human,
                ..
            } => self.rejected += 1,
            AgentEvent::Validation { status, .. } => match status {
                ValidationStatus::Passed => self.checks = "passed".into(),
                ValidationStatus::Failed => self.checks = "failed".into(),
                ValidationStatus::Repairing => self.repairs += 1,
                ValidationStatus::Running | ValidationStatus::Skipped => {}
            },
            _ => {}
        }
    }

    /// The row, without who and where.
    pub fn row(&self) -> AgentTurn {
        let u = &self.meter.usage;
        let cost = self.meter.cost_usd().filter(|_| self.meter.requests > 0);
        AgentTurn {
            at: crate::board::now_ms(),
            tokens_in: u.input_tokens as i64,
            tokens_out: u.output_tokens as i64,
            cache_read: u.cache_read_input_tokens as i64,
            cache_write: u.cache_creation_input_tokens as i64,
            cost_usd: cost,
            cost_source: cost.map_or("", |_| "table").into(),
            accepted: self.accepted,
            rejected: self.rejected,
            checks: self.checks.clone(),
            repairs: self.repairs,
            checkpoint: self.checkpoint,
            ..Default::default()
        }
    }
}

/// What an agent of the person's account says it used: the tokens in the answer to each prompt, by model, and its own
/// running cost in the `usage_update`s.
#[derive(Default)]
pub struct AcpUsage {
    /// the model it named last
    model: String,
    /// the agent's cost so far, for the whole conversation; `None`: a conversation taken up again, whose first figure
    /// may include what was spent before
    seen: Option<f64>,
    /// the cost of the turn, by the agent's figures
    spent: Option<f64>,
    meter: Meter,
}

impl AcpUsage {
    pub fn new(resumed: bool) -> Self {
        AcpUsage {
            seen: (!resumed).then_some(0.0),
            ..Default::default()
        }
    }

    /// `[1m]` and the like name a setting, not another model.
    fn model_id(m: &str) -> &str {
        m.split('[').next().unwrap_or(m).trim()
    }

    pub fn update(&mut self, update: &Value) {
        if update["sessionUpdate"] != "usage_update" {
            return;
        }
        if let Some(m) = update["_meta"]["_claude/model"].as_str() {
            self.model = Self::model_id(m).to_string();
        }
        let cost = &update["cost"];
        if let (Some(now), Some("USD")) = (cost["amount"].as_f64(), cost["currency"].as_str()) {
            if let Some(before) = self.seen {
                *self.spent.get_or_insert(0.0) += (now - before).max(0.0);
            }
            self.seen = Some(now);
        }
    }

    /// The answer to one prompt of the turn (`usage`, `_meta.quota.model_usage`).
    pub fn answered(&mut self, answer: &Value) {
        let n = |v: &Value, k: &str| v[k].as_u64().unwrap_or(0);
        let models = answer["_meta"]["quota"]["model_usage"].as_array();
        let mut main = (0, String::new());
        for m in models.into_iter().flatten() {
            let (id, t) = (
                Self::model_id(m["model"].as_str().unwrap_or("")),
                &m["token_count"],
            );
            let cached = n(t, "cachedInputTokens");
            let u = tutor_agent::provider::Usage {
                input_tokens: n(t, "inputTokens"),
                output_tokens: n(t, "outputTokens"),
                cache_read_input_tokens: cached,
                cache_creation_input_tokens: n(t, "cachedWriteTokens"),
                ..Default::default()
            };
            if u.output_tokens >= main.0 {
                main = (u.output_tokens, id.to_string());
            }
            self.meter.request_total(&u, id);
        }
        if models.is_none_or(Vec::is_empty) {
            let t = &answer["usage"];
            let u = tutor_agent::provider::Usage {
                input_tokens: n(t, "inputTokens"),
                output_tokens: n(t, "outputTokens"),
                cache_read_input_tokens: n(t, "cachedReadTokens"),
                cache_creation_input_tokens: n(t, "cachedWriteTokens"),
                ..Default::default()
            };
            if t.is_object() {
                let model = self.model.clone();
                self.meter.request_total(&u, &model);
            }
        } else if !main.1.is_empty() {
            self.model = main.1;
        }
    }

    /// The turn's figures go into `row`, and the next turn starts from here. The agent's own cost first: it knows its
    /// sub-agents and its prices.
    pub fn close(&mut self, row: &mut AgentTurn, model: &str) {
        let meter = std::mem::take(&mut self.meter);
        let u = &meter.usage;
        row.tokens_in = u.input_tokens as i64;
        row.tokens_out = u.output_tokens as i64;
        row.cache_read = u.cache_read_input_tokens as i64;
        row.cache_write = u.cache_creation_input_tokens as i64;
        let table = meter.cost_usd().filter(|_| meter.requests > 0);
        (row.cost_usd, row.cost_source) = match (self.spent.take(), table) {
            (Some(c), _) => (Some(c), "agent".into()),
            (None, Some(c)) => (Some(c), "table".into()),
            (None, None) => (None, String::new()),
        };
        row.model = if self.model.is_empty() {
            Self::model_id(model).to_string()
        } else {
            self.model.clone()
        };
    }
}

/// The stop reason of an agent of the person's account, in the Co-Dev's words.
pub fn acp_outcome(end: &Result<String, String>) -> &'static str {
    match end.as_deref() {
        Ok("end_turn") => "done",
        Ok("cancelled") => "cancelled",
        Ok("refusal") => "refused",
        Ok("max_turn_requests" | "max_tokens") => "iteration_limit",
        _ => "error",
    }
}

/// Where the turns of a run go. Losing a row never loses the turn: a failure is only written to the app's log.
pub type TurnLog = Arc<dyn Fn(AgentTurn) + Send + Sync>;

pub fn write(db: &Path, root: &str, t: &AgentTurn) {
    let r = ProjectStore::open(db)
        .and_then(|mut st| st.record_agent_turn(root, t).map_err(|e| e.message));
    if let Err(e) = r {
        eprintln!("agent_turns: {e}");
    }
}

/// The turns of `agent` in `root` (and on `issue`), in the app's data folder.
pub fn log_to(
    agent: &str,
    root: &Path,
    data: Option<&Path>,
    issue: Option<&str>,
) -> Option<TurnLog> {
    let db = data?.join("board.sqlite3");
    let (agent, root) = (agent.to_string(), root.display().to_string());
    let issue = issue.map(str::to_string);
    Some(Arc::new(move |mut t| {
        t.agent = agent.clone();
        t.issue_key = issue.clone();
        write(&db, &root, &t);
    }))
}

/// What the agents cost in the open folder (with the projects of its workspace) since `since` (ms), by agent and model.
#[tauri::command]
pub async fn agent_costs(
    app: AppHandle,
    root: String,
    since: i64,
) -> Result<AgentCosts, ProjectError> {
    let root = crate::board::root_of(&root)?;
    let st = crate::board::open(&app)?;
    let mut roots = crate::board::workspace_roots(&st, &root)?;
    if !roots.contains(&root) {
        roots.push(root);
    }
    st.agent_costs(&roots, since)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tutor_agent::provider::Usage;

    fn used(input: u64) -> Usage {
        Usage {
            input_tokens: input,
            ..Default::default()
        }
    }

    #[test]
    fn the_sub_agents_are_paid_too_each_at_the_price_of_its_model() {
        let mut t = Tally::default();
        let million = used(1_000_000);
        t.observe(
            &AgentEvent::Usage {
                request: million,
                turn: million,
            },
            "claude-opus-5-6",
        );
        // the running total of a sub-agent, said twice: counted once
        for turn in [used(400_000), million] {
            let step = SubagentStep::Usage {
                turn,
                model: Some("claude-sonnet-5-6".into()),
            };
            t.observe(
                &AgentEvent::Subagent {
                    call: "a".into(),
                    step,
                },
                "claude-opus-5-6",
            );
        }
        let r = t.row();
        assert_eq!((r.tokens_in, r.cost_usd), (2_000_000, Some(6.0)));
        // nothing was asked of a model: no price, not a free turn
        assert_eq!(Tally::default().row().cost_usd, None);
    }

    /// What `claude-agent-acp` 0.119 sent on 2026-12-31 in two turns of one conversation.
    #[test]
    fn the_agents_running_cost_becomes_the_cost_of_each_turn() {
        let cost = |c: f64| {
            json!({"sessionUpdate": "usage_update", "used": 1, "cost": {"amount": c, "currency": "USD"},
            "_meta": {"_claude/model": "claude-opus-5-6[1m]"}})
        };
        let answer = json!({"stopReason": "end_turn", "usage": {"inputTokens": 5, "outputTokens": 7, "cachedReadTokens": 11, "cachedWriteTokens": 13}});
        let mut u = AcpUsage::new(false);
        let mut turn = |c| {
            u.update(&cost(c));
            u.answered(&answer);
            let mut row = AgentTurn::default();
            u.close(&mut row, "");
            row
        };
        let (one, two) = (turn(0.156), turn(0.2));
        assert_eq!(one.cost_usd, Some(0.156));
        assert!((two.cost_usd.unwrap() - 0.044).abs() < 1e-9);
        assert_eq!(
            (two.model.as_str(), two.cost_source.as_str()),
            ("claude-opus-5-6", "agent")
        );
        assert_eq!(
            (
                two.tokens_in,
                two.tokens_out,
                two.cache_read,
                two.cache_write
            ),
            (5, 7, 11, 13)
        );

        // taken up again: the first figure may hold the old turns, so the table prices that one
        let mut u = AcpUsage::new(true);
        u.update(&cost(9.0));
        u.answered(&answer);
        let mut row = AgentTurn::default();
        u.close(&mut row, "");
        assert_eq!(row.cost_source, "table");
        assert!(row.cost_usd.unwrap() < 0.01);
    }

    /// `codex-acp` says the tokens by model and no cost: a model without a price here stays without one.
    #[test]
    fn an_agent_that_says_only_tokens_has_no_invented_cost() {
        let answer = json!({"usage": {"inputTokens": 9}, "_meta": {"quota": {"model_usage": [
            {"model": "gpt-x", "token_count": {"inputTokens": 5, "cachedInputTokens": 3, "outputTokens": 2}}]}}});
        let mut u = AcpUsage::new(false);
        u.answered(&answer);
        let mut row = AgentTurn::default();
        u.close(&mut row, "");
        assert_eq!(
            (row.model.as_str(), row.tokens_in, row.cache_read),
            ("gpt-x", 5, 3)
        );
        assert_eq!((row.cost_usd, row.cost_source.as_str()), (None, ""));
    }
}
