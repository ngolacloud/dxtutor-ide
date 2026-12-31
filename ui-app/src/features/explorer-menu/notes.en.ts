/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const EXPLORER_MENU_NOTES_EN: FeatureText = {
  id: "explorer-menu",
  title: "Right-click a folder in the explorer: the project flow at hand",
  summary:
    "A folder that is a workspace project brings its development flow to the right-click menu: the backlog written by Co-Dev from the code, the Project board, a Co-Dev conversation in that project, the tests and the linter, RUN and a terminal in the folder. Any folder has New File, New Folder, Open in Terminal and Copy Path.",
  updated: "2026-12-02",
  actions: [
    {
      key: "explorer-menu:run",
      title: "Creating a project's backlog with Co-Dev",
      where: ["explorer › right-click a project folder › Create backlog with Co-Dev…"],
      what: "Delegates to Co-Dev the reading of the whole project (code, tests, README, documentation and configuration): it identifies the features that already exist and what is missing or broken (features and fixes) and proposes the complete backlog, which appears in the chat for you to create the Project.",
      howTo: [
        "In the explorer, right-click the project folder (the workspace root or a project inside it, such as `apps/web`).",
        'Choose "Create backlog with Co-Dev…". The project becomes the current project and the conversation opens with the request.',
        'When Co-Dev finishes, the draft card in the chat offers "Create the Project" (and "Create and approve Ready").',
      ],
      flow: [
        "The menu selects the project (`workspaceProjects.select`) and sends `/backlog …` to the chat (`handlePrompt`), as if typed: it opens a backlog session (set 11) in the current project (H2).",
        "The request is `domain/menu.ts::backlogRequest`; the draft rules (criteria, scope with real files, dependencies) are those of `/backlog` (`tutor_board::project::backlog::validate`).",
      ],
      limits: [
        "Desktop app only, with a folder open and a provider with an agent.",
        "Only folders that are workspace projects (those of `workspace_projects`) get the project entries.",
      ],
    },
    {
      key: "explorer-menu:run",
      title: "The rest of a project's flow from the right-click menu",
      where: ["explorer › right-click a project folder"],
      what: 'Opens that project\'s Project board, starts a new Co-Dev conversation in it, runs the declared tests or linter (in a task terminal, in the project folder), runs RUN (at the workspace root) or opens a terminal in the folder. With several projects, "Work in this project" makes it the current project.',
      howTo: [
        "Right-click the project folder; choose the entry (the arrows and Enter also work; Esc closes).",
        "The tests and the linter show the command on the right: they are the project's (`package.json`, `Cargo.toml`… or `.dxtutor/workspace.json`).",
      ],
      flow: [
        "Each project entry selects it first: the Project board, the new conversation and the backlog session work on the current project.",
        'The tests and the linter run through `DXR.term.runTask` with the project\'s `cwd`; "Open in Terminal" through the panel\'s `DXR.term.open(cwd)`.',
      ],
      tips: [
        "A folder that is not a project has New File, New Folder (with the folder already in the path), Open in Terminal and Copy Path (absolute or relative).",
      ],
      limits: [
        "With PairCode as host, right-click still marks files and folders as private.",
        "On a file, right-click has no menu of its own.",
      ],
    },
  ],
};
