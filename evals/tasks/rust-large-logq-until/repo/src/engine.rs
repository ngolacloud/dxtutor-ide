//! Running a query over the entries of a log.

use std::collections::BTreeMap;

use crate::model::Entry;
use crate::query::{CountBy, Order, Query};

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Outcome {
    /// The entries that matched, in the query's order, at most `limit`.
    pub entries: Vec<Entry>,
    /// How many matched before the limit.
    pub matched: usize,
    /// How many entries the log had.
    pub total: usize,
    /// Lines of the log that were not entries.
    pub skipped: usize,
    /// With `--count-by`: the key and how many matched, by key.
    pub counts: BTreeMap<String, usize>,
}

pub fn run(q: &Query, mut entries: Vec<Entry>, skipped: usize) -> Outcome {
    let total = entries.len();
    // logs are mostly in order, but several writers interleave: order by time, then by line
    entries.sort_by(|a, b| a.ts.cmp(&b.ts).then(a.line.cmp(&b.line)));
    let newest = entries.last().map(|e| e.ts).unwrap_or(0);
    let mut matched: Vec<Entry> = entries
        .into_iter()
        .filter(|e| q.matches(e, newest))
        .collect();
    if q.order == Order::Newest {
        matched.reverse();
    }
    let count = matched.len();
    let mut counts = BTreeMap::new();
    if let Some(by) = q.count_by {
        for e in &matched {
            let key = match by {
                CountBy::Level => e.level.name().to_string(),
                CountBy::Service => e.service.clone(),
            };
            *counts.entry(key).or_insert(0) += 1;
        }
    }
    if let Some(n) = q.limit {
        matched.truncate(n);
    }
    Outcome {
        entries: matched,
        matched: count,
        total,
        skipped,
        counts,
    }
}
