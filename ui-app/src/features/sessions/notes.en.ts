/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const SESSIONS_NOTES_EN: FeatureText = {
  id: "sessions",
  title: "Sessions: projects, worktrees, Co-Dev conversations and agents in one place",
  summary:
    "The \"Sessions\" view of the activity bar shows everything working in the open folder: each project in the workspace, the checkouts where work happens (the main folder, on the branch in use, and the worktrees of Co-Devs and external agents) and, in each checkout, the Co-Dev conversations and the agents, with their status, model and how long ago. What needs you is counted on the activity bar; what finished and you have not seen yet appears in bold.",
  updated: "2026-12-04",
  actions: [
    {
      key: "sessions:open",
      title: "See and open what is running",
      where: ["activity bar › Sessions"],
      what: "Each row is a Co-Dev conversation or an external agent, inside the checkout where it works. Clicking a conversation shows it in the Co-Dev panel; clicking an agent opens the tab with its terminal. An issue waiting for another session to close also appears, with the issue it clashes with.",
      howTo: [
        "Open the project folder and click the \"Sessions\" icon on the activity bar.",
        "Find the conversation or the agent under the checkout where it works (the main folder or a worktree).",
        "Click the row to open it.",
      ],
      flow: [
        "Co-Dev registers `services.codevWork` (the sessions of the \"Co-Devs\" strip, with the request, the model and the times from the agent map, and the `codev_worktrees` worktrees); the agents register `services.agents` (the runs and the leftover worktrees).",
        "`sessions/domain/tree.ts` arranges them: a conversation goes to the project of its issue (H2), an agent to the project of the folder where it runs (the root, in a worktree), and each one to the checkout where it works. First what needs you, then what is working, then the rest.",
        "The view listens to changes from the owners and redraws at most every 50 ms; while something is working, the age advances every second.",
      ],
      tips: [
        "The number on the activity bar counts the conversations with a decision waiting for you.",
        "A \"quiet\" agent has written nothing for a few seconds: it may be waiting for you or thinking; the CLIs do not say which.",
        "A worktree with nothing running appears in italics (\"nothing running here\"); clean it up in the \"Co-Devs\" strip or the \"Agents\" strip.",
      ],
      limits: [
        "Desktop app only, with a folder open.",
        "Shows what is open in this window: saved conversations that are not open are resumed from Co-Dev.",
      ],
    },
    {
      key: "sessions:project",
      title: "Switch projects and tidy the view",
      where: ["Sessions › project name", "Sessions › checkout branch", "Sessions › ◉ (active only)", "Sessions › ＋ (start an agent)"],
      what: "Clicking a project that is not the current one makes it current (the same as the `◫` in the status bar: Project and new conversations now belong to it); clicking the current one closes or opens it. Clicking a checkout's branch closes or opens its list. ◉ shows only what is working, waiting or not yet seen. ＋ starts an external agent.",
      howTo: [
        "Click the name of another project to work on it.",
        "Click ◉ to hide what has finished and you have already seen.",
      ],
      flow: [
        "Switching projects calls `workspaceProjects.select` (remembered per folder). What is open or closed and the filter belong only to this view (they are not saved).",
        "＋ is the same as \"Agents: Start an Agent…\" in the command palette (`services.agents.start`).",
      ],
      tips: ["A closed project shows how many things are active in it."],
      limits: ["＋ appears only when external agents are available (desktop app with a folder)."],
    },
  ],
};
