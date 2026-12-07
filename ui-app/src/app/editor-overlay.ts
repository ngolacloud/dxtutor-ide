/* ═════════ dxtutor IDE — editor overlay registry (docs/v2/RF-CODEV-STREAM.md §8) ═════════
   How another feature draws on top of the file editor without the editor knowing it: the
   Co-Dev feature registers an overlay that, for a file with live hunks, gives the text to
   show (the file plus the proposed lines), maps the human's edits back onto the real file
   and adds its decorations after each paint. The editor registers how to repaint a file.
   No window: both sides import this module. */

export interface OverlayLine {
  kind: "ctx" | "old" | "new";
  /** Line number in the real file (ctx and old lines). */
  real?: number;
  hunk?: string;
  writing?: boolean;
}

export interface OverlayView {
  text: string;
  lines: OverlayLine[];
}

export interface EditorOverlay {
  /** The view of a file with an overlay, or `null` to show the file as it is. */
  view(path: string, real: string): OverlayView | null;
  /** The human changed the view to `next`: the new real content, or `null` to refuse. */
  edit(path: string, view: OverlayView, next: string, real: string): string | null;
  /** After the editor painted `path` with `view`: add decorations. `null`: the file is shown as it is (no
   *  open hunks any more) — the overlay removes what it drew. */
  decorate(path: string, host: { wrap: HTMLElement; hl: HTMLElement; gut: HTMLElement }, view: OverlayView | null): void;
}

let overlay: EditorOverlay | null = null;
let repaint: ((path: string) => void) | null = null;
/** How the editor shows a file in the shared textarea and maps an edit back (another view with the same editor — the
 *  Learning Track's exercise — uses it, so the Co-Dev's proposed lines show there too). */
interface TextView {
  text(path: string): string;
  edit(path: string, ta: HTMLTextAreaElement): string | null;
}
let textView: TextView | null = null;

export const editorOverlay = {
  set(o: EditorOverlay | null): void {
    overlay = o;
  },
  get: (): EditorOverlay | null => overlay,
  /** The editor: how to redraw `path` if it is the file on screen. */
  onRepaint(f: (path: string) => void): void {
    repaint = f;
  },
  /** The overlay: its view of `path` changed. */
  repaint(path: string): void {
    repaint?.(path);
  },
  /** The editor: how it shows a file and maps an edit back. */
  onTextView(v: TextView): void {
    textView = v;
  },
  /** The text the textarea shows for `path` (the file plus the proposed lines; `real` without an editor). */
  textOf(path: string, real: string): string {
    return textView ? textView.text(path) : real;
  },
  /** The textarea `ta` changed: the new real content of `path`, or `null` (refused: an edit on proposed lines; the
   *  textarea is put back). */
  editOf(path: string, ta: HTMLTextAreaElement): string | null {
    return textView ? textView.edit(path, ta) : ta.value;
  },
};
