//! A query: the filters, the order, the limit and the counts, read from command-line arguments.

mod filter;

pub use filter::{
    level_from_name, parse_args, parse_duration, Bound, CountBy, FieldOp, Filter, Glob, LevelSpec,
    Order, Query, QueryError, HELP,
};
