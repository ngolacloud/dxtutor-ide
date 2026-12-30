# Writing a course plugin for dxtutor

A **course plugin** adds a language, framework or tool track to dxtutor's Learning Track. It is a GitHub
repository with a manifest and one or more course files. Course files are data, not code.
You don't need to touch the dxtutor source code to publish a course.

- Official courses live in the [`ngolacloud`](https://github.com/ngolacloud) GitHub
  organization, one repository per language: `ngolacloud/dxtutor-course-<id>`.
- Anyone can publish a course in their own repository; users install it by URL.

## Quick start

```sh
dxt plugin new kotlin Kotlin kt      # creates ./kotlin with a valid skeleton
cd kotlin
$EDITOR courses/kotlin.toml          # write the course
dxt plugin validate .                # check the manifest and every step
dxt plugin install .                 # install your working copy and try it in the app
git init && git add . && git commit -m "Kotlin course" && git push
```

`dxt` is dxtutor's command-line tool (the `tutor-cli` crate). Install it with
`cargo install --git https://github.com/ngolacloud/dxtutor-ide tutor-cli --locked`.
On Linux this needs `libdbus-1-dev` and `pkg-config` first.

## Repository layout

```text
dxtutor-plugin.json          the manifest (required, at the root)
courses/kotlin.toml          one or more course files (.toml or .json)
README.md                    what the course covers, how to install it
.github/workflows/validate.yml   CI: runs `dxt plugin validate . --strict`
```

Folders named `.git`, `.github`, `node_modules` and `target` are ignored on install.
A plugin can be at most 64 MiB and 5,000 files.

## The manifest: `dxtutor-plugin.json`

```json
{
  "schema": 1,
  "id": "kotlin",
  "name": "Kotlin",
  "version": "0.1.0",
  "description": "A guided, hands-on Kotlin course.",
  "authors": ["Ada Lovelace <ada@example.com>"],
  "license": "CC-BY-4.0",
  "repository": "https://github.com/ngolacloud/dxtutor-course-kotlin",
  "engine": ">=0.7.0",
  "kind": "course",
  "language": {
    "id": "kotlin",
    "name": "Kotlin",
    "icon": "🟣",
    "extension": "kt",
    "indent": "4",
    "testCommand": "gradle test"
  },
  "courses": ["courses/kotlin.toml"]
}
```

| Field | Required | Meaning |
|---|---|---|
| `schema` | yes | Manifest format version. Always `1` today. |
| `id` | yes | Unique plugin id: `[a-z0-9-]`, 2–40 characters. It is also the install folder name. |
| `name` | yes | Display name. |
| `version` | yes | [Semantic version](https://semver.org) of the plugin (`1.2.0`). |
| `engine` | yes | dxtutor versions the plugin works with, as a semver requirement (`>=0.7.0`). |
| `kind` | yes | `course`. |
| `language.id` | yes | Language id (`kotlin`). Every course in the plugin must use this `language`. |
| `language.name` | yes | Language display name. |
| `language.extension` | yes | Exercise file extension, without the dot (`kt`). |
| `language.icon` | no | An emoji for the language card. |
| `language.indent` | no | What the Tab key inserts: `"tab"` or a number of spaces (`"4"`, the default). |
| `language.testCommand` | no | The test command shown to the learner. Display only. |
| `courses` | yes | Relative paths to the course files, `.toml` or `.json`. |
| `description`, `authors`, `license`, `repository` | no | Shown in listings. |

The official languages (Rust, Go, Python, TypeScript, Java, Kotlin, Swift, C#, C++, SQL) use
these `language.id` values: `rust`, `go`, `python`, `typescript`, `java`, `kotlin`, `swift`,
`csharp`, `cpp`, `sql`. A plugin for any other language shows up as a **Community** card.

A JSON Schema for editor completion is in [`dxtutor-plugin.schema.json`](dxtutor-plugin.schema.json).

## Framework and tool courses

Frameworks and tools are a **separate category** from the languages: they have their own
section in the app («Frameworks & tools») and their own official catalog, and they don't count
towards the 10 official languages. A framework or tool plugin adds two manifest fields:

```json
{
  "kind": "course",
  "category": "framework",
  "subject": {
    "id": "django",
    "name": "Django",
    "icon": "🎸",
    "docs": "https://docs.djangoproject.com/"
  },
  "language": { "id": "python", "name": "Python", "icon": "🐍", "extension": "py", "indent": "4" },
  "courses": ["courses/django.toml"]
}
```

| Field | Required | Meaning |
|---|---|---|
| `category` | no | `language` (the default: leave it out for a language course), `framework` or `tool`. |
| `subject.id` | with `framework`/`tool` | Id of what the course teaches (`django`, `docker`). Every course's `subject` must equal it, and it can't be the same as `language.id`. |
| `subject.name` | with `framework`/`tool` | Display name. |
| `subject.icon` | no | An emoji for the card. |
| `subject.docs` | no | The official documentation (`https://…`), shown to the learner. |

In a framework or tool plugin, `language` is the language the exercises are written in and
**graded** by (`python` for Django), so the extension, the indentation and the evaluator come
from it. Each course file repeats the category:

```toml
id = "django-basics"
language = "python"      # graded by the Python evaluator
category = "framework"   # must equal the manifest
subject = "django"       # must equal subject.id
```

Step ids still have to be unique among the courses of the same `language`, because grading
finds a step by (language, id): prefix them with the subject (`dj-p1-views`).

The official frameworks and tools are Dxjs, Seiva, Django, Delonix Engine, Docker, Podman,
Kubernetes and Odoo (ids `dxjs`, `seiva`, `django`, `delonix`, `docker`, `podman`,
`kubernetes`, `odoo`), in `ngolacloud/dxtutor-course-<id>`. Any other subject shows up as a
**Community** card.

## The course format

TOML is recommended, because code reads naturally in multi-line strings (`"""…"""`). JSON
with the same fields works too (`units`/`steps` instead of `[[unit]]`/`[[unit.step]]`).

### Course

```toml
id = "kotlin-basics"            # unique across all installed courses
language = "kotlin"             # must equal language.id in the manifest
title = "Kotlin from zero"
level = "beginner"              # free text, display only
summary = "One or two sentences for the language card."
overview = """
What Kotlin is, where it is used, and the mental model this course builds.
Shown before the first step.
"""
```

### Units: one per topic

```toml
[[unit]]
id = "kotlin-u1-values"
title = "Values and variables"
level = "basic"                 # basic | intermediate | advanced  (learners filter by level)
difficulty = 1                  # increasing marker, display only
intro = "One sentence: what this unit is about."
concepts = """
## Values and variables
The reading text for this topic. Explain the concepts first, then how Kotlin expresses them.
"""
```

**Every unit should have a `concepts` text.** It is what lets a reader understand the
topic and the language before practising: the app opens it on the unit's first step, and
the learner can reopen it at any time. Validation warns when it is missing.
Good concepts texts:

- start from the idea (what is a variable, and why does it exist), then show the syntax;
- use short paragraphs, `##` headings and small fenced examples in the course language;
- say what is special about this language (immutability by default, ownership, null safety…);
- stay under about 600 words: the steps carry the practice.

### Steps: concept, drill and challenge

Steps run in order; each one unlocks when the previous one is done.

```toml
[[unit.step]]
kind = "concept"
id = "kotlin-c1-val-var"
title = "val and var"
points = 5
intro = "A short briefing shown before the step."
body = """
A focused explanation in markdown.
"""

[[unit.step]]
kind = "drill"                  # the learner retypes a complete program, line by line
id = "kotlin-d1-hello"
title = "Hello, world"
points = 10
placeholder_policy = "shown"    # shown | on_demand (target hidden until the learner asks)
prompt = "Type the program exactly as shown."
target = """
fun main() {
    println("Hello, world")
}
"""
line_comments = [               # one per line of `target`, aligned by index ("" to skip)
  "Every Kotlin program starts at main.",
  "println writes a line to standard output.",
  "",
]
explanation = "Shown once the program matches."

[[unit.step]]
kind = "challenge"              # the learner implements a function; hidden tests judge it
id = "kotlin-x1-add"
title = "Add two numbers"
points = 20
instructions = "Implement `add` so that it returns the sum of its arguments."
entry = "add"                   # the function the learner writes; the starter must mention it
starter = """
fun add(a: Int, b: Int): Int {
    TODO()
}
"""
tests = """
// Hidden tests. They are never sent to the learner's editor.
"""

[unit.step.gabarito]            # reference solution, revealed only after the tests pass
solution = """
fun add(a: Int, b: Int): Int = a + b
"""
time = "O(1)"
space = "O(1)"
justification = "One addition, no allocation."
```

Optional step fields: `difficulty`, `install_commands` (package-manager commands shown to the
learner), `run_command` (the CLI command to run the exercise, shown to the learner) and
`dependencies` (extra Cargo dependency lines, Rust only).

### Interactive lessons and both languages of the IDE

A `concept` step can carry a lesson: a list of `[[unit.step.lesson]]` blocks, shown in order in a full-width reader in place
of `body` (the unit then needs no `concepts`). Every block has a `kind` and an `id`, unique in the lesson:

| `kind` | Fields | What it is |
|---|---|---|
| `text` | `md` | Markdown. A `## heading` opens a section of the lesson's index. |
| `note` | `tone` (`key`, `tip`, `warning`), `md` | A highlight. |
| `run` | `code`, `output`, `note` | A whole program that runs and writes exactly `output`. The learner can change it and run it. |
| `fail` | `code`, `error`, `note`, `fixed` | A program that does **not** compile (or stops), and text its error contains (`E0382`). `note` says how to read it, shown after running it; `fixed` is the same program, corrected. |
| `trace` | `code`, `frames` | The program step by step: each frame has the `line`, a `note`, the `stack` (`name`, `value`, `to`, `state` = `live`, `moved` or `dropped`) and the `heap` (`id`, `value`). `to` names a heap cell or another variable. |
| `ask` | `question`, `code`, `options`, `answer` (from 0), `why` | A question to think about; `why` shows once it is answered right. |
| `table` | `head`, `rows` | A comparison, or the summary. |

**Every text is `{ en = "…", pt = "…" }`** (a plain string is English only): the IDE shows its active language, English or
Angolan Portuguese, and English where there is no translation. The course is translated with `[pt]` (`title`, `summary`, `overview`), the unit and the steps with `[unit.pt]`
(`title`, `intro`, `concepts`) and `[unit.step.pt]` (`title`, `intro`, `body`, `prompt`, `explanation`, `instructions`), and
the reason of a reference solution with `justification_pt` next to `justification`. Code is not translated.

A challenge of a lesson unit asks for thinking rather than copying. It can say its `task` (`write`, the default, `fix` or
`complete`), give `hints` (a list of texts, revealed one at a time) and `forbid` what the answer may not use
(`forbid = ["clone"]`). It is a text match outside comments and string literals, so list the spellings you mean; it is
a reminder of what the challenge asks, not a guarantee. An answer that uses one is refused before anything is compiled.

The programs are **proven**: `dxt plugin test` runs each one with the real toolchain. A `run` that writes something else, a
`fail` that works or fails with another error, a `fixed` or a `trace` that does not run, all fail the course. The reference
solution may not use what the challenge forbids. Programs run where the course is graded (its devcontainer, with
`dxtutor-grade` 0.9.0 or later; an older image says that the course must be updated and prepared again).

A good lesson starts from a problem the reader knows, shows the error before the rule, uses one running example (the Rust
lessons follow a shop in Luanda) and ends in a table. `courses/rust` (every unit, `u1-hello` to `u26-recursion-dp`
and the database units `udb1` to `udb6`) is the model. A lesson whose programs need a crate declares it in the concept step's `dependencies`,
as a challenge does (the database lessons use `rusqlite` and `r2d2`).
`courses/go` (every unit) is the same format in Go: the lesson programs are `package main`, the
challenges `package student` with `go test`. `courses/python` (every unit) is the
same in Python: the lesson programs run with `python3`, the challenges are graded by hidden `unittest` cases.
`courses/typescript` (every unit) is the same in TypeScript: the lesson
programs run with `node --experimental-transform-types`, so a type error is explained in the text (Node.js strips the
types without checking them; Node.js 26 no longer has the option, so there an `enum` or a `namespace` is refused and the
rest runs without it) and the programs that fail on purpose fail at run time; the challenges are graded by hidden
`dxt.test` cases.
`courses/java` (`java-u01-hello` to `java-u34-recursion-dp`) is the same in Java: the lesson programs run with
`java Main.java`, so a compile error stops the whole program before any line runs, and the challenges are graded by
hidden `test(...)` cases.
`courses/csharp` (`cs-u01-hello` to `cs-u34-recursion-dp`) is the same in C#: the lesson programs are top-level
statements compiled with the SDK's own compiler, so a compile error stops the whole program; the challenges hold only
types and are graded by hidden `Test(...)` cases.
`courses/kotlin` (`kt-u01-hello` to `kt-u34-recursion-dp`) is the same in Kotlin: every lesson program has its own
`fun main()` and is compiled whole, so a compile error stops it before any line runs; the challenges hold only functions
and classes, with no `main`, and are graded by hidden `test(...)` cases.
`courses/cpp` (`cpp-u01-hello` to `cpp-u28-recursion-dp`) is the same in C++: every lesson program is a whole file
with its own `main`, built with `g++ -std=c++20`, and a cited error leaves out the quotation marks, because the compiler
changes them with the language of the system; the challenges have no `main` and are graded by hidden `TEST(...)` cases.
`courses/sql` (`sql-u01-hello` to `sql-u28-analytics`) is the same in SQL: every lesson program starts from an
empty SQLite database in memory, so it creates its own tables, and each `SELECT` prints its column names and then its rows,
separated by `|`; start each statement on a new line. The challenges are graded by hidden `unittest` cases.
`courses/swift` (`sw-u01-hello` to `sw-u34-recursion-dp`) is the same in Swift: a lesson program is a `main.swift`
with top-level code, built with `swiftc -O -swift-version 6`. A warning is printed before the output, so a program to run
must compile without any; and in an optimised build a trap (a range backwards, an index out of bounds) stops the program
without a message, so cite compile errors. The challenges hold only declarations and are graded by hidden `test(...)` cases.
`courses/django` (`dj-u01-views` to `dj-u09-reviews`) is the same for a framework: a lesson program is one Python file
that configures Django itself (`settings.configure(...)`, then `django.setup()`), and a program with models declares itself as
an app with `INSTALLED_APPS=[__name__]`, without which the way back of a `ForeignKey` does not exist. Each unit has two
one-file challenges, graded by hidden `unittest` cases, and ends in a project step graded with `python manage.py test`.
`courses/dxjs` (`dxjs-u01-signals` to `dxjs-u12-app`) is a framework that comes with the course: a lesson
program is one TypeScript file that imports `@dxjs/core`, which the `[support]` files provide; one that draws a page
starts with `import "@dxtutor/dom"`. The bundle is minified, so an
error cites short names (`t.fn is not a function`): run the program before you write its `error`.
`courses/seiva` (`sv-u1-domain` to `sv-u7-module`) is a framework that compiles with the course: a lesson does **not** take the
shared `[build]` dependencies, so it repeats, in its own `dependencies`, the lines that its programs import.

### Project steps: several files

A challenge can be a small project instead of one function: a `project` table replaces
`starter`, `tests` and `gabarito`. This is what framework and tool courses need (a package of
modules, a manifest and its config).

```toml
[[unit.step]]
kind = "challenge"
id = "shop-p1-cart"
title = "A cart that charges VAT"
points = 30
instructions = "Implement `with_vat` in `shop/prices.py` and `total` in `shop/cart.py`."
entry = "total"                       # optional; fills the {entry} placeholder

[unit.step.project]
main = "shop/cart.py"                 # opened first; must be an editable starter file
readonly = ["shop/__init__.py", "shop/config.py"]   # shown, never changed
explanation = "Why the solution is shaped this way (markdown, shown after a pass)."

[unit.step.project.starter]           # path → content: what the learner starts with
"shop/__init__.py" = ""
"shop/config.py" = '''
VAT = 0.14
'''
"shop/prices.py" = '''
def with_vat(amount):
    raise NotImplementedError
'''
"shop/cart.py" = '''
def total(items):
    raise NotImplementedError
'''

[unit.step.project.tests]             # hidden: never sent to the app
"test_shop.py" = '''
import unittest
...
'''

[unit.step.project.solution]          # the reference solution: editable files as they should end
"shop/prices.py" = '''...'''
"shop/cart.py" = '''...'''
```

The rules (checked by `dxt plugin validate` and again by the evaluator):

- Paths are relative, use `/`, and each segment is made of `A–Z a–z 0–9 . _ - + @` (no `..`,
  no empty or `.` segments, at most 10 levels). A path can't be both a file and a folder.
- `main` and every `solution` path must be editable starter files; `readonly` paths must be
  starter files; hidden test files must not also be starter files.
- `starter`, `tests` and `solution` can't be empty. At most 64 files (starter + tests),
  256 KiB per file and 2 MiB in all.
- A project step has no `starter`, `tests` or `gabarito` of its own.

When the learner submits, the app sends every editable file. Missing ones count as their
starter version, and read-only files always use the course's copy. A read-only or unknown
file in a submission is refused. The evaluator writes the learner's tree and the hidden test
files into a fresh folder and runs the language's **project test command**. Exit 0 means the
step passed. The reference solution files are revealed only after a pass.

Project steps are graded only for languages whose evaluator can run a project:

- **Rust:** without a `Cargo.toml` in the tree, the tree is the `student` crate (`src/lib.rs`
  and its modules from the starter, hidden tests in `tests/`) and dxtutor writes its `Cargo.toml`
  with the step's dependencies. With a root `Cargo.toml` it is a **workspace** of several crates: it
  must declare `[workspace]` and no `[workspace.dependencies]` table — dxtutor appends that from the
  step's dependencies, and each member names the ones it uses with `{ workspace = true }` — and the
  tests run with `cargo test --workspace`.
- **Python:** `python3 -m unittest discover -s . -t . -p 'test*.py'`, so the hidden tests are
  `test*.py` files (in a folder, the folder needs an `__init__.py`), and a test file that
  defines no test fails.
- **TypeScript:** every hidden `*.test.ts` file (outside `node_modules`) runs with
  `node --experimental-transform-types --test` (without the option on a Node.js that no longer has it), so the tests use `node:test` and
  `node:assert/strict` and import the learner's files with their extension
  (`import { total } from "./src/cart.ts"`). A step with no `*.test.ts` file fails. The
  evaluator writes `package.json` with `{"type":"module"}` unless the step has one.

A custom descriptor can add one with `project_test_cmd` (see the top of
`crates/tutor-eval/src/plugin.rs`).

### Support files: shared by every step

Some courses need files that belong to no step: a library that is not in a public registry,
a test environment, a shared configuration. Instead of copying them into every step, the course
declares them once, in a `[support]` table (before the first `[[unit]]`): the path where the
evaluator writes the file → the file in your plugin.

```toml
[support]
"node_modules/.dxjs/dxjs.js" = "support/dxjs-1.3.0.js"
"node_modules/@dxjs/core/package.json" = "support/core/package.json"
"node_modules/@dxjs/core/index.js" = "support/core/index.js"
```

- They are written next to the files of **every** drill, challenge and project step, after
  them. A support file never replaces a step's file, and a step's file never replaces a support
  file: a clash is an error (`dxt plugin validate` reports it for project steps).
- Both sides use the project path rules above. The plugin file must be a regular UTF-8 text
  file inside the plugin (no symbolic links). At most 64 files, 2 MiB each and 4 MiB in all.
- Keep them out of folders named `node_modules` in your repository: those are skipped on
  install. Map them to `node_modules/…` in the work folder instead, as above.
- They are never sent to the app. Only languages graded by a descriptor write them; the native
  Rust and Go runners refuse a course that has them.

The official Dxjs course uses them to grade offline against the real dxjs 1.3.0
([`courses/dxjs/support/`](../../courses/dxjs/support/README.md)).

### Shared dependencies: `[build]`

A framework course compiles every step against the same libraries. Declare them once, at the top
of the course, instead of repeating `dependencies` in every step:

```toml
[build]
prepare = true        # the dependencies are installed once, in the course's image; grading is offline
timeout_secs = 240    # wall-clock limit of each build/test of this course (10–1800; 0 = default)
dependencies = [
  'seiva = { ${seiva}, default-features = false }',
  'seiva-testing = { ${seiva} }',
  'tokio = { version = "1", features = ["rt", "macros"] }',
]

[build.vars]
# The source of a library in ONE place: switching to crates.io is changing this line.
seiva = 'git = "https://github.com/ngolacloud/seiva", tag = "v0.2.0"'
```

- `${name}` in any dependency line (the course's or a step's) is replaced by `[build.vars]`; an
  undefined name makes the course invalid.
- Every drill and challenge compiles with the course's lines plus its own `dependencies`.
- `prepare = true` (Rust and Python courses): grading **never** uses the network. The dependencies live in the
  course's image: its `.devcontainer/` installs exactly these lines (a Rust course compiles them once and sets
  `DXTUTOR_CARGO_SEED`, see «Testing the content with the real evaluator»). Building that image is the one step
  that downloads, and the learner approves it — «Prepare course» in the app, or `dxt plugin prepare <folder>`.
  The grader takes these lines out of the course it reads (they are already in the image), so each grading only
  compiles, offline, within `timeout_secs`. Until the image is built, grading answers `COURSE_NOT_PREPARED` and
  says what to do.
- The dialog that asks to prepare a course lists the base images of its container (name, tag and digest) before
  the command: learners see what a course pulls in.

**Python courses (pip).** A dependency line is a `requirements.txt` line, **pinned and hashed**,
and every package the course needs must be listed, its dependencies included:

```toml
[build]
prepare = true
timeout_secs = 120
dependencies = [
  'Django==5.2.19 --hash=sha256:5965d974a5218a2b68a11dd1276434707f23886525c23f0598eccedaf4f4ca00',
  'asgiref==3.12.1 --hash=sha256:fe386d1c2bff7259ea95929266d12a8cf9a8b5a1c2598402967d8792e7a7c094',
  'sqlparse==0.6.1 --hash=sha256:3be5a72d04c873d690d7c6dedd33d6fae2ef82759881ceec02fc2efd0cba564f',
]
```

- Only `name==version --hash=sha256:<64 hex>` (one or more hashes) is accepted: no ranges, extras,
  markers, URLs, paths, `-e`, `-r` or index options. Take the hash of the wheel from PyPI
  (`https://pypi.org/pypi/<name>/<version>/json`, the `digests` of the `py3-none-any` file).
- The course's image installs the same lines with `pip install --require-hashes --only-binary=:all:` (wheels
  only: no `setup.py` runs); a package that is not pinned, or whose file does not match its hash, makes pip
  refuse and the image does not build. `courses/django/.devcontainer/requirements.txt` is checked against the
  course's lines by a test.
- A project step with a `manage.py` at its root is graded with Django's runner, `python manage.py test` (the
  official Django course, `courses/django/`).
