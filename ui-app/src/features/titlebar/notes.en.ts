/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const TITLEBAR_NOTES_EN: FeatureText = {
  id: "titlebar",
  title: "The title bar: minimize, maximize, close, drag and resize",
  summary:
    "The app runs without the system window frame: the title bar is the IDE's own, as in Antigravity and VS Code. The three slim buttons on the right minimize, maximize (or restore) and close the window; dragging the bar moves the window; a double click on it maximizes; and the window edges can still be grabbed to resize.",
  updated: "2026-12-01",
  actions: [
    {
      key: "win:minimize",
      title: "Minimize, maximize/restore and close the window",
      where: ["title bar › the three buttons on the right"],
      what: "The IDE's own window controls. The middle button changes icon with the state: a square to maximize, two overlapping squares to restore.",
      howTo: [
        "Click the dash to minimize.",
        "Click the square to maximize; with the window maximized, the same button restores it.",
        "Click the X to close the window (the red only shows with the pointer over it, so you do not close by mistake).",
      ],
      flow: [
        "Each button calls the matching command of the Tauri window plugin (minimize, maximize/restore, close), with the permissions declared in `src-tauri/capabilities/default.json`.",
        'The "maximized" state is ALWAYS asked of the window (at startup, after maximizing and when the window changes size, with a 150 ms pause so that dragging does not make one request per frame). The icon never guesses the state.',
        "If the window refuses (for example, a missing permission), a notice with the error appears, never a button that silently does nothing.",
      ],
      tips: ["In the browser there is no window to control: the buttons do not even appear."],
      limits: ["Desktop app only."],
    },
    {
      key: "titlebar:drag",
      title: "Moving and resizing the window",
      where: ["title bar (drag)", "window edges and corners"],
      what: "Dragging the title bar moves the window; a double click on it maximizes or restores. The four edges and four corners can be grabbed to resize, as in a framed window.",
      howTo: [
        "Grab an empty spot on the title bar and drag to move the window.",
        "Double-click the bar to maximize; double-click again to restore.",
        "Move the pointer to an edge or corner (the cursor changes) and drag to resize.",
      ],
      flow: [
        "A `mousedown` on the bar that does not fall on a button or a text field calls the plugin's drag command: from then on the window manager is in charge, so there is no jumpy dragging.",
        "A `mousedown` on one of the eight grips (`.rz-grip`, 3 px on the edges and 8 px on the corners) calls the resize command with that grip's direction.",
        "With the window maximized the grips disappear: there is nothing to resize.",
      ],
      tips: ["The menus, the command box and the layout toggles on the bar never drag the window: they are buttons, and the click is theirs."],
      limits: [
        "Desktop app only. Moving and resizing belong to the system window manager: in an environment without one (a test X server, for example) the request arrives but nothing moves.",
      ],
    },
  ],
};
