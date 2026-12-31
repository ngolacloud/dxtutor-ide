/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */
import type { FeatureText } from "../../app/notes/types";

export const TESTING_NOTES_EN: FeatureText = {
  id: "testing",
  title: "Tests",
  summary:
    "The project's tests run in plain view, in the “Tests” tab of the bottom panel (next to the Terminal): each test arriving with PASS/FAIL/SKIP, the progress, what is happening now, and each failure with its place in the code one click away.",
  updated: "2026-12-22",
  actions: [
    {
      key: "live:open",
      title: "“Tests” tab: the live run",
      where: ["bottom panel › “Tests”", "command palette: “Tests: Run All (live)”", "“Accept & test” in the Explain / Code review panel", "Co-Dev's run_tests"],
      what: "Runs the project's test suite and shows it happening: the status badge, the segmented progress bar (green passed, red failed, yellow skipped; animated while running), the pills with the counts and the pass rate, the time, the “Now” strip with the test in progress, and the list by suite (each with its own mini bar) with each test's duration. Failures come open, with the `file:line` location and the detail, expected and actual highlighted.",
      howTo: [
        "Run the tests from the command palette (“Tests: Run All (live)”) or with “Accept & test”; the tab opens on its own.",
        "Watch the tests arrive; the “All”, “Failed”, “Passed” and “Skipped” filters (with counts) choose what the list shows, and “Output” shows the tool's output as it is.",
        "The arrow to the left of a failure opens and closes its detail.",
        "Click a test (or the failure location) to open the code in the editor on that line; with the keyboard, Tab to the line and press Enter.",
        "“Stop” kills the run (child processes too); “Run again” repeats the same request.",
      ],
      flow: [
        "It saves the editor to disk and runs the test command detected in the project, in the open folder, with the output arriving line by line (`run_shell` → `proc-line`).",
        "In a Python project, it uses the interpreter of the folder's virtual environment (`.venv`, otherwise `venv`); without a virtual environment, `python3` (on Windows, `python`). A command written in `.dxtutor/commands.json` runs as it is.",
        "go runs with `-v` and pytest with `-v` (so each test is reported); cargo, unittest, vitest and jest run as they are.",
        "Each line feeds `domain/live.ts`: the phase (building, running), how many tests there are (“running N tests”, “collected N items”, pytest's percentage), each test and the detail block of each failure, with the location read by `domain/test-report.ts`.",
        "Whoever asked gets the result at the end (passed/failed and the output), as with the backend's `run_tests`; Co-Dev receives the same as before.",
        "Opening a test: the failure location, otherwise where it is defined (`fn`, `def`, `func`, `it(`/`test(` with the name).",
      ],
      tips: [
        "One run at a time: asking for another stops the previous one.",
        "With no test in the list and the badge red, it did not build or the command failed (the program is missing, or pytest): what it said appears below.",
      ],
      limits: [
        "Desktop app with an open folder only.",
        "It runs on the host (not inside the container session, as the backend's run_tests does when there is one).",
        "Co-Dev's v2 agent runs tests in the backend; those do not appear live here yet.",
      ],
    },
    {
      key: "filter",
      title: "“Testing” pane: the summary and the filters",
      where: ["activity bar › Testing"],
      what: "Above the discovered tests, a summary card gives the verdict at a glance (“All 12 passed”, “2 of 12 failing”, “Running…”), with the passed/failed/skipped/not run segmented bar, the pills and the pass rate. Each file has its own mini bar; the running test is highlighted and spinning. The real runners show the same summary per run and per suite, and the history has the pass rate with its trend and the slowest tests with a duration bar.",
      howTo: [
        "The card's “All”, “Failed” and “Passed” filters choose what the lists show (the discovered tests and the runner results).",
        "“Last suite run” opens on its own when it failed; click the title to open or close it.",
      ],
      flow: [
        "The counts come from each test's state (`countStates`) and from each runner's results (`counts`); the bar is an SVG with the fractions from `domain/detail.ts` (`barFractions`), with no styles in the markup.",
        "The filter belongs to the view (`PANE_UI` in the composition); changing the filter only redraws the pane.",
      ],
      tips: ["The rows accept the keyboard: Tab to the test and Enter opens it in the editor."],
      limits: ["The filter is not kept between sessions."],
    },
    {
      key: "runner-coverage",
      title: "Measure test coverage",
      where: ["activity bar › Testing › a runner › the layers button"],
      what: "Runs all the runner's tests and shows what part of the code they ran: the percentage, how many lines (in Go, statements) and the files, with the least covered first.",
      howTo: [
        "On the runner card, click the third button. The test results appear as in a normal run and the coverage sits below.",
        "Click a file to open it on the first line that no test runs; hover over it to see the others.",
      ],
      flow: [
        "`test_run` with the `coverage` scope: the backend adds to the runner command what the coverage tool asks for and reads its report (`tutor_eval::testrun::coverage`).",
        "Rust: `cargo llvm-cov`. Go: `go test -coverprofile`. Python: `coverage.py`. Vitest: `@vitest/coverage-v8` (or `-istanbul`). Jest: its own.",
        "The report goes into a temporary folder; the project gains no files.",
      ],
      tips: [
        "If the button is greyed out, hover over it: it says which tool is missing and how to install it.",
        "The coverage stays visible until the next measurement; the time says when it is from.",
      ],
      limits: [
        "dxtutor does not install the coverage tool.",
        "Only the files the tool includes count: in Python, a file that no test imports only appears if the `source` of the coverage configuration says so.",
        "It does not read Maven and Gradle coverage yet, and the unrun lines are not marked in the editor.",
      ],
    },
    {
      key: "runner-bench",
      title: "Run benchmarks and load tests",
      where: ["activity bar › Testing › a runner with benchmarks › the pulse button", "activity bar › Testing › a k6 script"],
      what: "Shows how long each benchmark takes (criterion in Rust, `go test -bench` in Go) and how much it changed against the previous run. A k6 script appears as a runner of its own and shows the average request time and the p95.",
      howTo: [
        "The button only appears on a runner that has benchmarks. Click it and wait: benchmarks repeat on purpose.",
        "On a k6 script, read the addresses in the dialog before approving: the test sends them real load.",
      ],
      flow: [
        "`test_run` with the `bench` scope (`tutor_eval::testrun::bench`): `cargo bench --workspace --bench '*'`, `go test -run ^$ -bench . -benchmem ./...` or `k6 run`.",
        "It reads criterion's `estimates.json` files, Go's `Benchmark…` lines and k6's exported summary.",
        "k6 asks for approval with the exact command and is recorded in the audit log (`k6.run`), approved or refused.",
      ],
      tips: ["A difference below 5% is not colored: it is usually noise. Close whatever is busying your machine before comparing."],
      limits: [
        "The Go and k6 comparison is against the previous run since the folder was opened; criterion keeps its own on disk.",
        "In Rust only criterion benchmarks are read.",
        "“Watch” and “run all” never run a load test.",
        "A run stops after 30 minutes.",
      ],
    },
    {
      key: "shot-toggle",
      title: "Run Playwright end-to-end tests and see what they left behind",
      where: ["activity bar › Testing › playwright"],
      what: "A project with a `playwright.config` gets a runner of its own. Each test shows the result, the line where it starts and what it left: screenshots open in the pane itself, the trace opens in the Playwright viewer and the video in the system program.",
      howTo: [
        "Run them all on the “playwright” card, or just one with the button on its line.",
        "Click a failed test and then the screenshot name to see it; another click closes it.",
        "“Open the trace” runs `playwright show-trace` in a terminal.",
      ],
      flow: [
        "`test_run` runs the Playwright from the project's `node_modules` with the JSON report (`tutor_eval::testrun::playwright`); the project's configuration rules the rest.",
        "The screenshot comes through the `test_artifact` command, which only reads images inside the open folder.",
      ],
      tips: ["Screenshots, videos and traces only exist if the configuration asks for them (`screenshot`, `video`, `trace` in `use`)."],
      limits: [
        "dxtutor does not install Playwright or its browsers.",
        "“Watch” does not run end-to-end tests: they take long and may need a server.",
        "Running a single test runs it in all the browsers of the configuration.",
        "It does not read Cypress yet.",
      ],
    },
    {
      key: "runner-tag",
      title: "Run only the tests with a tag",
      where: ["activity bar › Testing › a runner with tags"],
      what: "Below the runner command the project's tags appear; clicking one runs only its tests.",
      howTo: ["In Playwright, mark the test with `{ tag: \"@slow\" }` or `@slow` in the title.", "In pytest, declare the marker in `markers`, in the configuration."],
      flow: ["`test_run` with the `tag` scope: `playwright test --grep` or `pytest -m`. The backend refuses a tag the runner does not have."],
      limits: ["pytest markers only appear if they are declared in the configuration.", "cargo and Go have no tags."],
    },
    {
      key: "watch",
      title: "Watch: run the tests when files change",
      where: ["activity bar › Testing › “Watch”"],
      what: "When on, it runs the affected tests whenever a project file changes on disk: an editor save, a change by Co-Dev, a command in a terminal or a branch switch.",
      howTo: ["Turn on the switch below the runners. It stays on until you turn it off or open another folder."],
      flow: [
        "`test_watch` starts the watcher (`tutor_eval::testrun::watch`), which groups successive changes and emits `tests://changed` without the files git ignores.",
        "Each round calls `test_run` with the `changed` scope and those files. What changes during a round waits for the next one.",
      ],
      tips: ["If the tests write files in the project, add them to `.gitignore`."],
      limits: [
        "A file that changes in two consecutive rounds, while the tests run, does not count the second time: it would be the run calling itself. Editor saves always count.",
        "In a folder with more than 5,000 folders (Linux) only editor saves count.",
        "It does not run end-to-end or load tests.",
      ],
    },
  ],
};
