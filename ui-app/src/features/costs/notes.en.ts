/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const COSTS_NOTES_EN: FeatureText = {
  id: "costs",
  title: "Agents: cost and quality: what each agent and model spent, and how much of its work had to be done again",
  summary:
    "Each turn of Co-Dev, or of an agent of your account (Claude Code, Codex…), is measured: the tokens, the cost, whether it was right first time, and the rework it gave. The tab compares agents and models in the open project and says what the numbers suggest changing.",
  updated: "2026-12-31",
  actions: [
    {
      key: "cmd:Co-Dev: Agents' cost and quality",
      title: "See what each agent cost and how often it was right",
      where: ["command palette › Co-Dev: Agents' cost and quality", 'Settings › Cost and performance › "See what each agent costs"'],
      what: "Shows the total, who spent the most, who used the most tokens, who was right first time most often and who was cheapest per good turn; below, a table by agent and model, and the cost per day.",
      howTo: [
        'Open the palette (Ctrl+Shift+P) and choose "Co-Dev: Agents\' cost and quality".',
        'Choose 7, 30 or 90 days; "Refresh" reads again (it reads by itself at the end of each turn).',
        'Read "What the numbers suggest" and click "Cost and performance settings" to change the parameters.',
      ],
      flow: [
        "At the end of each turn, the app writes a row in the local database (`agent_turns`): agent, model, effort, tokens, cost, blocks accepted and rejected, repairs, checks, and how it ended. Sub-agents count in the turn that asked for them.",
        "A turn is judged when you accept or reject blocks, when the project's checks run, or when you go back to its checkpoint. It was right first time if it ended with no block rejected, no repair, no failing check, and was not undone.",
        "The cost per good turn divides everything the judged turns cost by the good ones: rework counts. Quality only compares those with 5 judged turns or more.",
      ],
      tips: ["To compare two models, use them on the same kind of work: one that only gets the hard tasks looks worse than it is."],
      limits: [
        "There are numbers only for turns made since the version that measures them, and only on this machine.",
        "The amounts are the price of the tokens on the API. With a subscription you are not charged them: use them to compare.",
        'An agent that does not say its cost (today, Codex) shows its tokens and "no price known", and is left out of the totals in money.',
      ],
    },
  ],
};
