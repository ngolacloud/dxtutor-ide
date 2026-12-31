/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const EDITING_NOTES_EN: FeatureText = {
  id: "editing",
  title: "Writing code: automatic pairs, quotes and indentation",
  summary:
    "The editor closes parentheses, brackets, braces and quotes, keeps the indentation when you press Enter (and goes up a level after a `{` or a Python `:`), puts the `}` at the level of its `{` and indents with the file's unit. It applies in the file editor and in the Learning Track one.",
  updated: "2026-12-02",
  actions: [
    {
      key: "editing:keys",
      title: "Pairs, quotes and indentation as you type",
      where: [
        "editor: when typing `(` `[` `{` `\"` `'` `` ` ``",
        "editor: Enter, Tab, Shift+Tab, Backspace",
        "Learning Track: the exercise editor",
      ],
      what: "Typing `(` gives `()` with the cursor in the middle; with text selected, it wraps it. Typing the closer that is already there moves past it. Enter between `{` and `}` opens the block with the closer on the line below. Backspace in an empty pair deletes both, and in the leading spaces of a line deletes one level. Tab with several lines selected indents them all; Shift+Tab removes a level.",
      howTo: [
        "Type normally: `func main() {` and Enter gives the inner line already indented and the `}` below.",
        "To wrap a word in quotes or parentheses, select it and type the quote or the parenthesis.",
        "Select several lines and press Tab (or Shift+Tab) to change the indentation of all of them.",
      ],
      flow: [
        "The rules are pure (`editing/domain/auto-edit.ts`): they take the text and the selection and return the edit; the language comes from the language registry by file name. `editing/ui/keys.ts` applies it through the browser's `insertText`, so Ctrl+Z undoes each step and the file is saved as when you type.",
        'The indentation unit is the one the file already uses (tabs or N spaces, the same detection as "Format Document" without a server); in a file with no indentation, tabs in Go and Makefile, the course\'s in Learning Track and 4 spaces elsewhere.',
        "A quote is not closed after a letter (`don't`), after `\\`, or when it is closing a string already open on the line; `'` is never closed in Rust (lifetimes). A parenthesis is only closed before a space, the end of the line, another closer or `,` `;` `:`.",
        "With the suggestion list open, Enter and Tab belong to it (they accept the suggestion).",
      ],
      tips: ["The `{` and `[` of a Portuguese keyboard (AltGr) also count: AltGr reaches the editor as Ctrl+Alt."],
      limits: [
        "In a file with no known language (a `.txt`) nothing closes by itself; Enter only keeps the indentation.",
        "The closer moves past what is already written ahead of the cursor, even if the editor did not put it there.",
      ],
    },
  ],
};
