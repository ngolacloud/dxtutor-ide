//! The cost of a turn from the provider's real token counts (RF-T04, docs/v2/RF-DELONIX-PLANO.md
//! F4.9). Price per million tokens (Anthropic first-party API, table read on 2026-12-31 — the same as
//! `ui-app/src/features/codev/domain/pricing.ts`); cache reads have their own price, cache
//! writes cost 1.25× the input with the 5 min TTL and 2× with the 1 hour TTL (the system
//! prompt breakpoint of the IDE's Co-Dev). Unknown model → no cost (tokens only).

use std::collections::HashMap;

use crate::provider::Usage;

/// `(model, input, output, cache read)` in dollars per million tokens.
pub const PRICES: &[(&str, f64, f64, f64)] = &[
    ("claude-fable-5-2", 8.0, 40.0, 0.2),
    ("claude-fable-5-1", 10.0, 50.0, 0.25),
    ("claude-fable-5", 10.0, 50.0, 1.0),
    ("claude-opus-5-6", 4.0, 20.0, 0.2),
    ("claude-opus-5-5", 4.0, 20.0, 0.2),
    ("claude-opus-5", 5.0, 25.0, 0.5),
    ("claude-opus-4-8", 5.0, 25.0, 0.5),
    ("claude-opus-4-7", 5.0, 25.0, 0.5),
    ("claude-opus-4-6", 5.0, 25.0, 0.5),
    ("claude-opus-4-5", 5.0, 25.0, 0.5),
    ("claude-sonnet-5-6", 2.0, 10.0, 0.1),
    ("claude-sonnet-5-5", 2.0, 10.0, 0.1),
    ("claude-sonnet-5", 2.0, 10.0, 0.2),
    ("claude-sonnet-4-6", 3.0, 15.0, 0.3),
    ("claude-haiku-5-5", 0.1, 0.5, 0.01),
    ("claude-haiku-4-5", 1.0, 5.0, 0.1),
];

/// H7: one search of the web search server tool ($10 per 1,000), on top of the tokens its results add.
pub const WEB_SEARCH_USD: f64 = 0.01;

/// Claude Haiku 5.5 charges five times as much for a request whose whole prompt (cache included) passes this.
const HAIKU_LONG_PROMPT: u64 = 100_000;

/// The cost of ONE request: [`cost_usd`] with the price of a long prompt, which a sum of requests cannot tell.
pub fn request_cost_usd(model: &str, u: &Usage) -> Option<f64> {
    let prompt = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens;
    let times = if model == "claude-haiku-5-5" && prompt > HAIKU_LONG_PROMPT {
        5.0
    } else {
        1.0
    };
    let searches = u.web_search_requests as f64 * WEB_SEARCH_USD;
    Some((cost_usd(model, u)? - searches) * times + searches)
}

/// Cost in dollars, or `None` when the model is not in the table.
pub fn cost_usd(model: &str, u: &Usage) -> Option<f64> {
    let (_, input, output, cache_read) = PRICES.iter().find(|p| p.0 == model)?;
    let m = 1_000_000.0;
    let write_1h = u
        .cache_creation_1h_input_tokens
        .min(u.cache_creation_input_tokens);
    let write_5m = u.cache_creation_input_tokens - write_1h;
    Some(
        (u.input_tokens as f64 * input
            + u.output_tokens as f64 * output
            + u.cache_read_input_tokens as f64 * cache_read
            + write_5m as f64 * input * 1.25
            + write_1h as f64 * input * 2.0)
            / m
            + u.web_search_requests as f64 * WEB_SEARCH_USD,
    )
}

/// What a run has spent so far: its own requests and the ones of its sub-agents (`task`), which report the running
/// total of their turn. A run without a window (CI, timers) counts with it and stops at its limit.
#[derive(Debug, Clone, Default)]
pub struct Meter {
    model: String,
    /// requests of the run itself
    pub requests: u32,
    /// every token, sub-agents included
    pub usage: Usage,
    spent: f64,
    unpriced: bool,
    subagents: HashMap<String, Usage>,
}

