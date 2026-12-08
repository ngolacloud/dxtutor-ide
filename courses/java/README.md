# Java: From Zero to Confident

The official Java course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track. Modern **Java 21**, in 34 units and 159 steps: from your first program to
collections, classes, interfaces, records and enums, exceptions, generics, lambdas and
streams, a block of everyday production skills, sealed types and pattern matching,
executors, `CompletableFuture`, virtual threads, and classic data structures and
algorithms.

Units 1 to 11 open with an interactive **lesson**, in English and Angolan Portuguese: programs to
run, programs that fail on purpose so that you learn to read an error, and names and values drawn
step by step. Then three **challenges** ask you to fix, write and complete a class, judged by
hidden tests.

The other units, for now in English only, open with a **concepts** reading text, then alternate:
- **concept**: a short focused explanation;
- **drill**: retype a complete program line by line, with a comment for every line;
- **challenge**: implement a class or method, judged by hidden tests.

| Level | Units |
|---|---|
| Basic | hello & main, variables & types, strings, control flow, loops, methods |
| Intermediate | arrays & lists, maps & sets, classes, inheritance & interfaces, records & enums, exceptions, generics, lambdas, streams; **production Java**: Optional, java.time, NIO files, text & regex, equality & ordering, immutability |
| Advanced | sealed types & pattern matching, iterators, threads & executors, synchronization, CompletableFuture, virtual threads, sorted collections, data structures & algorithms (6 units) |

Where the other official courses have a SQLite database track, Java has the production
block instead, because the JDK ships no SQLite driver and the course uses the JDK only.

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has JDK 21. **Prepare course** in the
app builds it once (the only step that uses the network); every grading then runs offline, as a
normal user, with the course read-only. Every image is pinned by digest: JDK 21 and the dxtutor
grader (0.11.0; lessons need 0.9.0 or later).

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Hidden tests

The hidden tests are written with a tiny built-in harness:

```java
test("adds small numbers", () -> equal(Calc.add(2, 3), 5));
test("rejects negatives", () -> assertThrows(IllegalArgumentException.class, () -> Calc.sqrt(-1)));
```

The learner's classes and the tests are compiled together, so challenge code has no `main`
and no `package` line.

## Install

The course ships with the dxtutor desktop app. Installing this plugin updates it to the
latest version:

```sh
dxt plugin install java          # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/java/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Before a pull request, run `dxt plugin validate . --strict` and
`dxt plugin test .`.
