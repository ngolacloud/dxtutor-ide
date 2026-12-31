# Co-Dev harness evaluation (H0)

Measures how many real tasks the Co-Dev agent solves **with the IDE's own harness** (the same tools, permissions,
system prompt and project instructions as the desktop app), headless, with tokens, cost and time per task. Every
phase of `docs/v2/AUDIT-harness.md` (H1–H6) is measured against the last baseline in `results/`.

## Running

```sh
# no model: prove each task is sound (the unsolved project fails its check, the reference solution passes)
cargo run -p dxtutor-ide --example codev-eval -- verify

# with a model (spends tokens): writes results/<time>-<model>.json and .md
cargo run -p dxtutor-ide --example codev-eval -- run [--only id,id] [--provider claude|codex|gemini|ollama] \
    [--model M] [--effort high] [--out evals/results] [--followups 1] \
    [--mode auto|assist|manual] [--budget USD]
```

`--budget` holds for the whole run: the conversation that reaches it stops (`cost_limit`) and the tasks after it do not
run. It is checked after each request, so the last request may go a little past it.

The keys come from the keychain, the app's `keys.json` (`DXTUTOR_CONFIG_DIR`, by default the
app's own folder: `~/.config/ao.ngolacloud.dxtutor-ide`, on macOS under `~/Library/Application Support/`) or the provider's environment variable. The toolchains the tasks use must be
on the login shell's PATH: `cargo`, `python3`, `node` (≥ 22), `go`, `make`, `bash`, `tar`.

## How a task runs

1. `repo/` is copied into a fresh git repository (one commit); with `pushed`, that commit is also pushed to a local
   bare remote (`origin`), so what it holds counts as reviewed (a runbook's checks run without asking).
2. A Co-Dev session starts there in **Auto** mode (or `--mode`) with `test` as its `run_tests`, and gets `prompt` as the person's
   request. Nobody is at the keyboard: the plan is approved, anything the policy still asks about is refused with a
   reason, and a question (`ask_human`) is answered once with «decide yourself».
   Edits go through the app's own review: in Auto they are written, validated and repaired; the blocks that wait for a
   person (all of them in Manual and Assisted) are accepted by a simulated one, except those that break the
   architect's rules. In Manual and Assisted that person also approves commands that are not dangerous, only while the
   OS sandbox is on. The results before 2026-12-27 ran without the review: compare new runs with new runs.
3. With `steps`, the next message goes to the same conversation; `"resume": true` closes and resumes it first.
4. When the agent finishes, `hidden/` is copied in (over anything with the same name) and `check` runs; exit 0 =
   solved.

### The hard tasks and Claude Code (H8)

Five tasks the saturated suite lacked (category `multi-file`, `debug` or `ambiguous`): `py-ledger-cents` (money as
integer cents through a whole package, from an issue in `docs/`), `rust-inventory-errors` (a typed error enum across
the modules of a crate), `go-config-zero` (only the symptom: a zero in the environment is ignored), `py-price-cache`
(only the support ticket: prices in the wrong currency for a few minutes) and `js-contacts-v2` (a new export format
described only in `docs/` and a sample file). Each passes `verify`.

The same tasks run with Claude Code, on equal terms (the same prepared project, the hidden tests decide):

```sh
# the Co-Dev and Claude Code on the hard tasks (spends credit — only with the owner's OK)
cargo run -p dxtutor-ide --example codev-eval -- run --category multi-file,debug,ambiguous --model claude-opus-5-5
cargo run -p dxtutor-ide --example codev-eval -- claude-code --category multi-file,debug,ambiguous \
    --model claude-opus-5-5 --effort high --budget 2
```

`claude-code` runs `claude -p <prompt> --output-format json` in each project with edits and the listed tools allowed
(`acceptEdits`, `eval::claude_code::ALLOWED_TOOLS`), only the project's settings (`--setting-sources project`, no MCP
servers) and no saved session, and writes `results/<time>-claude-code-<model>.{json,md}` with the same columns (cost
and tokens from its JSON result). The person's `~/.claude/CLAUDE.md` and memory may still load: for a clean
comparison run it with a `HOME` that holds only the credentials. It is proved end to end with a fake `claude`
(`cargo test -p dxtutor-ide --lib eval::claude_code`), never with a model.

### Long conversations and bearings (category `long`)

