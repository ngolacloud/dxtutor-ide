/* A lição interactiva de um passo `concept` (`tutor_core::lesson`): blocos de texto, código que corre, código que falha,
   a memória passo a passo, perguntas e tabelas. O curso traz as duas línguas da IDE; `localizeCourse` escolhe uma.
   PURO: sem DOM, sem window, sem Tauri. */

import type { Course, Step, Unit } from "./types";

export type Lang = "en" | "ptAO";

/** Um texto do curso: só inglês, ou nas duas línguas. */
export type TextIn = string | { en: string; pt?: string };

/** Na língua pedida; sem tradução, o inglês. */
export const pick = (t: TextIn | undefined, lang: Lang): string =>
  t === undefined ? "" : typeof t === "string" ? t : lang === "ptAO" ? t.pt || t.en : t.en;

/** Uma variável na pilha, num passo da memória. */
export interface Slot {
  name: string;
  value?: string;
  /** A célula do heap ou a variável para que aponta. */
  to?: string;
  state?: "live" | "moved" | "dropped";
}
export interface Cell {
  id: string;
  value: string;
}
interface FrameOf<T> {
  line: number;
  note: T;
  stack?: Slot[];
  heap?: Cell[];
}
export type Frame = FrameOf<string>;
export type Tone = "key" | "tip" | "warning";

type BlockOf<T> =
  | { kind: "text"; id: string; md: T }
  | { kind: "note"; id: string; tone: Tone; md: T }
  | { kind: "run"; id: string; code: string; output: string; note?: T }
  | { kind: "fail"; id: string; code: string; error: string; note: T; fixed?: string }
  | { kind: "trace"; id: string; code: string; frames: FrameOf<T>[] }
  | { kind: "ask"; id: string; question: T; code?: string; options: T[]; answer: number; why: T }
  | { kind: "table"; id: string; head: T[]; rows: T[][] };
/** Um bloco como vem no curso. */
export type BlockIn = BlockOf<TextIn>;
/** Um bloco na língua da IDE. */
export type Block = BlockOf<string>;
export type RunBlock = Extract<Block, { kind: "run" }>;
export type FailBlock = Extract<Block, { kind: "fail" }>;

/** As traduções de uma unidade e de um passo (os campos que as têm). */
/** A apresentação do curso em português de Angola. */
export interface CoursePt {
  title?: string;
  summary?: string;
  overview?: string;
}
export interface UnitPt {
  title?: string;
  intro?: string;
  concepts?: string;
}
export interface StepPt {
  title?: string;
  intro?: string;
  body?: string;
  prompt?: string;
  explanation?: string;
  instructions?: string;
}
export type Task = "write" | "fix" | "complete";

/** O código de um bloco, sem as quebras de linha que o TOML lhe põe à volta. */
export const codeText = (code: string): string => code.replace(/^\n+/, "").replace(/\s+$/, "");

export function localizeBlock(b: BlockIn, lang: Lang): Block {
  const p = (t: TextIn | undefined) => pick(t, lang);
  switch (b.kind) {
    case "text":
    case "note":
      return { ...b, md: p(b.md) };
    case "run":
      return { ...b, code: codeText(b.code), output: codeText(b.output), note: p(b.note) };
    case "fail":
      return { ...b, code: codeText(b.code), fixed: codeText(b.fixed ?? ""), note: p(b.note) };
    case "trace":
      return { ...b, code: codeText(b.code), frames: b.frames.map((f) => ({ ...f, note: p(f.note) })) };
    case "ask":
      return { ...b, code: codeText(b.code ?? ""), question: p(b.question), options: b.options.map(p), why: p(b.why) };
    case "table":
      return { ...b, head: b.head.map(p), rows: b.rows.map((r) => r.map(p)) };
  }
}

const over = <T extends object>(base: T, pt: { [k: string]: string | undefined } | undefined, lang: Lang): T => {
  if (lang !== "ptAO" || !pt) return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(pt)) if (v) out[k] = v;
  return out as T;
};