- Without `prepare = true`, a Python course cannot declare `dependencies` (nothing would install
  them).

### Tool courses graded by checks: `language = "yaml"`

A tool course whose exercises are configuration files (Kubernetes manifests, Delonix manifests,
compose files) is written in **`yaml`**: no test language, but declarative **checks**. Every challenge
is a project step, and its hidden files contain a `checks.toml`:

```toml
[unit.step.project.tests]
"checks.toml" = '''
[[run]]                                      # optional: an allow-listed offline command
cmd = ["kubectl", "kustomize", "overlays/prod"]
save = "rendered.yaml"                       # its stdout becomes a file the checks can read
message = "kubectl kustomize overlays/prod must build."

[[check]]
file = "rendered.yaml"                       # a learner file, a hidden file or a saved output
doc = { kind = "Deployment", name = "prod-web" }   # picks ONE document of a multi-document file
path = "spec.template.spec.containers[name=web].image"
equals = "nginx:1.27.3"
message = "The overlay pins the image to nginx:1.27.3."   # what the learner reads when it fails
'''
```

- **Paths**: `a.b[0].c`, `items[*].name` (every element), `containers[name=web]` (the element whose
  `name` is `web`), `labels["app.kubernetes.io/name"]` (a key with dots or slashes). With `[*]` or
  `[field=value]` the assertion holds for every value found, and fails if there is none.