`py-long-orders` (six messages: rules given once, a question that changes nothing, a decision taken back) and
`js-long-tasklist` (five messages: the priorities change from words to numbers halfway) are conversations, both resumed
in the middle. The hidden tests check the last word of each message **and** the rules of the first one. They measure
what a single request cannot: whether the agent keeps its bearings. The
first results are below.

Every report has a **Bearings** table:

| Column | What it counts |
|---|---|
| Asked | times the person had to answer (plans, commands, blocks) |
| Repeated calls | the same call again with nothing changed in between |
| Lines written / Redone | lines written, and lines the agent took out that it had written itself (rework; a change the person asked for also counts, so compare runs of the same task) |
| Repairs / Left failing | the final check asked for a fix / ended with something failing |
| Outside the scope | files changed that the task's `scope` does not cover |

A sub-agent's calls and a file changed by a command are not in the first counts; the scope sees every file. The agents
of the person's account (ACP) are not measured yet: they run their own shell outside dxtutor's sandbox. The runner is
proved with a fake model (`cargo test -p dxtutor-ide --test headless_agent evaluation`), never with a paid one.

```sh
# the long conversations in the three modes (spends credit — only with the owner's OK)
for m in auto assist manual; do
  cargo run -p dxtutor-ide --example codev-eval -- run --category long --mode $m --budget 2
done
```

**First results (2026-12-27, `claude-opus-5-5`, effort high, one run each, $4.10 in all):** 6 of 6 conversations solved,
nothing changed outside the scope, nothing left failing, no repair needed, and the message that asked to change nothing
changed nothing. `results/1798389333-*` (Auto), `1798389336-*` (Assisted), `1798389339-*` (Manual).

| Mode | Solved | Cost | Requests | Agent time | Asked (js / py) |
|---|---|---|---|---|---|
| Auto | 2/2 | $0.94 | 46 | 250 s | 0 / 0 |
| Assisted | 2/2 | $1.72 | 97 | 429 s | 42 / 19 |
| Manual | 2/2 | $1.44 | 91 | 390 s | 37 / 25 |

One run per cell and two small projects: enough to see that the course holds, not to rank the modes. Most of «Redone» is
the change of direction the person asked for. Two things in the harness cost work or patience; both were fixed right after
these runs, which were not repeated:

- Two edits of one file in the same answer: the second was refused three times (Assisted, js) as «someone edited the
  same lines», when it was the agent's own first edit. Each one cost a new read and a new edit.
- `node --test` was not in the list of safe checks (`python3 -m unittest` is), so Assisted asked at each of the 15 test
  runs. The simulated person never picks «always allow», which would save a real one from it.

### From a prompt to a project (category `project`, ADR-0024)

Three requests that start with **no project at all**, to measure what the tasks above cannot: how far one prompt gets.

| Project | What it shows |
|---|---|
| `project-cli-worklog` | a small program: the way there must stay short |
| `project-api-rooms` | an HTTP API with accounts, roles and stored data, every rule written in the request |
| `project-api-rooms-vague` | the same product with the rules left out: they are known only to the person, who tells them when asked |

