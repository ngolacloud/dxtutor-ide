//! The filters of a query and how they are read from the command line.
//!
//! Every filter must hold for an entry to match (they are ANDed). See `HELP` and `docs/usage.md`.

use std::fmt;

use crate::date::{parse_day, parse_timestamp, Day};
use crate::model::{Entry, Level};

pub const HELP: &str = "\
usage: logq [options] < file.log

filters (all must hold):
  --since WHEN          entries at or after WHEN
  --until WHEN          entries at or before WHEN
                        WHEN is a day (YYYY-MM-DD: the whole day counts) or a timestamp (YYYY-MM-DDTHH:MM:SSZ)
  --last DURATION       entries in the last DURATION before the newest entry (90s, 15m, 2h, 1d, 1h30m)
  --level SPEC          ERROR, WARN+ (that level and above), ERROR,FATAL (a list) or !DEBUG (all but)
  --service GLOB        the service, with * and ? (api-*, worker-?)
  --grep TEXT           the message contains TEXT
  --igrep TEXT          the same, ignoring case
  --field KEY OP VALUE  a key=value field: = != ~ (contains) and, with numbers, > < >= <=
  --has KEY             the message has the field KEY

output:
  --limit N             at most N entries (after the order)
  --reverse             newest first
  --count-by level|service
                        count the matched entries instead of printing them
";

/// When a `--since`/`--until` is: a whole day or an exact second.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Bound {
    Day(Day),
    Instant(i64),
}

impl Bound {
    pub fn parse(text: &str) -> Option<Bound> {
        if text.len() == 10 {
            return parse_day(text).map(Bound::Day);
        }
        parse_timestamp(text).map(Bound::Instant)
    }
}

impl fmt::Display for Bound {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Bound::Day(d) => write!(f, "{d}"),
            Bound::Instant(t) => f.write_str(&crate::date::format_timestamp(*t)),
        }
    }
}

/// Which levels a `--level` lets through.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LevelSpec {
    Exactly(Vec<Level>),
    AtLeast(Level),
    Not(Level),
}

impl LevelSpec {
    pub fn parse(text: &str) -> Result<LevelSpec, QueryError> {
        let t = text.trim();
        if let Some(rest) = t.strip_prefix('!') {
            return Ok(LevelSpec::Not(level_or_err(rest)?));
        }
        if let Some(rest) = t.strip_suffix('+') {
            return Ok(LevelSpec::AtLeast(level_or_err(rest)?));
        }
        let mut levels = Vec::new();
        for part in t.split(',') {
            let l = level_or_err(part)?;
            if !levels.contains(&l) {
                levels.push(l);
            }
        }
        Ok(LevelSpec::Exactly(levels))
    }

    pub fn allows(&self, level: Level) -> bool {
        match self {
            LevelSpec::Exactly(ls) => ls.contains(&level),
            LevelSpec::AtLeast(min) => level >= *min,
            LevelSpec::Not(l) => level != *l,
        }
    }
}

fn level_or_err(name: &str) -> Result<Level, QueryError> {
    level_from_name(name).ok_or_else(|| QueryError::BadLevel(name.trim().to_string()))
}

/// A level by its name, as the log or a person writes it: `ERROR`, `error`, `err`, `WARNING`, `crit`…
pub fn level_from_name(name: &str) -> Option<Level> {
    let n = name.trim().to_ascii_lowercase();
    Some(match n.as_str() {
        "trace" | "trc" | "verbose" => Level::Trace,
        "debug" | "dbg" => Level::Debug,
        "info" | "inf" | "notice" => Level::Info,
        "warn" | "warning" | "wrn" => Level::Warn,
        "error" | "err" | "eror" => Level::Error,
        "fatal" | "crit" | "critical" | "panic" | "emerg" => Level::Fatal,
        _ => return None,
    })
}

/// A shell-style pattern: `*` is any text, `?` one character, everything else itself.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Glob(pub String);