- **One assertion per check**: `exists` (true/false), `equals`, `one_of`, `matches` (a regex),
  `contains` (substring, list element or sub-mapping), `only_keys` (catches misspelt fields), `len`,
  `min_len`, `is` (`string`, `integer`, `number`, `boolean`, `mapping`, `sequence`), `same_as`
  (equal to another path), `among` (one of the values of another path, across every document its
  `doc` selects), `selects` (a label selector whose labels all appear in another mapping) and
  `doc_count` (with an empty `path`). The reference of `same_as`/`among`/`selects` is
  `{ file?, doc?, path }`, the same file by default.
- **Commands** run only from dxtutor's allow-list, without a shell, with a clean environment and an
  empty temporary `HOME` and `KUBECONFIG`: `kubectl kustomize <dir>`, `delonix manifest render -f
  <file>` and `delonix compose config -f <file> -p <project>` — each one proven not to touch the
  network, a cluster or the container engine. `expect = "failure"` checks that a tool refuses an
  input; `output_contains` checks its output. Anything else (`kubectl apply`, even with
  `--dry-run=client`, which asks the API server for its schema) is refused when the plugin is
  validated. A kustomization that points at the network or uses Helm, a compose port without a host
  port and a compose file with `$` interpolation are refused before running.
- A missing tool is an error that says what to install, never a failed or passed step.
- Drills are YAML files too: running one checks that it parses and lists its documents.