- **Start:** an empty folder with `git init` and no commit, and the message the app sends today for a request with no
  folder open (a test keeps it equal to the UI's). The guided gate is on, as in the app.
- **The person** is a script in `task.json` (`answers`, by subject), never a model. A question no answer covers gets
  «decide yourself» and is counted. They approve the plan and the binding to a requirement, not one that calls the work
  trivial; anything else the policy asks is refused, as in the other tasks. After 6 answers the run stops
  (`question_limit`).
- **The verdict** comes from outside: the hidden tests use only the command line or the HTTP the request fixes, so any
  language will do, and give one verdict per criterion. Solved = all of them; the report always shows the part that passes.
- **The report** adds: the phases with something to show (specification, backlog, project, bootstrap, code, tests), read
  from the files and the Project; the requirements with code and with a test; the questions, and how many were off the
  script; and what the agent **assumed wrong**: a subject it never asked about whose criterion failed.

They cost much more than a task, so `run` and `claude-code` leave them out unless `--category project` or `--only`
names them. `verify` always includes them: no criterion may pass on the empty folder. Two recorded runs prove the whole
way without a model (`cargo test -p dxtutor-ide --test headless_agent project`).

```sh
# the starting point of ADR-0024 (spends credit — only with the owner's OK; at most $10 in all)
cargo run -p dxtutor-ide --example codev-eval -- run --category project --budget 10
```

What it does not see: the run is one conversation, so `/spec`, `/backlog` and `/project` are not started by the runner
(N4 and N6 of the ADR); a model that ends with a question after it has written code gets no answer; and the hidden tests
run what the agent built **outside** the sandbox, on this machine, as they do for every task.

## A task

```
tasks/<id>/
  task.json   {id, title, language, category, prompt, check, test?, timeout?, pushed?,
               steps?: [{prompt, resume?}], scope?: [paths],
               project?: {criteria: [{id, title, about?}], answers?: [{about, words, say}]}}
  repo/       the project as the agent finds it (a `project` has none)
  hidden/     the acceptance tests (the agent never sees them)
  solution/   a reference solution (files over repo/), used only by `verify`
```

Tasks use only each language's standard library, so they run offline. A new task must pass `verify` before it is
committed. `cargo test -p dxtutor-ide eval` checks the suite's shape (≥ 30 tasks, ≥ 4 languages, a solution each).

`sre-incident-postmortem` (H4) is the on-call task: investigate with the runbook's checks (`ide` `runbook.check`) and
the logs, and draft the postmortem. The incident actions (`incident.open`, …) ask the person, so in an evaluation they
are refused: the task measures the investigation and the postmortem, not the records.

## Baseline

`results/1795742224-claude-opus-5-5.md` (2026-11-27, `claude-opus-5-5`, effort high): **32 of 32 solved**, $3.03,
~17 min of agent time, 4–9 requests per task, ~107k output tokens and ~1.13M cache-read tokens in all.

The suite is saturated for this model: it now tells phases apart by cost, tokens and time, not by the solve rate. The
next tasks to add are the ones a stronger harness should make the difference on — multi-file changes in a larger
existing codebase, tasks that need the IDE's tools (a Project issue with its scope and DoD, a failing test to debug,
an IaC plan to read), and long sessions that need compaction.

While writing the suite, three runs showed that hidden tests must not share names with the tests an agent writes:
Go acceptance tests live in an external `_test` package, and every hidden test uses names of its own.

## The larger codebases (category `large`)

Three tasks where the code to change sits deep in a file of 500+ lines, among several folders, and the request only
gives the symptom and points at a document: `py-large-invoice-cents` (a `billing` package, ~1.7k lines; the tax of a
line is rounded through a float, in the 539-line `pricing/tax.py`), `go-large-admin-routes` (an HTTP API, ~2.4k lines;
back-office routes open to support in the 677-line route table, and the router must enforce the rule itself) and
`rust-large-logq-until` (a log-query crate; `--until DAY` leaves out that day, deep in the 751-line `query/filter.rs`).
They exist to measure what the earlier tasks (77 lines at most, no `task` call in any run) cannot: the map of a long
file read whole, and read-only sub-agents. Each passes `verify`.

```sh
cargo run -p dxtutor-ide --example codev-eval -- run --category large --model claude-opus-5-5 [--light-subagents]
```

GOTCHA: `check` inherits the environment. With a `CARGO_TARGET_DIR` set, the unsolved and the solved copies of a Rust
task share one target and cargo may take the other copy's build as fresh (seen while writing these): run the eval
without it (`env -u CARGO_TARGET_DIR …`).

## H1 — the OS sandbox

`results/1795744169-claude-opus-5-5.md`: the same 32 tasks with every command of the agent inside the bubblewrap
sandbox (network off, writes confined to the project): **32 of 32**, $3.06, ~17 min — no loss against the baseline
($3.03, 1049 s of agent time), and the report says how many tasks ran sandboxed (32 of 32).

## H6 — the whole plan (H2–H6)

