/* ═════════ feature `comments` — domínio: comentar linhas de um diff para o Co-Dev (fase 8) ═════════
   O mesmo «Start discussion» do editor, sobre um diff: o painel do diff de um turno do Co-Dev e o separador de
   diferenças do editor (HEAD ↔ área de trabalho, ou uma proposta). Cada linha do diff diz o tipo (acrescentada,
   removida, contexto) e o número de cada lado; o comentário leva ao agente onde está (as linhas da versão nova, ou as
   removidas da antiga), o excerto do diff com algumas linhas à volta e o texto. Puro: sem DOM, sem window. */

import { preview, type CommentContext } from "./comment";

/** Uma linha do diff, como a vista a marca (`data-dc="tipo|antiga|nova"`) mais o código da linha. */
export interface DiffLine {
  kind: "add" | "del" | "ctx";
  /** número na versão de antes (null numa linha acrescentada) */
  old: number | null;
  /** número na versão de depois (null numa linha removida) */
  new: number | null;
  text: string;
}

/** As palavras do texto para o agente, na língua da interface. */
export interface DiffWords {
  /** `{path}`, `{range}`, `{src}` — as linhas da versão nova. */
  diffNew: string;
  /** `{path}`, `{range}`, `{src}` — só linhas removidas: os números são os de antes. */
  diffOld: string;
  comment: string;
}

/** As linhas de contexto que o excerto leva antes e depois do que se comenta. */
export const AROUND = 3;

const num = (s: string | undefined): number | null => {
  const n = Number(s);
  return s !== undefined && s !== "" && Number.isInteger(n) && n > 0 ? n : null;
};

/** Lê a marca de uma linha (`add|12|` — o lado que falta fica vazio); null se não for uma linha de código. */
export function parseMark(mark: string | undefined, text: string): DiffLine | null {
  if (!mark) return null;
  const [kind, o, n] = mark.split("|");
  if (kind !== "add" && kind !== "del" && kind !== "ctx") return null;
  const line: DiffLine = { kind, old: num(o), new: num(n), text };
  if (kind === "add" && line.new === null) return null;
  if (kind === "del" && line.old === null) return null;
  if (kind === "ctx" && (line.old === null || line.new === null)) return null;
  return line;
}

/** A marca que a vista escreve numa linha. */
export const markOf = (kind: DiffLine["kind"], old: number | "" | null, neu: number | "" | null): string =>
  `${kind}|${old ?? ""}|${neu ?? ""}`;

/** O intervalo (índices nas linhas, inclusivo) entre duas linhas clicadas, por qualquer ordem. */
export const between = (a: number, b: number): { from: number; to: number } => ({ from: Math.min(a, b), to: Math.max(a, b) });

const span = (ns: number[]): string => {
  const lo = Math.min(...ns);
  const hi = Math.max(...ns);
  return hi > lo ? `${lo}–${hi}` : String(lo);
};

const fileName = (path: string): string => path.split("/").pop() || path;
const fill = (s: string, p: Record<string, string | number>): string =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m));

/** Onde fica o que se comenta: as linhas da versão nova (acrescentadas ou de contexto) e, se só há removidas, as
 *  de antes. `side` diz qual. */
export function whereOf(rows: readonly DiffLine[]): { side: "new" | "old"; range: string } | null {
  const neu = rows.map((r) => r.new).filter((n): n is number => n !== null);
  if (neu.length) return { side: "new", range: span(neu) };
  const old = rows.map((r) => r.old).filter((n): n is number => n !== null);
  return old.length ? { side: "old", range: span(old) } : null;
}

/** «main.rs:+25–27» (versão nova) ou «main.rs:−12» (só removidas). */
export function diffLabel(path: string, rows: readonly DiffLine[]): string {
  const w = whereOf(rows);
  if (!w) return fileName(path);
  return `${fileName(path)}:${w.side === "new" ? "+" : "−"}${w.range}`;
}

const marker = (k: DiffLine["kind"]): string => (k === "add" ? "+" : k === "del" ? "-" : " ");

/** O excerto do diff: as linhas comentadas e até `AROUND` de cada lado, como um diff unificado. */
export function excerpt(rows: readonly DiffLine[], from: number, to: number): string {
  const lo = Math.max(0, from - AROUND);
  const hi = Math.min(rows.length - 1, to + AROUND);
  return rows
    .slice(lo, hi + 1)
    .map((r) => marker(r.kind) + r.text)
    .join("\n");
}

/** O chip e o texto que o agente recebe. Um comentário vazio, ou um intervalo fora das linhas, não dá contexto. */
export function diffCommentContext(o: {
  path: string;
  /** o diff de que se fala (o rótulo do separador ou do painel) */
  src: string;
  rows: readonly DiffLine[];
  from: number;
  to: number;
  comment: string;
  words: DiffWords;
}): CommentContext | null {
  const comment = o.comment.trim();
  if (!comment || o.from < 0 || o.to >= o.rows.length || o.from > o.to) return null;
  const picked = o.rows.slice(o.from, o.to + 1);
  const w = whereOf(picked);
  if (!w) return null;
  const where = fill(w.side === "new" ? o.words.diffNew : o.words.diffOld, { path: o.path, range: w.range, src: o.src });
  const chosen = picked.map((r) => marker(r.kind) + r.text).join("\n");
  const ex = excerpt(o.rows, o.from, o.to);
  const shown = ex === chosen ? `\`\`\`diff\n${chosen}\n\`\`\`` : `\`\`\`diff\n${chosen}\n\`\`\`\n\`\`\`diff\n${ex}\n\`\`\``;
  return {
    kind: "comment",
    label: `${diffLabel(o.path, picked)} · ${preview(comment)}`,
    text: `${where}:\n${shown}\n${o.words.comment}: ${comment}`,
    path: o.path,
  };
}
