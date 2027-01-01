//! What each turn of an agent cost and how it ended, to compare agents and models («Cost & quality»).
//!
//! One row per turn, of the Co-Dev and of the agents of the person's account alike. A turn is JUDGED when somebody or
//! something said whether its work was good: the person decided its blocks, the project's checks ran, or it was undone.
//! It was right FIRST TIME when nothing had to be done again: no block rejected, no repair, no failing check, not
//! undone, and it got to its end. Everything here is measured; a comparison without enough judged turns is withheld
//! and the page says how many are missing. The rows stay in this machine (never in `board.json`).

use std::collections::BTreeMap;

use rusqlite::params;
use serde::{Deserialize, Serialize};

use super::{ProjectError, ProjectStore};

/// Judged turns an agent and model need before they are compared.
pub const MIN_JUDGED: u32 = 5;
/// Two shares closer than this (percentage points) count as the same quality.
const SAME_QUALITY: f64 = 5.0;
/// Below this share of turns right first time, the work is being done twice.
const LOW_FIRST_TIME: f64 = 60.0;
/// Below this share of the input read from the cache, long conversations are paid again and again.
const LOW_CACHE: f64 = 50.0;
/// Turns before the cache's share says something.
const MIN_CACHE_TURNS: u32 = 5;

/// One turn, as it is written when it ends.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct AgentTurn {
    pub at: i64,
    pub session: String,
    pub issue_key: Option<String>,
    /// `co-dev`, or the catalogue's id of the agent of the person's account (`claude-code`…)
    pub agent: String,
    /// empty: the agent did not say
    pub model: String,
    pub effort: String,
    pub mode: String,
    /// `done`, `cancelled`, `refused`, `iteration_limit`, `stuck`, `error`
    pub outcome: String,
    /// without the cache, which has its own prices
    pub tokens_in: i64,
    pub tokens_out: i64,
    pub cache_read: i64,
    pub cache_write: i64,
    /// `None`: no price is known for it (never shown as zero)
    pub cost_usd: Option<f64>,
    /// `table`: this app's price table; `agent`: the agent's own figure
    pub cost_source: String,
    /// blocks the person accepted and rejected
    pub accepted: u32,
    pub rejected: u32,
    /// the project's checks at the end: `passed`, `failed`, or empty (they did not run)
    pub checks: String,
    /// how many times the checks sent the work back
    pub repairs: u32,
    /// the Co-Dev's checkpoint of the turn (a rewind to it or before undoes the turn)
    pub checkpoint: Option<u32>,
}

/// An agent on a model, over the period.
#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct AgentCost {
    pub agent: String,
    pub model: String,
    pub turns: u32,
    pub tokens_in: i64,
    pub tokens_out: i64,
    pub cache_read: i64,
    pub cache_write: i64,
    pub cost_usd: f64,
    /// turns with no known price: the cost above does not count them
    pub unpriced: u32,
    pub judged: u32,
    pub first_time: u32,
    /// `100 × first_time ÷ judged`; `None` without a judged turn
    pub first_time_pct: Option<f64>,
    /// what the judged turns cost ÷ the ones right first time: rework included. `None`: no price, or none right
    pub cost_per_good: Option<f64>,
    pub accepted: u32,
    pub rejected: u32,
    pub repairs: u32,
    pub failed: u32,
    pub undone: u32,
    /// share of the input that came from the cache
    pub cache_pct: Option<f64>,
    /// the judged turns are enough to compare it
    pub enough: bool,
}

/// What the numbers suggest. The page has the words; `args` the figures.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Advice {
    pub code: &'static str,
    pub args: serde_json::Value,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DayCost {
    /// midnight UTC
    pub day: i64,
    pub cost_usd: f64,
    pub tokens: i64,
    pub turns: u32,
}

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct AgentCosts {
    pub since: i64,
    /// the first turn ever recorded here: nothing before it was measured
    pub first: Option<i64>,
    pub min_judged: u32,
    /// the most expensive first
    pub rows: Vec<AgentCost>,
    pub days: Vec<DayCost>,
    pub advice: Vec<Advice>,
}

