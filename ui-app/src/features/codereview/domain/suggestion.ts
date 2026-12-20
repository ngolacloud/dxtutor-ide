/* ═══════ feature Explain · Code-Review — domínio (onde vai uma sugestão) ═══════
   Um bloco de código do documento é uma SUGESTÃO para um sítio do ficheiro. O modelo diz qual no
   info do bloco (```rust L12-L20) ou cita-o na prosa logo antes («substitui L12-L20 por…»). Este
   módulo lê esse alvo, confere-o contra o ficheiro e põe o bloco lá — para o painel numerar as
   linhas REAIS, levar ao sítio e dar a decisão ao editor, bloco a bloco.

   Nada é adivinhado: sem alvo, ou com números que o ficheiro não tem, devolve `null` e o bloco
   fica como qualquer outro (numerado de 1, sem ir a lado nenhum). PURO. */

import type { Block, Inline } from "./markdown";

/** As linhas do ficheiro que um bloco substitui (1-based, `to` inclusive). */
export interface Target {
  from: number;
  to: number;
}

/** Quantas linhas tem o ficheiro (uma quebra final não conta como linha a mais). */
export function lineCount(content: string): number {
  const ls = content.split("\n");
  if (ls.length > 1 && ls[ls.length - 1] === "") ls.pop();
  return ls.length;
}

const RANGE = /\bL(\d{1,6})(?:\s*[-–—]\s*L?(\d{1,6}))?\b/i;
const END = /[-–—]\s*L?(\d{1,6})\s*$/;

/** O `from` fora do ficheiro é recusado (os números do modelo não batem com o que temos); o `to`
 *  além do fim é cortado no fim — uma sugestão «até ao fim» é o caso normal disso. */
function valid(from: number, to: number, n: number): Target | null {
  if (!Number.isInteger(from) || from < 1 || from > n) return null;
  const end = Math.min(Math.max(to, from), n);
  return { from, to: end };
}

/** O alvo escrito num texto (`L12-L20`, `L12`): o info de um bloco, ou uma referência da prosa. */
export function parseTarget(text: string, n: number): Target | null {
  const m = RANGE.exec(text || "");
  if (!m) return null;
  return valid(+m[1], m[2] ? +m[2] : +m[1], n);
}

const lineRefs = (xs: Inline[]): Extract<Inline, { k: "line" }>[] =>
  xs.flatMap((x) => (x.k === "line" ? [x] : x.k === "b" || x.k === "i" ? lineRefs(x.v) : []));

/** A última linha citada num bloco de prosa (`L12`, `L12-L20`, «linha 12»), ou `null`. */
function lastRef(b: Block, n: number): Target | null {
  const xs = b.k === "h" || b.k === "p" || b.k === "quote" ? lineRefs(b.v)
    : b.k === "list" ? b.items.flatMap((it) => lineRefs(it.v))
    : [];
  const x = xs[xs.length - 1];
  if (!x) return null;
  const e = END.exec(x.v);
  return valid(x.line, e ? +e[1] : x.line, n);
}

/** O alvo de CADA bloco de código do documento, pela ordem em que a view os desenha: o do info do
 *  bloco, senão o último citado na prosa antes dele (e nada antes de qualquer prosa). Um bloco
 *  ainda a chegar não tem alvo: o texto está incompleto. */
export function blockTargets(blocks: Block[], n: number): (Target | null)[] {
  const out: (Target | null)[] = [];
  let near: Target | null = null;
  for (const b of blocks) {
    if (b.k === "code") { out.push(b.open ? null : parseTarget(b.info, n) ?? near); continue; }
    const r = lastRef(b, n);
    if (r) near = r;
  }
  return out;
}

/** O ficheiro com as linhas do alvo trocadas pelo bloco (a quebra final do ficheiro fica como estava). */
export function replaceRange(content: string, t: Target, snippet: string): string {
  const ls = content.split("\n");
  const body = snippet.replace(/\n+$/, "").split("\n");
  return [...ls.slice(0, t.from - 1), ...body, ...ls.slice(t.to)].join("\n");
}

/** O bloco muda mesmo alguma coisa? (igual ao que lá está = nada para rever). */
export function changesSomething(content: string, t: Target, snippet: string): boolean {
  return replaceRange(content, t, snippet) !== content;
}

/** O texto das linhas do alvo num ficheiro. */
const regionOf = (content: string, t: Target): string => content.split("\n").slice(t.from - 1, t.to).join("\n");

/** O alvo ainda vale no ficheiro de AGORA? O modelo contou as linhas do ficheiro como ele estava
 *  (`original`); entretanto a pessoa — ou um bloco aplicado antes — pode tê-lo mudado. Confere o
 *  texto que estava nessas linhas: igual, o alvo fica; andou, procura-se esse texto no ficheiro
 *  actual e só vale se aparecer UMA vez. Em mais nenhum caso se escreve às cegas. */
export function retarget(original: string, now: string, t: Target): Target | null {
  const region = regionOf(original, t);
  if (regionOf(now, t) === region) return t;
  const ls = now.split("\n"), body = region.split("\n");
  let at = -1;
  for (let i = 0; i + body.length <= ls.length; i++) {
    if (ls.slice(i, i + body.length).join("\n") !== region) continue;
    if (at >= 0) return null; // aparece mais do que uma vez: não se escolhe por nós
    at = i;
  }
  return at < 0 ? null : { from: at + 1, to: at + body.length };
}

/** Como se escreve um alvo para a pessoa: `L12` ou `L12–L20`. */
export const targetLabel = (t: Target): string => (t.from === t.to ? `L${t.from}` : `L${t.from}–L${t.to}`);
