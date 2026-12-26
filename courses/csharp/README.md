# C#: From Zero to Confident

The official C# course for the [dxtutor IDE](https://github.com/ngolacloud/dxtutor-ide)
Learning Track. Modern **C# 12 on .NET 8**, in 34 units and 143 steps: from your first
program to collections, classes, records and structs, exceptions, generics, delegates and
LINQ, a block of everyday production skills, pattern matching, iterators, async/await,
concurrency, cancellation and channels, spans, and classic data structures and algorithms.

Units 1 to 27 open with an interactive **lesson**, in English and Angolan Portuguese: programs to
run, programs that fail on purpose so that you learn to read an error, and names and values drawn
step by step. Then three **challenges** ask you to fix, write and complete a class, judged by
hidden tests.

The other units, for now in English only, open with a **concepts** reading text, then alternate:
- **concept**: a short focused explanation;
- **drill**: retype a complete program line by line, with a comment for every line;
- **challenge**: implement a class or method, judged by hidden tests.

| Level | Units |
|---|---|
| Basic | hello & top-level statements, variables & types, strings, control flow, loops, methods |
| Intermediate | arrays & lists, dictionaries & sets, classes, inheritance & interfaces, records & structs, exceptions, generics, delegates & lambdas, LINQ; **production C#**: nullable reference types, dates & times, files & streams, text & regex, equality & ordering, immutability |
| Advanced | pattern matching, iterators & yield, async/await, concurrency, cancellation & channels, spans, sorted collections, data structures & algorithms (6 units) |

Where some official courses have a SQLite database track, C# has the production block
instead, because SQLite needs a NuGet package and the course uses only the .NET SDK.

## Grading

Since 2.0.0 the course is graded in its own container (`.devcontainer/`), not on your machine: you
need Podman, Docker or delonix, and nothing else. The image has the .NET 8 SDK. **Prepare course**
in the app builds it once (the only step that uses the network); every grading then runs offline,
as a normal user, with the course read-only. Every image is pinned by digest: the .NET 8 SDK and
the dxtutor grader (0.11.0; lessons need 0.9.0 or later).

The app picks the first runtime it finds (Podman, Docker, delonix); set
`DXTUTOR_COURSE_RUNTIME` to choose another.

## Hidden tests

```csharp
Test("adds small numbers", () => Equal(Calc.Add(2, 3), 5));
Test("rejects negatives", () => Throws<ArgumentException>(() => Calc.Sqrt(-1)));
Test("async works", async () => Equal(await Fetcher.GetAsync(1), "one"));
```

The learner's code (types only) and the tests are two files of one program. The harness
methods are members, so they never clash with the learner's names.

## Install

The course ships with the dxtutor desktop app. Installing this plugin updates it to the
latest version:

```sh
dxt plugin install csharp        # or, in the app: Learning Track → Course plugins
```

## Contribute

Source of truth: `courses/csharp/` in the dxtutor repository. Format and rules:
`docs/plugins/README.md`. Before a pull request, run `dxt plugin validate . --strict` and
`dxt plugin test .`.
