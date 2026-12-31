/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const QUOTA_NOTES_EN: FeatureText = {
  id: "quota",
  title: "Provider quotas in the status bar",
  summary:
    "Shows how much of the quota of the provider Co-Dev uses you have already spent and when it resets, exactly as the provider says it: the limits the API returns in each answer and, if you use the Codex CLI, the 5-hour and weekly windows of your plan. Nothing is estimated: without numbers, the item does not show.",
  updated: "2026-12-05",
  actions: [
    {
      key: "quota:toggle",
      title: "See the provider quotas",
      where: ["status bar › item with the gauge (before ctx)"],
      what: "The item says the percentage used of the tightest window of Co-Dev's active provider and how long until it resets (it turns yellow from 80%, red when the limit is reached). One click opens the list of all providers with each window, what is left, the time it resets and where and when it was read.",
      howTo: [
        "Chat with Co-Dev: after the first answer, the item shows with the numbers from the API.",
        "Hover over it to see the window and the reset time; click for the full list.",
        "Esc, ✕ or a click outside closes the list.",
      ],
      flow: [
        "Each model answer to Co-Dev carries limit headers (Anthropic's `anthropic-ratelimit-*`, the OpenAI format's `x-ratelimit-*`); the backend keeps those of the last answer from each provider, a 429 answer included (`tutor_agent::quota`).",
        "The Codex CLI plan limits are read from the end of the most recent session it saved in `~/.codex/sessions` (or `$CODEX_HOME`), only if it is less than 8 days old.",
        "The UI asks `quota_status` at startup, at the end of each Co-Dev turn and every minute. A window whose reset time has passed counts as reset.",
        "No credential is read for this and nothing is sent: only answers that have already arrived and files on this machine are read.",
      ],
      tips: ["Switching Co-Dev's provider changes the window the item shows."],
      limits: [
        'Claude Code and Gemini CLI do not write their plan usage on this machine: they show as "not reported".',
        "The API numbers are from the last request: with several programs using the same key, they may lag until the next answer.",
        "Ollama (local) has no quota. In the browser the item does not exist.",
      ],
    },
  ],
};
