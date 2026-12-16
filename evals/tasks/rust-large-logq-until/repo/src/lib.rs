//! `logq`: reads a structured log (one entry per line), filters it with command-line style arguments and prints
//! what matched. See `docs/usage.md`.

pub mod date;
pub mod engine;
pub mod format;
pub mod model;
pub mod parse;
pub mod query;

pub use engine::{run, Outcome};
pub use model::{Entry, Level};
pub use query::{parse_args, Query, QueryError};

/// Runs a query, given as command-line arguments, over the text of a log.
pub fn query_text(text: &str, args: &[&str]) -> Result<Outcome, QueryError> {
    let q = parse_args(args)?;
    let parsed = parse::parse_log(text);
    Ok(run(&q, parsed.entries, parsed.skipped))
}