impl ProjectStore {
    pub fn record_agent_turn(&mut self, root: &str, t: &AgentTurn) -> Result<(), ProjectError> {
        self.conn.execute(
            "INSERT INTO agent_turns (root, at, session, issue_key, agent, model, effort, mode, outcome,
                tokens_in, tokens_out, cache_read, cache_write, cost_usd, cost_source, accepted, rejected, checks,
                repairs, checkpoint)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)",
            params![
                root, t.at, t.session, t.issue_key, t.agent, t.model, t.effort, t.mode, t.outcome,
                t.tokens_in, t.tokens_out, t.cache_read, t.cache_write, t.cost_usd, t.cost_source, t.accepted,
                t.rejected, t.checks, t.repairs, t.checkpoint
            ],
        )?;
        Ok(())
    }

    /// The person went back to `checkpoint`: that turn of `session` and the later ones were undone.
    pub fn undo_agent_turns(
        &mut self,
        root: &str,
        session: &str,
        checkpoint: u32,
    ) -> Result<usize, ProjectError> {
        Ok(self.conn.execute(
            "UPDATE agent_turns SET undone = 1 WHERE root = ?1 AND session = ?2 AND checkpoint >= ?3",
            params![root, session, checkpoint],
        )?)
    }

    /// The turns in these folders since `since` (ms), by agent and model.
    pub fn agent_costs(&self, roots: &[String], since: i64) -> Result<AgentCosts, ProjectError> {
        let mut out = AgentCosts {
            since,
            min_judged: MIN_JUDGED,
            ..Default::default()
        };
        let mut rows: BTreeMap<(String, String), (AgentCost, f64, bool)> = BTreeMap::new();
        let mut days: BTreeMap<i64, DayCost> = BTreeMap::new();
        let mut q = self.conn.prepare(
            "SELECT at, agent, model, outcome, tokens_in, tokens_out, cache_read, cache_write, cost_usd,
                    accepted, rejected, checks, repairs, undone
             FROM agent_turns WHERE root = ?1 ORDER BY at",
        )?;
        for root in roots {
            let mut found = q.query([root])?;
            while let Some(r) = found.next()? {
                let at: i64 = r.get(0)?;
                out.first = Some(out.first.map_or(at, |f| f.min(at)));
                if at < since {
                    continue;
                }
                let (agent, model): (String, String) = (r.get(1)?, r.get(2)?);
                let outcome: String = r.get(3)?;
                let (tin, tout): (i64, i64) = (r.get(4)?, r.get(5)?);
                let (cr, cw): (i64, i64) = (r.get(6)?, r.get(7)?);
                let cost: Option<f64> = r.get(8)?;
                let (accepted, rejected): (u32, u32) = (r.get(9)?, r.get(10)?);
                let checks: String = r.get(11)?;
                let (repairs, undone): (u32, bool) = (r.get(12)?, r.get(13)?);
                let (row, judged_cost, judged_unpriced) = rows
                    .entry((agent.clone(), model.clone()))
                    .or_insert_with(|| {
                        let row = AgentCost {
                            agent,
                            model,
                            ..Default::default()
                        };
                        (row, 0.0, false)
                    });
                row.turns += 1;
                row.tokens_in += tin;
                row.tokens_out += tout;
                row.cache_read += cr;
                row.cache_write += cw;
                row.accepted += accepted;
                row.rejected += rejected;
                row.repairs += repairs;
                let failed = checks == "failed";
                row.failed += u32::from(failed);
                row.undone += u32::from(undone);
                match cost {
                    Some(c) => row.cost_usd += c,
                    None => row.unpriced += 1,
                }
                if accepted + rejected > 0 || !checks.is_empty() || undone {
                    row.judged += 1;
                    match cost {
                        Some(c) => *judged_cost += c,
                        None => *judged_unpriced = true,
                    }
                    let good = rejected == 0 && repairs == 0 && !failed && !undone;
                    row.first_time += u32::from(good && outcome == "done");
                }
                let day = at - at.rem_euclid(super::DAY_MS);
                let d = days.entry(day).or_insert(DayCost {
                    day,
                    cost_usd: 0.0,
                    tokens: 0,
                    turns: 0,
                });
                d.cost_usd += cost.unwrap_or(0.0);
                d.tokens += tin + tout + cr + cw;
                d.turns += 1;
            }
        }
        out.rows = rows
            .into_values()
            .map(|(mut r, judged_cost, judged_unpriced)| {
                let share = |n: f64, of: f64| (of > 0.0).then(|| 100.0 * n / of);
                r.first_time_pct = share(r.first_time as f64, r.judged as f64);
                r.cost_per_good = (r.first_time > 0 && !judged_unpriced)
                    .then(|| judged_cost / r.first_time as f64);
                let input = r.tokens_in + r.cache_read + r.cache_write;
                r.cache_pct = share(r.cache_read as f64, input as f64);
                r.enough = r.judged >= MIN_JUDGED;
                r
            })
            .collect();
        out.rows.sort_by(|a, b| {
            b.cost_usd
                .total_cmp(&a.cost_usd)
                .then(b.turns.cmp(&a.turns))
        });
        out.days = days.into_values().collect();
        out.advice = advice(&out.rows);
        Ok(out)
    }
}

