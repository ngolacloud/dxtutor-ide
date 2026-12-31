/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const INBOX_NOTES_EN: FeatureText = {
  id: "inbox",
  title: 'The "Needs you" box',
  summary:
    "A single list of what is waiting for you: Co-Dev decisions and questions, changes to review, worktrees that were not created, autonomy steps that stopped, external agents that finished or are quiet, and conversations that finished while you were looking elsewhere. With dxtutor in the background, a system notification tells you when something new arrives.",
  updated: "2026-12-06",
  actions: [
    {
      key: "inbox:toggle",
      title: "See what needs you",
      where: ["status bar › bell with the number (before ctx)", "command palette › Inbox: Show What Needs You"],
      what: "The bell says how many things are waiting for you and takes the warning color when one of them keeps work from moving (a decision, a review, a worktree, the autonomy). One click opens the list: each line says what, why and how long ago, with the button that takes you to the place where you resolve it.",
      howTo: [
        'Click the bell in the status bar (or choose "Inbox: Show What Needs You" in the command palette).',
        'On each line, "Decide", "Review" or "Open" takes you to the conversation, the review, the integration panel or the agent\'s terminal.',
        'On a worktree that failed, "Try again" runs the same approved command and "Cancel" gives up; "Show" takes you to the card with the steps.',
        '✕ removes from the list what can leave without doing anything (a finished turn, an agent that finished or is quiet, a stop of the autonomy); "Clear finished" removes all of these at once.',
        "Esc, ✕ at the top or a click outside closes the list.",
      ],
      flow: [
        "The list keeps nothing of its own: it asks each owner, on the spot, what is waiting — the Co-Dev sessions (a pending decision or hunks to review), the external agents, the failed worktree creations and the autonomy stops — and sorts by urgency (`buildInbox`, pure).",
        "A decision or a review only leaves when you resolve it in its own place; the others leave with ✕ or when the owner no longer has them (opening the integration panel of an issue forgets its stop).",
        "A finished turn shows only for a conversation that is not in view and that finished after the last time you opened it; a quiet agent shows after 30 s without output in the terminal.",
        "The list is rebuilt when an owner reports a change, and every 5 seconds (for the ages and the silences).",
      ],
      tips: ['"Quiet" is only the silence in the terminal: the agent CLIs do not say whether they are waiting for you.'],
      limits: ["It exists only in the desktop app; in the browser the bell does not show."],
    },
    {
      key: "inbox:notify",
      title: "Get notified with dxtutor in the background",
      where: ['"Needs you" list › "Notify me when dxtutor is in the background" checkbox'],
      what: "When something NEW arrives in the list and dxtutor is not in front (another application has the focus, or it is minimized), the system shows a notification saying what it is. On by default; the checkbox turns it off.",
      howTo: ["Open the list from the bell and check or uncheck the box at the bottom."],
      flow: [
        "Only what arrived after the app opened counts: what was already waiting at startup does not notify. Something that happens again (another stop, another failure, another turn) counts as new.",
        'Arrivals are grouped for 1.5 s: several at once give one notification ("N things need you").',
        "The backend (`notify_desktop`) runs a fixed program — `notify-send` on Linux, `osascript` on macOS (the text goes as an argument, never inside the script) — with the text run through secret redaction, truncated and never starting with `-`.",
        "The preference is stored on this machine (`dx-inbox-notify`).",
      ],
      limits: [
        "On Linux it needs `notify-send` (package `libnotify-bin`); without it there is no notification and the list keeps working.",
        "On Windows there is no notification yet.",
      ],
    },
  ],
};
