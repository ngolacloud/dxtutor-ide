# Co-Dev harness evaluation

Model: `claude-opus-5-5-manual` · 2 of 2 solved (100 %) · tokens in 196 / out 36711 / cache read 2084555 / cache write 57662 · cost $1.44 · 390 s of agent time

Commands in the OS sandbox: 2 of 2 tasks.

| Task | Lang | Kind | Solved | Outcome | Turns | Requests | Out tokens | Cost | Seconds | Refused |
|---|---|---|---|---|---|---|---|---|---|---|
| js-long-tasklist | javascript | long | ✅ | done | 5 | 48 | 19358 | $0.77 | 200 | 0 |
| py-long-orders | python | long | ✅ | done | 6 | 43 | 17353 | $0.67 | 190 | 0 |

## Bearings

| Task | Asked | Repeated calls | Lines written | Redone | Repairs | Left failing | Outside the scope |
|---|---|---|---|---|---|---|---|
| js-long-tasklist | 37 | 0 | 116 | 29 (25 %) | 0 | 0 | — |
| py-long-orders | 25 | 0 | 195 | 7 (3 %) | 0 | 0 | — |

| Language | Solved |
|---|---|
| javascript | 1/1 |
| python | 1/1 |

| Kind | Solved |
|---|---|
| long | 2/2 |
