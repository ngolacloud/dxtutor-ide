/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const JUMP_NOTES_EN: FeatureText = {
  id: "jump",
  title: "Jump palette: go straight to a conversation, an agent, a tab, a worktree or a project",
  summary:
    "With several Co-Dev conversations, external agents, worktrees and tabs open at the same time, finding where each thing is costs clicks. The jump palette puts everything in one list — first what needs you, then what is working, the tabs, what finished and you have not seen yet — and one choice takes you there.",
  updated: "2026-12-07",
  actions: [
    {
      key: "cmd:Go: Jump To…",
      title: "Jump to…",
      where: ["shortcut › Ctrl+Shift+J", "command palette › Go: Jump To…"],
      what: "Opens the palette with the Co-Dev conversations, the external agents, the waiting issues, the open editor tabs, the worktrees and the projects of the workspace; each line says the type, the state, the project, the branch and how long ago. Choosing a line opens it.",
      howTo: [
        "Press Ctrl+Shift+J (also with the focus on a terminal: the key belongs to the app).",
        'Type to filter: the title is matched letter by letter, as in Ctrl+P; the rest of the line (state, project, branch, path) by words — "needs web" shows only what needs you in the web project.',
        "Enter (or a click) takes you there; Esc closes.",
      ],
      flow: [
        'The list is the SAME tree as the "Sessions" sidebar (project → checkout → conversation/agent), read when the palette opens, plus the editor tabs. Nothing is kept separately.',
        "The order: what needs you (a decision, hunks to review), what is working, the tabs in tab-bar order, what finished and you have not seen yet, the rest of the conversations and agents, the worktrees, the projects and, last, the tab you are already on.",
        'A conversation opens in the Co-Dev panel and an agent in its terminal (and they stop being unseen); a tab is shown; a waiting issue opens the Co-Dev conversation, where the "Co-Devs" strip is.',
        "A worktree with someone working in it takes you to that conversation or agent; one with no one opens the worktree resources view (what takes up space, the processes, put to sleep, remove).",
        'A project that is not the current one becomes current (like the click in the "Sessions" sidebar) and the sidebar opens in it.',
      ],
      tips: ['The dot on each line has the color of the state, as in the "Sessions" sidebar: yellow needs you, green working, red failed.'],
      limits: [
        "With no folder open (and in the browser) there are only the tabs.",
        "Projects show only in a workspace with more than one project.",
        "Ctrl+J still opens and closes the bottom panel, as in VS Code.",
      ],
    },
  ],
};
