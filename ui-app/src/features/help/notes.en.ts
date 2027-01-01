/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const HELP_NOTES_EN: FeatureText = {
  id: "help",
  title: "Help: the documentation and the shortcuts inside the app",
  summary:
    "The **Help** tab has the documentation of the app's actions: what each one does, how to use it, the tips and the limits. It works without a network and shows in the language of the interface.",
  updated: "2026-12-31",
  actions: [
    {
      key: "cmd:Help: Search the documentation…",
      title: "Search the documentation",
      where: ['Help menu › "Search the documentation…"', 'palette › "Help: Search the documentation…"'],
      what: "Searches every action described in the app's notes. Each result gives the name of the action, the part of the app it belongs to and what it does.",
      howTo: [
        'Open the Help menu and choose "Search the documentation…".',
        "Type one or more words; accents and capitals do not matter.",
        "Click a result, or press Enter to open the first one.",
        "Without a search, choose a topic in the left column to see its actions.",
      ],
      flow: [
        "The notes (`features/<f>/notes.ts` and `notes.en.ts`) load with an `import()` the first time the tab opens: the app does not read them at startup.",
        "A result must have all the words. The title weighs most, then the topic, the place and what the action does.",
        'The "Open this page online" button opens the topic\'s page of the documentation site, in your browser.',
      ],
      tips: ["Type the name of the button or command you are looking at: that is how the notes say where an action is."],
      limits: ["It only finds what is in the notes: for a part of the app without notes, use the online documentation."],
    },
    {
      key: "cmd:Help: Tips",
      title: "See the tips",
      where: ['Help menu › "Tips"', 'palette › "Help: Tips"', 'Help tab › "Tip of the day"'],
      what: "Gathers the tips of all the notes, by topic. The start page of Help shows one a day.",
      howTo: ['Open the Help menu and choose "Tips" to see the list.', 'On the start page of Help, "Another tip" shows the next one.'],
      flow: ["The tips come from the `tips` field of the notes; none is written only for this list.", "The tip of the day depends only on the date: it stays the same all day."],
    },
    {
      key: "cmd:Help: Keyboard shortcuts",
      title: "See all the keyboard shortcuts",
      where: ['Help menu › "Keyboard shortcuts"', 'palette › "Help: Keyboard shortcuts"', "Settings › Shortcuts"],
      what: "Opens the list of every key of the app, by topic, with a search.",
      howTo: ['Open the Help menu and choose "Keyboard shortcuts".', "Type the name of the action, or the key, in the box."],
      flow: ["The list comes from one table (`app/shortcut-table.ts`), which also gives the shortcuts page of the site.", "Keys of commands the table does not know, such as those of extensions, show at the end."],
      tips: ["Ctrl+Tab and Ctrl+Shift+Tab switch tabs, and Ctrl+W closes the open one."],
      limits: ["The keys cannot be changed.", "In a terminal, almost every key belongs to the shell."],
    },
  ],
};
