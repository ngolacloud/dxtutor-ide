# Seiva: Backends That Keep Their Shape

The official [Seiva](https://ngolacloud.github.io/seiva/) course for the
[dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide) Learning Track — a **framework** course,
graded in Rust. You build one Seiva module, `tasks`, the way Seiva's own examples are built:

| Unit | Level | What you build |
|---|---|---|
| The domain | Basic | `Task::new` and `complete`: rules that cannot be skipped |
| Ports | Basic | ids, time and the tenant `Scope` through `seiva-ports`, with the `seiva-testing` doubles |
| One use case, one transaction | Intermediate | `TasksService::create` (project step) |
| Changing state safely | Intermediate | `TasksService::complete`, with rollback (project step) |
| The contract | Intermediate | the `#[seiva::facade]` trait, DTOs, `Validate`, permissions |
| The controller | Advanced | `#[seiva::controller]` routes, tested with `tower::ServiceExt::oneshot` (project step) |
| A module is five crates | Advanced | the capstone: a Cargo workspace of five crates and a composition root |

7 units, 28 steps. Every unit opens with an interactive **lesson**, in English and Angolan
Portuguese: small programs to run, programs that fail on purpose so that you learn to read an error,
and values drawn step by step. Then come three **challenges** (fix, complete and write), judged by
hidden `cargo test` tests.

## Dependencies: one place, prepared once

Every step compiles against **Seiva 0.2.0** from its Git repository (tag `v0.2.0`, commit
`ae83f7a`) plus `tokio`, `axum`, `tower` and `serde`. They are declared once, in the `[build]` table
of `courses/seiva.toml`; the Seiva source is a single line:

```toml
[build.vars]
seiva = 'git = "https://github.com/ngolacloud/seiva", tag = "v0.2.0"'
```

The programs of a lesson do not take that list: each lesson names, in its own `dependencies`, the
lines of it that its programs import.

When Seiva 0.2.0 is on crates.io, that line becomes `seiva = 'version = "0.2.0"'`, and the Seiva lines
of `.devcontainer/seed/Cargo.toml` change with it.

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has Rust and those crates,
already compiled (versions and checksums in `.devcontainer/seed/Cargo.lock`). **Prepare course** in the app builds it once
(the only step that uses the network); every grading then runs offline, as a normal user, with the
course read-only. Every image is pinned by digest.

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Contribute

Source of truth: `courses/seiva/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Before a pull request:

```sh
dxt plugin validate courses/seiva --strict
dxt plugin prepare courses/seiva     # once (network)
dxt plugin test courses/seiva        # every lesson runs, every solution passes, every starter fails
```
