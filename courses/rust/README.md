# Rust: From Zero to Confident

The official Rust course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track. It has 38 units and 152 steps, from your first `println!` to ownership,
traits and generics, closures and iterators, lifetimes, smart pointers, threads and channels,
SQLite with `rusqlite`, and classic data structures and algorithms.

Every unit opens with an interactive **lesson**, in English and Angolan Portuguese (the course follows the
IDE's language): programs you change and run, others that fail on purpose so that you learn to read the
compiler, and memory drawn step by step. Then three **challenges** — write, fix and complete — are judged
by hidden tests (`cargo test`).

| Level | Units |
|---|---|
| Basic | hello & printing, variables & types, control flow, loops, functions |
| Intermediate | ownership & borrowing, collections, structs & enums, error handling, modules, testing, databases (6 units) |
| Advanced | traits, generics, trait bounds, associated types, dispatch, closures, iterators, lifetimes, smart pointers, Send/Sync, threads, channels, shared state, parallelism, data structures & algorithms (6 units) |

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has stable Rust and the crates of the
database units, already compiled. **Prepare course** in the app builds it once (the only step that
uses the network); every grading then runs offline, as a normal user, with the course read-only.
Every image is pinned by digest.

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Install

The course ships with dxtutor. Installing this plugin updates it to the latest version:

```sh
dxt plugin install rust          # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/rust/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Check your changes with `dxt plugin validate . --strict`.
