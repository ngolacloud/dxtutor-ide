/* ═════════ feature `lsp` — quem usa esta função: o clique e a paleta (ADR-0018, G2) ═════════
   As notas estão no realce, POR BAIXO da textarea que recebe o rato: um clique na textarea pergunta que nota
   está naquele ponto. Não toca em `window`. */

import type { Reference } from "../application/lsp-client";
import { metricsOf } from "./editor-hooks";
import { pointOfOffset } from "../domain/positions";
import { showReferences } from "./popups";

export interface UsagesHooksDeps {
  list(symbol: string): Promise<Reference[] | null>;
  functionAt(line: number): string | null;
  open(r: Reference): void;
  noFunction(): void;
  /** o que está desenhado neste ponto do ecrã, de cima para baixo */
  at?(x: number, y: number): Element[];
}

const KEY = "__lspUsagesHooks__";
const editorTa = (): HTMLTextAreaElement | null => document.getElementById("ed-ta") as HTMLTextAreaElement | null;

/** Instala o clique (idempotente) e devolve a acção para a paleta. */
export function bindUsagesHooks(d: UsagesHooksDeps): () => void {
  const doc = document as Document & { [KEY]?: () => void };
  doc[KEY]?.();
  const at = d.at ?? ((x: number, y: number) => document.elementsFromPoint(x, y));
  let seq = 0;
  const noteAt = (e: MouseEvent): string | null => {
    if (!(e.target instanceof Element) || e.target.id !== "ed-ta") return null;
    const hit = at(e.clientX, e.clientY).find((n) => n.classList.contains("us-inline"));
    return hit?.getAttribute("data-lens") ?? null;
  };
  const show = (symbol: string, x: number, y: number): void => {
    const mine = ++seq;
    void d.list(symbol).then((refs) => {
      if (refs && mine === seq) showReferences(refs, x, y, d.open, () => editorTa()?.focus({ preventScroll: true }));
    });
  };
  const onClick = (e: MouseEvent): void => {
    const symbol = noteAt(e);
    if (symbol) show(symbol, e.clientX, e.clientY + 14);
  };
  const onMove = (e: MouseEvent): void => {
    const ta = e.target as HTMLElement | null;
    if (ta?.id !== "ed-ta") return;
    const cursor = noteAt(e) ? "pointer" : "";
    if (ta.style.cursor !== cursor) ta.style.cursor = cursor;
  };
  document.addEventListener("click", onClick, true);
  document.addEventListener("mousemove", onMove, { passive: true });
  doc[KEY] = () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("mousemove", onMove);
  };
  return () => {
    const ta = editorTa();
    const symbol = ta ? d.functionAt(ta.value.slice(0, ta.selectionStart).split("\n").length) : null;
    if (!ta || !symbol) return d.noFunction();
    const r = ta.getBoundingClientRect(), m = metricsOf(ta), p = pointOfOffset(ta.value, ta.selectionStart, m);
    show(symbol, r.left + p.x, r.top + p.y + m.lineHeight + 4);
  };
}
