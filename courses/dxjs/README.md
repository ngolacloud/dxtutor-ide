# Dxjs: Reactive UIs from Signals Up

The official [dxjs](https://ngolacloud.github.io/dxjs/) course for the
[dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide) Learning Track, in the
**Frameworks & tools** section. dxjs is NgolaCloud's fine-grained reactive UI engine: signals,
no Virtual DOM, components that run once, safe by construction under a strict CSP.

12 units, 45 steps, from the first signal to a small app:

| Level | Units |
|---|---|
| Basic | signals, computeds, effects |
| Intermediate | batch and untrack, the owner tree, context and error boundaries, a store in modules (project), `@dxjs/query`, `@dxjs/forms` (project) |
| Advanced | `html` templates and `render`, components and keyed lists (project), a todo app (project) |

Units 1 to 6 open with an interactive **lesson**, in English and Angolan Portuguese: small programs
to run, programs that fail on purpose so that you learn to read an error, and values drawn step by
step. Then come three **challenges** (fix, complete and write), judged by hidden tests.

The other units, for now in English only, have a **concepts** reading text, a concept step, drills
(retype a complete program, a comment for every line) and a challenge. Project
steps span several files and are judged by hidden `node:test` files.

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has Node.js 22, and
the course brings dxjs 1.3.0 and a DOM for Node with it ([`support/`](support/README.md)). **Prepare course** in the app builds it once
(the only step that uses the network); every grading then runs offline, as a normal user, with the
course read-only. Every image is pinned by digest, the dxtutor grader included (0.13.0; lessons need
0.9.0 or later).

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

The course is graded by dxtutor's TypeScript evaluator:

- single-file challenges: the hidden tests use `dxt.test("name", () => { dxt.equal(a, b); })`
  and run in the same module as your file;
- project steps: every hidden `*.test.ts` runs with `node --test`.

## Install

Built into dxtutor. To install this repository's version on top of it:

```sh
dxt plugin install dxjs          # or ngolacloud/dxtutor-course-dxjs@v2.0.0
```

## Check the content

```sh
dxt plugin validate . --strict
dxt plugin prepare .             # once (network)
dxt plugin test .                # every program runs, every solution passes, every starter fails
```

License: MIT OR Apache-2.0 (third-party code in `support/`: see its notices).
