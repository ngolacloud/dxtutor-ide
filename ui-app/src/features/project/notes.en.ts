/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const PROJECT_NOTES_EN: FeatureText = {
  id: "project",
  title: "Project",
  summary:
    "Project keeps the work of the open folder (issues, sprints, releases, reports) in the desktop app's SQLite database. The board method (Kanban, Scrum, XP, Scrum + XP) changes the rules, and Co-Dev follows them. In the \"Planning\" view, each sprint says how many Co-Devs work on it at the same time and shows the parallel plan: which issue each Co-Dev takes, in what order, and why no two of them change the same files at the same time. It also keeps the data for the integration gate: the project's mandatory checks and the functional approval of each issue. In the \"Spec\" view you see the folder's specification (`docs/spec`, `docs/adr`) with the problems the rules find and the issues that implement each requirement; in the issue panel you see the requirements the issue implements. In the \"Reports\" view, the sprint charts read the scope and the estimates as they were on each day, and the \"Insights\" panel tells the manager what the history shows: whether the sprint will finish, what changed since the start, how much of the commitment gets done, what is stalled or blocked, how much it costs and how much is redone.",
  updated: "2026-12-31",
  actions: [
    {
      key: "pj-card",
      title: "Read an issue in the panel",
      where: ["Project › click a card or a row"],
      what:
        "The panel opens beside the board, which stays usable: when there is no room for the five columns, they turn into a list, one below the other. At the top are the status, the title and the next step. While the issue is in activity, its id shows beside the key (`SHOP-12 · k7f3q9x2ma`): it never changes and goes in the commits of the agents. Then come the description and the acceptance criteria, each with Co-Dev's answer and the proof. The rest is collapsed, with a one-line summary.",
      howTo: [
        "Click a card on the board or a row in the backlog.",
        "On a criterion, click \"Co-Dev's proof\" to see the proof.",
        "Click the title of a section to open or close it.",
        "Close the panel with the X to return to the full board.",
      ],
      flow: [
        "Co-Dev's answer (`criteriaReport`) is attached to the criterion with the same text (`domain/criteria.ts`), never by position: a criterion changed after the answer appears without it, and the old answer stays under \"Answers to earlier criteria\".",
        "What the issue still needs to be ready comes from Rust (`readiness`) as a code, with its sentence already in the interface language; the panel decides by the code.",
      ],
      tips: ["Sections stay as you left them while the issue is open.", "An unmet criterion shows the proof right away."],
      limits: ["When the tab is very narrow, the panel takes all of it: close it to return to the board."],
    },
    {
      key: "pj-method",
      title: "Choose the method",
      where: ["Project › Settings › \"Method\" cards"],
      what:
        "Choose Kanban, Scrum, XP or Scrum + XP. Each card states the rules of the method; when you choose one, Project first shows what changes in the settings (iteration length, WIP limits, Definition of Ready and Definition of Done) and what stays because you set it yourself. Nothing changes until you click \"Apply\".",
      howTo: [
        "Open Project and the \"Settings\" view.",
        "Click the method card: the \"Switch to …\" box appears with what changes and what stays.",
        "Click \"Apply\" to change, or \"Cancel\" to leave it as it is.",
      ],
      flow: [
        "The `project_method_preview` command (read-only) computes the change in Rust (`tutor_board::project::methods::change`): a setting is yours when it differs from the value of the previous method (an empty DoR/DoD is never yours); those stay, and the others take the values of the new method.",
        "\"Apply\" sends `settings` with `method` (and the language of the suggestions) to `project_apply`, which applies the same change.",
        "Rules by method: WIP limits apply to all of them; the Definition of Ready to leave To Do, the sprint capacity and XP's test first apply to methods with iterations; an expedite that exceeds WIP applies only to Kanban.",
      ],
      tips: ["A setting you change by hand after choosing the method stays yours: a later method change no longer touches it."],
      limits: ["The DoR/DoD suggestions stay in the interface language in use when you choose the method."],
    },
    {
      key: "pj-dor",
      title: "Project Definition of Ready, per issue",
      where: ["Project › issue panel › \"Ready to start\" section"],
      what:
        "The Definition of Ready items that the project wrote in its settings appear on each issue with a checkbox, like those of the Definition of Done. They are part of \"Ready\": until they are checked, the issue does not become Ready or leave To Do (Scrum and XP), and Co-Dev does not work on it.",
      howTo: ["Open the issue.", "Check each Definition of Ready item that the issue already meets.", "Check \"A person approves the start\" when the \"Still missing\" list is empty."],
      flow: [
        "The checkbox sends `update_issue` with `dor_done` (one mark per item, column `issues.dor_done`, migration 17).",
        "Readiness (`readiness`) adds to the fixed checks one \"DoR: \"item\"\" for each unchecked item; \"Ready\" can only be approved when nothing is missing.",
        "An item added after the issue is Ready makes leaving To Do ask for a reason (Scrum and XP).",
      ],
      limits: ["Marks are by position: reordering the list in the settings changes which item each mark refers to (the same as in the DoD)."],
    },
    {
      key: "pj-plan-to",
      title: "Sprint capacity",
      where: ["Project › Planning › \"Add to …\" and the sprint card", "Project › Backlog › the sprint selection"],
      what:
        "In Scrum, XP and Scrum + XP the sprint capacity is a rule: planning an issue, creating one directly in the sprint or raising an estimate that would exceed it is refused. With a reason, it goes ahead and the reason is recorded in the issue's activity as an exception.",
      howTo: [
        "Give the sprint a capacity in points when you create it.",
        "Plan the issues; the sprint card says how many points are left.",
        "If Project refuses, write the reason to go ahead anyway, or cancel.",
      ],
      flow: [
        "`project_apply` checks `capacity_rule` on `plan_issue`, on `create_issue` with a sprint and on `update_issue` with points: it adds up the sprint's points and refuses (`capacity`, can be overridden) only when the change adds points and exceeds the capacity.",
        "With `reason`, the change is made and an `override` entry with \"override (capacity): \" followed by the reason is kept in the activity, in the language of the interface.",
      ],
      limits: [
        "An issue without an estimate counts no points.",
        "Closing a sprint and moving the unfinished work to the next one is not refused; the sprint card shows whether it ended up over capacity.",
        "Kanban has no capacity.",
      ],
    },
    {
      key: "pj-col",
      title: "Move an issue (method rules)",
      where: ["Project › Board (drag the card)", "Project › issue panel › status buttons"],
      what:
        "Every column change goes through the method rules: one step at a time, WIP limits, blocks, Definition of Ready to leave To Do (Scrum and XP), Definition of Done for Done and, in XP and Scrum + XP, proof of test first before Co-Dev's work reaches Review. In Kanban, an \"expedite\" card can exceed a column's WIP limit by one, and cards are ordered by class of service.",
      howTo: ["Drag the card to the next column, or use the buttons in the issue panel.", "If a rule refuses, write the reason to go ahead anyway."],
      flow: [
        "The `move` of `project_apply` runs `move_check` in Rust; the first broken rule comes back with its code (`step`, `wip`, `blocked`, `dor`, `dod`, `tdd`), and with a reason the change is made as an `override`.",
        "Expedite (Kanban): it enters a full column if the column is exactly at its limit; the activity says \"expedite over the WIP limit\".",
        "Test first (XP, Scrum + XP): for an issue with Co-Dev changes, moving from In Progress to Review requires a `tdd`/`red` line in the audit log (a `run_tests` that failed when only the tests had changed) whose test files are among the accepted changes.",
      ],
      limits: ["Work done by hand, without Co-Dev changes, has no way to prove test first: it is not checked."],
    },
    {
      key: "project_test_issue",
      title: "Tests on entering Testing",
      where: ["Project › Board, \"Testing\" column (\"Acceptance tests\" in XP, \"Acceptance\" in Scrum + XP)"],
      what:
        "When you move an issue to Testing, the project's tests run by themselves. If they pass, the issue stays. If they fail, or if there are no tests, it is rejected and goes back to In Progress, with the reason in the activity; on the second rejection in a row it is blocked until someone helps.",
      howTo: ["Drag the card to Testing, or use the status button in the issue panel.", "The card says \"running tests\" while they run; at the end, a notice gives the result."],
      flow: [
        "`project_test_issue` runs the mandatory checks from the Project settings or, if there are none, the test command detected in the folder.",
        "They run in the folder where the issue's branch is checked out (the project's folder or a worktree); without a branch, in the project's folder.",
        "The result is the `tests_run` operation. A command that ends successfully but says it ran no tests counts as \"no tests\".",
      ],
      limits: [
        "If the issue's branch is not checked out in any folder, or if the tests take more than 30 minutes, nothing is known about them: the issue goes back to Review, with the reason.",
        "If you close the app halfway, the issue stays in Testing without a result: move it to Review and then to Testing again.",
        "\"No tests ran\" is recognized only in the messages of cargo, go, pytest, unittest, vitest, jest, mocha and npm.",
      ],
    },
    {
      key: "pj-field",
      title: "Studio component on the issue",
      where: ["Project › issue panel › \"Properties\" section, \"Component\" field"],
      what:
        "Says which component of the design (architecture Studio) the issue belongs to. The backlog generated from the Studio fills it in; you can change it in the issue panel. Co-Dev receives it in the prompt, with the branch, the epic and the files, and the board search also finds it.",
      howTo: ["Open the issue.", "Write the component name in the \"Component\" field (empty = none)."],
      flow: [
        "The field sends `update_issue` with `component` (column `issues.component`, migration 25); `/backlog` writes to it the `component` of each issue in the draft, which before went in as a line of the description.",
        "Migration 25 copied to the column the \"Componente do Studio: …\" line of existing issues, without changing the description.",
        "The \"Ligações da issue\" block of the prompt (`project_issue_prompt`) writes \"Componente: …\".",
      ],
      limits: ["It is a free-form name: renaming a component in the Studio does not change the issues."],
    },
    {
      key: "pj-work",
      title: "Work with Co-Dev under the method",
      where: ["Project › issue panel › \"Work on it with Co-Dev\""],
      what:
        "When the Co-Dev session starts, the issue moves to In Progress under the normal rules (WIP, readiness); if the In Progress column is already at its limit, Project asks for the reason first, and without it Co-Dev does not start. The prompt carries a short method block: method, sprint and days left, DoD, WIP of In Progress and Review, pair, class of service and, in XP, the TDD rule. At the end, `finish_issue` also answers each DoD item, and the issue moves to Review only through the rules.",
      howTo: [
        "Prepare the issue until it is Ready and click \"Work on it with Co-Dev\".",
        "If the In Progress column is full, write the reason or wait.",
        "At the end, check in the activity whether the issue moved to Review or stayed in In Progress, and why.",
      ],
      flow: [
        "The host (`codev_agent::send`) makes the `move` to `progress` when the session sends the first request of an issue in To Do, and blocks the request if Project refuses; a session waiting for another session's files moves the issue only when it starts.",
        "Before that, if the WIP limit of In Progress would already refuse it (`startWipRefusal`), the UI asks for the reason and sends the `move` with it (kept as an `override`).",
        "The prompt (`project_issue_prompt`) gained the \"Método\" block (`methodology_block`), which a project template without the `{{metodologia}}` marker receives on top of the code.",
        "Toolset 10: `finish_issue` requires an answer with proof for each DoD item; `codev_finished` uses the normal change to Review and, if a rule refuses it (WIP, one step, unanswered DoD, test first), leaves the issue where it is with a `held` entry in the activity.",
        "XP: the host records in the audit log (`tdd`, `red`) the first `run_tests` that failed when the session had changed only tests (test files, or text with `#[test]`, `def test_`, `@Test`…).",
      ],
      limits: [
        "Old sessions (toolset 9) resume without the DoD answers: Project does not require them in those reports.",
        "Files written by `bash` do not enter the test-first trail.",
      ],
    },
    {
      key: "pj-sprint-codevs",
      title: "Co-Devs in the sprint",
      where: ["Project › Planning › sprint card, \"Co-Devs\" field"],
      what: "Says how many Co-Devs (coding agents) work on the sprint at the same time, from 1 to 8. It is saved with the sprint, in the Project database; empty means one.",
      howTo: ["Open Project and the \"Planning\" view.", "On the sprint card, write the number in the \"Co-Devs\" field and leave the field."],
      flow: [
        "The field sends the `set_sprint_codevs` operation to `project_apply`; the store refuses a number outside 1–8 (the field also says so first).",
        "The `sprints.codevs` column was created in migration 14 of the Project database.",
        "If the parallel plan of that sprint is open, it is recomputed with the new number.",
      ],
      limits: ["In this phase the number only draws the plan: nothing runs in parallel yet."],
    },
    {
      key: "pj-sprint-plan",
      title: "Parallel plan",
      where: ["Project › Planning › sprint card, \"Parallel plan\" button"],
      what:
        "Shows how the sprint's Ready issues would be shared out among the Co-Devs: one column per Co-Dev with the issues in order, the waves (an issue starts only when those of earlier waves are finished), the issues left out with the reason, and the overlaps (which files and which scope entries intersect). Read-only: nothing runs and nothing changes.",
      howTo: [
        "Give each issue in the sprint a file scope (`src/cart/**`, `Cargo.toml`) and its dependencies, and approve it as Ready.",
        "Click \"Parallel plan\" on the sprint card; \"Recompute\" computes it again and ✕ closes it.",
        "Click a card or a row to open the issue.",
      ],
      flow: [
        "The `project_sprint_plan` command (read-only) gathers the sprint's issues, the folder's files (respecting `.gitignore`), the files from each issue's Co-Dev change sets, linked commits and branch, and predicts with `git merge-tree` whether the branch conflicts with HEAD.",
        "The planner (`tutor_board::project::plan`) leaves out what is not Ready (dependencies apart), what is already in flow, what waits for a dependency that is neither in Done nor in the plan, cycles, and what overlaps with an issue already in flow.",
        "Two issues overlap when one file can be changed by both: a file in the folder (or a known one) matched by a scope entry of each, or known to both. A literal entry counts as a file even before it exists.",
        "By waves: each wave takes, by priority and rank, the issues whose dependencies are done and that overlap none already chosen; the heaviest goes to the Co-Dev with the fewest points.",
        "Any change in Project while the plan is open recomputes it.",
      ],
      tips: [
        "Narrow scopes give more parallelism: `src/cart/**` and `src/pay/**` run side by side, `src/**` stays alone.",
        "An issue \"serialised after\" another can change the same files: it goes in the next wave.",
      ],
      limits: [
        "Two globs that would only intersect on files that do not exist yet (`src/*.rs` and `src/a*`) are not detected.",
        "Waves are barriers: a wave starts when the previous one has finished entirely (the time of each issue is not considered).",
        "Next phases: one session per Co-Dev, one worktree and reserved files per Co-Dev, the reviewer that integrates in a temporary worktree only with passing tests, and delegated autonomy with PRs.",
      ],
    },
    {
      key: "project_team",
      title: "Daily, Team & pairs and the sprint in the status bar",
      where: ["Status bar, next to the tests", "Project › Daily", "Project › Team & pairs (Scrum, XP and Scrum + XP)"],
      what:
        "The status bar shows the running sprint: the name, the days left and the points done (or the issues, without estimates). \"Daily\" shows, per person, what they finished and what moved forward since the last working day, what they have in progress and what comes next, with blocked issues at the top. \"Team & pairs\" shows what each person has in progress, the sprint points, who works with whom and who has not yet shared an issue.",
      howTo: [
        "Give issues an assignee and, where relevant, a pair, in each issue's panel.",
        "Open \"Daily\" at the morning meeting; \"Last 7 days\" shows the week.",
        "Click the sprint in the status bar to open the board; click an issue to open its panel.",
      ],
      flow: [
        "`project_team` (`tutor_board::project::team`) reads the status changes and linked commits since the start of the period, and the assignee and pair of each issue. An issue that went and came back to the same status does not count as progress.",
        "`project_sprint` provides the status bar line when the folder opens, when Project changes and when the window is visible again. Neither of the two creates a Project.",
      ],
      tips: ["On Mondays the period starts on Friday, and includes the weekend.", "Work without an assignee goes into a separate group: it is not given to whoever moved the card."],
      limits: [
        "Each issue counts for the assignee and pair it has now: who was pairing before a change is not kept.",
        "Holidays are not known: they count as working days.",
        "Kanban has no sprint, and no such two views.",
      ],
    },
    {
      key: "pj-poker",
      title: "Planning poker",
      where: ["Project › issue panel › Properties › Points › Estimate…"],
      what:
        "Estimate an issue with cards (0, 1, 2, 3, 5, 8, 13, 21 and \"?\"). On your own, you choose the card and see the estimates of similar finished issues. In a PairCode session, the other person votes on their machine, and neither of you sees the other's vote before both have voted.",
      howTo: [
        "Open the issue, open the properties and click \"Estimate…\" next to the points.",
        "Choose a card. In a PairCode session, the guest receives the vote automatically, even without Project open.",
        "With both votes in view, save the value you agree on, choose another card after talking, or click \"Vote again\".",
      ],
      flow: [
        "When voting, each machine says only that it voted. The card is sent only when both people have voted, so not even the channel carries it earlier.",
        "The host, who has Project, opens the vote and saves it. The estimate goes through the usual rules (sprint capacity) and is kept in the estimate history.",
        "Similar issues are the finished, estimated ones of the same component, with scope files in common or with title words in common.",
      ],
      tips: ["Until the other person votes, you can change your card.", "A \"?\" says more needs to be known: it is not saved."],
      limits: [
        "PairCode joins two people: at most two vote.",
        "The guest receives the title, the description (up to 2000 characters) and the criteria of the issue being voted on, and nothing else from Project.",
        "Similar issues show the estimate they had, not the time they took. In a two-person vote they appear only to the host, after the votes.",
        "The other person needs a version of dxtutor with planning poker: an earlier one ignores the vote.",
      ],
    },
    {
      key: "project_reports",
      title: "Burndown, burnup and velocity",
      where: ["Project › Reports (Scrum, XP and Scrum + XP)"],
      what:
        "The burndown shows, day by day, the points remaining on that day, with the scope and estimates of that day, against the ideal line that starts from what the sprint committed to when it began. The burnup shows the points done against the scope line (it rises when work comes in or an estimate grows, and falls when work leaves) and the commitment as a dashed line. Velocity shows, per closed sprint, what was committed next to what was done.",
      howTo: [
        "Plan the sprint and click \"Start\": what is in it at that moment is recorded as the commitment.",
        "Open the \"Reports\" view. Hover over a velocity bar to see what was committed, done, added, removed and carried over.",
      ],
      flow: [
        "Since migration 16 of the Project database, every operation that touches a sprint records the history: an issue entering or leaving (created in the sprint, planned, removed, carried over at close or deleted), with the estimate at that moment (`sprint_scope`); each estimate change with the old and new value (`estimate_changes`); and what the sprint had when it started and closed (`sprint_snapshots`, `start` and `close`).",
        "`project_reports` (`tutor_board::project::reports`) rebuilds each day from that history: who was in the sprint, with what estimate and in what status. An issue that was already in Done when the sprint started does not count.",
        "Velocity reads the snapshots from the start and the close: \"committed vs done\" survives moving the unfinished issues to another sprint.",
      ],
      tips: [
        "An issue without an estimate does not appear in the charts: the burndown lists it underneath, so you can estimate it.",
        "Re-estimating mid-sprint is legitimate, but it shows in the burnup as a scope change.",
      ],
      limits: [
        "A sprint that started before migration 16 appears as partial: the commitment is not known and, before recording starts, the scope and estimates are today's. Nothing is invented backwards.",
        "Days are counted in UTC and by calendar (weekends included).",
      ],
    },
    {
      key: "pj-open",
      title: "Insights for the manager",
      where: ["Project › Reports, \"Insights\" panel (at the top, in all methods)"],
      what:
        "Short sentences for the project manager, each with its severity (risk, warning, info), the numbers behind it and the issues involved: forecast of the sprint end, scope change since the start, sprint issues without an estimate, commitment reliability over the last sprints (with recent velocity as a realistic size for the next one), aging cards, blocked issues and time blocked, Co-Dev cost per point and issues that have already spent too much, and the rework rate (tests that fail after Co-Dev's work).",
      howTo: [
        "Open the \"Reports\" view: the most severe insights come first.",
        "Click an issue key to open it in the issue panel.",
        "Open \"Not enough data yet\" to see what the history still lacks for each insight.",
      ],
      flow: [
        "The pure module `tutor_board::project::insights` receives what the reports rebuilt and returns, for each insight, a code, the severity, the parameters and the keys; the interface has the sentence for each code in English and Portuguese (`ui/reports-messages.ts`).",
        "Forecast: the pace is the average of the points finished in the last days of the sprint (up to 5); with it, it says whether what remains fits in the days left, how many points would get done and how many extra days would be needed.",
        "Scope: it compares the commitment at the start with what is in the sprint now (additions, removals and re-estimates).",
        "Reliability: it adds up what was committed and what was done of the commitment in the last 5 closed sprints with a recorded commitment.",
        "Aging: it compares the age of each card in flow (since it entered progress) with the 85th percentile of the cycle time of finished issues.",
        "Blocks: read from the activity log (including the automatic block after two test failures). Cost: the Co-Dev turns with a price in the audit log. Rework: the test runs after Co-Dev.",
      ],
      tips: ["An insight without enough data is not guessed: it appears in the list of what is missing, with how much is missing."],
      limits: [
        "The forecast needs 2 sprint days; reliability needs 2 closed sprints with a recorded commitment; aging needs 5 finished issues; cost per point needs 3 issues that are finished, estimated and have a cost; rework needs 3 test runs.",
        "Who changed an estimate is kept in the history, but the insight does not show it.",
      ],
    },
    {
      key: "pj-submit",
      title: "Mandatory checks",
      where: ["Project › Settings › \"Mandatory checks\""],
      what:
        "The list of checks that every change must pass before being integrated (the name and the exact command, one per line: `tests: cargo test --workspace`). With none defined, the test command detected in the folder applies, and the page says so.",
      howTo: ["Open Project and the \"Settings\" view.", "Write one check per line, `name: command`, and click \"Save\"; leave it empty to go back to the detected command."],
      flow: [
        "\"Save\" sends the `settings` operation with `checks` to `project_apply`; the store keeps them in the `projects.checks` column (migration 15), trimmed, without repeated names, up to 12.",
        "The `project_checks` command reads them for the next phases (the integration gate runs them on the current commit).",
      ],
      limits: ["In this phase the list is only stored: the integration gate (phase 4) is what runs it."],
    },
    {
      key: "pj-board-export",
      title: "Export and import the Project",
      where: ["Project › Settings › \"Project file\""],
      what:
        "Saves the folder's Project to `.dxtutor/board.json` (settings, issues with criteria and activity, sprints, releases, retrospective and inbox), so it can go in a commit with the code or to another machine, and reads it back without loss.",
      howTo: [
        "\"Export…\": the dialog says what goes in the file and what it replaces; after you approve, commit the file.",
        "On the other machine, with the file in the folder, \"Import…\": the dialog says what is new, what changes, what exists only here and will be lost, and what the file decides (mandatory checks, guided gate turned off, functional approvals).",
        "To go back after importing, copy the backup that the message points to into `.dxtutor/board.json` and import again.",
      ],
      flow: [
        "`project_export` reads every column of the Project tables (`tutor_board::project::portable`), masks secrets (the known patterns and the values from `.env` files) and writes the whole file or nothing, never through a link that leads outside the folder.",
        "`project_import_preview` checks the whole file and compares it with the Project, without writing anything; `project_import` accepts only the version you saw (`hash`), saves the current Project to `board-backups/`, in the app's data folder, and replaces it in a single transaction.",
        "Both actions are recorded in the audit log; with people defined in `.dxtutor/team.json`, importing is reserved to the Product Owner or the Tech Lead.",
      ],
      tips: ["The same Project always produces the same text: the git diff of the file shows only what changed."],
      limits: [
        "Importing replaces, it does not merge: two people who change the Project at the same time must resolve the conflict in git before importing.",
        "The audit log, change sets, test runs, reviews and deliveries stay on this machine; the Co-Dev spend per issue comes from the audit log, so it does not travel either.",
        "The file carries people's names: read it before you publish it.",
        "If the repository's `.gitignore` ignores `.dxtutor/`, the file does not enter the commit without an exception.",
      ],
    },
    {
      key: "pj-submit",
      title: "Guided Co-Dev (guided gate)",
      where: ["Project › Settings › \"Guided Co-Dev\""],
      what:
        "When on (the default), Co-Dev changes production code only when the request belongs to an issue or is linked to a specification requirement (`RF-n` with criteria). A standalone request in the chat first gets questions and a mini-requirement with criteria that you approve; a trivial change can go without a requirement, with the reason, for that request only, and it is recorded in the audit log. Tests and documents always change without this; Explain and the Learning Track are not affected.",
      howTo: [
        "Open Project and the \"Settings\" view.",
        "Check or uncheck \"Guided Co-Dev: production code only for an issue or a requirement\" and click \"Save\".",
        "In a conversation, when Co-Dev asks to link the work to a requirement (or to declare it trivial), confirm or refuse in the approval dialog.",
      ],
      flow: [
        "\"Save\" sends the `settings` operation with `guided` to `project_apply`; the store keeps it in the `projects.guided` column (migration 21, on by default in existing projects).",
        "In the backend, before each write, the gate (`guided_gate` in `codev_agent`) refuses a production file (`reverse::is_production`: source code that is not a test, a document or vendored) when the conversation has no linked issue or requirement, and explains the way to the model: `spec.trace`, ask, write the requirement, `ide` `work.bind`.",
        "In the integration review, with the gate on, the specification must have followed the change (the issue's requirement covers the code that changed, no production code is left without a requirement, no new errors in the specification): see \"Request review\" under \"Review and integrate\".",
        "`work.bind` (toolset 21) ALWAYS asks the person: with `requirement` the requirement must exist and have criteria, and the link holds for the conversation; with `trivial` it holds only for the current request. The decision goes to the audit log like the other `ide` actions.",
      ],
      limits: [
        "Only new conversations (toolset 21) go through the gate; an old conversation resumes as it was.",
        "Headless Co-Dev (`agent -p`) and the harness measurements have no one to answer: they are not guided.",
      ],
    },
    {
      key: "pj-view",
      title: "See the specification (\"Spec\" view)",
      where: ["Project › Spec"],
      what:
        "Shows the specification of the open folder exactly as the backend reads it: how many requirements, business rules, quality requirements, constraints and decisions (ADRs) there are, how many were only inferred from the code and await confirmation, the problems the rules find (errors and gaps) and, for each item, the priority, the status, the code it covers, the criteria and the Project issues that implement it, linked by hand (solid border) or naming it in their text (dashed).",
      howTo: [
        "Open Project and click \"Spec\".",
        "Click a problem, an id or an ADR to open the file at the line where it is.",
        "Click an issue to open its panel.",
        "Without a specification, ask Co-Dev for one: `/spec` for a new product, `/reverse` for code that already exists; then click \"Reload\".",
      ],
      flow: [
        "The view calls `project_spec` (read-only) with the Project folder; the backend reads `docs/spec` and `docs/adr` (`spec::load`), runs the rules (`spec::check`) and attaches to each id the issues that implement it (`spec::view`, by the same rule as `issue_requirements`).",
        "It reads again when the view opens, after each operation in Project and on \"Reload\"; an old read never paints over a new one (another folder may have been opened in the meantime).",
        "Without a Project in the folder, the view shows the specification without issues and does not create the Project.",
      ],
      limits: [
        "Desktop app only, with a folder open.",
        "The view reads the files: you change a requirement in the editor (or through Co-Dev) and then click \"Reload\".",
      ],
    },
    {
      key: "pj-req-add",
      title: "Link an issue to requirements",
      where: ["Project › issue panel › \"Story and scope\" section, \"Requirements\""],
      what:
        "Says which specification requirements the issue implements. Those you link here count, as do those named by the title, the story, the description or the criteria (`RF-3`, `RN-1`…). An id that the specification does not have appears in red. The integration review uses this list to confirm that the specification followed the change, and the reviewer receives the criteria of those requirements.",
      howTo: [
        "Open the issue in Project.",
        "Under \"Requirements\", write the id (the list suggests those in the specification) and press Enter.",
        "To unlink, click the ✕ of the id; those that only the text names go away when you change the text.",
      ],
      flow: [
        "Linking sends `update_issue` with `requirements` to `project_apply`; the store accepts only `RF-n`, `RNF-n`, `RN-n` or `RT-n` ids (uppercase, no repeats) and writes them to the `issues.requirements` column (migration 23), with a \"requirements\" line in the activity.",
        "The integration review (`codev_review`) adds the linked ones to those named by the title, description and criteria.",
      ],
      limits: [
        "The store does not check that the id exists in the specification (the specification changes in the files, the link stays): the view and the panel say when it does not exist.",
      ],
    },
    {
      key: "pj-process-reload",
      title: "See the issue's process",
      where: ["Project › issue panel › \"Process\" section"],
      what:
        "Shows where the issue is along the path requirements → architecture → implementation → tests → documentation → review. Each step says whether it is done, in progress, to do or needs you, and why: the requirements the specification has (or does not), the decisions (ADRs) that name them and the architect's rules, Co-Dev's changes and the commits, the changed tests, the test-first proof, the test runs and the review checks, whether the specification records the code that changed, the latest review, the functional approval and the current integration gate. Nothing is estimated: a step without data says nothing is recorded.",
      howTo: [
        "Open an issue in Project: the \"Process\" section appears below the criteria: the bar gives the state of the six steps and the sentence says which is next; \"See each step\" shows everything.",
        "The top strip gives the state of each step and the next one to do; below, each step with what it consists of (green: good; red: to fix or decide).",
        "\"⟳\" reads it again (after a review, a commit or a specification change).",
      ],
      flow: [
        "When the issue opens (and after each operation), the service calls `project_issue_process` (read-only) with the open folder and the workspace project the issue is in.",
        "The backend gathers the issue, the change sets, the `tdd`/`red` lines of the audit log, the test runs of linked commits (`test_results`), the specification of the project folder (`docs/spec`, `docs/adr`), the latest integration review and the current gate (only with a branch or a review: it reads the git tips), and the pure function `tutor_board::project::process::process` decides the state of each step.",
      ],
      limits: [
        "Changes come from Co-Dev's change sets and the commits that cite the issue: work done outside the IDE without citing the issue does not appear (the step says so).",
        "Documentation compares the specification with the recorded changes; the integration review compares it with the candidate.",
      ],
    },
    {
      key: "pj-functional-approve",
      title: "Functional approval",
      where: ["Project › issue panel › \"Review and approval\" section"],
      what:
        "The issue's assignee records that it does what the acceptance criteria ask. The issue keeps who approved, when and the note, and it goes to the audit log. It is the third condition of the integration gate: a change is integrated only when all mandatory checks pass on the current commit, the Co-Dev reviewer confirms the criteria and the assignee has recorded the functional approval.",
      howTo: [
        "Open the issue (it needs acceptance criteria: without them the button is disabled).",
        "Click \"Record functional approval\" and, if you like, write how you verified it.",
        "\"Withdraw\" removes it, with a reason.",
      ],
      flow: [
        "The `approve_functional` and `revoke_functional` operations go to `project_apply`; the backend decides who and when (as in every operation), refuses without criteria or a second approval, and records the activity and a line in the audit log (source `ide`, `functional.approve`/`functional.revoke`) in the same transaction.",
        "Who can do it: the issue's assignee (the \"Assignee\" field, matched by git's `user.name`/`user.email`) or, with people in `.dxtutor/team.json`, a Product Owner or a Tech Lead (the same ones who move an issue to Done). With no team defined and no assignee, whoever is at the keyboard.",
        "If the acceptance criteria change afterwards, the approval is dropped (kept in the activity): it was given against the old criteria.",
      ],
      limits: ["The approval keeps the criteria it was given for: the integration gate (\"Review and integrate\" panel) accepts it only if they are the current criteria."],
    },
  ],
};