#### Live checks on the practice cluster (`[[live]]`)

A Kubernetes step can also be checked **live** (the official course's units 12–18): the learner's
manifests are applied to a fresh namespace of the **practice cluster** — a one-node Kubernetes that
dxtutor creates on the learner's machine with Delonix (`delonix cluster create`, kind mode), with its
own Delonix storage and kubeconfig, never the learner's contexts (on a Mac it runs in Delonix's Linux
machine, which has to be running: `delonix machine init`) — and verified with read-only
queries. A course with a `.devcontainer/` grades in its container, which has no cluster: the grader
sends each `kubectl` to the IDE, which checks the command, the namespace and the manifest again and
runs it. The course declares the images its live steps use, each pinned by digest; «Prepare course»
(`dxt plugin prepare`) downloads them once, with the node image that dxtutor pins (a course never
chooses it), and checks each digest:

```toml
[build]
prepare = true
dependencies = ["docker.io/library/nginx:1.27.5-alpine@sha256:<64 hex>"]   # registry/repo:tag@digest
```

```toml
[[live]]                                     # in order; the first failure stops the rest
cmd = ["kubectl", "apply", "-f", "deployment.yaml"]
message = "The API server must accept your Deployment."

[[live]]
cmd = ["kubectl", "rollout", "status", "deployment/web", "--timeout=120s"]
message = "The Deployment must roll out."

[[live]]
cmd = ["kubectl", "get", "endpointslices", "-l", "kubernetes.io/service-name=web", "-o", "json"]
until = { path = "items[0].endpoints", len = 2 }   # repeat until it holds (an assertion, no file)
timeout_secs = 45
save = "slices.json"                          # read by the [[check]]s below, which run afterwards
message = "The Service must have 2 endpoints."
```

