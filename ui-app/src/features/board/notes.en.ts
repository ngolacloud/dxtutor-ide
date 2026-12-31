/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */
import type { FeatureText } from "../../app/notes/types";

export const BOARD_NOTES_EN: FeatureText = {
  id: "board",
  title: "Board (backlog, sprints and kanban)",
  summary:
    "The backlog of the Tasks activity and the kanban board: the issues of each sprint. It is the Project that hands an issue to Co-Dev (“Work on it with Co-Dev”). **Every issue belongs to a project**: the board lives with the open folder (saved per folder, in the desktop app), and without a folder no issues are created.",
  updated: "2026-12-23",
  actions: [
    {
      key: "tasks:openProjectIssue",
      title: "See the Project issues in the Tasks panel",
      where: ["Tasks icon in the activity bar, with a folder that has a Project"],
      what: "The panel shows the issues of the folder's Project, grouped by status, with the points done and the ones waiting for your validation.",
      howTo: [
        "Open the project folder and click Tasks (Ctrl+Shift+T).",
        "Click the name of a status to collapse or expand it. Done ones start collapsed.",
        "Click an issue to open it in the Project, where you change it.",
      ],
      flow: [
        "The panel asks for the list through `services.project.tasks()`, which reads the Project with `project_peek`. This read never creates a Project.",
        "It reads again after each change in the Project and, when drawing, if the last read is more than 2 seconds old.",
        "If the folder had issues on the old board, they move to the Project the first time you open it, and a notice says how many. Those that already existed there with the same title are not duplicated.",
        "If the move fails, a notice says why. The issues stay in the old file, and the app tries again when you open the folder again.",
      ],
      limits: [
        "The panel is read-only: you change the status, the owner and the rest in the Project.",
      ],
    },
    {
      key: "board:new-issue",
      title: "New issue",
      where: ["the board's “+ Issue” button", "“+” and “New issue…” in the Tasks panel", "command palette: “Project: New issue…”"],
      what: "Creates an issue in the backlog of the open project from a title (the “fix:” prefix makes it a fix).",
      howTo: [
        "Open the project folder (File → Open Folder…, in the desktop app).",
        "Click “+ Issue” (or use the command palette) and type the title.",
        "In the desktop app, the issue is created in the folder's Project, outside any sprint, and a notice gives its key.",
      ],
      flow: [
        "The engine (`board-engine.ts`, `newIssue`) confirms that a project folder is open (port `store.project()`).",
        "Without a folder, it shows the notice and creates nothing: no issue exists outside a project.",
        "With a folder, it opens the command palette and creates the issue in the Project (`services.project.createIssue`). The Project's rules apply: if it refuses, a notice says why and nothing is created.",
      ],
      limits: [
        "In the browser there are no folders: the board is shown, but it does not create issues.",
        "In the browser the board only exists while the page is open.",
      ],
    },
    {
      key: "board:gen-backlog",
      title: "Generate a backlog from the Studio",
      where: ["the Studio's “Generate backlog & delegate →” button", "button on the empty board", "Project menu", "command palette: “Project: Generate backlog from the Studio”"],
      what: "Creates the issues for the components planned in the Studio (the ADR, a service, web application or schema per component, the runtime artifacts and the smoke test) and sends them as proposals to the Project inbox.",
      howTo: [
        "Open the project folder.",
        "In the Studio, add planned components (dashed outline) and fix the errors in the design.",
        "Click “Generate backlog & delegate →”.",
      ],
      flow: [
        "The engine (`genBacklog`) refuses without an open project folder, with the notice.",
        "It also refuses a design with errors or without new planned components.",
        "It prepares the issues (`genBacklogIssues`), sends them as proposals to the Project inbox (`projectInbox.propose`), marks the components as in progress and opens it.",
        "If a proposal does not arrive, a message says how many arrived and the components stay planned, so you can generate again.",
      ],
      tips: ["The context of each component (technology, folder and links) becomes the issue description when you accept it."],
    },
  ],
};