impl Glob {
    pub fn matches(&self, text: &str) -> bool {
        glob_match(self.0.as_bytes(), text.as_bytes())
    }
}

fn glob_match(p: &[u8], t: &[u8]) -> bool {
    // iterative, with one backtrack point for the last `*`
    let (mut pi, mut ti) = (0, 0);
    let (mut star, mut mark) = (None, 0);
    while ti < t.len() {
        if pi < p.len() && (p[pi] == b'?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == b'*' {
            star = Some(pi);
            mark = ti;
            pi += 1;
        } else if let Some(s) = star {
            pi = s + 1;
            mark += 1;
            ti = mark;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == b'*' {
        pi += 1;
    }
    pi == p.len()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FieldOp {
    Eq,
    Ne,
    Contains,
    Gt,
    Lt,
    Ge,
    Le,
}

impl FieldOp {
    pub fn parse(text: &str) -> Option<FieldOp> {
        Some(match text {
            "=" | "==" => FieldOp::Eq,
            "!=" => FieldOp::Ne,
            "~" => FieldOp::Contains,
            ">" => FieldOp::Gt,
            "<" => FieldOp::Lt,
            ">=" => FieldOp::Ge,
            "<=" => FieldOp::Le,
            _ => return None,
        })
    }

    fn numeric(self) -> bool {
        matches!(self, FieldOp::Gt | FieldOp::Lt | FieldOp::Ge | FieldOp::Le)
    }

    /// Does a field's value pass? A missing field never passes, not even `!=`.
    pub fn test(self, value: Option<&str>, wanted: &str) -> bool {
        let Some(v) = value else { return false };
        match self {
            FieldOp::Eq => v == wanted,
            FieldOp::Ne => v != wanted,
            FieldOp::Contains => v.contains(wanted),
            _ => {
                let (Some(a), Some(b)) = (number(v), number(wanted)) else {
                    return false;
                };
                match self {
                    FieldOp::Gt => a > b,
                    FieldOp::Lt => a < b,
                    FieldOp::Ge => a >= b,
                    FieldOp::Le => a <= b,
                    _ => unreachable!(),
                }
            }
        }
    }
}

/// A number in a field: `12`, `-3.5`, `250ms` (the unit is dropped), `1_000`.
fn number(text: &str) -> Option<f64> {
    let t: String = text.chars().filter(|c| *c != '_').collect();
    let end = t
        .char_indices()
        .find(|(i, c)| !(c.is_ascii_digit() || *c == '.' || (*i == 0 && (*c == '-' || *c == '+'))))
        .map(|(i, _)| i)
        .unwrap_or(t.len());
    if end == 0 {
        return None;
    }
    t[..end].parse().ok()
}

/// One filter of a query.
#[derive(Debug, Clone, PartialEq)]
pub enum Filter {
    Since(Bound),
    Until(Bound),
    /// Seconds before the newest entry of the log.
    Last(i64),
    Level(LevelSpec),
    Service(Glob),
    Grep {
        text: String,
        ignore_case: bool,
    },
    Field {
        key: String,
        op: FieldOp,
        value: String,
    },
    Has(String),
}

impl Filter {
    /// Does `e` pass? `newest` is the timestamp of the newest entry of the log (for `--last`).
    pub fn matches(&self, e: &Entry, newest: i64) -> bool {
        match self {
            Filter::Since(Bound::Day(d)) => e.ts >= d.start(),
            Filter::Since(Bound::Instant(t)) => e.ts >= *t,
            Filter::Until(b) => before_end(e.ts, *b),
            Filter::Last(secs) => e.ts > newest - secs,
            Filter::Level(spec) => spec.allows(e.level),
            Filter::Service(g) => g.matches(&e.service),
            Filter::Grep {
                text,
                ignore_case: false,
            } => e.message.contains(text.as_str()),
            Filter::Grep {
                text,
                ignore_case: true,
            } => e.message.to_lowercase().contains(&text.to_lowercase()),
            Filter::Field { key, op, value } => op.test(e.field(key), value),
            Filter::Has(key) => e.field(key).is_some(),
        }
    }

    /// A short description, for the summary line of the output.
    pub fn describe(&self) -> String {
        match self {
            Filter::Since(b) => format!("since {b}"),
            Filter::Until(b) => format!("until {b}"),
            Filter::Last(s) => format!("last {}", format_duration(*s)),
            Filter::Level(LevelSpec::Exactly(ls)) => {
                format!(
                    "level {}",
                    ls.iter().map(|l| l.name()).collect::<Vec<_>>().join(",")
                )
            }
            Filter::Level(LevelSpec::AtLeast(l)) => format!("level {}+", l.name()),
            Filter::Level(LevelSpec::Not(l)) => format!("level !{}", l.name()),
            Filter::Service(g) => format!("service {}", g.0),
            Filter::Grep { text, ignore_case } => {
                format!("{} {text:?}", if *ignore_case { "igrep" } else { "grep" })
            }
            Filter::Field { key, op, value } => format!("{key} {} {value}", op_text(*op)),
            Filter::Has(key) => format!("has {key}"),
        }
    }
}

/// Is a timestamp at or before the end of a `--until` bound?
fn before_end(ts: i64, until: Bound) -> bool {
    match until {
        Bound::Instant(t) => ts <= t,
        Bound::Day(d) => ts < d.next().start(),
    }
}

fn op_text(op: FieldOp) -> &'static str {
    match op {
        FieldOp::Eq => "=",
        FieldOp::Ne => "!=",
        FieldOp::Contains => "~",
        FieldOp::Gt => ">",
        FieldOp::Lt => "<",
        FieldOp::Ge => ">=",
        FieldOp::Le => "<=",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Order {
    #[default]
    Oldest,
    Newest,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CountBy {
    Level,
    Service,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Query {
    pub filters: Vec<Filter>,
    pub order: Order,
    pub limit: Option<usize>,
    pub count_by: Option<CountBy>,
}

impl Query {
    pub fn matches(&self, e: &Entry, newest: i64) -> bool {
        self.filters.iter().all(|f| f.matches(e, newest))
    }

    pub fn describe(&self) -> String {
        if self.filters.is_empty() {
            return "everything".to_string();
        }
        self.filters
            .iter()
            .map(Filter::describe)
            .collect::<Vec<_>>()
            .join(", ")
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum QueryError {
    UnknownOption(String),
    MissingValue(&'static str),
    BadWhen { option: &'static str, text: String },
    BadDuration(String),
    BadLevel(String),
    BadFieldOp(String),
    NotANumber { key: String, value: String },
    BadLimit(String),
    BadCountBy(String),
    Empty(&'static str),
    Contradiction(String),
}

impl fmt::Display for QueryError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            QueryError::UnknownOption(o) => {
                write!(f, "unknown option {o} (logq --help lists them)")
            }
            QueryError::MissingValue(o) => write!(f, "{o} needs a value"),
            QueryError::BadWhen { option, text } => {
                write!(f, "{option}: {text:?} is neither a day (YYYY-MM-DD) nor a timestamp (YYYY-MM-DDTHH:MM:SSZ)")
            }
            QueryError::BadDuration(t) => write!(
                f,
                "--last: {t:?} is not a duration (90s, 15m, 2h, 1d, 1h30m)"
            ),
            QueryError::BadLevel(t) => write!(f, "--level: unknown level {t:?}"),
            QueryError::BadFieldOp(t) => {
                write!(f, "--field: unknown operator {t:?} (= != ~ > < >= <=)")
            }
            QueryError::NotANumber { key, value } => {
                write!(
                    f,
                    "--field {key}: {value:?} is not a number, and > < >= <= compare numbers"
                )
            }
            QueryError::BadLimit(t) => write!(f, "--limit: {t:?} is not a positive number"),
            QueryError::BadCountBy(t) => {
                write!(f, "--count-by: {t:?} is neither level nor service")
            }
            QueryError::Empty(o) => write!(f, "{o}: the value is empty"),
            QueryError::Contradiction(why) => write!(f, "nothing can match: {why}"),
        }
    }
}

impl std::error::Error for QueryError {}

/// `90s`, `15m`, `2h`, `1d`, `1h30m`, `2d12h` — in seconds.
pub fn parse_duration(text: &str) -> Option<i64> {
    let t = text.trim();
    if t.is_empty() {
        return None;
    }
    let mut total: i64 = 0;
    let mut digits = String::new();
    let mut last_unit = i64::MAX;
    for c in t.chars() {
        if c.is_ascii_digit() {
            digits.push(c);
            continue;
        }
        let unit = match c {
            's' => 1,
            'm' => 60,
            'h' => 3600,
            'd' => 86_400,
            'w' => 7 * 86_400,
            _ => return None,
        };
        // units must go from the largest down, each once: "1h30m", never "30m1h"
        if digits.is_empty() || unit >= last_unit {
            return None;
        }
        last_unit = unit;
        let n: i64 = digits.parse().ok()?;
        total = total.checked_add(n.checked_mul(unit)?)?;
        digits.clear();
    }
    if !digits.is_empty() || total == 0 {
        return None;
    }
    Some(total)
}

fn format_duration(secs: i64) -> String {
    let mut out = String::new();
    let mut rest = secs;
    for (unit, name) in [(86_400, 'd'), (3600, 'h'), (60, 'm'), (1, 's')] {
        if rest >= unit {
            out.push_str(&format!("{}{name}", rest / unit));
            rest %= unit;
        }
    }
    out
}

/// Reads a query from command-line arguments (without the program's name).
pub fn parse_args<'a>(args: &[&'a str]) -> Result<Query, QueryError> {
    let mut q = Query::default();
    let mut i = 0;
    while i < args.len() {
        let opt = args[i];
        // --opt=value is the same as --opt value
        let (name, inline) = match opt.split_once('=') {
            Some((n, v)) if n.starts_with("--") => (n, Some(v)),
            _ => (opt, None),
        };
        let mut take = |option: &'static str| -> Result<&'a str, QueryError> {
            if let Some(v) = inline {
                return Ok(v);
            }
            i += 1;
            args.get(i).copied().ok_or(QueryError::MissingValue(option))
        };
        match name {
            "--since" => {
                let v = take("--since")?;
                let b = Bound::parse(v).ok_or(QueryError::BadWhen {
                    option: "--since",
                    text: v.to_string(),
                })?;
                q.filters.push(Filter::Since(b));
            }
            "--until" => {
                let v = take("--until")?;
                let b = Bound::parse(v).ok_or(QueryError::BadWhen {
                    option: "--until",
                    text: v.to_string(),
                })?;
                q.filters.push(Filter::Until(b));
            }
            "--last" => {
                let v = take("--last")?;
                q.filters.push(Filter::Last(
                    parse_duration(v).ok_or_else(|| QueryError::BadDuration(v.to_string()))?,
                ));
            }
            "--level" => q
                .filters
                .push(Filter::Level(LevelSpec::parse(take("--level")?)?)),
            "--service" => {
                let v = take("--service")?;
                if v.is_empty() {
                    return Err(QueryError::Empty("--service"));
                }
                q.filters.push(Filter::Service(Glob(v.to_string())));
            }
            "--grep" | "--igrep" => {
                let option = if name == "--grep" {
                    "--grep"
                } else {
                    "--igrep"
                };
                let v = take(option)?;
                if v.is_empty() {
                    return Err(QueryError::Empty(option));
                }
                q.filters.push(Filter::Grep {
                    text: v.to_string(),
                    ignore_case: name == "--igrep",
                });
            }
            "--field" => {
                let (key, op, value) = field_parts(&mut take, inline)?;
                q.filters.push(Filter::Field { key, op, value });
            }
            "--has" => {
                let v = take("--has")?;
                if v.is_empty() {
                    return Err(QueryError::Empty("--has"));
                }
                q.filters.push(Filter::Has(v.to_string()));
            }
            "--limit" => {
                let v = take("--limit")?;
                let n: usize = v.parse().map_err(|_| QueryError::BadLimit(v.to_string()))?;
                if n == 0 {
                    return Err(QueryError::BadLimit(v.to_string()));
                }
                q.limit = Some(n);
            }
            "--reverse" => q.order = Order::Newest,
            "--count-by" => {
                let v = take("--count-by")?;
                q.count_by = Some(match v {
                    "level" => CountBy::Level,
                    "service" => CountBy::Service,
                    _ => return Err(QueryError::BadCountBy(v.to_string())),
                });
            }
            _ => return Err(QueryError::UnknownOption(opt.to_string())),
        }
        i += 1;
    }
    check(&q)?;
    Ok(q)
}

/// `--field KEY OP VALUE` (three arguments) or `--field KEY=VALUE` / `--field=KEY=VALUE` (one).
fn field_parts<'a>(
    take: &mut impl FnMut(&'static str) -> Result<&'a str, QueryError>,
    inline: Option<&'a str>,
) -> Result<(String, FieldOp, String), QueryError> {
    let first = take("--field")?;
    let one = inline.or_else(|| {
        // KEY=VALUE, KEY!=VALUE, KEY~VALUE… in one argument
        if first.contains(['=', '~', '<', '>']) {
            Some(first)
        } else {
            None
        }
    });
    let (key, op, value) = if let Some(text) = one {
        split_field(text).ok_or_else(|| QueryError::BadFieldOp(text.to_string()))?
    } else {
        let op_text = take("--field")?;
        let op =
            FieldOp::parse(op_text).ok_or_else(|| QueryError::BadFieldOp(op_text.to_string()))?;
        let value = take("--field")?;
        (first.to_string(), op, value.to_string())
    };
    if key.is_empty() {
        return Err(QueryError::Empty("--field"));
    }
    if op.numeric() && number(&value).is_none() {
        return Err(QueryError::NotANumber { key, value });
    }
    Ok((key, op, value))
}

fn split_field(text: &str) -> Option<(String, FieldOp, String)> {
    for op in [">=", "<=", "!=", "==", "=", "~", ">", "<"] {
        if let Some((k, v)) = text.split_once(op) {
            return Some((
                k.trim().to_string(),
                FieldOp::parse(op)?,
                v.trim().to_string(),
            ));
        }
    }
    None
}

/// Refuses a query that can never match, so a typo does not look like an empty log.
fn check(q: &Query) -> Result<(), QueryError> {
    let since = q.filters.iter().filter_map(|f| match f {
        Filter::Since(b) => Some(*b),
        _ => None,
    });
    let until: Vec<Bound> = q
        .filters
        .iter()
        .filter_map(|f| match f {
            Filter::Until(b) => Some(*b),
            _ => None,
        })
        .collect();
    for s in since {
        let start = match s {
            Bound::Day(d) => d.start(),
            Bound::Instant(t) => t,
        };
        for u in &until {
            if !before_end(start, *u) {
                return Err(QueryError::Contradiction(format!(
                    "--since {s} is after --until {u}"
                )));
            }
        }
    }
    for f in &q.filters {
        if let Filter::Level(LevelSpec::Exactly(ls)) = f {
            if ls.is_empty() {
                return Err(QueryError::Empty("--level"));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(ts: &str, level: Level, service: &str, message: &str) -> Entry {
        Entry {
            ts: parse_timestamp(ts).unwrap(),
            level,
            service: service.to_string(),
            message: message.to_string(),
            fields: crate::parse::fields_of(message),
            line: 1,
        }
    }

    #[test]
    fn globs() {
        let g = |p: &str, t: &str| Glob(p.to_string()).matches(t);
        assert!(g("api-*", "api-gateway"));
        assert!(g("api-*", "api-"));
        assert!(!g("api-*", "worker"));
        assert!(g("worker-?", "worker-7"));
        assert!(!g("worker-?", "worker-17"));
        assert!(g("*", ""));
        assert!(g("*-db-*", "orders-db-primary"));
    }

    #[test]
    fn levels() {
        assert_eq!(
            LevelSpec::parse("warn+").unwrap(),
            LevelSpec::AtLeast(Level::Warn)
        );
        assert_eq!(
            LevelSpec::parse("!debug").unwrap(),
            LevelSpec::Not(Level::Debug)
        );
        assert_eq!(
            LevelSpec::parse("error,fatal,error").unwrap(),
            LevelSpec::Exactly(vec![Level::Error, Level::Fatal])
        );
        assert_eq!(
            LevelSpec::parse("loud"),
            Err(QueryError::BadLevel("loud".into()))
        );
        assert!(LevelSpec::AtLeast(Level::Warn).allows(Level::Fatal));
        assert!(!LevelSpec::AtLeast(Level::Warn).allows(Level::Info));
    }

    #[test]
    fn durations() {
        assert_eq!(parse_duration("90s"), Some(90));
        assert_eq!(parse_duration("1h30m"), Some(5400));
        assert_eq!(parse_duration("2d12h"), Some(216_000));
        assert_eq!(parse_duration("30m1h"), None);
        assert_eq!(parse_duration("15"), None);
        assert_eq!(parse_duration("0m"), None);
        assert_eq!(format_duration(5400), "1h30m");
    }

    #[test]
    fn fields() {
        let e = entry(
            "2026-03-04T10:00:00Z",
            Level::Info,
            "api",
            "done status=200 took=35ms user=\"Ana S\"",
        );
        let f = |args: &[&str]| parse_args(args).unwrap().matches(&e, e.ts);
        assert!(f(&["--field", "status=200"]));
        assert!(f(&["--field", "took", "<", "50"]));
        assert!(f(&["--field=took>=35"]));
        assert!(f(&["--field", "user~Ana"]));
        assert!(!f(&["--field", "missing!=x"]));
        assert!(f(&["--has", "took"]));
        assert_eq!(
            parse_args(&["--field", "took", ">", "fast"]),
            Err(QueryError::NotANumber {
                key: "took".into(),
                value: "fast".into()
            })
        );
    }

    #[test]
    fn options() {
        assert_eq!(
            parse_args(&["--nope"]),
            Err(QueryError::UnknownOption("--nope".into()))
        );
        assert_eq!(
            parse_args(&["--since"]),
            Err(QueryError::MissingValue("--since"))
        );
        assert!(matches!(
            parse_args(&["--since", "yesterday"]),
            Err(QueryError::BadWhen { .. })
        ));
        let q = parse_args(&[
            "--level=error+",
            "--service",
            "api-*",
            "--limit",
            "5",
            "--reverse",
        ])
        .unwrap();
        assert_eq!(q.limit, Some(5));
        assert_eq!(q.order, Order::Newest);
        assert_eq!(q.describe(), "level ERROR+, service api-*");
    }

    #[test]
    fn since_a_day_counts_the_whole_day() {
        let q = parse_args(&["--since", "2026-03-04"]).unwrap();
        let e = entry("2026-03-04T00:00:00Z", Level::Info, "api", "x");
        assert!(q.matches(&e, e.ts));
        let e = entry("2026-03-03T23:59:59Z", Level::Info, "api", "x");
        assert!(!q.matches(&e, e.ts));
    }

    #[test]
    fn contradictions() {
        assert!(matches!(
            parse_args(&["--since", "2026-03-05", "--until", "2026-03-04T12:00:00Z"]),
            Err(QueryError::Contradiction(_))
        ));
    }
}
