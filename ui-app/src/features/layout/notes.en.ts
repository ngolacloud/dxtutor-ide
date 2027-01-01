/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const LAYOUT_NOTES_EN: FeatureText = {
  id: "layout",
  title: "Customize the layout: what the frame shows and where each part sits",
  summary:
    'The title bar has search, the toggles for the three areas (side bar, bottom panel, Co-Dev) and "Customize Layout…", which opens a dialog with everything else: hide the menu bar, the activity bar or the status bar, put the side bar on the right, align the bottom panel, open the quick input in the center, center the editor, and the Zen and full screen modes. What you choose is kept on this machine.',
  updated: "2026-12-29",
  actions: [
    {
      key: "layout:open",
      title: "Customize Layout",
      where: [
        'title bar › "Customize Layout…"',
        "command palette › View: Customize Layout…",
        "View menu › Customize Layout…",
      ],
      what: "Opens the dialog with three sections: what is visible, where each part sits and the display modes. Each row shows the existing shortcut, when there is one.",
      howTo: [
        'Click the frame icon in the title bar (or "View: Customize Layout…" in the command palette).',
        "Turn on and off what you want to see: menu bar, activity bar, primary side bar, secondary side bar (Co-Dev), panel and status bar.",
        "Choose the side of the side bar (left or right), the panel alignment and where the quick input opens (top or center).",
        'Under "Modes", turn on full screen, Zen mode or the centered layout.',
        '"Reset to defaults" puts everything back (it is disabled when everything is already as it was born).',
      ],
      flow: [
        "What is ours (frame visibility, side of the side bar, quick input, centered, Zen) is a pure state that becomes classes on the page (`lay-*`); the feature's CSS does the rest. It is saved in `dx-layout`, in local storage, and comes back at startup, except Zen, which never comes back saved (an app that opened in Zen would hide everything without explanation).",
        "The primary side bar, the secondary one and the panel have NO state here: they are still the widths that the frame keeps, with their toggles and shortcuts (Ctrl+B, Ctrl+Alt+B, Ctrl+J). The dialog reads them when it opens, so it never shows a state different from what you see.",
        "With the side bar on the right, it and the secondary one swap sides (as in VS Code) and dragging the separators is inverted: the resizers ask which side at the moment they are grabbed.",
        "Full screen belongs to the app window (or the browser screen, when the page can request it). Zen mode hides the bars through CSS and requests full screen; on leaving, exactly what was there comes back.",
      ],
      tips: [
        "Zen mode loses nothing: the widths stay where they were and come back when you leave.",
        'Ctrl+K Z enters and leaves Zen; F11 is full screen (while debugging, F11 is still the session\'s "step into").',
      ],
      limits: [
        "There is no secondary activity bar in dxtutor: the secondary side bar is the Co-Dev panel.",
        "Full screen appears disabled, with the reason, when the platform does not offer it.",
      ],
    },
    {
      key: "chrome:goPane",
      title: "The activity bar, the gear and the status bar",
      where: ["activity bar (on the left)", "activity bar › gear", "status bar (at the bottom)"],
      what: "The activity bar opens the views, in VS Code order and then dxtutor's own; the account and the gear sit at the bottom. The gear opens a menu with the command palette, Settings, extensions, shortcuts, themes, the layout and updates. The status bar says, on the left, the remote connection, the branch, the distance to the upstream and the problems; on the right, what belongs to the file (line author, position, indentation, encoding, language) and to Co-Dev.",
      howTo: [
        "Click an icon to open the view; click again to collapse the side bar.",
        'In a short window, the views that do not fit are under "…".',
        "Click the gear for the menu; Ctrl+, opens Settings directly.",
        'Click "2↓ 1↑" to open Source Control, where fetch, pull and push are.',
      ],
      flow: [
        "The frame measures the bar on every height change and hides views from the bottom up until it fits; the open one is never hidden.",
        'The "↓ ↑" comes from the same refs as the Commit Graph and is read again when its branch or commit changes.',
      ],
      tips: ["A status bar item with nothing to say takes no space."],
      limits: [
        'The "↓ ↑" counts against what the last fetch brought, and only appears in the desktop app, on a branch with an upstream.',
        "The encoding is always UTF-8: the IDE does not open text in any other. Updates only appear in the desktop app.",
      ],
    },
    {
      key: "cmd:View: Set Panel Alignment to Center",
      title: "Aligning the panel",
      where: [
        '"Customize Layout…" › Position › Panel alignment',
        "command palette › View: Set Panel Alignment to Center / to Justify / to Left / to Right",
      ],
      what: "Decides how far the bottom panel (terminal, problems, output) extends, as in VS Code: only under the editor (center, the default), edge to edge (justify), or to the left or right edge, under whatever side bar is there.",
      howTo: [
        'Open "Customize Layout…" and choose the alignment under "Position".',
        'Or, in the command palette, search for "panel" and choose one of the four.',
      ],
      flow: [
        "The alignment is feature state (`panel` in `dx-layout`) and becomes the class `lay-panel-justify`/`-left`/`-right` (center has no class).",
        "No node moves: with one of those classes, the editor area stops having its own box (`display:contents`) and its children (tabs, breadcrumbs, editor and panel) join the frame grid; the panel spans the alignment columns and the side bar it covers ends above it.",
        'With the side bar on the right the columns swap, and "left" then covers Co-Dev.',
      ],
      tips: ["Justify gives the widest terminal possible, useful for long outputs.", "Drag the top edge of the panel to change its height; double-click it, or use the button at the right of the panel, to maximise it."],
      limits: ["There is no vertical panel (left or right of the editor)."],
    },
    {
      key: "layout:search",
      title: "Searching from the title bar",
      where: ["title bar › magnifier icon"],
      what: "Opens the workspace search panel, the same as Ctrl+Shift+F.",
      howTo: ["Click the magnifier, to the left of the area toggles."],
      flow: ["It opens the side bar Search pane (`goPane('search')`), with nothing new underneath."],
    },
  ],
};
