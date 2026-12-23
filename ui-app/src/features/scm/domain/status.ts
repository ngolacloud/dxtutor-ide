/* ═══════════ feature `scm` — domain: estado da árvore de trabalho (ADR-0002, Fase 2) ═══════════
   Regras PURAS do estado de um ficheiro face ao original e da lista de alterações.
   Sem DOM, sem `window` — recebem a entrada do `FS` por argumento. (Antes viviam
   em `features/scm.ts` como `stOf`/`changes`, lendo o global `FS`.) */

import type { FileEntry, Status } from "./types";

/** Estado de um ficheiro: '' limpo/sem versão, 'U' novo (sem original), 'M'
 *  modificado. Ficheiros sob `/learn/` nunca contam (não são versionados aqui). */
export function statusOf(file: FileEntry | undefined, path: string): Status {
  return !file || /\/learn\//.test(path) ? "" : file.orig == null ? "U" : file.content !== file.orig ? "M" : "";
}

/** Os caminhos com estado (modificado/novo), por ordem alfabética. */
export function listChanges(files: Record<string, FileEntry>): string[] {
  return Object.keys(files).filter((p) => statusOf(files[p], p)).sort();
}

/** Linhas acrescentadas e tiradas de um ficheiro face ao original (o «+3 −1» do pane, à GitLens). Conta por multiconjunto
 *  de linhas — sem LCS, O(n) — o que dá o mesmo número que o diff quando as linhas não se repetem e um valor próximo
 *  quando se repetem; um ficheiro novo conta todas as linhas como acrescentadas. */
export function lineDelta(file: FileEntry | undefined): { add: number; del: number } {
  if (!file) return { add: 0, del: 0 };
  const lines = (s: string): string[] => (s === "" ? [] : s.replace(/\n$/, "").split("\n"));
  const now = lines(file.content);
  if (file.orig == null) return { add: now.length, del: 0 };
  const seen = new Map<string, number>();
  for (const l of lines(file.orig)) seen.set(l, (seen.get(l) ?? 0) + 1);
  let add = 0;
  for (const l of now) { const n = seen.get(l) ?? 0; if (n > 0) seen.set(l, n - 1); else add++; }
  let del = 0;
  for (const n of seen.values()) del += n;
  return { add, del };
}
