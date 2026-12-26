# Kotlin: From Zero to Confident

The official Kotlin course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track. Modern Kotlin 2.x on the JVM, in 34 units and 155 steps: from your first
program to null safety, collections, data and sealed classes, extensions and higher-order
functions, a block of everyday production idioms, coroutines, Flow and channels, DSL
builders, operators and value classes, and classic data structures and algorithms.

Units 1 to 15 open with an interactive **lesson**, in English and Angolan Portuguese: programs to
run, programs that fail on purpose so that you learn to read an error, and names and values drawn
step by step. Then three **challenges** ask you to fix, write and complete a function or a class, judged by
hidden tests.

The other units, for now in English only, open with a **concepts** reading text, then alternate:
- **concept**: a short focused explanation;
- **drill**: retype a complete program line by line, with a comment for every line;
- **challenge**: implement a function or class, judged by hidden tests.

| Level | Units |
|---|---|
| Basic | hello, variables & types, strings, if/when, loops & ranges, functions |
| Intermediate | null safety, collections, collection operations, classes, data classes, inheritance & interfaces, sealed & when, extensions, higher-order functions; **production Kotlin**: scope functions, errors & Result, generics & variance, sequences, objects & enums, delegation |
| Advanced | coroutines, structured concurrency, Flow, channels, DSL builders, operators, value classes, data structures & algorithms (6 units) |

Where the other official courses have a SQLite database track, Kotlin has the production
block instead, because the JVM ships no SQLite driver and the course uses only the Kotlin
stdlib, `kotlinx.coroutines` and the JDK.

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has Kotlin 2.4.21 and JDK 21.
**Prepare course** in the app builds it once (the only step that uses the network); every grading
then runs offline, as a normal user, with the course read-only. Every image is pinned by digest,
the dxtutor grader included (0.11.0; lessons need 0.9.0 or later).

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Hidden tests

```kotlin
test("adds small numbers") { equal(add(2, 3), 5) }
test("rejects negatives") { assertThrows<IllegalArgumentException> { sqrtOf(-1.0) } }
test("suspending code") { runBlocking { equal(fetchAll(listOf(1, 2)), listOf(1, 2)) } }
```

The harness functions are members of the test suite, so they never clash with the learner's
names. The learner's code is compiled with the tests, so it has no `main` and no `package`.

## Install

The course ships with the dxtutor desktop app. Installing this plugin updates it to the
latest version:

```sh
dxt plugin install kotlin        # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/kotlin/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Before a pull request, run `dxt plugin validate . --strict` and
`dxt plugin test .`.