- **Allowed live commands** (anything else is a validation error): `kubectl apply -f <file of the
  step or saved output>`, `kubectl get <type>[/<name>] [<name>] [-l <selector>] -o json|yaml`, `kubectl
  rollout status|undo|history <deployment|statefulset|daemonset>/<name>`, `kubectl wait
  --for=condition=<Cond>[=true|false] <type>/<name>` and `kubectl logs <pod>|<type>/<name> [-c
  <container>] [--previous]`; waits take `--timeout=<n>s` (≤ 300). No `exec`, `port-forward`,
  `create`, `delete`, `patch`, `scale` or `config`; `--kubeconfig`, `--context`, `--namespace`/`-n`,
  `-A`, `--server`, `--token` and `--as` are the grader's. Types: the namespaced workload, service,
  configuration and policy kinds only (no nodes, namespaces or cluster RBAC).
- **What an `apply` may create** (checked before it runs): only namespaced kinds (Pod, Deployment,
  ReplicaSet, StatefulSet, DaemonSet, Job, CronJob, Service, ConfigMap, Secret, ServiceAccount,
  PersistentVolumeClaim, LimitRange, ResourceQuota, PodDisruptionBudget, NetworkPolicy,
  HorizontalPodAutoscaler), without `metadata.namespace`, host namespaces, `hostPath`, `hostPort`,
  privileged containers or added capabilities, and only the course's prepared images (`:latest` and
  `imagePullPolicy: Always` are refused: the cluster never pulls while grading).
