# logq

Query structured log files from the command line. `docs/usage.md` is the manual.

```sh
cargo test
cargo run -- --level warn+ --since 2026-03-01 < app.log
```

- `src/query/` — the filters and the command line (`filter.rs`)
- `src/engine.rs` — running a query; `src/format.rs` — the output
- `src/parse.rs`, `src/date.rs`, `src/model.rs` — reading the log