impl Meter {
    pub fn new(model: impl Into<String>) -> Self {
        Meter {
            model: model.into(),
            ..Default::default()
        }
    }

    /// One request of the run.
    pub fn request(&mut self, u: &Usage) {
        let model = self.model.clone();
        self.request_on(u, &model);
    }

    /// One request of the run that `model` answered (a fallback, or another choice).
    pub fn request_on(&mut self, u: &Usage, model: &str) {
        self.requests += 1;
        self.add_at(u, request_cost_usd(model, u));
    }

    /// The sum of several requests `model` answered (their number is not known: a long prompt's price cannot be told).
    pub fn request_total(&mut self, u: &Usage, model: &str) {
        self.requests += 1;
        self.add_on(u, model);
    }

    /// The running total of the sub-agent of the call `call` (it uses the run's model).
    pub fn subagent(&mut self, call: &str, turn: &Usage) {
        self.subagent_on(call, turn, None)
    }

    /// The running total of the sub-agent of the call `call`, priced at `model` — the light model a read-only
    /// sub-agent may run on — or, with `None`, at the run's.
    pub fn subagent_on(&mut self, call: &str, turn: &Usage, model: Option<&str>) {
        let before = self
            .subagents
            .insert(call.to_string(), *turn)
            .unwrap_or_default();
        let delta = Usage {
            input_tokens: turn.input_tokens.saturating_sub(before.input_tokens),
            output_tokens: turn.output_tokens.saturating_sub(before.output_tokens),
            cache_read_input_tokens: turn
                .cache_read_input_tokens
                .saturating_sub(before.cache_read_input_tokens),
            cache_creation_input_tokens: turn
                .cache_creation_input_tokens
                .saturating_sub(before.cache_creation_input_tokens),
            cache_creation_1h_input_tokens: turn
                .cache_creation_1h_input_tokens
                .saturating_sub(before.cache_creation_1h_input_tokens),
            web_search_requests: turn
                .web_search_requests
                .saturating_sub(before.web_search_requests),
        };
        let model = model.unwrap_or(&self.model).to_string();
        self.add_on(&delta, &model);
    }

    fn add_on(&mut self, u: &Usage, model: &str) {
        self.add_at(u, cost_usd(model, u));
    }

    fn add_at(&mut self, u: &Usage, cost: Option<f64>) {
        let t = &mut self.usage;
        t.input_tokens += u.input_tokens;
        t.output_tokens += u.output_tokens;
        t.cache_read_input_tokens += u.cache_read_input_tokens;
        t.cache_creation_input_tokens += u.cache_creation_input_tokens;
        t.cache_creation_1h_input_tokens += u.cache_creation_1h_input_tokens;
        t.web_search_requests += u.web_search_requests;
        match cost {
            Some(c) => self.spent += c,
            None => self.unpriced = true,
        }
    }

    /// Dollars so far; `None` when the model has no price here.
    pub fn cost_usd(&self) -> Option<f64> {
        (!self.unpriced).then_some(self.spent)
    }

