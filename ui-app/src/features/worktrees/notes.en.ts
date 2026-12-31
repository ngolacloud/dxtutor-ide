/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const WORKTREES_NOTES_EN: FeatureText = {
  id: "worktrees",
  title: "Worktrees ready to use: what each new worktree receives",
  summary:
    "A new worktree brings only the git files: without `node_modules`, without a venv, without `.env`, the project does not run there. Here you say, per repository, what each new worktree (of a Co-Dev or of an external agent) receives from the main tree: linked (shared) paths and copied files. Each new worktree shows those steps in the approval dialog.",
  updated: "2026-12-07",
  actions: [
    {
      key: "worktrees:save",
      title: "Configure the worktree setup",
      where: ["command palette › Worktrees: Configure Setup…"],
      what: "Opens an editor with two lists (Link and Copy) and what a new worktree would get now, with the reason for what is left out.",
      howTo: [
        "Open the repository folder and, in the command palette, choose \"Worktrees: Configure Setup…\".",
        "Under \"Link\", write the large paths that can be shared (one per line), for example `node_modules`.",
        "Under \"Copy\", the files each worktree needs to have as its own, for example `.env`.",
        "Click \"Save\" and check the \"A new worktree would get now\" list.",
      ],
      flow: [
        "The setup is YOURS: it is kept in the app configuration (`worktree-setup.json`), per repository (the git repository id), never in a project file: a repository never makes the IDE copy anything.",
        "The rules are in Rust (`tutor_eval::gitwork::setup`): paths relative to the top, without `..` or `.git`; only what exists in the main tree and git IGNORES (a tracked file already comes with the checkout); a copy is of a regular file up to 1 MB.",
        "When Co-Dev or an agent plans a worktree, the setup enters the plan: each link and copy is a line of the command you approve, and only the approved plan runs.",
        "A link is not matched by a directory-only pattern (`node_modules/`), so each linked path goes once, anchored, into the repository's `info/exclude` (the main tree already ignored it, nothing changes there) and the worktree stays clean in `git status`.",
        "A copied `.env` is learned by the secret redaction, like the one of the open folder.",
      ],
      tips: [
        "Link what is heavy and only read (installed dependencies); copy what each worktree may change in its own way.",
      ],
      limits: [
        "Writing through a link changes the main tree's copy (an `npm install` in one worktree installs for all).",
        "Inside the Co-Dev sandbox only the worktree is writable: through a link, Co-Dev reads but does not write.",
        "Links need Linux or macOS. An existing worktree does not change: the setup applies to new ones.",
      ],
    },
    {
      key: "worktrees:retry",
      title: "Follow the creation of a worktree",
      where: ["bottom right corner of the window (appears while a worktree is being created)"],
      what: "When a Co-Dev or an external agent needs a new worktree, a card shows each step of the command you approved (the `git worktree add`, then each link and copy of the setup) with its state: running, done, already there or failed. You keep working while it runs.",
      howTo: [
        "Approve the worktree as usual; the card appears by itself and leaves shortly after finishing.",
        "If `git worktree add` fails (a branch locked by another program, a full disk), the card shows the git error: fix the cause and click \"Try again\", or \"Cancel\".",
        "If only part of the setup failed, the worktree exists and the card keeps the step that failed: do that step by hand (or fix the setup) and click \"Close\".",
      ],
      flow: [
        "The backend reports each step through the `worktree://progress` event (`owner`: `codev` or `agent`, the key, the step, the total, the command line, the state and the error). The line is that of the approved command, which the dialog already showed.",
        "\"Try again\" runs the SAME approved command again: Rust plans again and, if the repository changed in the meantime (for example, the branch was created on the previous attempt), it refuses and says the new commands; then you cancel and start over, with a new approval. Each attempt goes to the audit log.",
        "A setup step that fails does not undo the worktree; the others still run.",
      ],
      tips: ["A new branch asks first where to start: the current branch, another local branch (stacked work), a remote or a tag."],
      limits: [
        "Starting another issue in Co-Dev waits until this worktree is ready (sessions already open keep working).",
        "A creation interrupted by an app crash is not resumed: what git had already done stays as it was.",
      ],
    },
    {
      key: "worktrees:res-refresh",
      title: "Manage worktrees: what they take up, sleep and remove",
      where: ["command palette › Worktrees: Manage Worktrees…"],
      what: "Shows each worktree of the open repository (the main one, those of Co-Devs, those of external agents and those you made by hand) with how much disk it takes, the uncommitted changes, how many days it has been idle, the Co-Dev issue or session, and the processes running there with their memory. \"Sleep…\" stops those processes and keeps the worktree; \"Remove…\" deletes it (the branch stays).",
      howTo: [
        "Open the repository folder and, in the command palette, choose \"Worktrees: Manage Worktrees…\".",
        "The largest appear first; \"can be cleaned up\" marks those that are clean, with no session or processes and idle for 14 days or more.",
        "To free memory without losing anything, click \"Sleep…\": the dialog lists the processes (pid, command, memory) that will stop.",
        "To free disk space, click \"Remove…\" and check the command in the dialog. If the button is disabled, the sentence below says why (an open session, running processes, uncommitted changes).",
      ],
      flow: [
        "The backend reads `git worktree list` and, for each one: whose it is (the Co-Dev or agent worktrees folder, by repository id), the size (without following links: a linked `node_modules` belongs to the main tree), the last commit and the last change on disk, and the processes whose working directory is inside it (`/proc`; never the IDE itself).",
        "Remove runs the command the dialog showed (`git worktree remove`, never with `--force`; `git worktree prune` when the folder no longer exists) and only if it is still that one. Uncommitted changes keep it. A Co-Dev one goes through Co-Dev's cleanup; the others go to the audit log (`worktree.remove`) before and with the result.",
        "Sleep sends SIGTERM only to the approved processes, each checked again (the same pid with the same start time, still inside the worktree), waits up to 5 seconds and says how many stopped, how many are still running and how many were left alone. It goes to the audit log (`worktree.sleep`) with the command lines.",
      ],
      tips: ["A terminal or an external agent running in a worktree put to sleep closes; the Co-Dev conversation does not (it is not one of its processes)."],
      limits: [
        "Processes are measured only on Linux; on other systems the list says they are not measured and \"Sleep\" is not available.",
        "The size stops at 400,000 entries and says \"at least\".",
        "The main worktree is never removed or put to sleep.",
      ],
    },
  ],
};
