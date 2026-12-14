/* ═══════════ Co-Dev — UI: Co-Dev blocks in a tab of their own (W3, docs/v2/AUDIT-harness-2.md) ═══════════
   The file editor draws the live blocks over a file of the project it has. Two proposals have no such file,
   and get this tab instead — the same overlay view, line classes (`hk-new`, `hk-old`, `hk-writing`) and bars
   (`HunkOverlayView.decorate`: Pause/Faster/Stop while typing, Accept/Reject with the why while waiting):
   - `codev-new` (F6): a file the Co-Dev creates is not on disk (nor in the editor's files) until accepted —
     shown AS IT IS TYPED over an empty file;
   - `codev-wt`: a session in a worktree writes another tree — its blocks are shown over the worktree's file
     and decided here, block by block, like the main tree's.

   Each repaint only touches the rows that changed (the typing repaints every 50 ms). The proposed lines are
   the Co-Dev's until the human decides. No window: the tab plumbing is the composition's. */

import { esc } from "../../../core";
import type { VView } from "../domain/hunk-overlay";

export interface ProposalTabDeps {
  /** The overlay view of the tab's file (its key); `null` when no block of it is open any more. */
  view(key: string): VView | null;
  /** The bars on top of the lines (the editor's decorations). */
  decorate(key: string, host: { wrap: HTMLElement; hl: HTMLElement; gut: HTMLElement }, view: VView | null): void;
  /** Highlighted HTML of each line, for the file's extension. */
  highlight(lines: readonly string[], ext: string): string[];
  /** What the tab says once no block is open (the proposal was decided). */
  gone(): string;
}

const extOf = (p: string): string => (p.includes(".") ? (p.split(".").pop() as string).toLowerCase() : "");

/** Replaces only the children whose HTML changed (and adds or removes the rest). */
function patch(box: HTMLElement, prev: string[], next: string[]): void {
  const kids = box.children;
  for (let i = 0; i < next.length; i++) {
    if (i < prev.length && prev[i] === next[i] && kids[i]) continue;
    const tpl = document.createElement("template");
    tpl.innerHTML = next[i];
    const row = tpl.content.firstElementChild;
    if (!row) continue;
    if (kids[i]) box.replaceChild(row, kids[i]);
    else box.appendChild(row);
  }
  while (box.children.length > next.length) box.lastElementChild!.remove();
}

export function makeProposalTab(deps: ProposalTabDeps) {
  /** The rows drawn in each host (the tab body is redrawn on every visit). */
  const drawn = new WeakMap<HTMLElement, { path: string; gut: string[]; hl: string[] }>();

  /** Draws (or updates) the file `path` (the tab's key) in `host`. False when there is nothing to draw any more. */
  function paint(path: string, host: HTMLElement): boolean {
    const v = deps.view(path);
    if (!v) {
      host.innerHTML = `<div class="sec-empty cdv-prop-gone">${esc(deps.gone())}</div>`;
      drawn.delete(host);
      return false;
    }
    let st = drawn.get(host);
    if (!st || st.path !== path || !host.querySelector(".cdv-prop")) {
      host.innerHTML =
        `<div class="ed cdv-prop" data-path="${esc(path)}"><div class="ed-gut"></div>` +
        `<div class="ed-wrap"><div class="ed-hl"></div></div></div>`;
      st = { path, gut: [], hl: [] };
      drawn.set(host, st);
    }
    const lines = v.lines.map((l) => l.text);
    const html = deps.highlight(lines, extOf(path));
    const cls = (i: number): string => {
      const m = v.lines[i];
      return m && m.kind !== "ctx" ? ` hk-${m.kind}${m.writing ? " hk-writing" : ""}` : "";
    };
    const gut = lines.map((_, i) => `<div class="${cls(i).trim()}">${v.lines[i]?.kind === "new" ? "+" : ""}</div>`);
    const hl = lines.map((_, i) => `<div class="l${cls(i)}">${html[i] || " "}</div>`);
    const gutEl = host.querySelector<HTMLElement>(".ed-gut")!;
    const hlEl = host.querySelector<HTMLElement>(".ed-hl")!;
    patch(gutEl, st.gut, gut);
    patch(hlEl, st.hl, hl);
    st.gut = gut;
    st.hl = hl;
    deps.decorate(path, { wrap: hlEl.parentElement as HTMLElement, hl: hlEl, gut: gutEl }, v);
    return true;
  }

  return { paint };
}

export type ProposalTab = ReturnType<typeof makeProposalTab>;
