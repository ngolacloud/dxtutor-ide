# Swift: From Zero to Confident

The official Swift course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track. **Swift 6** (language mode 6, with strict concurrency checking), in 34 units
and 142 steps: from your first program to optionals, collections, structs and classes, enums
with associated values, protocols, closures and errors, a block of everyday production
skills, async/await, task groups, actors, async sequences, result builders, ARC, and classic
data structures and algorithms.

Units 1 to 28 open with an interactive **lesson**, in English and Angolan Portuguese: programs to
run, programs that fail on purpose so that you learn to read an error, and names and values drawn
step by step. Then three **challenges** ask you to fix, write and complete a function or a type,
judged by hidden tests.

The other units, for now in English only, open with a **concepts** reading text, then alternate:
- **concept**: a short focused explanation;
- **drill**: retype a complete program line by line, with a comment for every line;
- **challenge**: implement a function or type, judged by hidden tests.

| Level | Units |
|---|---|
| Basic | hello, variables & types, strings, control flow & guard, loops, functions |
| Intermediate | optionals, collections, collection operations, structs, classes, enums, protocols, closures, errors; **production Swift**: generics, Codable & JSON, dates, text parsing & Regex, Equatable/Hashable/Comparable, value semantics |
| Advanced | async/await, task groups, actors & Sendable, async sequences, result builders, ARC & memory, sequences & iterators, data structures & algorithms (6 units) |

Where some official courses have a SQLite database track, Swift has the production block
instead, because Swift on Linux ships no SQLite module and the course uses only the stdlib
and Foundation.

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has Swift 6.4. **Prepare course** in
the app builds it once (the only step that uses the network); every grading then runs offline, as
a normal user, with the course read-only. Every image is pinned by digest,
the dxtutor grader included (0.11.0; lessons need 0.9.0 or later).

The course runs on Linux, so there is no UIKit or AppKit: everything uses the standard library and
Foundation.

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Hidden tests

```swift
test("adds small numbers") { self.equal(add(2, 3), 5) }
test("rejects negatives") { self.assertThrows { _ = try sqrtOf(-1) } }
test("async works") { self.equal(await later(7), 7) }
```

The learner's code (declarations only) and the tests are two files of one program. The
harness methods are members, so they never clash with the learner's names.

## Install

The course ships with the dxtutor desktop app. Installing this plugin updates it to the
latest version:

```sh
dxt plugin install swift         # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/swift/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Before a pull request, run `dxt plugin validate . --strict` and
`dxt plugin test .`.
