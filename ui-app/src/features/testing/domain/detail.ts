/* ═════════ feature `testing` — domínio: o que as vistas mostram de um resultado (2026-12-22) ═════════
   Regras PURAS da apresentação dos testes, partilhadas pelo pane «Testing» e pelo separador «Tests»:
   o tom de cada linha do detalhe de uma falha (o esperado, o obtido, o erro, o sítio — para o «diff» se
   ler à primeira), as fracções da barra de progresso segmentada (passou/falhou/ignorado/por correr), os
   grupos por suite da corrida ao vivo e o filtro (todos/falharam/passaram/ignorados).
   PURO: sem DOM, sem `window`. */

import type { LiveCase } from "./live";

/** O tom de uma linha do detalhe de uma falha. */
export type DetailTone = "want" | "got" | "err" | "loc" | "";

/** `want` = o esperado (jest «- Expected», cargo «right:», go «want», diff «-»); `got` = o obtido («+ Received»,
 *  «left:», «got», diff «+»); `err` = a asserção/o pânico/a excepção; `loc` = uma linha com `ficheiro:linha`. */
export function detailTone(line: string): DetailTone {
  const l = line.trim();
  if (!l) return "";
  if (/^(?:-\s?Expected\b|Expected\b|expected\s*[:=]|right\s*:|want\s*[:=]?\s|-\s)/i.test(l) && !/^-{3,}/.test(l)) return "want";
  if (/^(?:\+\s?Received\b|Received\b|received\s*[:=]|actual\s*[:=]|left\s*:|got\s*[:=]?\s|\+\s)/i.test(l) && !/^\+{3,}/.test(l)) return "got";
  if (/^(?:E\s{2,}|AssertionError|assert(?:ion)?\b|thread '.*' panicked|panicked at|Error\b|\w*Error:|Traceback\b|FAIL\b)/.test(l)) return "err";
  if (/(?:^|[\s(])(?:\.{0,2}\/)?[\w./-]+\.\w{1,5}:\d+(?::\d+)?\b/.test(l)) return "loc";
  return "";
}

/** Os números de uma barra de progresso. `total` = quantos testes há (quando se sabe). */
export interface BarCounts {
  pass: number;
  fail: number;
  skip: number;
  total?: number | null;
}

/** As fracções (0..1) de cada segmento e do que falta, sobre o total (ou o feito, quando não se sabe). */
export function barFractions(c: BarCounts): { pass: number; fail: number; skip: number; rest: number; done: number } {
  const done = c.pass + c.fail + c.skip;
  const den = Math.max(c.total ?? 0, done);
  if (!den) return { pass: 0, fail: 0, skip: 0, rest: 1, done: 0 };
  const f = (n: number) => n / den;
  return { pass: f(c.pass), fail: f(c.fail), skip: f(c.skip), rest: f(den - done), done: f(done) };
}

/** A taxa de sucesso (0–100) sobre os que passaram ou falharam; `null` sem nenhum. */
export function passRate(pass: number, fail: number): number | null {
  return pass + fail ? Math.round((pass / (pass + fail)) * 100) : null;
}

/** O filtro das listas. */
export type ResultFilter = "all" | "failed" | "passed" | "skipped";

export const asFilter = (s: string): ResultFilter => (s === "failed" || s === "passed" || s === "skipped" ? s : "all");

/** Um estado passa no filtro? (`pass`/`passed`, `fail`/`failed`, `skip`/`skipped`/`ignored`; o resto só em «todos») */
export function matchesFilter(f: ResultFilter, status: string): boolean {
  if (f === "all") return true;
  if (f === "failed") return status === "fail" || status === "failed";
  if (f === "passed") return status === "pass" || status === "passed";
  return status === "skip" || status === "skipped" || status === "ignored";
}

/** O grupo de um teste ao vivo: a suite que a ferramenta disse, senão o módulo do nome (`tests::lex_ab` → `tests`). */
export function liveGroupOf(c: Pick<LiveCase, "name" | "suite">): string {
  if (c.suite) return c.suite;
  const i = c.name.lastIndexOf("::");
  return i > 0 ? c.name.slice(0, i) : "";
}

/** Os testes ao vivo por grupo, pela ordem em que os grupos aparecem; cada um com os índices na corrida. */
export function liveGroups(cases: LiveCase[]): Array<{ group: string; idx: number[]; pass: number; fail: number; skip: number }> {
  const out = new Map<string, { group: string; idx: number[]; pass: number; fail: number; skip: number }>();
  cases.forEach((c, i) => {
    const k = liveGroupOf(c);
    let g = out.get(k);
    if (!g) { g = { group: k, idx: [], pass: 0, fail: 0, skip: 0 }; out.set(k, g); }
    g.idx.push(i);
    g[c.status]++;
  });
  return [...out.values()];
}

/** O nome a mostrar dentro do grupo (sem o prefixo do grupo, que já está no cabeçalho). */
export function shortName(name: string, group: string): string {
  return group && name.startsWith(group + "::") ? name.slice(group.length + 2) : name;
}
