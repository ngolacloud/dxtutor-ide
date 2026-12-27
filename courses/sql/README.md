# SQL: From Zero to Confident

The official SQL course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track, on **SQLite**. It has 34 units and 155 steps, from your first `SELECT` to
joins, subqueries, constraints and schema design, transactions, indexes and query plans,
pagination and upserts, CTEs (including recursive ones), window functions, JSON, dates,
triggers, and real analytics patterns. Notes along the way point out where PostgreSQL and
MySQL differ.

Units 1 to 15 open with an interactive **lesson**, in English and Angolan Portuguese: questions to
run, others that fail on purpose so that you learn to read an error, and rows followed step by
step. Then three **challenges** ask you to fix, write and complete a query or a script, judged by
hidden tests.

The other units, for now in English only, open with a **concepts** reading text, then alternate:
- **concept**: a short focused explanation;
- **drill**: retype a complete SQL script line by line, with a comment for every line;
- **challenge**: write a query or a script, judged by hidden tests on several data sets.

| Level | Units |
|---|---|
| Basic | SELECT & expressions, tables & types, filtering, sorting, functions & CASE, aggregates |
| Intermediate | GROUP BY, joins, outer joins, subqueries, set operations, modifying data, constraints, normalization, NULL logic, transactions, indexes, N+1, pagination, views, upserts |
| Advanced | CTEs, recursive CTEs, window ranking, window aggregates, JSON, dates, triggers, query optimization, hierarchies, gaps & islands, pivoting, data cleaning, analytics |

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has Python 3.12, whose standard
library ships SQLite. **Prepare course** in the app builds it once (the only step that uses the
network); every grading then runs offline, as a normal user, with the course read-only. Every
image is pinned by digest, the dxtutor grader included (0.11.0; lessons need 0.9.0 or later).

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Hidden tests

Hidden tests are Python `unittest` cases with helpers from a prelude:

```python
SETUP = """CREATE TABLE t(x); INSERT INTO t VALUES (3), (1), (2);"""

class T(unittest.TestCase):
    def test_sorted(self):
        cols, rows = query(SETUP)          # runs the learner's single statement
        self.assertEqual(cols, ["x"])
        self.assertEqual(rows, [(1,), (2,), (3,)])
```

`query(setup)` returns `(columns, rows)` for a single statement. `script(setup)` runs the
whole script and returns the connection. `connect(setup)` opens a fresh database.

## Install

The course ships with the dxtutor desktop app. Installing this plugin updates it to the
latest version:

```sh
dxt plugin install sql           # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/sql/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Before a pull request, run `dxt plugin validate . --strict` and
`dxt plugin test .`.
