# Co-Dev harness evaluation

Model: `claude-opus-5-5-assist` · 2 of 2 solved (100 %) · tokens in 208 / out 40588 / cache read 2483518 / cache write 76923 · cost $1.72 · 429 s of agent time

Commands in the OS sandbox: 2 of 2 tasks.

| Task | Lang | Kind | Solved | Outcome | Turns | Requests | Out tokens | Cost | Seconds | Refused |
|---|---|---|---|---|---|---|---|---|---|---|
| js-long-tasklist | javascript | long | ✅ | done | 5 | 58 | 21999 | $1.03 | 236 | 0 |
| py-long-orders | python | long | ✅ | done | 6 | 39 | 18589 | $0.69 | 193 | 0 |

## Bearings

| Task | Asked | Repeated calls | Lines written | Redone | Repairs | Left failing | Outside the scope |
|---|---|---|---|---|---|---|---|
| js-long-tasklist | 42 | 3 | 125 | 31 (24 %) | 0 | 0 | — |
| py-long-orders | 19 | 0 | 218 | 25 (11 %) | 0 | 0 | — |

| Language | Solved |
|---|---|
| javascript | 1/1 |
| python | 1/1 |

| Kind | Solved |
|---|---|
| long | 2/2 |
