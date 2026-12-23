/* ═════════ dxtutor IDE — the value under the mouse while debugging (ADR-0020 L4) ═════════
   The editor's hover card belongs to the language server's hooks; while the program is stopped, the debugger says
   here what the name under the mouse is worth. No window: both sides import this module. */

/** A block of the hover card: code (monospaced) or prose. */
export interface HoverValueBlock { code: boolean; text: string }
export type HoverValue = (offset: number, text: string) => Promise<HoverValueBlock[]>;

let provider: HoverValue | null = null;

export const hoverValue = {
  set(p: HoverValue | null): void {
    provider = p;
  },
  /** The blocks for the character `offset` of the editor's `text`; none when nothing is stopped there. */
  at(offset: number, text: string): Promise<HoverValueBlock[]> {
    return provider ? provider(offset, text).catch(() => []) : Promise.resolve([]);
  },
};
