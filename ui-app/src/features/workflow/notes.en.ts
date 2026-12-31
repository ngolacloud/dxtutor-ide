/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const WORKFLOW_NOTES_EN: FeatureText = {
  id: "workflow",
  title: "Workflow of the agents: the order in which agents work in the project, drawn from a request",
  summary:
    "A project can have one workflow or several: one for features, another for bugs, another for the infrastructure. You describe how you want to work, Co-Dev reads the project and proposes the drawing; once you accept it, the agents of Co-Dev and of your account follow it.",
  updated: "2026-12-31",
  actions: [
    {
      key: "workflow:ask",
      title: "Ask Co-Dev to draw the workflow",
      where: ['Workflow tab › "Ask Co-Dev to draw it"', "Co-Dev chat › /workflow <how you want to work>"],
      what: "Co-Dev looks into the project (tests, CI, infrastructure, written rules) and proposes one or more workflows. The drawing opens in the tab; nothing is written until you accept it.",
      howTo: [
        "Type in the chat, for example, `/workflow a bug starts with a failing test; I approve every migration`. Without a request, it proposes what fits this project.",
        "Look at the drawing, the kinds of issue of each workflow and where it stops for you.",
        'Click "Accept and activate", or "Discard". To change it, write another request in the same conversation.',
      ],
      flow: [
        "`/workflow` opens a conversation with the tool `workflow_propose`. Rust validates the drawing and gives the problems back to the agent until it is right; only then is it shown.",
        "A drawing is refused when the code reaches the integration without checks and without a review, when it has a loop without a limit or a step without a way out, or when a kind of issue is in two workflows.",
        "Accepting writes `.dxtutor/workflow.json` and activates it for you, on this machine.",
      ],
      tips: ['Each step costs time and tokens: a short workflow is enough for almost everything. Use "Person" only where a mistake is dear.'],
      limits: ["The drawing carries no commands: it says the order of the work, and dxtutor runs nothing because of it."],
    },
    {
      key: "cmd:Co-Dev: Workflow of the agents",
      title: "See, change and activate the workflow",
      where: ["command palette › Co-Dev: Workflow of the agents"],
      what: "Shows the drawing of each workflow, what would enter with the issues of now and where it would stop. You can change titles, notes and limits, add and remove steps, say which issues it is for, and turn it on or off.",
      howTo: [
        "Without a file, the tab shows three examples (feature, bug, infrastructure): activate them as they are, or change them first.",
        'In "For issues of kind" choose which ones follow this workflow; the usual one serves requests without an issue and the kinds no other takes.',
        '"Save and activate" makes the agents follow it; "Turn off" leaves the file and stops them following it.',
      ],
      flow: [
        "At the start of each conversation, the agent gets the order of the steps of the right workflow: the one for the kind of the issue it works on, or the usual one. If the workflow changes in the middle, it gets the new one with the next request; if you turn it off, it is told.",
        "The file belongs to the project and goes to git, but it counts only for whoever activated it: if another one arrives by `git pull`, it stays off until you see it and activate it.",
        "A file that changed since you opened it is not replaced: the app asks you to read it again.",
      ],
      tips: ['See in the "Agents: cost and quality" tab whether a new workflow lowered the rework.'],
      limits: [
        "The workflow guides the agents; it does not force them. What does are the approvals, the project's checks and the integration gate, which stay as they were.",
        "No agent starts by itself because of the drawing: running a whole sprint by it does not exist yet (ADR-0022, W9).",
        "The number of agents in a code step is an indication to the agent; the app does not open sessions by it.",
      ],
    },
  ],
};
