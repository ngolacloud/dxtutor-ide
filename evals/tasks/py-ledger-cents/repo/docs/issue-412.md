# Issue 412 — monthly totals are a cent off

Reported by Finance. The March report says `1,000.29` for the café account; the bank says `1,000.30`.

The ledger keeps amounts as `float` (`Entry.amount`) and sums them; the error appears after a few hundred entries.

## What we agreed

- Every amount is an `int` number of cents: `Entry.amount_cents` replaces `Entry.amount` (no `amount` attribute left).
- `parse_line` reads the amount from its text, never through `float`: `"12.5"` is 1250, `"-0.07"` is -7, `"3"` is 300.
  More than two decimals, an empty amount or anything that is not a number is a `ValueError` naming the line.
- `Ledger.total()` and every value of `Ledger.by_month()` are `int` cents.
- `format_money(cents)` keeps today's look: `-1,234.05`, `0.00`, `12.50`.
- The command line prints exactly what it printed before.