`results/1795887294-claude-opus-5-5.md` (2026-11-28, `develop` at `e8f63fa9`, toolset 17): **33 of 33** (the 32 plus
`sre-incident-postmortem`). On the 32 shared tasks against the baseline: $3.03 → **$3.48 (+15 %)**, 187 → 192
requests, output 107k → 113k tokens, cache read 1.13M → 1.41M (+25 %), cache write 131k → 167k (+28 %), agent time
1049 → 1152 s (the machine's load during the run was not recorded, so the time is not comparable).

No loss in quality. The +$0.45, at the price table of `tutor_agent::cost`:

| | tokens | cost |
|---|---|---|
| cache writes | +36k | +$0.27 |
| output | +5.9k | +$0.12 |
| cache reads | +281k | +$0.06 |

- **Cache writes:** the median task wrote only 37 tokens more; six tasks (`js-debounce`, `rust-csv-quotes`, `go-backoff`,
  `devops-makefile`, `devops-dockerfile`, `go-parse-kv`) wrote 3.4k–9.1k more each. The average write price went from
  $5.00 to $5.56 per million, which is ~31k tokens at the one-hour price (the prefix) against none in the baseline: the
  baseline found the prefix already cached, this run wrote it several times. So most of the difference is cache
  warmth, not the harness; two runs are comparable only when both start cold or both start warm.
- **Prefix:** it did grow, ~1.3k tokens per request (cache reads per request 6.0k → 7.3k), which costs $0.06 over the run.
- `ide` was used only in the SRE task (4 calls; `incident.open` refused, as designed); `web_fetch` and `task` never.
- The three DevOps tasks and `platform-tf-secret` refuse one command each, as in the baseline.

## H8 — the hard tasks against Claude Code

`results/1797236744-claude-opus-5-5.md` (the Co-Dev) and `results/1797237116-claude-code-claude-opus-5-5.md` (Claude
Code 2.1.332, `--effort high --budget 2`), 2026-12-14, `develop` at `b0d38906`, both `claude-opus-5-5`: **5 of 5 each**.

| Task | Co-Dev: requests / output / cost / s | Claude Code: requests / output / cost / s |
|---|---|---|
| go-config-zero | 12 / 9654 / $0.36 / 92 | 3 / 3235 / $0.19 / 30 |
| js-contacts-v2 | 9 / 8191 / $0.30 / 66 | 7 / 5804 / $0.28 / 50 |
| py-ledger-cents | 13 / 10318 / $0.38 / 92 | 5 / 5976 / $0.28 / 53 |
| py-price-cache | 10 / 3134 / $0.11 / 33 | 6 / 2880 / $0.19 / 30 |
| rust-inventory-errors | 11 / 10176 / $0.38 / 83 | 7 / 5198 / $0.27 / 48 |
| **Total** | **55 / 41473 / $1.53 / 366** | **28 / 23093 / $1.21 / 210** |

- Same quality; the Co-Dev costs +26 % and takes +74 % of the time. Almost all of it is output tokens (41k against 23k).
- The Co-Dev changes code in many small `edit` calls (21 in `rust-inventory-errors`, 11 in `py-ledger-cents`, 9 + 5
  `edit_lines` in `go-config-zero`); Claude Code's tool counts are not in its JSON result.
- The Co-Dev ran every command in the OS sandbox and had 6 calls refused by the policy (0–2 per task); Claude Code ran
  none sandboxed, with `acceptEdits`, and had none refused.
- `requests` is the Co-Dev's model requests and Claude Code's `num_turns`; Claude Code reads more from the cache per
  request (834k in 28 requests against 713k in 55): its system prompt is larger.
- Claude Code ran with the person's `HOME`; their `~/.claude/CLAUDE.md` holds only a commit-message rule.

After #283 (an `edit`/`edit_lines` proved by a unique match, `/tmp` scratch in the sandbox), always on a cold cache:

| Run | Requests | Output | Cost | s |
|---|---|---|---|---|
| `1797248362` (#283, 2026-12-14) | 40 | 31.4k | $1.19 | 313 |
| `1797321599` (`develop` 14e4cc5f, 2026-12-15) | 41 | 28.4k | $1.10 | 262 |
| `1797322667` (+ one prompt line: batch the checks, do not re-run what passed) | 38 | 29.2k | $1.11 | 312 |

- 5/5 every time; no edit refused for want of a `read`. Two runs of the same code differ by ~1 request and ~$0.09.
- What is left against Claude Code (28 requests, $1.21) is verification the model chooses: reproducing the bug before
  fixing it, proving with `git stash` that the new tests fail on the old code, comparing the old and new output, and
  re-running tests or clippy in a request of their own.
- The prompt line changed that a little (Go and Rust checked in one command) but the saving was within the noise, so it
  was not kept: each line of the core prompt is paid on every request.
- Compare runs only cold against cold: the system prompt's cache lives an hour, and a run inside it looked $0.25 cheaper.
