# Python: From Zero to Confident

The official Python course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track. It has 34 units and 146 steps, from your first `print` to classes,
dataclasses and generators, SQLite with the standard-library `sqlite3`, decorators,
threads, asyncio and multiprocessing, and classic data structures and algorithms.

Units 1 to 18 and the six database units open with an interactive **lesson**, in English and Angolan Portuguese: programs to
run, programs that fail on purpose so that you learn to read a traceback, and names and values drawn step by step.
Then three **challenges** ask you to fix, write and complete a function, judged by hidden `unittest` tests.

The other units, for now in English only, open with a **concepts** reading text, then alternate:
- **concept**: a short focused explanation;
- **drill**: retype a complete program line by line, with a comment for every line;
- **challenge**: implement a function or class, judged by hidden `unittest` tests.

| Level | Units |
|---|---|
| Basic | hello & print, variables & types, strings & f-strings, control flow, loops, functions |
| Intermediate | lists & tuples, dicts & sets, comprehensions, exceptions, files, classes, dataclasses & type hints, generators, modules & testing, databases (6 units) |
| Advanced | decorators, closures & functools, dunder methods & protocols, threads, queues & pools, asyncio, parallelism, data structures & algorithms (6 units) |

Everything uses the standard library only.

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and no Python. **Prepare course** in the app builds the image once
(this is the only step that uses the network); every grading then runs offline, as a normal user,
with the course read-only. Both images are pinned by digest: Python 3.12 and the dxtutor grader (0.10.0; lessons need 0.9.0 or later).

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Install

The course ships with the dxtutor desktop app. Installing this plugin updates it to the
latest version:

```sh
dxt plugin install python        # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/python/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Before a pull request:

```sh
dxt plugin validate . --strict
dxt plugin test .                # runs every drill and grades every challenge for real
```

`dxt plugin prepare .` builds the course image first: the course is tested, like it is graded, in its
container.