- `[[check]]`s that read a live `save` run after the live entries; the others run first, and if one
  fails the cluster is not touched. A `[[run]]` output (a hidden kustomization that changes the
  learner's Deployment) can be applied by a later `[[live]]`.
- A step with `[[live]]` needs `[build] prepare = true`. Without Delonix or kubectl on the machine,
  the step says what is missing; `dxt plugin test` skips live steps with that reason and still tests
  the offline ones. The cluster stays after the test (it stops after 20 minutes without use);
  `DXTUTOR_PRACTICE_CLUSTER_DIR` puts its state elsewhere.
- `dxt plugin validate` checks every `checks.toml` (form, paths, assertions, allowed commands, files
  that exist); `dxt plugin test` prints the version of each tool the course uses.

#### Programs in a Kubernetes lesson

In the Kubernetes course (`subject = "kubernetes"`, `dxtutor-grade` 0.13.0 or later) a program of a lesson is one text:
the manifests, then other files and commands, each after a `### ` line:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: menu
spec:
  containers:
    - name: menu
      image: nginx:1.27.5-alpine

### $ kubectl apply -f app.yaml
### $ kubectl wait --for=condition=Ready pod/menu
### $ kubectl get pod menu -o jsonpath='{.status.phase}'
```

- What comes before the first `### ` is `app.yaml`; `### <path>` starts another file.
- **Without a cluster command, no cluster is used.** With no command at all, dxtutor's own reader looks for what
  Kubernetes would refuse (an unknown field, a wrong type, a selector that misses its Pods) and for what it would accept
  without working (a Service that selects none of the program's Pods, a key that the ConfigMap does not have). If
  nothing is wrong, `kubectl kustomize` builds the files and the output is what would be sent. `### $ kubectl kustomize
  <folder>` builds a folder with a `kustomization.yaml` of the program, and the reader reads the result.
- The reader's messages end by saying that dxtutor read the files without a cluster. A lesson that cites one in a `fail`
  block must not present it as Kubernetes' own words. It knows the kinds that an `apply` may create, `Namespace` and
  `Ingress`; it checks references only between objects of the same program.
- **With a cluster command** (the live commands above) the program runs in the practice cluster, in a fresh namespace
  that is deleted at the end, and the errors are Kubernetes' own. Without the IDE it answers `LIVE_UNAVAILABLE`, and
  `dxt plugin test` skips the step with that reason.
- A lesson's `get` can also have no `-o` (the table) or `-o jsonpath='{…}'`. A `run` block states its exact output, so
  use `jsonpath` there: the table shows ages and generated names. `rollout status` shows only its last line.
- With more than one command, each output has its `$ command` line above it. The first command that fails ends the
  program, except a `rollout status` or a `wait` that is not the last: a lesson can show a bad release and undo it.
- At most 24 files and 24 commands. `dxt plugin validate` reads every program; `dxt plugin test` runs them.

`courses/kubernetes` is the example: programs without a cluster (units 1 to 11) and in the practice cluster (units 12 to
18), two short challenges per unit with their own `checks.toml`, and a project.

#### Programs in a Delonix lesson

In the Delonix course (`subject = "delonix"`, `dxtutor-grade` 0.14.0 or later) a program of a lesson is written the same
way: one text, with other files and commands after `### ` lines.

```yaml
apiVersion: compute.delonix.io/v1beta1
kind: Pod
metadata:
  name: menu
spec:
  containers:
    - name: menu
      image: nginx:1.27.5-alpine

### $ delonix manifest render -f app.yaml
```

- What comes before the first `### ` is `app.yaml`, or `compose.yaml` if it has a `services:` key at the margin.
- The commands are the two of the checks: `delonix manifest render -f <file>` and `delonix compose config -f <file> -p
  <project>`. They read files; nothing is created and the engine is never touched. The same guards apply: a published
  port names its host port, and a compose file has no `$`.
- With no command, every YAML file of the program runs with its own: `compose config` (project `app`) for a compose
  file, `manifest render` for the others.
- The output and the errors are Delonix's own; only the path of the temporary folder is shown as `.`. With more than one
  command, each output has its `$ command` line above it, and the first command that fails ends the program.

### Container courses: `language = "dockerfile"`

The Docker and Podman courses are tool courses written in **`dockerfile`**: drills are Containerfiles
(running one parses it and lists its instructions and stages), challenges are project steps whose
`checks.toml` builds and runs the learner's image **live**, on the container engine of the learner's
machine (Docker or Podman). The grader in the course's container has no engine: it sends each command to
the IDE (`tutor_course_env::practice`), which parses it again, checks the Containerfile against the
images of the course as installed, and runs it with `--pull=never`, `--network=none`, `--cap-drop=ALL`,
`no-new-privileges`, memory, process and CPU limits, names private to the run and a label. Everything a
run creates is removed afterwards; what it did not create is never touched.

The base images are the course's `[build] dependencies`, each **fully qualified, with a tag and a
digest**, and `prepare = true` is required:

```toml
[build]
prepare = true
timeout_secs = 300            # each build
dependencies = ["docker.io/library/alpine:3.24.4@sha256:<64 hex>"]
```

«Prepare course» (or `dxt plugin prepare`) pulls each image by digest into the machine's engine; a build
reads it by digest (`FROM alpine:3.24.4` becomes the pinned name), so it resolves offline and nothing is
ever tagged, pulled or removed while grading. Before every build, a guard refuses a `FROM`
or `COPY --from` that is not a prepared image, a stage or `scratch`, `--platform`, `ADD <url>`,
`RUN --network` (other than `none`), `ssh`/`secret` mounts and heredocs.

Commands (`podman …` or `docker …`, the same grammar; `docker build` always builds Docker-format
images): `build -t <name> [-f <file>] [--target <stage>] [--build-arg K=V]… [--no-cache] [--format
docker|oci] <dir>`, `run [-d] [--rm] [--name n] [-e K=V] [-v <volume>:/path[:ro]] [--mount
type=image,source=<image>,target=/path] [--network none|container:<name>] [-u u] [-w /dir]
[--entrypoint e] [--read-only] [--tmpfs /path] [--cap-add CHOWN|DAC_OVERRIDE|FOWNER|SETGID|SETUID|NET_BIND_SERVICE|KILL]
<image> [args…]`, `volume create <name>`, `exec [-u] [-w] [-e] <container> <cmd…>`, `healthcheck run
<container>`, `image inspect <image>`, `inspect <container>`, `history <image>`, `logs <container>`,
`stop [-t N] <container>`, and the built-in `append <file> <text>` (changes a file between two
builds, to check the build cache). Names you give (images, containers, volumes) are private to the run;
a `run` may only use images built earlier in the step or prepared by the course, and volumes created
earlier. Anything else — host folders, `-p`, host network, `--privileged`, devices, `network create`,
`pull` — is refused when the plugin is validated.

`[[run]]` also takes `retries` (up to 30, one second apart: a server that takes a moment to start),
`output_matches` (regexes) and `output_lacks`; `[[check]]` adds `at_most`/`at_least` for numbers. Save
`image inspect`/`inspect` output (`save = "image.json"`) and check it: `[0].Config.User`,
`[0].Config.Cmd`, `[0].RootFS.Layers` (`len`), `[0].Size` (`at_most`), `[0].Healthcheck` (Podman puts it
at the top level; build with `--format docker` to keep it), `[0].State.Health.Status`.

Two things a run does not do, by design: it publishes no ports (check a service from a second container
with `--network container:<name>`) and creates no user-defined networks. Healthcheck timers are
disabled; run `healthcheck run` yourself (Docker has no such command: the IDE runs the container's test
with `exec`). Graded anywhere but in the IDE, these steps answer `LIVE_UNAVAILABLE`.

**Lessons build and run too** (`dxtutor-grade` 0.12.0 or later). A program of a lesson is one text: the
Dockerfile (the Containerfile in the Podman course), then the other files of the build context and the
commands, each after a `### ` line:

```dockerfile
FROM alpine:3.24.4
COPY menu.txt /menu.txt
CMD ["cat", "/menu.txt"]

### menu.txt
rice and fish

### $ docker run --rm app
```

- `### <path>` starts another file; `### $ <command>` is a command of the grammar above. Words are split
  at spaces and grouped by quotes. There is no shell: use `sh -c '…'` inside the container for `|` or `>`.
- Without a `build`, `build -t app .` comes first; without any command, `run --rm app` follows it.
- The learner sees the output of the commands that show something. A build, a `volume create`, a `stop` and
  a `run -d` that work are silent. With more than one output, each has its `$ command` line above it, and
  the block's `output` includes those lines.
- The first command that fails ends the program: that is what a `fail` block cites. Docker and Podman word
  build errors differently, so cite text that both write (the message of the program that failed).
- An `exec`, a `healthcheck run` or a client with `--network container:<name>` that fails, and `logs` that
  are still empty, are tried again for five seconds, for a container that is still starting.
- At most 24 files and 24 commands. `dxt plugin validate` reads every program; `dxt plugin test` runs them.

`courses/docker` (`dk-u1-images` to `dk-u10-size`) is the example: each unit has two short challenges, which are project
steps with their own `checks.toml`, and ends in a project.

### Odoo modules (`odoo-module`)

A course in the evaluation language `odoo-module` grades Odoo modules: each challenge's hidden
`checks.toml` has an `[odoo]` table instead of commands, and the evaluator builds the commands itself
— a PostgreSQL and an Odoo of the chosen series, both brought by the course's image
(`DXTUTOR_ODOO_HOME`, `DXTUTOR_PG_BIN`), the step's files on Odoo's addons path:

```toml
[odoo]
version = "19.0"                         # a series the course's image brings
install = ["l10n_ao", "dxt_check"]       # folders of the step with a __manifest__.py
test_tags = ["/dxt_check", "/l10n_ao"]   # default: /<module> of each installed module
min_tests = 3                            # "no tests ran" fails too
timeout_secs = 900                       # optional; default: the course's [build] timeout_secs
enterprise = false                       # true: needs the user's Enterprise addons
enterprise_modules = []                  # with enterprise = true: e.g. ["hr_payroll"]
message = "What the learner must fix."
```

The step passes when every module loads, Odoo's `odoo.tests.result` line reports at least
`min_tests` tests with no failure or error, and the Odoo log has **no warning or error** at all (a
native module installs cleanly). Put the checks in a hidden test-only module (`dxt_check`, depending
on the learner's) so the learner's own `tests/` stays theirs. An Enterprise step runs only when
`DXTUTOR_ODOO_ENTERPRISE_<major>` points at the user's Enterprise addons for that series (mounted
read-only); otherwise it is skipped with the reason. The official course (`courses/odoo/`) is
generated from real module files by `scripts/build-odoo-course.py`.

#### Programs in an Odoo lesson

In an Odoo course (`dxtutor-grade` 0.15.0 or later) a program of a lesson is one text: the files of a module, and what to try in it.

```python
from odoo import fields, models

class Dish(models.Model):
    _name = "cantina.dish"
    _description = "Dish"

    name = fields.Char(required=True)

### try.py
dish = env["cantina.dish"].create({"name": "Funge"})
print(dish.name)

### $ odoo 19.0
```

- The module is always called `cantina`. What comes before the first `### ` is its `__manifest__.py` if it starts with `{`, its
  `views.xml` if it starts with `<`, and its `models.py` otherwise; `### <path>` starts another file.
- dxtutor writes the `__manifest__.py` (it depends on `base`, and loads the XML and CSV files in the order of the text) and
  the `__init__.py` files that the program does not have. Write them yourself when they are what the lesson shows, or when the
  module depends on something else.
- `try.py` is not part of the module: it runs in Odoo's console (`odoo shell`) after the installation, and what it prints is the
  output of the program. Without it, the output says that the module was installed; with files in `tests/`, that the tests passed.
- `### $ odoo <version>` chooses one of the versions of the course; with several, the program runs in each one, with the command above
  each output. Without it, 19.0. **Odoo changes between versions**: run each program in all of them, and name the versions when
  it does not work the same in all.
- A run takes about ten seconds per version. Warnings are shown and do not fail the program. An error shows only the lines of
  the module and Odoo's last message.

### Ids

Step ids must be unique across **all** installed courses of the same language, because grading
finds a step by its language and id. Prefix every id with your course or
language id (`kotlin-d1-hello`). Installing a plugin whose ids clash with an installed
course is refused.

## Validation

```sh
dxt plugin validate .            # errors fail; warnings are content advice
dxt plugin validate . --strict   # warnings fail too (use this in CI)
```

The validator checks the manifest fields, that every course parses, that each course's
`language` matches the manifest, that levels and placeholder policies are valid, and that
each step has the fields its kind needs (`body` for concepts; `target` for drills; and
`instructions`, `entry`, `starter`, `tests` and `gabarito` for challenges). It warns when a
course has no `overview`, a unit has no `concepts`, a step awards 0 points, or a starter
doesn't mention its entry function.

The skeleton from `dxt plugin new` includes a GitHub Actions workflow that runs
`dxt plugin validate . --strict` on every push and pull request.

### Testing the content with the real evaluator

```sh
dxt plugin test .                       # every unit
dxt plugin test . --only py-u05         # only units whose id starts with py-u05
```

`dxt plugin test` uses the same evaluator as the app, where the app uses it: in the course's own container
(ADR-0008), offline and with the limits of a real grading. Build the image once with
`dxt plugin prepare <dir>`, then run `dxt plugin test <dir>`. A course without a `.devcontainer/` is not
graded anywhere, so both refuse it. The image needs `dxtutor-grade` 0.8.0 or later to be tested. For every
course:

- every **drill** `target` must run and exit 0;
- every **challenge** is graded twice. Its `gabarito.solution` must pass the hidden `tests`,
  and its `starter` must fail them. A starter that passes means the tests prove nothing.
- every **project step** is graded the same way with file sets: the `project.solution` files
  must pass and the `project.starter` files must fail.

A Rust or Go course with dependencies compiles them once, in its image, because a grading is offline and
has a small `/tmp`. The image then says where they are: `DXTUTOR_CARGO_SEED` is a folder with `Cargo.lock`
and `target/`, and `DXTUTOR_GO_SEED` is a `GOCACHE` (`dxtutor-grade` 0.8.1 or later). `courses/rust` and
`courses/go` show how.

It prints the version of the toolchain it graded with (`graded as typescript with v22.18.0`). Run it before
every release.

## Publishing and versions

1. Bump `version` in the manifest.
2. Tag the commit: `git tag v0.2.0 && git push --tags`.
3. Learners install a fixed version with `owner/repo@v0.2.0`, or the default branch with `owner/repo`.

Installing again updates the plugin in place, and the learner's progress is kept.
Progress is stored per step id, so **don't rename the ids of published steps**. Add new
steps instead.

## Installing

In the app: **Learning Track → Choose what to learn → Course plugins**. Paste a source and
press Install. From a terminal, use `dxt plugin install <source>`. Both write to the same
place, so a plugin installed by one appears in the other.

| Source | Installs |
|---|---|
| `kotlin` | the official course, `github.com/ngolacloud/dxtutor-course-kotlin` |
| `owner/repo` · `owner/repo@v1.2.0` · `github:owner/repo` | a GitHub repository, optionally at a tag or branch |
| `https://github.com/owner/repo[/tree/<ref>]` | the same, as a URL |
| `https://example.org/plugin.zip` | a zip over HTTPS |
| `./folder` · `./plugin.zip` | a local folder or zip (for authors) |

Other commands: `dxt plugin list` and `dxt plugin remove <id>`. Plugins are stored in
`$DXTUTOR_PLUGINS_DIR` if set, otherwise in `~/.local/share/dxtutor/plugins` (Linux),
`~/Library/Application Support/dxtutor/plugins` (macOS) or `%APPDATA%\dxtutor\plugins`
(Windows).

## Security model

- Plugins are **data**. Installing one never runs anything from it.
- Zip entries that escape the plugin folder (`../`, absolute paths) and symlinks are
  rejected or skipped, and size limits apply.
- Challenge tests run later, in dxtutor's evaluator inside the course's container, offline. Only install
  courses you trust, as you would with any code you run.

## Grading support per language

Concept and drill steps work for every language. Challenge steps are graded by dxtutor's
evaluator, which must support the course language:

| Language | Runner | Hidden tests are… | Toolchain |
|---|---|---|---|
| Rust | native | `#[test]` functions (`cargo test`); project steps too (one crate or a workspace) | `cargo` |
| Go | native | `func TestXxx(t *testing.T)` (`go test`) | `go` |
| Python | descriptor | `unittest.TestCase` classes. The test file starts with `import unittest` and `from student import *`, so don't import them yourself | `python3` |
| C++ | descriptor | `TEST(name) { CHECK(…); CHECK_EQ(a, b); }` from a built-in mini framework. The test file `#include`s the student file, so student code has no `main` | `g++` (C++20), `libsqlite3-dev` for SQLite |
| TypeScript | descriptor | `dxt.test("name", () => { dxt.equal(actual, expected); })` (deep equality; tests may be `async`). The student file and tests run as one ES module, so never import the student file, and import anything else under an alias that cannot clash with the learner's names (`import { effect as effectForTest } from "…"`). Project steps: `node:test` files, see above | `node` 22.18+ (found on PATH or via nvm/Volta/fnm) |
| SQL (SQLite) | descriptor | Python `unittest` cases using the prelude helpers `query(setup)` → `(columns, rows)`, `script(setup)` → connection, `connect(setup)` | `python3` (its built-in SQLite) |
| Java | descriptor | the body of a method using `test("name", () -> equal(actual, expected))`, plus `check`, `near` and `assertThrows`. Imports go one per line at the start. The learner's classes are compiled with the tests, so they have no `main` and no `package` | JDK 21 (`java`) |
| Kotlin | descriptor | the body of an extension on the harness: `test("name") { equal(actual, expected) }`, plus `expect`, `near` and `assertThrows<T> { }`. `kotlinx.coroutines` is on the classpath. The learner's code has no `main` and no `package` | `kotlinc` 2.x and a JDK |
| C# | descriptor | the body of a method using `Test("name", () => Equal(actual, expected))`, plus `Check`, `Near` and `Throws<T>`; async lambdas are awaited. The learner's file has only types (no top-level statements) | .NET 8 SDK (`dotnet`) |
| Swift | descriptor | `test("name") { self.equal(actual, expected) }`, plus `expect`, `near` and `assertThrows`; tests may be `async`. The learner's file has only declarations; Swift 6 language mode | Swift 6 toolchain (`swiftc`, also via swiftly) |
| C | descriptor | a `main` that `assert`s (the test file `#include`s the student file) | `cc` |
| YAML (tool courses) | tool evaluator | a `checks.toml` in the project step's hidden files (see «Tool courses graded by checks») | `kubectl` / `delonix` for the steps whose checks run them |

A language without a native runner uses a **descriptor**: a small TOML file that says how
to scaffold the files and which commands run the program, the tests (exit 0 = passed) and
the diagnostics. Built-in descriptors live in `crates/tutor-eval/src/plugin.rs`. You can
drop your own into `~/.config/dxtutor/plugins/<language>.toml` to grade a new language
without rebuilding dxtutor; the format is documented at the top of that file.

If no runner supports the language, the app shows the evaluator's error instead of
pretending the tests passed.

## Contributing an official course

Open an issue in [`ngolacloud/dxtutor-ide`](https://github.com/ngolacloud/dxtutor-ide/issues) proposing the language and an outline
of units. Official courses must pass `--strict` validation, have a `concepts` text for every
unit, and cover Basic, Intermediate and Advanced units.