export function localizeStep(s: Step, lang: Lang): Step {
  const out = over(s, s.pt as Record<string, string> | undefined, lang);
  const g = s.gabarito;
  return {
    ...out,
    ...(s.lesson?.length ? { blocks: s.lesson.map((b) => localizeBlock(b, lang)) } : {}),
    ...(s.hints?.length ? { hintTexts: s.hints.map((h) => pick(h, lang)) } : {}),
    ...(g ? { gabarito: { ...g, justification: (lang === "ptAO" && g.justification_pt) || g.justification } } : {}),
  };
}

/** O curso com os textos na língua da IDE. */
export function localizeCourse(c: Course, lang: Lang): Course {
  return {
    ...over(c, c.pt as Record<string, string> | undefined, lang),
    units: c.units.map((u): Unit => ({ ...over(u, u.pt as Record<string, string> | undefined, lang), steps: u.steps.map((s) => localizeStep(s, lang)) })),
  };
}

/** O índice da lição: os blocos de texto que abrem com `## título`. */
export function sections(blocks: Block[]): { id: string; title: string }[] {
  return blocks.flatMap((b) => {
    const m = b.kind === "text" ? /^\s*##\s+(.+)/.exec(b.md) : null;
    return m ? [{ id: b.id, title: m[1].trim() }] : [];
  });
}

const words = (s: string): number => s.split(/\s+/).filter(Boolean).length;

/** Minutos de leitura: o texto a 180 palavras por minuto e meio minuto por programa ou pergunta. */
export function readingMinutes(blocks: Block[]): number {
  let w = 0;
  let stops = 0;
  for (const b of blocks) {
    if (b.kind === "text" || b.kind === "note") w += words(b.md);
    else if (b.kind === "run" || b.kind === "fail") {
      w += words(b.note ?? "");
      stops++;
    } else if (b.kind === "trace") {
      w += b.frames.reduce((n, f) => n + words(f.note), 0);
      stops++;
    } else if (b.kind === "ask") {
      w += words(b.question) + words(b.why);
      stops++;
    } else w += b.rows.flat().reduce((n, c) => n + words(c), 0);
  }
  return Math.max(1, Math.round(w / 180 + stops / 2));
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
/** A saída de erro sem cores nem as linhas de estado do cargo: o que o compilador disse do programa. */
export function cleanError(stderr: string): string {
  return stderr
    .replace(ANSI, "")
    .split("\n")
    .filter((l) => !/^\s*(Compiling|Finished|Running|Checking|Updating|Locking|Blocking|Downloaded|Downloading|Adding|Fresh) /.test(l))
    .filter((l) => !/^error: could not compile `/.test(l))
    .join("\n")
    .trim();
}

/** O código sem comentários (`//`, `/* *\/` encaixados) e sem o conteúdo dos textos e dos caracteres. */
function codeOnly(code: string): string {
  let out = "";
  let i = 0;
  const skip = (re: RegExp, put: string): boolean => {
    re.lastIndex = i;
    if (!re.test(code)) return false;
    i = re.lastIndex;
    out += put;
    return true;
  };
  while (i < code.length) {
    if (skip(/\/\/[^\n]*/y, "")) continue;
    if (code.startsWith("/*", i)) {
      let depth = 0;
      do {
        const open = code.startsWith("/*", i);
        const close = !open && code.startsWith("*/", i);
        depth += open ? 1 : close ? -1 : 0;
        i += open || close ? 2 : 1;
      } while (depth && i < code.length);
      out += " ";
      continue;
    }
    if (!/\w/.test(code[i - 1] ?? "") && skip(/b?r(#*)"[\s\S]*?"\1/y, '""')) continue;
    if (skip(/"(?:\\[\s\S]|[^"\\])*"?/y, '""')) continue;
    if (skip(/'(?:\\.[^'\n]*|[^'\\])'/y, "''")) continue;
    out += code[i++];
  }
  return out;
}

/** O que o código usa e o desafio proíbe, fora dos comentários e dos textos (a regra do `tutor_core::lesson::forbidden`,
 *  que é a que vale na app; isto serve o protótipo de browser). */
export function forbidden(code: string, forbid: string[]): string | null {
  if (!forbid.length) return null;
  const bare = codeOnly(code);
  return forbid.find((f) => f && bare.includes(f)) ?? null;
}
