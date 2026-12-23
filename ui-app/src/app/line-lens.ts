/* ═════════ dxtutor IDE — a nota no fim de várias linhas do editor (ADR-0018, G2) ═════════
   O `line-annotation.ts` anota só a linha do cursor; isto anota as que a feature escolher (hoje, quantas vezes
   se usa cada função, `features/lsp`). O editor pergunta em cada pintura, com o texto que está a pintar, e
   regista como se volta a desenhar. Não conhece quem anota. Sem `window`. */

export interface LineNote {
  /** a linha, a contar do 1, no texto que se pinta */
  line: number;
  text: string;
  /** o que a nota representa: volta em `data-lens` a quem trata do clique */
  id: string;
}
export type LineLens = (path: string, lines: readonly string[]) => LineNote[];

let lens: LineLens | null = null;
let redraw: (() => void) | null = null;

export const lineLens = {
  set(f: LineLens | null): void { lens = f; },
  of: (path: string, lines: readonly string[]): LineNote[] => lens?.(path, lines) ?? [],
  /** O editor: como se voltam a desenhar as notas do ficheiro à vista. */
  onRedraw(f: () => void): void { redraw = f; },
  /** Quem anota: as notas mudaram. */
  redraw(): void { redraw?.(); },
};
