/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const PANEL_NOTES_EN: FeatureText = {
  id: "panel",
  title: "Terminal and bottom panel",
  summary:
    "The bottom panel has the terminal, the problems, the output and the project's services. The terminal runs your real shell, in the open folder, with your history and your configuration.",
  updated: "2026-12-31",
  actions: [
    {
      key: "xt-new",
      title: "Use the terminal",
      where: ["Ctrl+` (Control on the Mac too)", "Ctrl+Shift+` (another terminal)", "Ctrl+Shift+5 (split)", "panel bar › Terminal"],
      what: "Opens your shell in the project folder. Programs that use the mouse, such as vim, htop or lazygit, receive the clicks and the wheel.",
      howTo: [
        "Press Ctrl+` to open or close the terminal.",
        'Use "+" for another terminal and the arrow beside it to choose the shell.',
        "Select with the mouse and copy: Cmd+C on the Mac, Ctrl+Shift+C on Linux and Windows.",
        "Paste with Cmd+V on the Mac, or with Ctrl+Shift+V on Linux and Windows.",
      ],
      flow: [
        "The backend opens a system terminal (PTY) and starts the shell. On macOS it is a login shell, as in Apple's Terminal, so the PATH is the same.",
        "The output arrives in 5 ms batches. If the page falls behind, the program waits a little, as in any terminal, and the app does not fill the memory.",
        "What you type goes into an ordered queue. Pasting a large text into a program that is not reading no longer blocks the window.",
      ],
      tips: [
        "On the Mac, the keys with Control belong to the shell: Ctrl+R searches the history and Ctrl+C stops the program. Cmd+K clears the terminal.",
        "In a program that uses the mouse, hold Shift (Option on the Mac) to select text.",
        'On the Mac, the Option key types characters. To use it as Meta, turn on "Option Key as Meta" in the arrow\'s menu.',
      ],
      limits: [
        "In the browser the terminal is an imitation: it only knows this folder's files and git.",
        'It is drawn inside the app\'s window, it is not the system\'s terminal application. For that one, see "Open in the System Terminal".',
      ],
    },
    {
      key: "xt-system",
      title: "Open in the System Terminal",
      where: ["terminal bar › Open in the System Terminal", "command palette › Terminal: Open in the System Terminal"],
      what: "Opens the folder you are in, in your system's terminal application.",
      howTo: ["Open a folder.", "Click the button in the terminal bar."],
      flow: [
        "The backend checks that the folder is the project's or inside it.",
        "It starts Terminal on macOS, Windows Terminal or PowerShell on Windows, and the distribution's chosen terminal on Linux. The folder goes as an argument, with no shell in between.",
      ],
      limits: ["You cannot choose another application: on macOS it always opens Apple's Terminal."],
    },
    {
      key: "panel:size",
      title: "Change the size of the panel",
      where: ["top edge of the panel", "panel bar › Maximise Panel"],
      what: "Makes the panel larger or smaller, maximises it or closes it. The height is remembered.",
      howTo: [
        "Drag the top edge to change the height.",
        "Double-click the edge to maximise, and again to restore.",
        "With the keyboard, focus the edge and use the arrows, Home, End and Enter.",
      ],
      flow: ["While you drag, only the height changes. The terminal's program gets the new size when you stop."],
      tips: ["Drop the edge at the bottom of the window to close the panel.", "Opening a file restores the size of a maximised panel."],
    },
  ],
};
