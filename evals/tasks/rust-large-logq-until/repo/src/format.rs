//! Printing an outcome.

use crate::date::format_timestamp;
use crate::engine::Outcome;
use crate::query::Query;

/// One line per entry, as in the log, then a summary line.
pub fn text(q: &Query, out: &Outcome) -> String {
    let mut s = String::new();
    if q.count_by.is_some() {
        let width = out.counts.keys().map(|k| k.len()).max().unwrap_or(0);
        for (k, n) in &out.counts {
            s.push_str(&format!("{k:<width$}  {n}\n"));
        }
    } else {
        for e in &out.entries {
            s.push_str(&format!(
                "{} {:<5} {} {}\n",
                format_timestamp(e.ts),
                e.level.name(),
                e.service,
                e.message
            ));
        }
    }
    s.push_str(&summary(q, out));
    s.push('\n');
    s
}

pub fn summary(q: &Query, out: &Outcome) -> String {
    let mut line = format!(
        "-- {} of {} entries ({})",
        out.matched,
        out.total,
        q.describe()
    );
    if out.matched > out.entries.len() && q.count_by.is_none() {
        line.push_str(&format!(", showing {}", out.entries.len()));
    }
    if out.skipped > 0 {
        line.push_str(&format!(", {} lines skipped", out.skipped));
    }
    line
}

/// One JSON object per entry (for `jq`).
pub fn json_lines(out: &Outcome) -> String {
    let mut s = String::new();
    for e in &out.entries {
        s.push_str(&format!(
            "{{\"ts\":\"{}\",\"level\":\"{}\",\"service\":{},\"message\":{}",
            format_timestamp(e.ts),
            e.level.name(),
            quote(&e.service),
            quote(&e.message)
        ));
        for (k, v) in &e.fields {
            s.push_str(&format!(",{}:{}", quote(k), quote(v)));
        }
        s.push_str("}\n");
    }
    s
}

fn quote(t: &str) -> String {
    let mut s = String::with_capacity(t.len() + 2);
    s.push('"');
    for c in t.chars() {
        match c {
            '"' => s.push_str("\\\""),
            '\\' => s.push_str("\\\\"),
            '\n' => s.push_str("\\n"),
            c if (c as u32) < 0x20 => s.push_str(&format!("\\u{:04x}", c as u32)),
            c => s.push(c),
        }
    }
    s.push('"');
    s
}
