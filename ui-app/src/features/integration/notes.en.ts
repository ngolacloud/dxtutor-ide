/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const INTEGRATION_NOTES_EN: FeatureText = {
  id: "integration",
  title: "Review and integrate (the Multi Co-Dev integration gate)",
  summary:
    "A Co-Dev's work enters the default branch only when three conditions hold at the same time, for the code as it is now: the project's mandatory checks passed on exactly the tree that would go in, the Co-Dev reviewer confirmed each acceptance criterion with evidence (or, with the reviewer off, a person reviewed the change), and the assignee recorded the functional approval for the current criteria. The panel shows the three with their evidence and lets you integrate only when all hold; the backend decides, once again, at the moment of the click.",
  updated: "2026-12-31",
  actions: [
    {
      key: "codev:codevs-integrate",
      title: "Open the \"Review & integrate\" panel",
      where: ["\"Co-Devs\" strip › ⇥ button of an issue with a branch", "Project › issue panel › \"Integration\" section › \"Review & integrate…\""],
      what:
        "Shows the integration gate of the issue: the branch and how many commits it has that the default branch does not, and the three conditions, each with a ✓ or a ✕ and the reason, plus, below, why \"Integrate\" is disabled.",
      howTo: [
        "In the \"Co-Devs\" strip, click ⇥ on the issue's card (or on a kept worktree); or open the issue in Project and click \"Review & integrate…\".",
        "⟳ reads the gate again; Esc or ✕ close the panel.",
      ],
      flow: [
        "`codev_review_state` (read-only) reads the latest review of the issue, the current tips (the branch the project folder has, which is the default branch, and the issue's branch), the mandatory checks, the criteria and the functional approval, and asks the gate (`tutor_board::project::integration::gate`).",
        "Each condition comes as a code (for example `stale_head`: the issue's branch moved since the review) that the panel puts into words; a code the panel does not know never appears as \"ok\".",
        "The command of each button (request the review, integrate) comes from the backend: the panel shows it in the approval dialog exactly as it will run.",
      ],
      tips: [
        "Uncommitted changes in the Co-Dev's worktree are not part of any review: the panel warns you. Use \"Commit\" in the strip before you request the review.",
        "In a workspace with several projects, the title says the issue's project (\"DX-2 (apps/web)\"): the same key in another project is another issue. The mandatory checks are the project's and run in its folder; the merge is in the workspace repository.",
      ],
    },
    {
      key: "integration:request",
      title: "Request review",
      where: ["\"Review & integrate\" panel › \"Request review\""],
      what:
        "Merges the issue's branch into the current tip of the default branch in a temporary worktree, runs the mandatory checks and the architecture rules there and, if everything passes, asks the Co-Dev reviewer to confirm the acceptance criteria one by one, with evidence. Nothing changes in your branches.",
      howTo: [
        "Click \"Request review\": the approval dialog shows the exact commands (the merge, the temporary worktree and each check, with the folder where it runs). Approve.",
        "Follow the steps in the panel (\"Running tests…\", \"The Co-Dev reviewer is reading the change…\"); \"Stop\" stops the review.",
        "At the end you see each check (command, exit code, time and the end of the output, with secrets masked) and the reviewer's table: criterion, met / not met / unclear, and the evidence (files and lines, tests, output).",
        "Below it, under \"Bugs, gaps and engineering\", you see the defects the reviewer found: the severity, the kind, the file and lines, when it fails and how to fix it. A serious one turns \"Integrate\" off; the others are warnings.",
        "Without mandatory checks, the panel offers the test command detected in the folder (\"Use … as the mandatory check\"); otherwise, set them in the Project's settings.",
      ],
      flow: [
        "`codev_review_request` runs only the approved plan (if the tips or the checks changed in the meantime, it refuses and shows the new plan) and records it in the audit log before running (`review.request`, without audit it does not run) and with the result.",
        "The candidate is computed without touching anything (`git merge-tree --write-tree`) and kept as a merge commit that no branch points to yet (`git commit-tree`, with `refs/dxtutor/review/<issue>` so it is not lost); a conflict names the files and ends there.",
        "The temporary worktree is at `<app data>/integration/<repository>/<issue>`, detached at that commit, and is removed at the end. The checks run there, one by one, all of them (even after one fails), with the login shell environment; the end of the output is masked.",
        "The architect's rules (`.dxtutor/architecture.toml`) run on every file the candidate changes; the secret scan of what it brings also runs (shown now, required when integrating).",
        "With the project's guided gate on and a specification (`docs/spec`), the review confirms that the specification followed the change, read as the candidate has it (`spec::follow`): a requirement the issue names that does not exist, an `RF` of the issue whose `Código:` does not cover the production code that changed, production code that no requirement covers, an error in a specification file the change touched or in an item that concerns it. Each finding closes the first condition of the gate (like a broken rule) and is kept in `integration_reviews.spec` (migration 22).",
        "The reviewer runs only when everything is green: an agent with read-only tools (`read`, `glob`, `grep`) in the temporary worktree and the `review_verdict` tool; it receives the diff, the criteria, the DoD, the check results and the specification requirements the change touches, with their criteria (a criterion met at the cost of contradicting a requirement that was not updated is \"not met\"), not the whole repository. The evidence it gives is verified against the candidate (the file exists and has those lines, the test exists, the check ran); what does not match goes back to it to correct. It runs with Co-Dev's provider and model.",
        "The `review_verdict` also brings `findings`: bugs, gaps, missing tests and design problems, each with a file and lines verified against the candidate. Only a bug or a gap, with the scenario in which it fails, can be serious; a serious one closes the gate (`defects`) and stops the autonomy.",
        "Everything is kept in the Project database (`integration_reviews`, migration 19) with the exact tips, commit and tree.",
      ],
      limits: [
        "The checks run on a tree freshly checked out from git: they have to install what they need (for example `npm ci && npm test`).",
        "If a check fails, a rule breaks or the specification did not follow, the reviewer does not run (it spends no tokens on a change that cannot go in).",
        "The reviewer can be wrong. If a serious defect is not one, request the review again: the new verdict replaces the old one.",
        "A review made before the reviewer looked for defects says so in the panel: it does not mean there are none.",
        "The specification is read at the time of the review: turning on the guided gate afterwards does not make a finished review stale.",
        "The reviewer never acts on its own: it runs only when you request the review.",
      ],
    },
    {
      key: "integration:return",
      title: "Return the findings to the Co-Dev, or open issues for them",
      where: ["\"Review & integrate\" panel › condition 2 › \"Return to the Co-Dev\" and \"Open N issue(s)\""],
      what:
        "Gives what the reviewer found somewhere to go. The serious findings go back to the issue's Co-Dev with their text, 2 rounds at most; after that the issue is blocked and waits for a person. Each of the others becomes an issue in the backlog, linked to this one, and the same finding never opens two.",
      howTo: [
        "Click \"Return to the Co-Dev\": the issue goes back to In progress. Its open Co-Dev session receives the findings; without a session, the issue starts again with them in its request.",
        "When the Co-Dev finishes the issue again, commit the work and request another review.",
        "Click \"Open N issue(s)\" for the findings that do not block. The panel then shows the key of each one.",
        "If the issue is blocked after the 2 rounds, read the findings, unblock it in Project and decide: the rounds start again.",
      ],
      flow: [
        "`codev_review_return` only accepts the newest review, with the branch where it was reviewed, once per review; it records `review.return` in the audit log before and with the result. The rounds are in `review_returns` (migration 28).",
        "`project_issue_prompt` adds the findings of the newest review to the issue's request, marked as data.",
        "`codev_review_open_issues` recognizes a finding by its kind, its file and its words, even reworded (`finding_issues`, migration 28), and links the new issue to this one (`found_in`); it records `review.issues`.",
      ],
      limits: [
        "The new issues are not Ready and have no acceptance criteria: a person decides them.",
        "A finding whose issue you deleted does not open another.",
        "Two findings of the same kind in the same file, said with almost the same words, count as one.",
      ],
    },
    {
      key: "integration:reviewer",
      title: "Turn the reviewer off and review in its place",
      where: ["\"Review & integrate\" panel › condition 2 › \"Turn off…\", \"Approve the change…\" and \"Do not approve…\""],
      what:
        "Turns the Co-Dev reviewer on or off, for the whole project or only for the issue's sprint. With it off, no model reviews: after the checks, a person reads the change and approves it, or says what is wrong, and their name stays in the gate. The gate never goes without a review.",
      howTo: [
        "Click \"Turn off…\" on the project's row or on the sprint's and write the reason. The panel then says who turned it off, when and why.",
        "Request the review: the checks, the rules and the security analysis run, and condition 2 waits for a person.",
        "Read the change with the `git diff` the panel shows, against the criteria listed below it.",
        "Click \"Approve the change…\", or \"Do not approve…\" with what is wrong. You can change your mind until the change is integrated.",
        "To turn it on again, click \"Turn on\". In the sprint, \"As the project\" follows the project's choice again.",
      ],
      flow: [
        "`codev_reviewer_set` keeps the choice (`reviewer_switch`, migration 29) and records `review.reviewer` in the audit log before and with the result. The sprint's choice wins over the project's.",
        "`codev_review_person` asks the gate first: it only accepts the newest review, with the checks holding for the current tips and criteria. It keeps who, when and the note (`integration_reviews.person`) and records `review.person`.",
        "With autonomy delegated, it stops and waits for that person; once the change is approved, it goes on through the gate.",
      ],
      tips: ["The pull request says that a person reviewed, and who, instead of the reviewer."],
      limits: [
        "With people in `team.json`, only a Product Owner or a Tech Lead turns the reviewer on or off, and the person who reviews is a Developer, Tech Lead or Architect who is not the issue's assignee. Without people, it is whoever is at the keyboard.",
        "A review only counts for the mode it was requested in: turning the reviewer on or off afterwards means requesting it again.",
        "The choice stays on this machine: it does not go in the shared Project file.",
        "\"Do not approve…\" does not return the issue to the Co-Dev: fix it on the branch and request another review.",
      ],
    },
    {
      key: "integration:risk-accept",
      title: "Read the security analysis and accept a risk",
      where: ["\"Review & integrate\" panel › condition 1 › \"Security analysis of the change\""],
      what:
        "Each review analyzes the security of the change before the reviewer (OWASP Top 10:2025): the dxtutor rules on the added lines, the installed scanners (ruff, gosec, semgrep with the project's rules), clippy with a closed list of 15 checks on Rust code (uninitialized memory, invalid conversions and unprotected raw pointers block; an unexplained `unsafe` and badly set file permissions only warn) and the known vulnerabilities of the packages the change adds or updates (cargo-audit, npm audit, pip-audit for a requirements file with pinned versions, or osv-scanner, which reads a Go module through go.mod, or trivy). A high finding blocks the gate; a dependency checker that is missing or fails is also a high finding, it never passes as green; and a vulnerability with no known severity (pip-audit never gives one) counts as high.",
      howTo: [
        "Fix the finding in the issue's branch and request the review again: that is the normal path.",
        "If the risk is acceptable, choose for how many days (7, 14 or 30) and click \"Accept risk…\": the approval dialog asks for a reason. Then request the review again: the accepted finding no longer blocks.",
        "\"Revoke\" on an accepted risk makes it block again.",
      ],
      flow: [
        "The review records the analysis (`integration_reviews.security`, migration 24) and the gate reads the accepted risks at the moment it is asked: a risk that expires blocks again with nothing else needed.",
        "`codev_review_accept_risk` accepts only a finding of the latest review, with a reason, and asks for the role in Rust (Tech Lead, Architect or PO when `team.json` defines people); it records `review.risk.accept` in the audit log before and with the result, and keeps it in the same table as IaC risks (30 days at most). `codev_review_revoke_risk` revokes it (audited).",
        "Delegated autonomy never accepts a risk: it stops and says why.",
      ],
      limits: [
        "Only the lines the change adds and the packages it brings are analyzed: what was already in the default branch does not block a change that does not touch it.",
        "Clippy compiles the change, which runs its code (`build.rs`, macros): it does so only inside the system sandbox, without network and without writing to the project. Without a sandbox, without clippy, or with a dependency that was never downloaded, the analysis says it did not run, and that does not block. A review of a Rust project takes longer because it compiles from scratch.",
        "The built-in rules are line patterns; the Co-Dev reviewer reads the whole diff against OWASP separately (condition 2).",
      ],
    },
    {
      key: "integration:integrate",
      title: "Integrate",
      where: ["\"Review & integrate\" panel › \"Integrate\""],
      what:
        "Advances the default branch to exactly the reviewed commit (fast-forward), only when the three conditions hold for the current tips. It never pushes and never forces.",
      howTo: [
        "With the three ✓, click \"Integrate\": the approval dialog shows the exact command (`git -C … merge --ff-only <commit>`, and the removal of the Co-Dev's worktree if it is clean). Approve.",
        "If the secret scan finds something in what the change brings, it asks for a reason (recorded) before continuing.",
        "At the end, the issue moves in Project under the method rules (to Done if the DoD is met; otherwise it stays and the activity says why) and the issue's Co-Dev closes.",
      ],
      flow: [
        "`codev_review_integrate` asks the gate again with the facts read at that moment; with a failing condition, it refuses and says which. Then it confirms that the command is the approved one and records `review.integrate` in the audit log before (without audit it does not run) and with the result.",
        "It takes an undo snapshot (the Commit Graph \"Undo\" restores the branch), runs the secret scan of what the reviewed commit brings and runs `git merge --ff-only` in the project folder: the working tree follows; uncommitted changes that git would overwrite stop everything and nothing changes.",
        "Project links the commit to the issue, records \"integrada\" and moves it step by step under the normal rules (WIP, test-first, DoD), with no exceptions; where a rule refuses, it stays with a \"held\" entry.",
        "By the phase 3 rules: the open Co-Dev session of the issue closes (the reservations return and the worktree is removed if clean); without a session, the worktree is removed if clean (audited). The branch stays.",
      ],
      limits: [
        "The default branch is the one in use in the project folder; if you switch branches after the review, the review no longer holds.",
        "If the issue's branch, the default branch, the checks or the criteria change after the review, it no longer holds: request another one. A functional approval given for other criteria does not count either.",
      ],
    },
    {
      key: "integration:pr-open",
      title: "Open a pull request (instead of the local merge)",
      where: ["\"Review & integrate\" panel › \"Autonomy and pull request\" section › \"Open a pull request\""],
      what:
        "With the gate open (the three conditions holding for the current tips), pushes the issue's branch to the remote and opens a pull request on GitHub whose text carries the gate evidence: each check with the candidate commit, the reviewer's verdict criterion by criterion with the evidence, and who gave the functional approval and when. The merge stays with GitHub and its reviewers: dxtutor does not merge pull requests.",
      howTo: [
        "Open the issue's panel; with the three ✓, the \"Autonomy and pull request\" section shows \"Open a pull request\" and the state of `gh` (installed, signed in).",
        "Click the button: the approval dialog shows the exact push (the remote, the reviewed commit and the branch) and the `gh pr create` that follows. Approve.",
        "If the secret scan finds something in what the branch brings, it asks for a reason (recorded) before pushing.",
        "Afterwards, the panel shows the open pull request and its state on GitHub (open, merged, review, checks), read-only.",
      ],
      flow: [
        "`codev_pr_state` (read-only) asks the gate, the remote (`git ls-remote`) and `gh` (`gh --version`, `gh auth status`; with an open pull request, `gh pr view`).",
        "`codev_pr_open` asks the gate again, confirms that the text is the approved one, confirms that `gh` is installed and signed in BEFORE pushing anything, records `review.pr` in the audit log before (without audit it does not run) and with the result, runs the secret scan and runs `git push --porcelain -- <remote> <reviewed commit>:refs/heads/<issue branch>`.",
        "Push rules (in Rust, `tutor_eval::gitwork::publish`): never the default branch or the remote's default branch (nor `main`/`master`/`trunk`), never forced (no `--force` and no `+`; a push that would not be fast-forward is refused), never to a remote branch that dxtutor did not create, and it never asks for credentials (a remote that needs a login fails and says why).",
        "The pull request text (`tutor_board::project::autonomy::pr_body`) is masked before it leaves the machine; the pull request is kept in the Project database (`integration_prs`, migration 20) and in the issue's activity.",
      ],
      limits: [
        "Without `gh` installed, or without a signed-in session, the panel says so and nothing is sent: sign in yourself (`gh auth login`); dxtutor never does it for you.",
        "One pull request per review: to open another, request a new review.",
        "The issue does not move in Project with the pull request: it moves when the work is integrated.",
      ],
    },
    {
      key: "integration:delegate",
      title: "Delegate to Co-Dev (autonomy)",
      where: ["\"Review & integrate\" panel › \"Autonomy and pull request\" section › \"Delegations\" › \"Delegate\""],
      what:
        "Lets Co-Dev do one or more of these actions on its own, on one issue or on its whole sprint and for a limited time (7 days at most): request the review when the Co-Dev session finishes the issue; return the serious findings to the Co-Dev and open issues for the others; integrate locally when the gate is open; or push the branch and open a pull request when the gate is open (these last two exclude each other). Autonomy never skips the gate and never gives the functional approval: that is always a person's.",
      howTo: [
        "Choose the actions, the scope (this issue, or its sprint) and the validity (8 h, 24 h, 3 days or 7 days) and click \"Delegate\".",
        "The approval dialog shows what is delegated; approve. The delegation appears in the list, with who gave it and when it expires.",
        "\"Revoke\" removes a delegation immediately.",
        "Below, \"What the autonomy did\" shows each step (done, or stopped and why) with the audit log lines it wrote (\"audit #N\" shows the line).",
      ],
      flow: [
        "The backend decides who can delegate (`roles::delegation_check`, with `.dxtutor/team.json`): on an issue, its assignee or a Product Owner / Tech Lead; on a sprint, a Product Owner / Tech Lead. Without people in `team.json` nothing is enforced (as with the other roles). The role of whoever delegated is checked again before each use.",
        "`codev_autonomy_grant` records the delegation and the audit line in the same transaction (`autonomy_delegations`, migration 20); `codev_autonomy_revoke` likewise.",
        "The loop lives in the backend: when the issue's Co-Dev session finishes it (`finish_issue`, the issue in Review), it requests the review with the same plan a person would approve; when a review ends with every criterion met, or when a person records the functional approval, it integrates through the same path as the click (undo snapshot, secret scan, audit before and with the result, Project move rules with no exceptions), or opens the pull request.",
        "Before each action the backend reads the global switch, the role of whoever delegated and the limit (6 autonomous actions per hour per project). Every failure (a tip that moved, a conflict, a criterion not met or unclear, a failed check, a secret scan, `gh` not signed in) stops and notifies, once: it never retries on its own.",
        "The audit lines of an autonomous step say so: mode `autonomous`, decided by `delegation:<n>:<who delegated>`.",
      ],
      tips: [
        "If the session finished but the work is not committed in the worktree, autonomy stops and tells you to commit it; when you commit it in the \"Co-Devs\" strip, it requests the review.",
        "Returning the findings on its own needs the issue's Co-Dev session open in this window; without it, autonomy stops and tells you. The fix also needs your commit before the next review.",
        "Autonomy never overrides a secret scan finding: integrate yourself, by hand, and give the reason.",
      ],
    },
    {
      key: "integration:pause",
      title: "Pause autonomy",
      where: ["\"Review & integrate\" panel › \"Autonomy and pull request\" section › \"Pause autonomy\" / \"Resume autonomy\""],
      what:
        "The brake for the whole app: with autonomy paused, no autonomous action runs in any project (the backend checks it before each one), and running autonomous reviews stop.",
      howTo: [
        "Click \"Pause autonomy\": it stops immediately, with no dialog.",
        "To resume, click \"Resume autonomy\" and approve in the dialog: what is delegated can act again.",
      ],
      flow: [
        "`codev_autonomy_pause` records the switch (one row for the whole app, `autonomy_switch`) and the audit line (`autonomy.pause` / `autonomy.resume`) in the same transaction.",
      ],
    },
  ],
};
