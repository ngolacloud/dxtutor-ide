# logq — usage

`logq` reads a log on its standard input, one entry per line:

```
2026-03-04T10:15:30Z INFO  api-gateway request done status=200 took=35ms path=/orders
```

(`<timestamp> <LEVEL> <service> <message>`; the message may hold `key=value` fields, a value with spaces in quotes.)

## Time

- `--since WHEN` keeps the entries **at or after** WHEN, `--until WHEN` the entries **at or before** WHEN. Both bounds
  are inclusive.
- WHEN is a day, `YYYY-MM-DD`, or a timestamp, `YYYY-MM-DDTHH:MM:SSZ` (an offset such as `+01:00` instead of `Z` is
  fine). **A day means the whole day**: `--since 2026-03-04` starts at 00:00:00 that day and `--until 2026-03-04`
  ends at 23:59:59 that day, so `--since 2026-03-04 --until 2026-03-04` is everything logged on March 4th.
- `--last 2h` keeps the last two hours before the newest entry of the log.

## The rest

`--level`, `--service`, `--grep`/`--igrep`, `--field`, `--has`, `--limit`, `--reverse`, `--count-by` and `--json`:
see `logq --help`.

Exit codes: 0 something matched, 1 nothing matched, 2 a bad query.
