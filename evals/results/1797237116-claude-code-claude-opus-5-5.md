# Co-Dev harness evaluation

Model: `claude-code-claude-opus-5-5` · 5 of 5 solved (100 %) · tokens in 48 / out 23093 / cache read 834081 / cache write 72259 · cost $1.21 · 210 s of agent time

Commands in the OS sandbox: 0 of 5 tasks.

| Task | Lang | Kind | Solved | Outcome | Turns | Requests | Out tokens | Cost | Seconds | Refused |
|---|---|---|---|---|---|---|---|---|---|---|
| go-config-zero | go | debug | ✅ | done | 1 | 3 | 3235 | $0.19 | 30 | 0 |
| js-contacts-v2 | javascript | ambiguous | ✅ | done | 1 | 7 | 5804 | $0.28 | 50 | 0 |
| py-ledger-cents | python | multi-file | ✅ | done | 1 | 5 | 5976 | $0.28 | 53 | 0 |
| py-price-cache | python | debug | ✅ | done | 1 | 6 | 2880 | $0.19 | 30 | 0 |
| rust-inventory-errors | rust | multi-file | ✅ | done | 1 | 7 | 5198 | $0.27 | 48 | 0 |

| Language | Solved |
|---|---|
| go | 1/1 |
| javascript | 1/1 |
| python | 2/2 |
| rust | 1/1 |

| Kind | Solved |
|---|---|
| ambiguous | 1/1 |
| debug | 2/2 |
| multi-file | 2/2 |