/// What the numbers support, and nothing more: a comparison needs [`MIN_JUDGED`] judged turns on both sides.
fn advice(rows: &[AgentCost]) -> Vec<Advice> {
    let mut out = vec![];
    let mut say = |code, args| out.push(Advice { code, args });
    let name = |r: &AgentCost| serde_json::json!({ "agent": r.agent, "model": r.model });
    let ready: Vec<&AgentCost> = rows.iter().filter(|r| r.enough).collect();
    // the most used of the comparable ones against the cheapest per good turn that is at least as good
    if let Some(used) = ready.iter().max_by_key(|r| r.turns) {
        let quality = |r: &AgentCost| r.first_time_pct.unwrap_or(0.0);
        let better = ready
            .iter()
            .filter(|r| !std::ptr::eq(**r, *used) && quality(r) >= quality(used) - SAME_QUALITY)
            .filter_map(|r| Some((r, r.cost_per_good?)))
            .min_by(|a, b| a.1.total_cmp(&b.1));
        if let (Some((r, cheap)), Some(now)) = (better, used.cost_per_good) {
            if cheap < now * 0.9 {
                say(
                    "cheaper",
                    serde_json::json!({ "from": name(used), "to": name(r), "saving": (100.0 * (1.0 - cheap / now)).round(),
                        "fromPct": quality(used).round(), "toPct": quality(r).round() }),
                );
            }
        }
    }
    for r in &ready {
        if r.first_time_pct.is_some_and(|p| p < LOW_FIRST_TIME) {
            say(
                "rework",
                serde_json::json!({ "who": name(r), "pct": r.first_time_pct.unwrap_or(0.0).round(),
                    "rejected": r.rejected, "repairs": r.repairs, "failed": r.failed, "undone": r.undone }),
            );
        }
    }
    for r in rows.iter().filter(|r| r.turns >= MIN_CACHE_TURNS) {
        // nothing read and nothing written: this agent does not report its cache
        if r.cache_read + r.cache_write > 0 && r.cache_pct.is_some_and(|p| p < LOW_CACHE) {
            say(
                "cache",
                serde_json::json!({ "who": name(r), "pct": r.cache_pct.unwrap_or(0.0).round() }),
            );
        }
    }
    for r in rows.iter().filter(|r| r.unpriced > 0) {
        say(
            "unpriced",
            serde_json::json!({ "who": name(r), "turns": r.unpriced }),
        );
    }
    if ready.len() < 2 && !rows.is_empty() {
        let most = rows.iter().map(|r| r.judged).max().unwrap_or(0);
        say(
            "wait",
            serde_json::json!({ "need": MIN_JUDGED, "have": ready.len(), "most": most }),
        );
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const R: &str = "/w";

    fn turn(agent: &str, model: &str, cost: Option<f64>) -> AgentTurn {
        AgentTurn {
            at: 1_000,
            session: "s1".into(),
            agent: agent.into(),
            model: model.into(),
            outcome: "done".into(),
            tokens_in: 100,
            tokens_out: 50,
            cache_read: 300,
            cost_usd: cost,
            accepted: 1,
            ..Default::default()
        }
    }

    fn store(turns: &[AgentTurn]) -> ProjectStore {
        let mut st = ProjectStore::in_memory().unwrap();
        for t in turns {
            st.record_agent_turn(R, t).unwrap();
        }
        st
    }

    fn codes(c: &AgentCosts) -> Vec<&str> {
        c.advice.iter().map(|a| a.code).collect()
    }

    #[test]
    fn each_kind_of_rework_makes_a_turn_not_right_first_time() {
        let base = turn("co-dev", "m", Some(1.0));
        let mut all = vec![base.clone()];
        all.push(AgentTurn {
            rejected: 1,
            ..base.clone()
        });
        all.push(AgentTurn {
            repairs: 1,
            checks: "passed".into(),
            ..base.clone()
        });
        all.push(AgentTurn {
            checks: "failed".into(),
            ..base.clone()
        });
        all.push(AgentTurn {
            outcome: "cancelled".into(),
            ..base.clone()
        });
        // a question with no change: it costs, and says nothing about quality
        all.push(AgentTurn {
            accepted: 0,
            ..base
        });
        let c = store(&all).agent_costs(&[R.into()], 0).unwrap();
        let r = &c.rows[0];
        assert_eq!((r.turns, r.judged, r.first_time), (6, 5, 1));
        assert_eq!(r.first_time_pct, Some(20.0));
        assert_eq!(
            r.cost_per_good,
            Some(5.0),
            "the rework is paid by the good one"
        );
        assert_eq!(r.cache_pct, Some(75.0));
        assert_eq!(codes(&c), ["rework", "wait"]);
    }

    #[test]
    fn going_back_to_a_checkpoint_undoes_that_turn_and_the_later_ones() {
        let at = |cp| AgentTurn {
            checkpoint: Some(cp),
            ..turn("co-dev", "m", None)
        };
        let other = AgentTurn {
            session: "s2".into(),
            ..at(9)
        };
        let mut st = store(&[at(1), at(2), at(3), other]);
        assert_eq!(st.undo_agent_turns(R, "s1", 2).unwrap(), 2);
        let c = st.agent_costs(&[R.into()], 0).unwrap();
        assert_eq!((c.rows[0].undone, c.rows[0].first_time), (2, 2));
    }

    #[test]
    fn a_turn_without_a_price_is_said_and_never_counted_as_free() {
        let c = store(&[turn("codex", "gpt", None), turn("codex", "gpt", Some(2.0))])
            .agent_costs(&[R.into()], 0)
            .unwrap();
        assert_eq!((c.rows[0].unpriced, c.rows[0].cost_usd), (1, 2.0));
        assert_eq!(c.rows[0].cost_per_good, None);
        assert!(codes(&c).contains(&"unpriced"));
    }

    #[test]
    fn a_cheaper_model_is_suggested_only_with_enough_turns_and_the_same_quality() {
        let many = |m: &str, cost, n| vec![turn("co-dev", m, Some(cost)); n];
        let mut few = many("big", 1.0, 8);
        few.extend(many("small", 0.1, 4));
        let c = store(&few).agent_costs(&[R.into()], 0).unwrap();
        assert_eq!(codes(&c), ["wait"]);

        let mut enough = many("big", 1.0, 8);
        enough.extend(many("small", 0.1, 5));
        let c = store(&enough).agent_costs(&[R.into()], 0).unwrap();
        assert_eq!(codes(&c), ["cheaper"]);
        assert_eq!(c.advice[0].args["to"]["model"], "small");
        assert_eq!(c.advice[0].args["saving"], 90.0);

        // cheaper per token, and one turn in three done again: not suggested
        for t in enough.iter_mut().filter(|t| t.model == "small").take(2) {
            t.rejected = 1;
        }
        let c = store(&enough).agent_costs(&[R.into()], 0).unwrap();
        assert_eq!(codes(&c), Vec::<&str>::new());
    }

    #[test]
    fn the_period_filters_the_turns_and_the_first_one_ever_is_still_said() {
        let late = AgentTurn {
            at: 5 * super::super::DAY_MS,
            ..turn("co-dev", "m", Some(1.0))
        };
        let st = store(&[turn("co-dev", "m", Some(1.0)), late]);
        let c = st.agent_costs(&[R.into()], 2_000).unwrap();
        assert_eq!(
            (c.rows[0].turns, c.days.len(), c.first),
            (1, 1, Some(1_000))
        );
        assert!(st
            .agent_costs(&["/other".into()], 0)
            .unwrap()
            .rows
            .is_empty());
    }
}
