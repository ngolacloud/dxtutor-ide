/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const CODEV_NOTES_EN: FeatureText = {
  id: "codev",
  title: "Co-Dev: the assistant writes in the editor and shows who is working",
  summary:
    'When Co-Dev creates or edits code, it writes it in the editor itself: it opens the file, writes only the lines that change, where they belong (the old ones struck through, the new ones appearing), and at the end you accept or reject each change block with the differences in view. Nothing stays in the file without your "Accept".',
  updated: "2026-12-31",
  actions: [
    {
      key: "codev:slash-spec",
      title: "Specify before the code (/spec)",
      where: ['Co-Dev chat › "/spec …" (or the "/" menu › Specify before coding (requirements and decisions))'],
      what:
        '"/spec" asks Co-Dev for the project specification before any code: first it asks you what only you know (market, currency, audience, one-time sale or subscription, where it runs, personal data and the law that applies, quality targets) and then writes the functional requirements (RF), the business rules (RN), the quality requirements (RNF, per ISO/IEC 25010, with metric and verification), the constraints (RT) and the decisions (ADR). Everything stays in project files, reviewed like code: docs/spec and docs/adr.',
      howTo: [
        'Open the project folder and type "/spec" in the chat followed by what the product is, e.g. "/spec an online store for small shops".',
        'Answer the questions Co-Dev asks, in a single message. Whatever you leave unanswered gets a "?" and shows as a gap.',
        "Review the files it writes in the editor (docs/spec/README.md, requirements.md, business-rules.md, quality.md, constraints.md and the ADRs in docs/adr).",
        'At the end, "/backlog" turns the requirements into issues, each saying which RF it implements.',
      ],
      flow: [
        "The request is the built-in `spec` skill (a `.dxtutor/commands/spec.md` replaces it). The questions go in a single `ask_human` call; Co-Dev stops until you answer.",
        'The specification rules live in Rust (`tutor_board::project::spec`): unique ids in the right file, references that exist, criteria in Given/When/Then, MoSCoW priority, ISO/IEC 25010 characteristic with metric and verification, ADRs with status and the three sections. What is missing and only you know is a "gap", never a guess.',
        "Since toolset 20, the `ide` tool reads the specification: `spec.check` (errors and gaps), `spec.show` and `spec.trace` — for a file, the requirements it implements, the rules they follow, the OTHER requirements that follow the same rules (where a change can break something), the ADRs and the Project issues that name them.",
      ],
      tips: [
        "Two requirements that follow the same rule should both name it: that is how changing the product registry shows that sales may break.",
        'An ADR starts "Proposed"; only a person accepts it.',
      ],
      limits: [
        "Desktop app only, with an open folder and a provider with an agent. A conversation older than toolset 20 does not have the `spec.*` actions: start a new one.",
      ],
    },
    {
      key: "codev:slash-reverse",
      title: "Specify the code that already exists (/reverse)",
      where: ['Co-Dev chat › "/reverse …" (or the "/" menu › Specify the code that already exists)'],
      what:
        '"/reverse" writes the specification of a project that already has code, from the code itself: the product and its context, one document per module, the business rules and the requirements (each with the files where it lives), the architecture in Mermaid diagrams (context and containers) and the quality requirements, constraints and decisions the code shows. It only writes documents (docs/spec, docs/spec/modules, docs/adr); it never touches the code.',
      howTo: [
        'Open the project folder and type "/reverse" in the chat, optionally with what the product is, e.g. "/reverse the billing application".',
        "The first time, Co-Dev shows the plan — the modules, the phases and the estimated cost of what is left, per model — and asks whether to continue, which modules to leave out and what only you know (market, currency, audience, personal data and the law).",
        'Each "/reverse" does ONE phase and stops: review in the editor what it wrote and type "/reverse" again for the next phase (context → modules → rules and requirements → architecture → quality and decisions → review).',
        'What it only deduced gets "Confidence: inferred" and shows as a gap until you confirm it (change it to "confirmed").',
      ],
      flow: [
        "The request is the built-in `reverse` skill (a `.dxtutor/commands/reverse.md` replaces it). When expanding it, the host adds the plan computed from the folder (`tutor_board::project::reverse::plan`, pure): the modules (folders, divided until each can be read in one go), the phases, those already done and the estimate in tokens and dollars.",
        'The finished phases are deduced from the documents that already exist: stopping halfway and typing "/reverse" again continues where it was, with no state kept aside.',
        "The review phase runs `spec.check` on the specification (toolset 20); each inferred item is a gap (`INFERRED`). The diagram in `docs/spec/architecture.md` opens in the Architecture Studio (it imports the Mermaid from a .md).",
      ],
      tips: [
        'In a large project, the modules phase may need several "/reverse" runs: the plan says how many are left.',
        'The ADRs start "Proposed"; only a person accepts them.',
      ],
      limits: ["Desktop app only, with an open folder and a provider with an agent. The estimate is a range, not a promise."],
    },
    {
      key: "codev:turn-diff",
      title: 'See what a Co-Dev turn changed ("N files changed · Open diff")',
      where: ["Co-Dev chat › at the end of the answer of a turn that changed files", 'to the right of the editor › the "Co-Dev turn" panel'],
      what:
        'When a Co-Dev turn changes files, the answer ends with a line that says how many files changed and how many lines came in and went out. "Open diff" opens, to the right of the editor, the list of those files and the differences of the chosen one, with the before and after line numbers; "Side by side" opens the whole file, before and after, in an editor tab.',
      howTo: [
        "Ask Co-Dev for a change and accept the change blocks in the editor.",
        'At the end of the turn, click "Open diff" on the summary line.',
        'Choose a file in the list to see the lines that changed; "Side by side" to see it whole; × closes the panel and the editor goes back to full width.',
      ],
      flow: [
        "Before the first change of each turn the IDE takes a checkpoint of the files (`refs/dxtutor/cp/…`); at the end of the turn (after the Auto mode validation, which may have undone some) it writes the working tree as a git object and compares them: the `turn_diff` event carries the files (created, changed, deleted) and the lines of each.",
        "The diff of a file is requested only when you choose it (`codev_agent_turn_file`): the patch and both versions, always between the checkpoint and the tree of that turn — a later turn that changes the same files does not alter this one's differences.",
        'A stopped turn still gives the "Keep / Discard" bar instead of the summary.',
        "With an agent of your account (ADR-0010 A2e) it is `acp_host` that writes the working tree when the request leaves and when it finishes (`acp_turn.rs`), with no git reference; Co-Dev asks for the result when `agents_acp_prompt` answers (`agents_acp_turn_diff`) and for each file when you choose it (`agents_acp_turn_file`).",
      ],
      tips: [
        "On a turn with many files the list shows up to 300 and says how many were left out.",
        "The git index and your branches do not change: the checkpoint and the turn's tree stay in hidden references.",
      ],
      limits: [
        "Desktop app only and in a folder with git (without git there are no checkpoints). Binary files show in the list without lines; a file over 512 KB does not open side by side.",
        "The differences are those of the folder between the start and the end of the turn: a change you made to a file while the turn was running also shows.",
        'With an agent of your account the summary also shows on a stopped or failed turn, but there is no "Keep / Discard" and no going back: to undo, use Source Control. A file git ignores does not show, and the differences of an already closed conversation no longer open.',
      ],
    },
    {
      key: "codev:slash-debug",
      title: "Find the cause of a bug in the real debugger (/debug)",
      where: ['Co-Dev chat › "/debug …" (or the "/" menu › Debug a bug (in the real debugger))', 'Run and Debug, with the program stopped › "Co-Dev, investigate from here" (also on a panic card)'],
      what:
        '"/debug" asks Co-Dev for the cause of a bug with proof, not guesses: first it reproduces the error (a failing test), then writes two or three hypotheses and proves them in the real debugger — it runs the program or a Rust test, stops at the breakpoints it chooses and reads the stack, the variables and expressions —, states the cause with the proof, fixes in the editor only the lines that change, with a test that failed and now passes, and runs all the tests.',
      howTo: [
        'Open the project folder and type "/debug" in the chat followed by the symptom, e.g. "/debug the cart total comes out wrong with 3 items".',
        'Already debugging with F5? At a stop or a panic, click "Co-Dev, investigate from here": it takes the session you have open, without launching another, in a new conversation (the one you had in view stays as it was).',
        "Follow the work in the Run and Debug panel and in the editor: Co-Dev drives the F5 session you see, and you can take over at any time.",
        "Approve each launch: the program runs outside the sandbox, with your environment, so it always asks, in every mode. In Manual mode you also approve each step.",
        "Review the fix in the editor and accept or reject each change block.",
        "Approve the new launch: Co-Dev launches the same test again with the fixed code and confirms that the wrong value is now right.",
        'At the end, "Open diff" shows what changed and, under "N debugging steps", what Co-Dev did in the debugger.',
      ],
      flow: [
        "The request is the built-in `debug` skill (a `.dxtutor/commands/debug.md` replaces it); it always opens a new debugging conversation, which gets the `debugger` tool (in the desktop app) or, headless and in old conversations, `debug` — other conversations do not have them.",
        'The `debugger` runs each action through the functions behind the Run and Debug buttons (ADR-0020). A `start` of the same test or target, with Co-Dev\'s own session open, closes it, rebuilds and relaunches; the breakpoints it set follow their line if the fix moved it, and each `eval` repeated in the same function comes back with the value from the previous run. Your session is only closed by it if you hand it over with "investigate from here", and only to relaunch the same test or program after the fix (you approve the launch); your breakpoints are not touched.',
        "With `debug`, each call is one run (`tutor_eval::dapprobe`): lldb-dap starts INSIDE the session sandbox (the disk read-only except the project, no network, credentials hidden), sets the breakpoints (with a condition or hit count; `rust_panic` stops where a panic starts), runs and, at each stop up to `max_stops`, saves the stack, the variables (one level) and the expressions; at the end it terminates the program. Once the time is up (60 s by default), or if you cancel, it terminates it too.",
        "A Rust test is chosen by name: the tool builds the test binaries (`cargo test --no-run`, also in the sandbox) and runs only that test. At a stop outside the project (a panic in the library), the variables are read in the first project frame.",
      ],
      tips: [
        "The more precise the symptom (what you did, what you expected, what came out), the faster Co-Dev reproduces it.",
        "Expressions use lldb's C-like syntax: a Rust slice or Vec is read with `v.data_ptr[0]` and `v.length`.",
      ],
      limits: [
        'Desktop app only, with an open folder, a provider with an agent and lldb-dap installed (Co-Dev says if it is missing and uses prints in a test). A conversation older than toolset 22 does not have the tool: "/debug" always opens a new one.',
        '"Investigate from here" on a process you attached to, or on an rr recording, serves to investigate: Co-Dev does not relaunch them, and proves the fix with a test.',
        "Without bubblewrap (macOS, Windows) the run has no sandbox, and the result says so.",
      ],
    },
    {
      key: "codev:slash-pricing",
      title: "Estimate the cost and price of the software (/pricing)",
      where: ['Co-Dev chat › "/pricing …" (or the "/" menu › Estimate the cost and the price of the software)'],
      what:
        '"/pricing" asks Co-Dev how much it costs to build this software and how much to charge for it, with no made-up numbers: it measures the folder (the specification requirements, the Project points and velocity, the lines of code), asks you the missing questions all at once (who pays, the market and currency, how it is sold, the team rates, the margin, the tax, the monthly costs), searches the web only for what you did not give — marked as research, with the page and the date —, and writes the estimate in docs/pricing/estimate.md: the scope, the table of assumptions with the source of each number, the effort, the duration, the cost, the price with and without tax, a subscription if applicable, the risks and a price proposal.',
      howTo: [
        'Open the project folder and type "/pricing" in the chat followed by the context, e.g. "/pricing online store for customers in Luanda, one-time sale".',
        "Answer Co-Dev's questions (for those you do not know, it says what it will assume).",
        'Review docs/pricing/estimate.md in the editor and accept it; the assumptions marked "assumption" are the ones you have to confirm.',
      ],
      flow: [
        "The request is the built-in `pricing` skill (a `.dxtutor/commands/pricing.md` replaces it); it always opens a new pricing conversation, which gets the `pricing` tool (toolset 23) — other conversations do not have it.",
        "The tool only reads: `facts` measures the specification, the Project (it never creates it) and the code; `estimate` does the arithmetic (hours per point as three values through PERT, or from the team velocity; average rate by the share of each role; contingency; margin on price: price = cost ÷ (1 − margin); tax; extra and monthly costs; subscription per customer per month) and returns low / expected / high with the formulas; `check` confirms that each row of the assumptions table states its source: measured, person, research <URL> <YYYY-MM-DD> or assumption.",
        "The rules live in Rust (`tutor_board::project::pricing`): the model never does the arithmetic, it copies it; research without a page or a date, or more than a year old, is flagged.",
      ],
      tips: [
        "With closed sprints, the estimate uses your team's velocity — it is more faithful than guessed hours per point.",
        'Ask for another version in the same chat ("and with 3 people?", "and as a 12-month subscription?"): the IDE redoes the arithmetic.',
      ],
      limits: [
        "Desktop app only, with an open folder and a provider with an agent. Without a Project, the size comes from the specification or from you.",
        "The web search asks you before reading a domain the project does not trust. The result is an estimate: the assumptions count.",
      ],
    },
    {
      key: "codev-backlog:open",
      title: "Generate the backlog and create the Project (/backlog and /project)",
      where: ['Co-Dev chat › "/backlog …" and "/project …" (or the "/" menu › Generate the project backlog)', 'Studio › "Generate backlog & delegate →"'],
      what:
        '"/backlog" asks Co-Dev for the backlog of the open folder: it reads the code, the README and the Studio design, and proposes epics and issues, each with the story, criteria in Given/When/Then, the files it touches (or creates) and the dependencies. The backlog is kept in .dxtutor/backlog.json and shows in the chat. "/project" turns it into the folder\'s Project: method, iteration length and sprints (dependencies first); it is only created when you click "Create the Project" and confirm.',
      howTo: [
        'Open the project folder (it may be empty) and type "/backlog" in the chat followed by the context, e.g. "/backlog a store with orders and payments". In the Studio, "Generate backlog & delegate →" does the same with the components of the design.',
        "Review the backlog on the card (or in .dxtutor/backlog.json, which you can edit).",
        'Type "/project" with the method and the capacity, e.g. "/project scrum, 2-week sprints, 20 points", and review the plan.',
        'Click "Create the Project" (or "Create and approve Ready") and confirm in the dialog. The ready issues get "Work on … with Co-Dev", which implements each one in the files of its scope.',
        'In a project that already has code, Co-Dev separates what is already built (with the evidence: the files and the tests) from what is left. Keep the "Create the N already built straight in Done" box checked to move them to Done; unchecked, they stay in To do with the evidence in the description.',
      ],
      flow: [
        '"/backlog" opens a backlog session of the v2 agent (toolset 11): only these sessions have `backlog_propose` and `project_propose`; the request is the built-in `backlog` skill (a `.dxtutor/commands/backlog.md` replaces it).',
        "`backlog_propose` validates the backlog with the Project rules (in Rust): what is missing goes back to the model, which fixes it; a good one is saved in `.dxtutor/backlog.json` and reaches the chat through the `backlog://proposal` event.",
        "`project_propose` only reads the file and validates the plan; creating is the `project_create_from_backlog` command, which checks that the file has not changed, records it in the audit log and creates everything in a single transaction.",
        'Since toolset 18, a draft issue can carry `done` (files, tests, note): `backlog_propose` checks in the folder that the files exist and that the tests are test files; on creating with `done`, the store checks again, marks the criteria and the DoD and moves the issue to Done as "imported" (it does not count in the cycle time).',
      ],
      tips: [
        'An issue whose title the Project already has is not created again: you can run "/project" again after adding issues to the backlog.',
        "A scope file that does not exist yet goes into the issue request flagged as not existing, to be created.",
      ],
      limits: [
        "Desktop app only, with an open folder and a provider with an agent.",
        '"Create and approve Ready" is for the Product Owner or the Tech Lead (when the team is defined) and only approves the issues that lack nothing else; those waiting on a dependency are left unapproved.',
        "Moving the already built ones to Done is also for the Product Owner or the Tech Lead (when the team is defined). An already built issue never goes to a sprint and only depends on others already built.",
      ],
    },
    {
      key: "codev:hunk-accept",
      title: "Review the changes in the editor, block by block",
      where: ["editor › the bar of each change block (✓ Accept / ✗ Reject / Explain)", "Co-Dev chat › Accept all / Reject all"],
      what: "Each change Co-Dev proposes appears in the file as a change block: the lines going out struck through and the ones coming in written below, at a readable pace. You accept or reject each block; what you accept is written, the rest is not.",
      howTo: [
        'Ask Co-Dev for a change (or use "Review in editor" in the Explain / Code review panel).',
        "The file opens and Co-Dev writes each block in place; you can speed up, pause or keep editing the rest of the file.",
        'On each block: ✓ accepts, ✗ rejects, "Explain" asks why. Ctrl+Z undoes what you accepted.',
        'With several blocks, "Next block" takes you to the next one to decide and outlines it in orange.',
        'The editor follows the writing. If you move away, it stays where you are until Co-Dev moves to the next block or until you click "Back to Co-Dev".',
      ],
      flow: [
        "The v2 agent (desktop) sends the edits already by lines (`edit`, `edit_lines`) and the backend emits the hunks (`hunk_start`/`chunk`/`end`/`review`).",
        "Whoever only has the whole file — the old live chat in Manual/Assisted, the desktop without tools, the Explain / Code review panel — goes through local proposals: the diff gives the blocks (only the lines that change) and the same hunk review shows them; at the end only the accepted ones are written and saved.",
        'A decision about a block whose place has already changed is not applied (it becomes "out of date").',
      ],
      tips: ["Rejecting one block does not lose the others: accept what is useful and ask again for the rest."],
      limits: ["In Auto mode the v2 agent applies without waiting (and validates with the tests at the end of the turn)."],
    },
    {
      key: "codev:agmap-open",
      title: "Agent map",
      where: ['Co-Dev chat › composer bar › "● N agents" chip'],
      what: "The chip counts the agents working right now; clicking it opens the map: the conversation in a card on the left, linked to its agents on the right, each with its state (green running, gray done, red failed), time and tokens. Clicking an agent shows what it was asked, the tools it ran, the report or the last answer, the tokens (input, output, cache) and the cost when the model price is known.",
      howTo: [
        'Ask Co-Dev for a larger investigation; it launches sub-agents (read-only) and the chip becomes "● 2 agents".',
        "Click the chip: the map opens with the conversation's session and its agents.",
        'Click an agent for the details; "Show in chat" goes back to the conversation and "Open Co-Dev run" shows the turn step by step.',
        "Close with ✕, Esc or a click outside the map.",
      ],
      flow: [
        'The v2 agent (desktop) emits the progress of each sub-agent in the same turn event (`codev-agent://event`, `{kind: "subagent", call, step}`: start with the role, each tool, the accumulated tokens); the report arrives in the result of the `task` call.',
        "The map listens to the events of ALL sessions (the conversation only follows its own) and, on opening, asks for the open sessions (`codev_agent_live`): in a sprint, each Co-Dev of an issue shows as an agent, with its sub-agents under it.",
        "The finished agents stay on the map until the session's next turn; the time of those running advances on its own while the map is open.",
      ],
      tips: ["The cost uses Co-Dev's price table; with a model outside it the map shows only the tokens."],
      limits: [
        "Desktop app only (the v2 agent): in the browser the chip stays at zero and the map shows only the conversation.",
        "The text a sub-agent is writing does not show in real time: only the tools, the tokens and, at the end, the report.",
      ],
    },
    {
      key: "codev:codevs-pick",
      title: 'Several Co-Devs at the same time (the "Co-Devs" strip)',
      where: ['Project › issue panel › "Work on it with Co-Dev"', 'Co-Dev chat › "Co-Devs" strip above the conversation', 'agent map › session detail › "Show in chat"'],
      what:
        'Each issue you send to Co-Dev has its own session: starting another issue no longer closes the one running. The "Co-Devs" strip appears when there is more than one session, with one card per Co-Dev ("Co-Dev · DX-12", working / idle / needs your decision, time and tokens); clicking a card shows its conversation. The hunks of a background Co-Dev are only painted in the editor when you open its conversation, and your decisions always go to the session that proposed them.',
      howTo: [
        'In Project, open a Ready issue and click "Work on it with Co-Dev"; then do the same with another issue.',
        'The second opens in another session and the "Co-Devs" strip appears; the first keeps working.',
        'In a folder without git, both work in the same tree: if the scopes cross, the app says in which files and asks whether the issue should wait — with "OK" it stays on the strip ("waits for DX-12") and starts by itself when that Co-Dev closes; with "Cancel" it does not start.',
        "Click a card to see that Co-Dev's conversation (and its hunks in the editor); ✕ closes the Co-Dev (the session ends) and the ✕ of a waiting issue stops waiting.",
      ],
      flow: [
        'The conversation is one per session (`makeAgentChat`): the one in view writes in the chat and the run bar as always; the others write to an off-screen transcript and keep their run (the time, the "stop", the pending decision) until you open them.',
        'In a git repository, each additional Co-Dev works in its own worktree (note "One worktree per Co-Dev"); without git, the `project_scope_overlap` command (read-only) compares the scope of the new issue with that of each issue that has an open session, with the parallel plan rule — and, since all work in the same tree, an issue that collides (or whose check fails) does not start.',
        "Closing a Co-Dev frees its scope: the waiting issues are checked again and those that no longer collide start in the background.",
      ],
      tips: ["With a single Co-Dev nothing changes: there is no strip and the conversation is the usual one.", '"New conversation" restarts only the conversation in view; the other Co-Devs continue.'],
      limits: [
        "An issue holds its scope while its session is open, even when stopped: close it (✕) when you are done.",
        'The "Co-Dev run" tab and the `ctx` in the status bar follow the conversation in view.',
        'The old Tasks board ("Delegate") keeps using the conversation in view.',
        "Next phase: the reviewer and the integration gate (phase 4).",
      ],
    },
    {
      key: "codev:codevs-files",
      title: "One worktree per Co-Dev and the claimed files",
      where: ['Project › issue panel › "Work on it with Co-Dev" (with another Co-Dev open)', 'Co-Dev chat › "Co-Devs" strip › ☰ "Files", ✓ "Commit", ⌫ "Clean up"', 'Co-Dev chat › hunk review bar (the branch, "Show in the editor")'],
      what:
        "When there is already an open Co-Dev, the next issue works in its own git worktree, on its own branch (`feature/dx-12-…`), in a folder outside the project: the files of the two never mix and your working tree does not change. Each Co-Dev claims the files it writes; if another tries to write to a claimed file, it is refused and learns who holds it. That is why overlapping scopes no longer stop anyone from starting: the claims decide.",
      howTo: [
        "With a Co-Dev working, send another issue to Co-Dev. If the issue's branch does not exist yet, choose where it starts from: the current branch, another local branch (to stack the work on top of it), a remote or a tag (closing the list starts nothing).",
        "The approval dialog appears with the exact command (`git -C … worktree add -b <branch> -- <folder> <commit>`), what the worktree gets from your setup and where the branch starts from; approve for it to start (refusing is recorded and the issue does not start).",
        'While the worktree is being created, a card in the bottom right corner shows each step; you keep working. If a step fails, the card shows the error: "Try again" runs the same approved command, "Cancel" does not start the issue.',
        'On the "Co-Devs" strip, its card shows the branch (⎇) and how many files it claimed (hover to see which).',
        '☰ "Files" lists what it changed in the worktree; choosing one opens it read-only, beside how it was when the branch was created.',
        'Its hunks are not painted in the editor (they belong to another tree): review them in the conversation — "Accept all"/"Reject all" — and "Show in the editor" shows the proposal read-only.',
        '✓ "Commit" asks for the message and commits everything the worktree has, on the issue\'s branch (the secret scan runs first; nothing is merged into the main branch).',
        'When you close the Co-Dev (✕), the worktree is removed if it has no uncommitted changes (the branch stays); otherwise it stays on the strip as "kept". Starting the same issue again goes back to it.',
        'When you open the folder, the worktrees left by an earlier run appear on the strip; ⌫ "Clean up" removes a clean one, with approval.',
      ],
      flow: [
        "`codev_worktree_plan` (read-only) says what will run: nothing (the worktree exists, or the folder has no git — then the phase 2 rule applies) or the exact commands; the branch is the one recorded on the issue or the Project's name for it, which gets recorded.",
        "The starting point comes from `git_refs`; the plan is requested again with it (`from`, resolved to the exact commit) and the same `from` goes into the creation. Only a NEW branch asks: an existing branch is used as it is.",
        "`codev_worktree_create` reports each step through the `worktree://progress` event (the `git worktree add`, then each link and copy from the setup); trying again requests the same command, and Rust plans again: if the repository changed in the meantime, it refuses, states the new commands, and nothing runs.",
        "`codev_worktree_create` only runs the approved command and records it in the audit log before and with the result (without auditing, it does not run). The folder is `<app data>/worktrees/<repository>/<issue>` (with a project suffix when the issue belongs to a project inside the workspace: the same key in two projects is two worktrees): outside the project, never in `git status` or in its tools.",
        "The session opens with the worktree (`codev_agent_start` with `worktree`, which the backend finds — never a path coming from the interface): reading, writing, editing, searching, `bash` and `run_tests` stay inside it; the Project, the audit, the roles and the permissions remain those of the folder.",
        "Before each write, the backend claims the file for the session (table `file_claims`, migration 18); if another open session claimed it, the write is refused with the issue and the owning session. What a `bash` changed is also claimed (and a file of another goes to the conversation and the log). Claims are released when the session closes; those of a session that no longer exists are taken over.",
        "Closing a session removes the worktree with `git worktree remove` (never forced) and records it; `codev_worktree_remove` does the same to one that was left, with approval. `codev_worktree_commit` commits in the worktree after the secret scan.",
      ],
      tips: ["With a single Co-Dev nothing changes: it works in your tree, as always.", "An issue with a worktree always goes back to it, even alone: that way nothing left there is lost."],
      limits: [
        "A branch can only be in one worktree at a time: if the issue's branch is in your main tree, switch it to another branch first.",
        "Claims last while the session is open: close the Co-Devs that are done.",
        "Merging the branch into the main one is phase 4 (the reviewer and the integration gate).",
      ],
    },
    {
      key: "codev:set-cat",
      title: "Settings",
      where: ["activity bar gear", "Ctrl+,", "Help menu › Keyboard Shortcuts (opens on Shortcuts)"],
      what:
        "One category at a time: General (language and theme), Models (the services that answer, the keys and the organization's gateway), Co-Dev (autonomy, projects folder and roles), Agents (desktop app only) and Shortcuts (with search).",
      howTo: [
        "Choose the category on the left; in a narrow editor, the categories move to the top.",
        'In Models, each provider is a line with the model and the state: click it to open it, paste the key (it is saved when you leave the field) and click "Test connection".',
        'The server address of each provider is collapsed. Ollama\'s says where it runs (this machine or another) and Co-Dev starts using it; the others\' only serves, for now, "Test connection". It is saved when you leave the field; empty, it goes back to the original (for Ollama, to `OLLAMA_HOST`, if set).',
        'In Co-Dev, "What each mode decides on its own" opens the full autonomy table.',
      ],
      flow: ["`openSettings(category)` opens on the requested category: a key error in the conversation and the welcome steps go straight to the right one. The open category is kept when the page is redrawn."],
      tips: ["Each line says the provider's state (ready, key missing, stopped); open, it says what is left to do. Turning a provider on opens it."],
      limits: ['"Provider for each role" serves for the color and the usage estimate; it does not yet choose the model that answers.'],
    },
    {
      key: "codev:set-cost-preset",
      title: "Cost and performance of Co-Dev",
      where: ["Settings › Cost and performance", '"Agents: cost and quality" tab › "Cost and performance settings"'],
      what: "The parameters that change what Co-Dev spends and how much it works: three profiles (Economy, Balanced, Thorough) and each value on its own. They count for new Co-Dev conversations.",
      howTo: [
        'Choose a profile; or change a single value, and the profile becomes "Custom".',
        "Effort: how much the model thinks before it acts. Lower it for simple tasks.",
        "Limit per turn: Co-Dev stops before a turn costs more than that.",
        "Tool output and summary of the conversation: how much is sent again with each request to the model.",
      ],
      flow: [
        "What you choose goes with the conversation when it starts (`Tuning`) and is saved with it: resuming keeps the same values. What you do not choose keeps the original value.",
        "The limit per turn also counts the sub-agents, and only works with a model whose price is known.",
      ],
      tips: [
        'Change one value at a time and see the effect in "Agents: cost and quality".',
        "Cutting the tool output nearly always saves, but the agent may have to ask for the part that was cut, and that turn costs more.",
      ],
      limits: ["An agent of your account (Claude Code, Codex…) does not use these values: it has its own model and effort, in Settings › Agents."],
    },
    {
      key: "desktop:gateway-settings",
      title: "Use the organization's AI gateway",
      where: ['Settings › Models › "Organisation\'s AI gateway" and the "Gateway" card', "Co-Dev chat › model list (with the Gateway active, the routes)"],
      what:
        "Model calls can go through the organization's gateway, which handles identity, budget, data masking, guardrails and auditing. Co-Dev talks to it as to a provider: a URL, a gateway key and a route in place of the model. When the organization or the project requires the gateway, the other providers are blocked (Ollama on this machine remains, unless the policy forbids it) and Settings say who requires it.",
      howTo: [
        'If the organization has already defined the gateway (/etc/dxtutor/llm.json), the URL is locked; otherwise type the URL and the API (Anthropic or OpenAI) and click "Save".',
        'In the "Gateway" card paste the gateway key (it is kept in the keychain).',
        'Click "Load routes" and choose the route; in the Co-Dev chat, with the Gateway active, the model list shows the same routes.',
        'A project .dxtutor/llm.json that brings another gateway only counts after you trust it in "/commands".',
      ],
      flow: [
        "The policy belongs to Rust (`tutor_llm::gateway`): the organization's file rules, the project's can only tighten, and every model call is checked in the backend (Co-Dev, reviewer, chat, assistant and study); a refused call never leaves the machine.",
        "Settings read it with `llm_policy_status` and the routes with `llm_gateway_routes` (the gateway's `GET /v1/models`, done in the backend: the key never reaches the page).",
      ],
      tips: ['A gateway that does not answer or a refused key show below "Load routes", with the gateway\'s message.'],
      limits: ["Desktop app only.", "The URL must be https (http only for a gateway on this machine)."],
    },
    {
      key: "codev:hx-trust",
      title: "Integrity scan of the project's skills, commands, hooks and MCP",
      where: ['"Co-Dev run" tab › "MCP and hooks" › "Integrity scan"', 'Co-Dev chat › "/commands" (says what is held back and what has findings)'],
      what:
        "A cloned repository may bring skills, commands, hooks and MCP servers that tell Co-Dev what to do. Before they reach the model, dxtutor reads each of their files — and the scripts the hooks and MCP name — looking for prompt injection, reading of secrets or personal data, sends to the network, destructive commands without confirmation and hidden code. A skill or a command with a high finding is held back (the model does not get it) until you trust it as it is.",
      howTo: [
        'Open the "Co-Dev run" tab: each item with findings appears with the file and line of each (a click opens it) and the excerpt, with secrets already removed.',
        'A held-back item has "Review and trust…": the dialog shows all the findings and, if any is high, asks for a reason. The reason goes to the audit log.',
        'Hooks and MCP already asked for trust; their "Trust" now shows the same findings when there are any.',
        "Changing any file of a skill (or a script the hooks name) asks for trust again.",
      ],
      flow: [
        "The rules are Rust's (`tutor_agent::integrity`), line by line; no model decides. A secret read and a send to the network in the same item count as exfiltration (high). A file that cannot be read (link, binary, > 256 KB) is also high.",
        "Trust is the usual one (`~/.config/dxtutor/trusted.json`, SHA-256), with the keys `skill:<folder>` and `command:<name>`; the fingerprint covers all the item's files. `codev_agent_trust` receives the reason and the fingerprint you saw (if the item changed in the meantime, it refuses) and writes to the audit log before and with the result (`codev` / `trust.<type>`); without a record it does not trust.",
        "When held back, `extensions::skills`/`commands` leaves it out: it does not enter the prompt index, the `skill` tool does not read it and `/name` is not expanded (Co-Dev warns why).",
      ],
      tips: ["A medium finding (an `rm -rf target`, a `$GITHUB_TOKEN`) holds nothing back: it is for you to read.", "A line with invisible characters is always high: it shows with ⍰ in their place."],
      limits: ["Desktop app only.", "VS Code extensions (VSIX) are not included: dxtutor does not run their code and the declarative contributions do not reach the model.", "The rules look for known patterns: text that avoids them gets through. It does not replace reading what you trust."],
    },
    {
      key: "codev:hx-mcp-signin",
      title: "Remote MCP servers: sign in with OAuth and review tools that changed",
      where: ['"Co-Dev run" tab › "MCP and hooks" (the lines of each remote server or with pending tools)', 'Co-Dev chat › "/commands" (says which need attention)'],
      what:
        'An MCP server may be on another machine ("url" in mcp.json, Streamable HTTP transport). If it asks for an account, "Sign in" opens the browser on its page and the tokens are kept in the system keychain. And Co-Dev only uses a server\'s tools as it saw them the first time: if a description or a schema changes (or a new tool appears), that tool is left out until you review and approve it.',
      howTo: [
        'Add the server to ~/.config/dxtutor/mcp.json (or to the project\'s .dxtutor/mcp.json, which you have to trust in "/commands"): {"mcpServers": {"docs": {"url": "https://mcp.example.com/mcp"}}}.',
        'Open a conversation: if the server answers that it needs a sign-in, the "Co-Dev run" tab shows "needs sign-in" and the "Sign in" button. Click, confirm in the browser and come back: the next conversation already has its tools.',
        'When a tool changes, the server line shows it with "Review changes": the dialog shows the old and the new description, whether the schema changed and the full definition. Approving pins that definition; the tool is back in the next conversation.',
        '"Sign out" deletes the tokens from the keychain.',
      ],
      flow: [
        "The client is Rust's (`tutor_agent::mcp`): each message is a POST to the url (JSON or SSE), with the `Mcp-Session-Id` and `MCP-Protocol-Version`; a DELETE closes the session. Only https, or http for this machine; never credentials in the URL.",
        "Signing in (`codev_mcp_sign_in`, `tutor_agent::mcp::oauth`): the server's 401 → the resource metadata (RFC 9728) → that of the authorization server (RFC 8414, or OIDC discovery) → dynamic client registration (RFC 7591) when there is no `oauth.clientId` → the authorization code with PKCE S256, the `state` checked, the `resource` (RFC 8707) and the return to http://127.0.0.1:<port>/callback. It goes to the audit log before and with the result.",
        'Tokens are kept in the keychain (account `mcp:<url>`) and no command returns them to the interface; they are renewed before expiring and on a 401. If renewal fails, the server becomes "needs sign-in" — the browser never opens by itself in the middle of a turn.',
        "Definitions are pinned by SHA-256 of the name, description and schema (`tutor_agent::mcp::pins`), in ~/.config/dxtutor/mcp-pins.json — never in the project. Approving (`codev_mcp_approve_tool`) only accepts the definition you saw (the hash) and goes to the audit log.",
      ],
      tips: ["A tool description is an instruction to the model: read it before approving. One that tells it to read files or send data out is not to be approved.", "A server with its own Authorization header (with ${env:NAME}) does not use OAuth."],
      limits: ["Desktop app only.", "A tool that disappears from the server simply leaves; approval applies to new conversations (a resumed conversation continues without the held-back tool)."],
    },
    {
      key: "codev:hx-plugin-fetch",
      title: "Install plugins (others' skills, commands and agents)",
      where: ['Co-Dev › "Co-Dev run" tab › Plugins'],
      what:
        "A plugin in the Claude Code format (.claude-plugin/plugin.json with skills/, commands/ and agents/) is kept in your folder (~/.config/dxtutor/plugins) and serves all projects. What it brings has its name in front — /plugin:command, the skill plugin:name, the agent plugin:name —, so it never hides what belongs to the project or to you. Hooks, MCP servers and programs of the plugin never run.",
      howTo: [
        'Type owner/repo (from GitHub) or a git https:// URL and click "Fetch and review".',
        'If it is a marketplace (.claude-plugin/marketplace.json), the list appears: "Review" on one of them.',
        "The dialog shows what it loads, what is left out, the files reviewed and what the integrity scan found. A high finding asks for a reason. Approving installs it; the next conversation already has it.",
        '"Remove" takes it out.',
      ],
      flow: [
        "`codev_plugin_fetch` clones with `git clone --depth 1 --no-recurse-submodules` into the app folder and returns the manifest, the contents and the integrity report of the files that load (`tutor_agent::plugins::report`). It goes to the audit log before and with the result.",
        "`codev_plugin_install` only installs if the files are the reviewed ones (the fingerprint) and saves it in ~/.config/dxtutor/plugins.json; if a plugin file changes later, it stops loading until you install it again. Audited.",
        "The loaders of skills, commands and agents (`tutor_agent::extensions`) add those of the active plugins below those of the project and yours.",
      ],
      tips: ["A skill or a command is an instruction to the model in ALL projects: read what the dialog shows before approving."],
      limits: ["Desktop app only.", "The hooks, MCP servers and programs of a plugin are left out (the state says so).", "A marketplace plugin that is a command, or a folder outside the repository, is not fetched: the list says so."],
    },
    {
      key: "infra:ask-run",
      title: "Ask Co-Dev from the Infra panel",
      where: [
        'Infra pane › Local › Run › "Ask Co-Dev" (when RUN went wrong)',
        "Infra pane › Environments › the Co-Dev icon of an environment and that of a workload that went down",
        'Infra pane › "Propose" on the line of what is missing (dev container, Compose, manifests, .dxtutor/deploy.json, runbooks, SLO)',
        'Infra pane › at the bottom › "Review the infrastructure"',
      ],
      what:
        "Each ✦ takes to Co-Dev what the panel already knows: what the project declares, where each environment points and what the cluster said about each workload, or the command, the exit code and the errors from the Run log. The questions go right away and change nothing; Co-Dev reads the cluster through the `ide` tool (read-only, with your kubeconfig). What the project is missing it proposes in files you review in the editor before they go in.",
      howTo: [
        "Open a folder in the desktop app and the Infra pane.",
        "In an environment with a workload that went down (or did not answer) the ✦ is lit: click and Co-Dev explains the cause and the fix in the project files.",
        'Below an empty group, "✦ Propose …" leaves the request in Co-Dev\'s composer: complete it if you like and send; what it writes arrives as change blocks to accept or reject in the editor.',
      ],
      flow: [
        "The panel builds the context in the Infra feature domain (`infra/domain/codev.ts`: the summary from `infra_overview`, the environment, the workload, the RUN with the Run log excerpt) and the use case (`infra/application/codev-assist.ts`) asks through the shared `codev.ask`: asking is `explain` and goes right away; proposing is `change` and stays in the composer.",
        "The requests always say never to change the cluster; what changes is a project file, reviewed like any Co-Dev write.",
      ],
      tips: ["The ✦ of a workload does not open the logs (the line opens them); the two together give the question and the evidence side by side."],
      limits: ["Desktop app only.", "The metrics source is not proposed: it needs your Prometheus URL, which only you know."],
    },
    {
      key: "comments:diff-open",
      title: "Comment on lines of a diff for Co-Dev",
      where: [
        'the "Co-Dev turn" panel beside the editor (the "Open diff" at the end of a turn) › hover over a line',
        "editor diff tab (HEAD ↔ working tree, or a proposal) › hover over a line",
      ],
      what:
        "In a diff, as in the editor, each line has a comment button: the comment goes to Co-Dev's composer as a chip with the location (the lines of the new version, or the removed ones of the old) and the diff excerpt, without sending — you gather several and write the request.",
      howTo: [
        "Hover over the line and click the button that appears to its left.",
        "To comment on several lines, with the box open Shift+click another line of the same diff: the comment extends to there (up or down).",
        'Write the comment and click "Add Comment to Chat" (or Ctrl+Enter). Esc, or the trash can, discards it.',
        "In the composer, write the request and send: Co-Dev receives each comment with the diff excerpt around it.",
      ],
      flow: [
        'Both views mark the code lines (`data-dc="type|old|new"`) and the diff (`data-dc-path`, `data-dc-src`); the `comments` feature reads them (`ui/diff-view.ts`), the `application/diff-comments.ts` use case keeps the range and the pure domain `domain/diff-comment.ts` makes the chip and the text (the chosen diff and up to 3 lines on each side).',
        "The comment goes through the shared `codev.ask` (`intent: chat`, `send: false`, context `comment`), like editor line comments.",
      ],
      tips: ["The path is relative to the project root, as the agent uses it; the text says which diff it was (the turn, or the proposal)."],
      limits: ['Only with Co-Dev loaded. The block headers ("@@ …") cannot be commented; switching files in the panel or tabs closes the box.'],
    },
    {
      key: "codev:cc-at",
      title: 'Mention with "@": symbol, test, issue, commit or terminal',
      where: ['Co-Dev composer › type "@"', 'Co-Dev composer › "+" › "Mention a symbol, test, issue, commit or terminal"'],
      what:
        "Adds something from the project to the request without copying it: the code of a function or a type, a test with its last result and output, a Project issue with its criteria, a commit with its diff, or the end of a terminal's output (or what is selected there).",
      howTo: [
        'Type "@" at the start or after a space. The menu follows what you type: "@te" leaves Test and Terminal; "@lexer" also offers the files with that name.',
        "Choose with the arrows and Enter (or Tab); Esc closes the menu and leaves the \"@\" in the text.",
        "In the list that opens, search and choose. A chip stays in the box, with the size; × removes it.",
      ],
      flow: [
        'The `domain/mentions.ts` reads the "@…" to the left of the cursor; `application/mentions.ts` builds the lists over the sources in `infrastructure/mention-sources.ts`: `list_symbols` (Rust, Go, Python) and the declarations of other languages in the files open in the app, the tests the Testing pane knows (`services.tests.known`), `project_load`, `git_log`/`git_show` and the panel terminals (`services.panel.terminals`).',
        "The content is read at the moment of choosing and goes in a `<contexto>` block of the request, at most 40 KB; what a terminal or a commit brings cannot close that block.",
      ],
      tips: ["Failed tests come first in the list.", "The symbol's code is the editor's, including unsaved changes."],
      limits: [
        "The end of a symbol's block is found by indentation: in badly indented code it may come with too much or too little.",
        "A mention does not go with a `/command`: it stays in the box for the next message.",
        "Tests, issues, commits and terminals exist only in the desktop app with an open folder.",
      ],
    },
    {
      key: "codev:cc-open:slash",
      title: 'The "/" commands in the composer',
      where: ['Co-Dev chat › composer › "/" at the start', 'Co-Dev chat › the "/" button on the bar'],
      what:
        'When you type "/" at the start of the box, the list of dxtutor actions and commands appears and, with an agent of your account chosen, also the commands it announces. The chosen command stays in the box as a tag and what you type after it are its arguments.',
      howTo: [
        'Type "/" and keep going: the list filters by the command name and the action text.',
        "Choose with the arrows and accept with Enter or Tab (or with a click). Esc closes the list and leaves what you typed.",
        "For a command, type the arguments after the tag and press Enter to send it. An action without a command (attach, change model…) happens right away.",
        "To remove the tag: Backspace at the start of the text, or its ×.",
      ],
      flow: [
        '`domain/slash.ts` says what is typed between the "/" and the cursor (`slashQuery`), the best matching line (`bestRow`) and the command at the start of a text (`splitCommand`); `ui/composer.ts` draws the list (`slashRows`) without taking focus from the box.',
        "A dxtutor command goes through `handlePrompt`; an agent's goes straight to it (`sendToAgent`), even when it has the name of a dxtutor one. The agent's commands arrive through ACP (`available_commands_update`).",
      ],
      tips: [
        "A command typed in full and followed by a space, or pasted, also becomes a tag.",
        "/plan, /revert, /resume and /commands also have a Portuguese name (/plano, /reverter, /retomar, /comandos). Both work in either language; the list shows the one of the interface.",
        'The "/" button works with text already typed: that text becomes the arguments.',
      ],
      limits: [
        "A project command (`.dxtutor/commands/`) named plan, revert, resume or commands does not run from the box: the dxtutor one answers. Give it another name.",
        "An agent's commands are only known after the first conversation with it; they are remembered.",
        'A "/" that is not of a known command (`/usr/bin`) is text like any other.',
      ],
    },
    {
      key: "codev:cc-opt",
      title: "The model and effort of your account's agent",
      where: ["Co-Dev chat › the model, on the composer bar › the section of the chosen agent"],
      what:
        "With an agent of your account answering (for example Claude Code), you choose the model and the effort level IT announces. The choice applies from the next message and is remembered for that agent.",
      howTo: [
        "Open the model menu: the agent's models come first and the effort below.",
        'If there has not been a conversation with it yet, click "See the models of …": dxtutor starts the agent and asks it, without sending anything to the model.',
        "Choose. The chip on the bar then shows the model and the effort.",
      ],
      flow: [
        "`acp_host` keeps what the session offers (`session/new`, `config_option_update`) and sends it to the page (`acp://event`, `offer`); `agents_acp_options` puts the choice in the open session and returns what was set.",
        "`application/acp-offers.ts` remembers each agent's offer and saves the choice with those in Settings (`agents_options_save`). During a turn the choice waits for it to end.",
      ],
      tips: ["The effort may change with the model: a model without effort makes that line disappear."],
      limits: [
        "An agent that announces no models or effort does not show them: dxtutor does not invent a list.",
        "The agent's mode is not chosen here: it always stays on the one that asks before each edit.",
      ],
    },
    {
      key: "codev:drop-mention",
      title: "Drag files and folders to the composer",
      where: ["explorer › drag a file or a folder › drop it on the Co-Dev composer"],
      what:
        'A file or a folder dropped on the composer becomes a mention chip: Co-Dev reads them before answering (for a folder, it starts by looking at what it contains). Files dropped from outside the app come in as attachments (text or image), as with "+".',
      howTo: [
        "Drag the explorer row to the composer; the box is highlighted while you can drop.",
        'Drop. The chip shows the name (a folder ends in "/"); × removes it.',
      ],
      flow: [
        "The explorer puts its own type on the drag (`application/x-dxtutor-path`, `app/drag.ts`) with the key and whether it is a folder; the composer (`features/codev/ui/composer.ts`) only accepts that type or files, and turns the key into a relative path (`mentionOf`).",
        'In the request, files go under "Ficheiros mencionados" (mentioned files) and folders under "Pastas mencionadas" (mentioned folders).',
      ],
      tips: ["The same file dropped twice stays a single chip."],
      limits: ["Loose text dragged from elsewhere does not become a mention."],
    },
    {
      key: "codev:auto-project",
      title: "Co-Dev creates and opens the project folder, and says when it works without tools",
      where: [
        'Co-Dev chat, with no folder open › a code request ("create a CLI in Rust that…") or a "/backlog", "/spec", "/plan", "/pricing"',
        'Co-Dev chat › the card with the reason › "Choose a model", "Use the agent", "Open Folder…"',
        'Settings › Co-Dev › Co-Dev projects folder › "Change…" / "Use the default"',
      ],
      what:
        "In the desktop app Co-Dev always works in a folder on disk. With no folder open, a code request creates the project folder in your projects folder (with the files the editor already had and the first commit), opens it and the same conversation continues in the agent, with the tools (edit, run commands and tests). A loose question is answered without creating anything. When Co-Dev answers without tools (in the browser, with the old Co-Dev on, a provider without an agent or a model that does not call tools), it says why once per conversation, with the button that fixes it.",
      howTo: [
        "With no folder open, type what you want to build. The card says which folder was created; the explorer shows it and Co-Dev continues there.",
        "Your request is kept in `docs/spec/brief.md`, inside the project and in git, with the secrets masked. Co-Dev writes there what it assumes (Assumptions) and what was decided (Decisions); only you change Request and Answers.",
        'The card says how the project starts and why. Small: one requirement, built now. Product: the specification first, then "/backlog", then the code. In doubt, it asks you before it creates the folder; what you write meanwhile joins the request.',
        'To change it, click "It is a product" or "It is small" in the card: the turn in progress stops and the whole request starts again the other way. What is already written stays.',
        "In a product, at the end of each phase a card says where the project is and proposes the next one: specification, backlog, Project. Click the button to start it in a conversation of its own; none starts by itself. If you close the app and come back, the card shows the same phase.",
        'Once the Project exists, the card shows the project\'s start: the stack accepted, a skeleton that builds, the mandatory checks, the commit, and the checks passing. Each button solves the first one missing and shows first what it writes or runs. "Check again" reads the project again.',
        "While one is missing no production issue starts, in the chat, on the board or in a worktree: the refusal says what is missing. Only the skeleton's issue starts.",
        "What you answer to Co-Dev's questions in those phases is saved in the brief, with the date, and the next phase already knows it.",
        "The first time, the system dialog asks whether Co-Dev may create projects in the projects folder (by default ~/Projects): only that folder is authorized.",
        'For another projects folder: Settings › Co-Dev › Co-Dev projects folder › "Change…".',
        "If the card says Co-Dev answers without tools, click its button: choose a model with tools, turn on the agent, or open a folder.",
        '"/project" without a backlog says that "/backlog" comes first: "Write /backlog" puts it in the composer for you to add the context.',
        'With a folder open, ask "create a new project for…": Co-Dev creates it empty in the projects folder, opens it and continues there. The previous conversation stays with the previous folder (reopen it and use "/resume").',
      ],
      flow: [
        "`agentGateway.missing()` says what the v2 agent lacks (`browser`, `legacy`, `provider`, `folder`); the use case adds `tools` when the model has no native tool calling (`domain/engine-reason.ts`).",
        "Only the missing folder resolves itself: `codev_project_intent` (the light model, or the rule) decides whether it is a project and the name, `codev_project_create` creates the audited folder (S5: `Purpose::ProjectsHome`) and `DXR.open` opens it; the agent gets the request with the IDE context (`domain/auto-project.ts`).",
        'The phase is read from the files and the Project (`codev_project_phase`, the pure rule in `tutor_board::project::phase`), never from the conversation. The button checks it again and sends "/spec", "/backlog" or "/project" in a conversation of its own, which gets the brief (`codev_project::phases::note`). The answers go to the brief through `codev_project_answers`, with the secrets masked.',
        'The size comes in the same call that names the folder (`Intent.size` and `reason`); with no model, or no answer from it, the rule decides (`codev_project/triage.rs`). A product goes to the agent as "/spec <request>"; a "/command" is never sized. Changing it cancels the turn and sends the request again in the same conversation (`resized`).',
        "`codev_project_create` takes the request and writes the brief (`tutor-brief`, ADR-0024 N2); every issue's prompt carries a summary of it, up to 2 KB, the same on every engine, and `spec.check` shows an assumption about a requirement that already exists.",
        'The other reasons are said once per conversation (`makeNoticeOnce`; a new conversation says it again), before the old chat\'s answer; the "/command"s say they run in the agent and why (`whyNot`).',
        '"/project", "/debug", "/reverse", "/compact" and "/mcp" never create a folder (`mayCreateFolder`): they work on what is already open and, with no folder, the card asks you to open one.',
        '"/project" checks `.dxtutor/backlog.json` on the page and on disk (`read_text_file`) before opening the session: without it, it does not spend a model turn.',
        'With a folder open, only the explicit phrase of a new project (`wantsNewProject`: "projecto novo", "nova app", "do zero", "new project", "from scratch") creates another one, empty, beside it (`prepare(…, {beside})`): nothing from the open folder or the conversation goes with it. With Co-Devs working, nothing is created. The agent session keeps the folder it was born in: another open folder is another session, there.',
      ],
      tips: ["The files the old chat wrote in memory are not lost: they go to the new folder on the first request."],
      limits: [
        "In the browser there is no disk: Co-Dev answers and proposes files, without writing them or running anything.",
        'The projects folder is never your whole home folder, and a folder with files is never used for a new project (it becomes "-2", "-3"…).',
        'The choice of size lives in the card: after you close the app, start the specification with "/spec".',
        "A question asked before you close the app and answered after it is not saved in the brief, and neither is one that an agent of your account asks in words, with no card.",
      ],
    },
    {
      key: "codev:engine-acp-toggle",
      title: "Co-Dev in an agent of your account (experimental)",
      where: [
        'Settings › Agents › "Allow the agents of my account"',
        "Co-Dev composer › model chip › Your account (experimental) › the installed agent",
        '"Agents" strip › + Agent › the agent › In the Co-Dev chat',
      ],
      what:
        'With the switch on, a Co-Dev conversation can run in an installed agent that speaks the Agent Client Protocol (Claude Code, Gemini CLI, Codex…), with your account, without an API key in dxtutor. The conversation is the same: the agent\'s text and tools appear in the chat, each file it writes reaches the editor as change blocks (only what you accept goes to disk), permission requests are a question with the whole command and the "Allow" / "Deny" buttons, and its questions are a card with the options (one or several) and "Another answer…". Usage counts against your plan, not as a dxtutor cost.',
      howTo: [
        'The shortest way: "+ Agent", the agent, "In the Co-Dev chat". It turns on the switch and chooses the agent at once.',
        "Or turn on the switch in Settings: the section says which installed agents speak ACP.",
        'In the model chip, choose the agent under "Your account (experimental)": the chip then says "<agent> · your account" and the next conversation runs in it.',
        "On the first message the shared dialog shows the exact command that will run, in the open folder: approve it to start.",
        "To go back to the v2 agent, choose a model in the same menu.",
      ],
      flow: [
        "`routedGateway` (application/acp-engine.ts) chooses the engine when the session starts: with an account agent chosen (`dx2.codevEngine`, only with `dx2.codevAcp`), conversations go to `makeAcpEngine`; after that, each session goes to whoever opened it.",
        "The start: `agents_acp_start` with the catalog line (`acpCommand`), the shared dialog and the audit `agents.acp.start` before and with the result — without auditing it does not run. The session is `codev-acp:<run>`.",
        "/backlog, /project, /debug, /pricing and the architecture requests bring dxtutor's tools (`acpScopes` → `tools` of `agents_acp_start`): the app serves them only to that run (`src-tauri/src/acp_tools.rs`), the agent's `dxtutor` server (`mcp-serve`) passes the calls on, and the command instructions go with the request.",
        "The `session/update`s of `acp://event` become Co-Dev events (`domain/acp-engine.ts`: text, reasoning, `acp_<kind>` tools, plan); the change blocks go to the editor review through `externalHunks`; the end of the turn is the `stopReason` of `agents_acp_prompt`.",
        'The agent\'s questions (`AskUserQuestion`, through `elicitation/create`) arrive through `codev-agent://elicit` and are answered on the card (`ui/question-card.ts`): "Skip" lets it continue without an answer and stopping the turn cancels the question.',
        'A permission is answered with the one-time option (`allow_once`/`reject_once`); "always" is never dxtutor\'s answer (without "once", it refuses and the conversation says why).',
      ],
      tips: [
        'A conversation in an account agent appears on the Co-Devs strip, in "Sessions" and in the "Needs you" box like the others.',
        '"/resume" brings the conversation back to the issue it was on: what you accept and the end of the issue count for it. If the issue is no longer in the Project, the conversation continues without an issue and says so.',
        '"/resume" also shows the conversations with account agents of this folder, with the agent name. The conversation is kept in its program; those of an issue restart from the Project.',
        "/backlog, /project, /debug, /pricing and architecture requests run in this agent, without an API key: the proposals appear in the conversation or in the Studio, and /debug uses the IDE debugger in your view. Launching a program in the debugger always asks you.",
        'With "/plan" the agent only investigates: dxtutor refuses every edit and, at the end, asks you with "Approve plan" and "Keep planning". It starts only after you approve. Until then, a command that may change something is refused and said in the conversation; the ones that only read still ask you.',
        "Attached images go with the message, if the agent accepts them; if not, the conversation says it went without them.",
        "When you accept code changes, the project's tests and lint run at the end of the turn, in dxtutor's sandbox (in Manual it asks first). If they fail, the agent proposes a fix, only once. Nothing is undone.",
      ],
      limits: [
        'Desktop app only, with an open folder. Without a folder, Co-Dev does not create the project by itself or answer through the chat without tools (both asked for an API key): it says the folder is missing, with the "Open Folder…" button (`accountFolder`, `reasonFor` in domain/engine-reason.ts).',
        "The agent's program may ask for its own permission before using a dxtutor tool, besides dxtutor's question: they are two different rules. Some programs also limit the time of a tool: a project that takes very long to compile may exceed that limit in /debug.",
        '"/revert" does not work in these conversations, because they have no checkpoints: it tells you to use Source Control, or Ctrl+Z on a block you accepted. The "Co-Dev run" tab says the same.',
        "An issue, in its own folder or in its worktree, goes to the account agent only if you choose it in the Issues role.",
        "The agent's program runs outside dxtutor's policy, sandbox and redaction; the commands it runs on its own do not go through block review.",
        "dxtutor does not measure the use of your plan: the cost counter does not count these conversations.",
      ],
    },
    {
      key: "codev:engine-role-code",
      title: "Who does each role: the Coder and the Planner in an agent of your account",
      where: ["Settings › Agents › Who does each role"],
      what:
        "With the switch on and at least one agent installed, you choose who does each Co-Dev role: the Coder (the conversations) and the Planner (the /plan command and Plan mode). That way you can plan with an agent of your account and write with the model with a key, or the other way round, or keep both in the same agent.",
      howTo: [
        'Coder: "The model of the chip (API key)" or an installed agent — it is the same choice as the model chip, and the chip changes with it.',
        'Planner: "The same as the conversation" (what it already was), "The model with an API key", or an installed agent.',
        "Start a new conversation with /plan (or in Plan mode): it runs in the Planner's engine; the following messages stay in that conversation.",
      ],
      flow: [
        "`domain/role-engines.ts`: `roleOf` gives the role of a start (`/plan` arrives with `planning`); `engineForRole` gives the chosen engine — `dx2.codevEngine` for the Coder, `dx2.codevPlanEngine` for the Planner.",
        "`routedGateway` (application/acp-engine.ts) calls it on each `start`; /backlog, /project, /debug, /pricing and the architecture follow the Coder role.",
        "Before starting, `application/role-choice.ts` rereads the installed agents and asks the program whether you are signed in (`agents_check`); when something is missing, or the agent only says so when opening the session, it opens the list with the alternatives. Closing it starts nothing.",
        "Turning off the switch forgets the choices of the four roles.",
      ],
      tips: [
        "If a role's agent is not installed or needs you to sign in, nothing changes silently: when starting, dxtutor asks whether you want to install it or sign in, use another agent, or the model with a key. The answer applies only to that conversation.",
      ],
      limits: [
        "It applies to new conversations: a /plan in an already open conversation stays in its engine.",
        "The reviews the autonomy asks for stay on the model with an API key (issues and the reviewer have their own roles, below).",
        '"Provider for each role", in Settings › Co-Dev, does not choose models yet: it only shows the color and the usage estimate of each role.',
      ],
    },
    {
      key: "codev:engine-role-issue",
      title: "A Project issue in your account's agent",
      where: ["Settings › Agents › Who does each role › Issues"],
      what:
        "Choose the agent of your account that works on the Project issues (the ⚡ Agent), in the folder itself or in the issue's worktree. The conversation receives the request the IDE builds from the issue; each change block you accept in the editor is linked to the issue, as with the model with a key, and counts in its changes. By default issues stay on the model with a key.",
      howTo: [
        'In "Issues", choose the installed agent (or "The model with an API key" to go back).',
        "In Project, start the issue with the ⚡ Agent: the conversation opens in that agent and the first notice says which issue it works on.",
        "When it is done, you move the issue to Review in Project: the account agent does not do it.",
      ],
      flow: [
        '`roleOf` gives the role "issue" to a start with `issue`, in a worktree or not; `engineForRole` only gives an agent chosen for it (`dx2.codevIssueEngine`).',
        "`agents_acp_start` receives the issue; `acp_host` keeps the blocks of each review and, after the audit line, records the accepted ones as change sets of the issue (`acp_audit::project_changes`, session `acp:<agent>`, decided by `human`).",
        "If the issue cannot count them (no base, an error), the block stays written and the conversation says why (`change_unlinked`).",
        "In a worktree (G2b), the UI only asks `worktree: true` and the project: `agents_acp_start` finds the issue's worktree like v2 (`issue_worktree`) and the agent runs there; the audit, the claims and the issue stay in the open folder.",
        "Before showing the blocks of a file, the run claims it (`acp_audit::project_claims`, session `acp:<run>`): a file claimed by another open session does not change, the audit line says why and the conversation warns (`claim_held`).",
        "On closing, the claims are released and the worktree is removed if it is clean and no one works there (`acp_audit::project_close`, audited as in v2); restarting the same issue closes with `keepWorktree`.",
      ],
      tips: ["Without an API key, the ⚡ Agent of an issue also starts, as long as the Issues role has an account agent."],
      limits: [
        "A worktree with uncommitted changes stays on closing (the audit line says which); on quitting the app, all worktrees stay.",
        "The account agent does not have the Co-Dev tools that close the issue, block it with a question or prove TDD: that stays with you, in Project.",
        "The commands the agent runs on its own in its shell do not go through block review or count for the issue.",
      ],
    },
    {
      key: "codev:cc-mic",
      title: "Dictate into the composer",
      where: ["Co-Dev chat › the composer microphone", 'Co-Dev chat › "/" › Dictation language…'],
      what:
        "You speak and the text appears in the box, at the cursor, not yet sent. In the app, recording and transcription run on your computer (whisper.cpp): the audio does not leave it. In the browser, the browser's own speech recognition is used, if it has one.",
      howTo: [
        "Click the microphone and speak. Click again, or press Enter, to finish: the text goes into the box and is only sent when you send it.",
        "Esc throws the recording away.",
        'If something needs installing, the box says what, with the command for each piece and a "Copy". On macOS: `brew install whisper-cpp ffmpeg` and the voice model.',
        "The first time, macOS asks whether dxtutor may use the microphone: allow it.",
      ],
      flow: [
        "`dictation_start` starts the recorder found (`pw-record`, `parecord`, `arecord` or `ffmpeg`) into a temporary file; `dictation_stop` stops it, transcribes with `whisper-cli` and deletes the file.",
        "The programs are searched for in the `PATH` of your login shell, and on macOS also in the Homebrew folders.",
      ],
      tips: ['Dictation uses the language of the interface by default. To speak another one, choose it instead of "Automatic": detection fails on short sentences.', "The microphone is the one chosen in System Settings."],
      limits: [
        "A recording longer than 10 minutes is discarded.",
        "On macOS, without permission the microphone only gives silence: the box says where to allow it, and you need to reopen the app.",
        "On Windows the app does not record.",
      ],
    },
    {
      key: "codev:engine-role-review",
      title: "The independent reviewer in your account's agent",
      where: ["Settings › Agents › Who does each role › Reviewer"],
      what:
        'Choose the agent of your account that does the independent review before integrating ("Request review" in the "Review & integrate" panel), instead of the model with a key. The review is the same: the mandatory checks run first, the agent receives the same request and answers criterion by criterion, with evidence; the evidence is checked against the candidate before it is kept.',
      howTo: [
        'In "Reviewer", choose the installed agent (or "The model with an API key" to go back).',
        'In the "Review & integrate" panel of the issue, "Request review": the approval shows, besides the checks, the exact command of the agent that will review.',
        "At the end, the reviewer table shows it as `acp:<agent>`; usage counts against your plan and dxtutor does not read tokens.",
      ],
      flow: [
        "`reviewerAgent` (domain/role-engines.ts) gives the chosen agent (`dx2.codevReviewEngine`) if it is still installed; `services.codevReview.reviewer()` adds it as `account`.",
        "`codev_review_state` with `account` adds the reviewer's line to the plan (`codev_review::account::plan_line`, the command from `acp_host::reviewer_line`); `codev_review_request` with `account` only runs that plan (`request_on_account`).",
        "After the checks, `acp_host::start_reviewer` runs the agent in the temporary READ-only worktree: the host itself refuses every write and every permission, audited, without asking anyone; it does not get the MCP server.",
        "Without the `review_verdict` tool, the agent ends with the verdict in a ```json block (`account::verdict_json`); `ReviewVerdictTool` checks it as for the model and what does not match goes back with the reason, up to three answers (`account::review_by`).",
      ],
      tips: ['If the agent is not installed or needs you to sign in, "Request review" first asks you who reviews this time.'],
      limits: [
        "Only the review you ask for: the reviews the autonomy (phase 5) asks for stay on the model with a key, because no one approves the agent's command at that moment.",
        'An agent that does not reach a valid verdict in three answers leaves the review "failed", like the model.',
      ],
    },
  ],
};
