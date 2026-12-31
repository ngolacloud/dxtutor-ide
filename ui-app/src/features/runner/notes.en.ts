/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */
import type { FeatureText } from "../../app/notes/types";

export const RUNNER_NOTES_EN: FeatureText = {
  id: "runner",
  title: "RUN: run the project the way it says it runs",
  summary:
    "Ctrl+R (or Ctrl+F5) reads the folder (devcontainer, docker-compose/compose, Delonix (Delonixfile and manifest), Makefile, package.json, Cargo, Go, Django/FastAPI or the team's `.dxtutor/run.json`) and runs the project the way the project itself defines, in a task terminal in the panel. dxtutor does not invent commands: it uses the project's.",
  updated: "2026-12-01",
  actions: [
    {
      key: "tabs:dxRun",
      title: "Run the project",
      where: ["Ctrl+R or Ctrl+F5", "F5, when there is nothing to debug", "editor toolbar “Run”", "Run menu › ▶ RUN the whole stack", "command palette › Run: Run Project"],
      what: "Runs the project with the configuration chosen for this folder. The first time it shows the ways it found (the recommended one first) and remembers the one you pick. Each command asks for approval the first time, and again only if the command or the text that defines it changes.",
      howTo: [
        "Open the project folder and press Ctrl+R.",
        "Choose how it runs (for example, “Docker Compose” or “make dev”); it is remembered for this folder.",
        "Confirm in the dialog, which shows the exact command, the folder and the part of the project file that defines it.",
        "The project runs in a task terminal “RUN · …”: it is interactive, so Ctrl+C inside it also stops it.",
      ],
      flow: [
        "`run_plan(root)` (in Rust, `tutor_eval::runplan::plan`) detects configurations in this order: `.dxtutor/run.json` › devcontainer › Compose (Delonix first when the project has a Delonixfile, manifest or `.delonixignore`; installed engines only) › Delonix manifest › Makefile (`dev`, `run`, `start`, `serve`, `up`, `watch`) › package.json (`dev`, `start:dev`, `start`, `serve`, `preview`) › native (`cargo run`, `go run`, Django, FastAPI, `python3 main.py`). Each one carries the command, the folder, how to stop, the missing tool and a fingerprint.",
        "The choice: yours (remembered per folder) › the `default` in `.dxtutor/run.json` › the only one › it asks.",
        "Approval uses the shared dialog and each start goes to the audit log (`run.start`); without auditing it does not run.",
        "In a devcontainer configuration, the devcontainer session starts first (with the `forwardPorts` published) and the command runs inside it (`exec -it`).",
        "A detached Compose or Delonix (`up -d`, `stack apply`) stays up after the command ends, until you stop it.",
      ],
      tips: [
        "To fix the configuration for the team, write it in `.dxtutor/run.json` (`default` and `configs`).",
        "“Run: Select Configuration…” (command palette, or Run menu) changes this folder's configuration and runs it.",
      ],
      limits: [
        "Desktop app with an open folder only; in the browser, RUN is still the Studio's.",
        "Without the tool (make, docker, delonix, node…) it does not run: the notice says what to install.",
      ],
    },
    {
      key: "runlog:level",
      title: "See the run log (“Run log”)",
      where: ["bottom panel › Run log tab (appears on the first RUN)", "command palette › View: Run log"],
      what: "Shows live the output of what RUN started: that of the task terminal and, in a detached Compose, the logs of each service (`logs -f`), each line with the service and the color of the level the line itself states. Filter by level, service and text; a `file:line` opens the file on that line.",
      howTo: [
        "Press Ctrl+R: the Run log tab opens with the output arriving.",
        "Click “Errors” (or “Warnings”) to see only those; the counts say how many there are.",
        "In a Compose, click a service name to see only its logs.",
        "Click a `src/main.rs:4:5` to open the file on that line.",
        "“Terminal” shows the task terminal, which is interactive (Ctrl+C, answering a question).",
      ],
      flow: [
        "The task terminal hands the output, piece by piece, to the log (`runTask` with `onData`); terminal control sequences are removed, and a progress bar that rewrites itself keeps only its latest state.",
        "In a detached Compose or Delonix, when `up` finishes successfully, RUN runs the `logs -f` of each service the plan gives (`run_plan`), without a terminal (`streamCmd`), and stops them on Stop.",
        "The level is read from the line: JSON (`level`, pino numbers), logfmt (`level=`), `[INFO]`, Python's `ERROR:`, a Rust panic, a traceback, the compiler's `error[E…]:`; a continuation line (the stack) inherits the level of the previous one from the same service.",
        "The log keeps the last 10,000 lines; the tab shows the last 2,000 that pass the filters, adding only the new ones.",
      ],
      tips: ["The number on the tab is the number of errors in this run."],
      limits: ["A line without a level counts as “Info”.", "Per-service logs only exist in a Compose; in a Delonix application RUN does not know the pod names yet."],
    },
    {
      key: "runlog:dev",
      title: "Debug logs (dev/debug mode)",
      where: ["Run log › 🐞 Debug logs", "command palette › Run: Toggle Debug Logs"],
      what: "Turns on or off, for this folder, the variables that the most common tools read to say more: RUST_LOG=debug, RUST_BACKTRACE=1, NODE_ENV=development, LOG_LEVEL=debug, DEBUG=* and PYTHONUNBUFFERED=1. What is running starts again with them.",
      howTo: ["In the Run log, click “🐞 Debug logs”.", "Click it again to go back to normal."],
      flow: ["The variables are added to the plan's (they win) and the audit log line shows them before the command."],
      tips: [],
      limits: ["In a Compose, they only reach the containers if the file passes them on (`RUST_LOG: ${RUST_LOG}` in `environment`)."],
    },
    {
      key: "runlog:status",
      title: "RUN in the status bar and in Services",
      where: ["status bar › ▶ Run", "panel › Services › Run"],
      what: "The status bar says what RUN is doing in this folder: “▶ Run” stopped, “● name” running, “✖ name (code)” when it ended badly. In the Services panel, the Run card shows the last run: the status, the command and the folder, each service with the errors and warnings the Run log counted, and whether the project's ports are listening.",
      howTo: [
        "Click “▶ Run” in the status bar to run the project (the same as Ctrl+R).",
        "While it is running, or after it fails, click it to open the Run log.",
        "In Services, click a service name to see only its logs, or the error count to see only its errors.",
        "“Open” opens a listening port in the browser; “■ Stop” and “▶ Run” stop and run.",
      ],
      flow: [
        "The runner keeps the folder's last run (even after it ends) and summarizes it with the Run log counts; the panel reads that summary on the spot and adds the listening ports from `/proc/net/tcp`.",
        "The status bar and the card follow the output at most 3 times per second; the card is only redrawn while Services is visible.",
      ],
      tips: ["Ctrl+C (code 130) does not count as a failure."],
      limits: ["The counts are for the lines the Run log still keeps (the last 10,000).", "A port only appears if the plan declares it (Compose, devcontainer, `run.json`)."],
    },
    {
      key: "cmd:Debug: Stop",
      title: "Stop what is running",
      where: ["Shift+F5", "command palette › Run: Stop"],
      what: "Stops debugging, if there is a session; otherwise it stops what RUN started: Ctrl+C in the task terminal (and, if it does not exit within 8 seconds, kills it) and, in a Compose or Delonix, the project's stop command (`docker compose down`, `delonix stack destroy`, `make down`).",
      howTo: ["Press Shift+F5."],
      flow: ["The stop command also runs in a task terminal, labelled “RUN · … · stop”."],
      tips: [],
      limits: [],
    },
  ],
};
