/* ═════════ feature `comments` — ganchos dos comentários num diff (fase 8) ═════════
   Com o ponteiro numa linha de código de um diff (o painel do turno do Co-Dev ou o separador de diferenças), o
   botão aparece por cima dela; clicar abre a caixa por baixo. Com a caixa aberta, Shift+clique noutra linha do
   mesmo diff alarga o comentário até lá. Na caixa: Ctrl+Enter junta ao chat, Esc fecha. Outro separador, ou o
   diff redesenhado (o painel troca de ficheiro), fecham o que estava aberto. */

import { registerActions } from "../../../app/actions";
import { bus } from "../../../app/bus";
import type { DiffComments } from "../application/diff-comments";
import type { CommentKey } from "./messages";
import {
  closeDiffBox,
  diffBoxOpen,
  diffBoxText,
  hideDiffButton,
  openDiffBox,
  readView,
  rowAt,
  showDiffButton,
  syncDiffAddButton,
} from "./diff-view";

type T = (k: CommentKey, p?: Record<string, string | number>) => string;
const KEY = "__diffCommentsHooks__";

export interface DiffHookDeps {
  comments: DiffComments;
  t: T;
  toast(msg: string): void;
  /** A chave de um ficheiro como o agente a usa (relativa à raiz). */
  relative(key: string): string;
}

export function bindDiffCommentHooks(d: DiffHookDeps): () => void {
  const doc = document as unknown as Record<string, (() => void) | undefined>;
  doc[KEY]?.();

  /** O diff sob o ponteiro da última vez (o botão é dele). */
  let hovered: HTMLElement | null = null;
  /** O diff do comentário aberto. */
  let openIn: HTMLElement | null = null;

  const close = (): void => {
    d.comments.discard();
    closeDiffBox();
    openIn = null;
  };
  const add = async (): Promise<void> => {
    if (await d.comments.add(diffBoxText())) {
      closeDiffBox();
      openIn = null;
      d.toast(d.t("added"));
    }
  };
  const bindInput = (input: HTMLTextAreaElement | null): void => {
    input?.addEventListener("input", syncDiffAddButton);
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        e.stopPropagation();
        void add();
      }
    });
  };
  /** Abre (ou, com a caixa aberta no mesmo diff e `extend`, alarga) na linha `index` do diff `box`. */
  const openAt = (box: HTMLElement, index: number, extend: boolean): void => {
    const { view, els } = readView(box, d.relative);
    if (extend && openIn === box && diffBoxOpen()) {
      const c = d.comments.extendTo(index);
      if (c) openDiffBox(els, c, d.t);
      return;
    }
    if (diffBoxOpen()) close();
    const c = d.comments.openAt(view, index);
    if (!c) return;
    openIn = box;
    bindInput(openDiffBox(els, c, d.t));
  };

  registerActions({
    "comments:diff-open": {
      click: (c) => {
        c.stop();
        const index = parseInt(c.on, 10);
        if (hovered?.isConnected && Number.isFinite(index)) openAt(hovered, index, (c.ev as MouseEvent).shiftKey);
      },
    },
    "comments:diff-add": { click: (c) => { c.stop(); void add(); } },
    "comments:diff-discard": { click: (c) => { c.stop(); close(); } },
  });

  const indexOf = (box: HTMLElement, row: HTMLElement): number => readView(box, d.relative).els.indexOf(row);

  const onMove = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target?.closest?.("#dc-btn")) return;
    const at = d.comments.canComment() ? rowAt(target) : null;
    if (!at) {
      if (!target?.closest?.("#dc-box")) hideDiffButton();
      return;
    }
    hovered = at.box;
    const i = indexOf(at.box, at.row);
    if (i < 0) hideDiffButton();
    else showDiffButton(at.row, i, d.t);
  };
  /** Shift+clique numa linha do diff aberto alarga o comentário (sem precisar do botão). */
  const onClick = (e: MouseEvent): void => {
    if (!e.shiftKey || !openIn || !diffBoxOpen()) return;
    const at = rowAt(e.target as Element | null);
    if (!at || at.box !== openIn) return;
    const i = indexOf(at.box, at.row);
    if (i < 0) return;
    e.preventDefault();
    openAt(at.box, i, true);
  };
  const onScroll = (): void => hideDiffButton();
  const reset = (): void => {
    if (openIn) close();
    hideDiffButton();
  };

  document.addEventListener("mousemove", onMove);
  document.addEventListener("click", onClick, true);
  document.addEventListener("scroll", onScroll, true);
  const offTab = bus.on("editor:tab", reset);
  doc[KEY] = () => {
    document.removeEventListener("mousemove", onMove);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("scroll", onScroll, true);
    offTab();
    doc[KEY] = undefined;
  };
  return doc[KEY]!;
}