    /// Passed `limit` dollars (a model without a price never does).
    pub fn over(&self, limit: Option<f64>) -> bool {
        limit.is_some_and(|l| self.cost_usd().is_some_and(|c| c >= l))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_long_prompt_on_haiku_costs_five_times_as_much_and_only_there() {
        let long = Usage {
            cache_read_input_tokens: 100_000,
            input_tokens: 1_000,
            output_tokens: 1_000,
            web_search_requests: 1,
            ..Default::default()
        };
        // $0.05 / $0.50 / $2.50 per million over 100k, and the search at its own price
        let c = request_cost_usd("claude-haiku-5-5", &long).unwrap();
        assert!((c - (0.005 + 0.0005 + 0.0025 + 0.01)).abs() < 1e-9, "{c}");
        assert_eq!(
            request_cost_usd("claude-opus-5-6", &long),
            cost_usd("claude-opus-5-6", &long)
        );
    }

    #[test]
    fn a_web_search_costs_a_cent_on_top_of_its_tokens() {
        let u = Usage {
            input_tokens: 1_000_000,
            web_search_requests: 3,
            ..Default::default()
        };
        let c = cost_usd("claude-opus-5-5", &u).unwrap();
        assert!((c - 4.03).abs() < 1e-9, "{c}");
        let mut m = Meter::new("claude-opus-5-5");
        m.request(&u);
        m.subagent(
            "t",
            &Usage {
                web_search_requests: 2,
                ..Default::default()
            },
        );
        assert_eq!(m.usage.web_search_requests, 5);
    }

    #[test]
    fn the_meter_counts_the_subagents_running_total_once() {
        let u = |i, o| Usage {
            input_tokens: i,
            output_tokens: o,
            ..Default::default()
        };
        let mut m = Meter::new("claude-opus-5-5");
        m.request(&u(10_000, 1_000)); // 40k + 20k = $0.06
        m.subagent("t1", &u(10_000, 0)); // $0.04
        m.subagent("t1", &u(25_000, 0)); // the same sub-agent, 15k more: $0.06
        m.subagent("t2", &u(10_000, 0)); // another: $0.04
        assert_eq!(m.requests, 1);
        assert_eq!(
            (m.usage.input_tokens, m.usage.output_tokens),
            (45_000, 1_000)
        );
        let c = m.cost_usd().unwrap();
        assert!((c - 0.20).abs() < 1e-9, "{c}");
        assert!(m.over(Some(0.19)) && !m.over(Some(0.21)) && !m.over(None));
        let mut x = Meter::new("qwen3");
        x.request(&u(1, 1));
        assert!(x.cost_usd().is_none() && !x.over(Some(0.0)));
    }

    #[test]
    fn a_subagent_on_the_light_model_is_priced_at_it() {
        let u = |i| Usage {
            input_tokens: i,
            ..Default::default()
        };
        let mut m = Meter::new("claude-opus-5-5");
        m.request(&u(1_000_000)); // $4
        m.subagent_on("t1", &u(1_000_000), Some("claude-haiku-5-5")); // $0.10, not $4
        m.subagent_on("t1", &u(2_000_000), Some("claude-haiku-5-5")); // 1M more at Haiku
        m.subagent_on("t2", &u(1_000_000), None); // a reviewer: the run's model
        let c = m.cost_usd().unwrap();
        assert!((c - 8.2).abs() < 1e-9, "{c}");
        assert_eq!(m.usage.input_tokens, 4_000_000);
    }

    #[test]
    fn real_tokens_give_the_cost_and_unknown_models_none() {
        let u = Usage {
            input_tokens: 10_000,
            output_tokens: 2_000,
            cache_read_input_tokens: 100_000,
            cache_creation_input_tokens: 4_000,
            cache_creation_1h_input_tokens: 0,
            web_search_requests: 0,
        };
        // 10k×4 + 2k×20 + 100k×0.2 + 4k×4×1.25 = 40k + 40k + 20k + 20k = 120k / 1M
        let c = cost_usd("claude-opus-5-5", &u).unwrap();
        assert!((c - 0.12).abs() < 1e-9, "{c}");
        assert_eq!(cost_usd("qwen3", &u), None);
    }

    #[test]
    fn one_hour_cache_writes_cost_twice_the_input() {
        let u = Usage {
            input_tokens: 0,
            output_tokens: 0,
            cache_read_input_tokens: 0,
            cache_creation_input_tokens: 10_000,
            cache_creation_1h_input_tokens: 6_000,
            web_search_requests: 0,
        };
        // 4k × 4 × 1.25 + 6k × 4 × 2 = 20k + 48k = 68k / 1M
        let c = cost_usd("claude-opus-5-5", &u).unwrap();
        assert!((c - 0.068).abs() < 1e-9, "{c}");
    }
}
