# C++: From Zero to Confident

The official C++ course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track. Modern **C++20**, in 34 units and 149 steps: from your first program to
references and pointers, RAII and smart pointers, move semantics, the SQLite C API wrapped
in RAII, templates and concepts, threads, atomics and futures, and classic data structures
and algorithms.

Units 1 to 21 open with an interactive **lesson**, in English and Angolan Portuguese: programs to
run, programs that fail on purpose so that you learn to read an error, and names and values drawn
step by step. Then three **challenges** ask you to fix, write and complete a function or a class, judged by
hidden tests.

The other units, for now in English only, open with a **concepts** reading text, then alternate:
- **concept**: a short focused explanation;
- **drill**: retype a complete program line by line, with a comment for every line;
- **challenge**: implement a function or class, judged by hidden tests.

| Level | Units |
|---|---|
| Basic | hello & iostream, variables & types, strings, control flow, loops, functions |
| Intermediate | references & pointers, vectors & arrays, maps & sets, classes, RAII, smart pointers, errors, algorithms & lambdas, move semantics, databases (6 units) |
| Advanced | function & class templates, concepts, operators & iterators, threads, mutexes & atomics, async & futures, data structures & algorithms (6 units) |

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has GCC 14 and the SQLite development
files. **Prepare course** in the app builds it once (the only step that uses the network); every
grading then runs offline, as a normal user, with the course read-only. Every image is pinned by
digest, the dxtutor grader included (0.11.0; lessons need 0.9.0 or later).

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Hidden tests

Challenges are graded by a tiny built-in test framework, so nothing has to be installed:

```cpp
TEST(adds_small_numbers) {
    CHECK_EQ(add(2, 3), 5);
    CHECK(add(-1, 1) == 0);
}
```

The student's file is `#include`d by the test file, so challenge code must not define `main`.

## Install

The course ships with the dxtutor desktop app. Installing this plugin updates it to the
latest version:

```sh
dxt plugin install cpp           # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/cpp/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Before a pull request:

```sh
dxt plugin validate . --strict
dxt plugin test .                # compiles every drill and grades every challenge for real
```
