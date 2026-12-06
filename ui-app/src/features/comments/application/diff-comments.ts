/* ═════════ feature `comments` — caso de uso: comentar linhas de um diff (fase 8) ═════════
   Um comentário de cada vez, sobre o diff que a vista mostra (o painel do turno do Co-Dev ou o separador de
   diferenças): abrir numa linha, alargar a outra linha do mesmo diff (Shift+clique), descartar, ou juntar ao
   chat do Co-Dev como chip, sem enviar. Não toca no DOM: a vista lê as linhas e desenha o estado. */

import { between, diffCommentContext, diffLabel, type DiffLine, type DiffWords } from "../domain/diff-comment";
import type { AskPort } from "./ports";

/** O diff que a vista mostra: o ficheiro (relativo à raiz), que diff é, e as linhas de código pela ordem. */
export interface DiffView {
  path: string;
  src: string;
  rows: DiffLine[];
}

export interface OpenDiffComment {
  view: DiffView;
  from: number;
  to: number;
  /** «main.rs:+25–27» — para o título da caixa. */
  label: string;
}

export interface DiffCommentDeps {
  ask: AskPort;
  words(): DiffWords;
}

export function makeDiffComments(d: DiffCommentDeps) {
  let open: OpenDiffComment | null = null;
  let anchor = 0;

  const label = (v: DiffView, from: number, to: number): string => diffLabel(v.path, v.rows.slice(from, to + 1));

  return {
    canComment: (): boolean => d.ask.available(),
    current: (): OpenDiffComment | null => open,
    /** Abre a discussão na linha `index` do diff; null sem Co-Dev ou fora das linhas. */
    openAt(view: DiffView, index: number): OpenDiffComment | null {
      if (!d.ask.available() || !view.path || index < 0 || index >= view.rows.length) return null;
      anchor = index;
      open = { view, from: index, to: index, label: label(view, index, index) };
      return open;
    },
    /** Alarga (ou encolhe) o que está aberto até à linha `index`, a partir da linha onde abriu. */
    extendTo(index: number): OpenDiffComment | null {
      if (!open || index < 0 || index >= open.view.rows.length) return open;
      const { from, to } = between(anchor, index);
      open = { ...open, from, to, label: label(open.view, from, to) };
      return open;
    },
    discard(): void {
      open = null;
    },
    /** Junta o comentário ao chat (um chip no compositor, sem enviar). false se estiver vazio. */
    async add(comment: string): Promise<boolean> {
      if (!open) return false;
      const ctx = diffCommentContext({ ...open.view, from: open.from, to: open.to, comment, words: d.words() });
      if (!ctx) return false;
      open = null;
      await d.ask.ask({ intent: "chat", context: [ctx], send: false });
      return true;
    },
  };
}

export type DiffComments = ReturnType<typeof makeDiffComments>;
