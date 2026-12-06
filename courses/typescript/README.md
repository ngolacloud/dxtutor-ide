# TypeScript: From Zero to Confident

The official TypeScript course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track. Modern TypeScript on Node.js, in 34 units and 142 steps: from your first
typed program to unions and narrowing, classes and generics, async code, SQLite with
`node:sqlite`, conditional and mapped types, the event loop, and classic data structures and
algorithms.

Units 1 to 22 and the six database units open with an interactive **lesson**, in English and
Angolan Portuguese: programs to run, programs that fail on purpose so that you learn to read an
error, and names and values drawn step by step. Then three **challenges** ask you to fix, write
and complete a function, judged by hidden tests.

The other units, for now in English only, open with a **concepts** reading text, then alternate:
- **concept**: a short focused explanation;
- **drill**: retype a complete program line by line, with a comment for every line;
- **challenge**: implement a function or class, judged by hidden tests.

| Level | Units |
|---|---|
| Basic | hello & console.log, variables & types, strings, control flow, loops, functions |
| Intermediate | arrays & tuples, objects & interfaces, unions & narrowing, classes, generics, maps & sets, errors, utility types, promises & async/await, databases (6 units) |
| Advanced | advanced generics, type-level programming, iterators & generators, functional programming, the event loop, async control, async iterators & events, data structures & algorithms (6 units) |

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has Node.js 22. **Prepare course** in
the app builds it once (the only step that uses the network); every grading then runs offline, as
a normal user, with the course read-only. Every image is pinned by digest: Node.js 22 and the dxtutor
grader (0.10.0; lessons need 0.9.0 or later).

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Hidden tests

The student's file and the hidden tests run as one module, after a small harness:

```ts
dxt.test("adds small numbers", () => {
  dxt.equal(add(2, 3), 5);
});
dxt.test("works asynchronously", async () => {
  dxt.equal(await fetchAll([1, 2]), [1, 2]);
});
```

`dxt.equal` is a deep equality that understands arrays, objects, `Map` and `Set`.
`dxt.check(cond)` and `dxt.throws(fn)` complete the set.

## Install

The course ships with the dxtutor desktop app. Installing this plugin updates it to the
latest version:

```sh
dxt plugin install typescript    # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/typescript/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Before a pull request, run `dxt plugin validate . --strict` and
`dxt plugin test .`, and type-check every solution with `tsc --strict` (Node.js runs the code
without checking types).
