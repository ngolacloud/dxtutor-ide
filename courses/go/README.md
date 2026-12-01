# Go: From Zero to Backend

The official Go course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track. It has 26 units and 110 steps, from your first `fmt.Println` to structs,
interfaces, errors, SQLite with `database/sql`, goroutines and channels, and classic data
structures and algorithms.

The basic and intermediate units (1–10 and the six database units) and the concurrency units
(11–14) open with an interactive
**lesson**, in English and Angolan Portuguese: programs to run, programs that fail on purpose so
that you learn to read the compiler, and variables drawn step by step. Then three **challenges** ask you to write, fix and complete a
function, judged by hidden tests (`go test`).

The other units, for now in English only, open with a **concepts** reading text, then alternate:
- **concept**: a short focused explanation;
- **drill**: retype a complete program line by line, with a comment for every line;
- **challenge**: implement a function, judged by hidden tests (`go test`).

Lessons run in the course container with `dxtutor-grade` 0.9.0 or later (the image pins 0.10.0).

| Level | Units |
|---|---|
| Basic | hello & fmt, variables & types, control flow, loops, functions & multiple returns |
| Intermediate | structs & methods, interfaces, slices & maps, errors, goroutines & packages, databases (6 units) |
| Advanced | goroutines & WaitGroup, channels & worker pools, select, timeouts & context, Mutex, atomic & Once, data structures & algorithms (6 units) |

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has Go 1.26 and the modules of the
database units, already compiled. **Prepare course** in the app builds it once (the only step that
uses the network); every grading then runs offline, as a normal user, with the course read-only.
Every image is pinned by digest.

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Install

The course ships with dxtutor. Installing this plugin updates it to the latest version:

```sh
dxt plugin install go            # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/go/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Check your changes with `dxt plugin validate . --strict`.
