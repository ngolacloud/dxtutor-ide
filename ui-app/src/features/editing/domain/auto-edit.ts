/* ═════════ feature `editing` — o que o editor faz sozinho enquanto se escreve (2026-12-02) ═════════
   Pares e aspas que se fecham, a indentação que segue o Enter, o `}` que volta ao nível do `{` dele, o Tab
   com a unidade do ficheiro (tabs no Go e no Makefile) e o Backspace que apaga um par vazio ou um nível de
   indentação. Como o VS Code, com regras simples e previsíveis: um parêntese só se fecha antes de espaço,
   do fim da linha ou de outro fecho; uma aspa nunca depois de uma letra (o `don't`) nem dentro de uma string
   já aberta; o `'` não se fecha no Rust (`'a`, os lifetimes). Cada função recebe o texto e a selecção e
   devolve a edição a fazer — ou `null`, e a tecla segue o seu caminho normal. PURO: sem DOM. */

import { detectIndent } from "../../lsp/domain/safe-format";

/** O texto da textarea e a selecção. */
export interface EditState {
  text: string;
  start: number;
  end: number;
}

/** Substituir `[from, to)` por `insert`; depois a selecção fica em `[selStart, selEnd)` (no texto novo). */
export interface Edit {
  from: number;
  to: number;
  insert: string;
  selStart: number;
  selEnd: number;
}

/** As regras de uma linguagem. */
export interface EditRules {
  /** os pares que se fecham sozinhos (abre, fecha) */
  pairs: ReadonlyArray<readonly [string, string]>;
  /** as aspas que se fecham sozinhas */
  quotes: readonly string[];
  /** a unidade de indentação: um tab, ou N espaços */
  unit: string;
  /** uma linha que acaba em `:` abre um bloco (Python, YAML) */
  colonOpens: boolean;
}

const BRACKETS: ReadonlyArray<readonly [string, string]> = [["(", ")"], ["[", "]"], ["{", "}"]];
/** As aspas de cada linguagem; as que não estão aqui têm `"` e `'`. */
const QUOTES: Record<string, string[]> = {
  rust: ['"'], // '\'' começa um lifetime
  haskell: ['"'], // x' é um nome
  json: ['"'],
  swift: ['"'],
  typescript: ['"', "'", "`"],
  typescriptreact: ['"', "'", "`"],
  javascript: ['"', "'", "`"],
  javascriptreact: ['"', "'", "`"],
  go: ['"', "'", "`"],
  shellscript: ['"', "'", "`"],
  markdown: ["`"],
};
/** Onde a indentação por omissão é um tab (o gofmt; o Makefile exige-o). */
const TABS = new Set(["go", "makefile"]);
const COLON = new Set(["python", "yaml"]);

/** As regras para a linguagem `lang` (o `id` do registo; `null` = texto sem linguagem: só a indentação do
 *  Enter e do Tab). `fallbackUnit` é a unidade quando o ficheiro ainda não tem linhas indentadas. */
export function rulesFor(lang: string | null, text: string, fallbackUnit?: string): EditRules {
  const style = detectIndent(text.split("\n"));
  const unit = style ? (style.kind === "tabs" ? "\t" : " ".repeat(style.size)) : fallbackUnit ?? (lang && TABS.has(lang) ? "\t" : "    ");
  if (!lang) return { pairs: [], quotes: [], unit, colonOpens: false };
  return {
    pairs: lang === "markdown" ? BRACKETS.slice(0, 2) : BRACKETS,
    quotes: QUOTES[lang] ?? ['"', "'"],
    unit,
    colonOpens: COLON.has(lang),
  };
}

/** As teclas que estas regras podem tratar (para não calcular nada nas outras). */
export const handles = (key: string): boolean => key === "Enter" || key === "Tab" || key === "Backspace" || (key.length === 1 && "()[]{}\"'`".includes(key));

const WORD = /[\p{L}\p{N}_]/u;
const lineStartOf = (text: string, at: number): number => text.lastIndexOf("\n", at - 1) + 1;
const leadOf = (s: string): string => /^[ \t]*/.exec(s)![0];
/** Um fecho pode vir a seguir a um par novo: espaço, fim, outro fecho, ou pontuação. */
const closesHere = (next: string | undefined, r: EditRules): boolean =>
  next === undefined || /\s/.test(next) || r.pairs.some(([, c]) => c === next) || ",;:".includes(next);
const move = (at: number): Edit => ({ from: at, to: at, insert: "", selStart: at, selEnd: at });

/** Um carácter escrito: abrir um par, envolver a selecção, saltar o fecho que já lá está, ou pôr o `}` no
 *  nível do `{` dele. */
export function onChar(s: EditState, ch: string, r: EditRules): Edit | null {
  const { text, start, end } = s;
  const pair = r.pairs.find(([o]) => o === ch);
  const isQuote = r.quotes.includes(ch);
  if (start !== end) {
    // envolver a selecção (fica seleccionado o que estava)
    const close = pair ? pair[1] : isQuote ? ch : null;
    if (close === null) return null;
    return { from: start, to: end, insert: ch + text.slice(start, end) + close, selStart: start + 1, selEnd: end + 1 };
  }
  const next = text[start], prev = text[start - 1];
  if (pair) return closesHere(next, r) ? { from: start, to: start, insert: ch + pair[1], selStart: start + 1, selEnd: start + 1 } : null;
  if (isQuote) {
    if (next === ch) return move(start + 1);
    if (prev !== undefined && (WORD.test(prev) || prev === "\\" || prev === ch)) return null;
    // um número ímpar destas aspas antes do cursor, na linha: está a fechar uma string
    const before = text.slice(lineStartOf(text, start), start);
    if ((before.split(ch).length - 1) % 2 === 1) return null;
    return closesHere(next, r) ? { from: start, to: start, insert: ch + ch, selStart: start + 1, selEnd: start + 1 } : null;
  }
  const closer = r.pairs.find(([, c]) => c === ch);
  if (!closer) return null;
  if (next === ch) return move(start + 1);
  // numa linha só com espaços, o fecho volta à indentação da linha do seu par
  const ls = lineStartOf(text, start), before = text.slice(ls, start);
  if (!before.length || before.trim()) return null;
  const open = matchingOpen(text, start, closer[0], ch);
  const lead = open === null ? outdent(before, r.unit) : leadOf(text.slice(lineStartOf(text, open)));
  return { from: ls, to: start, insert: lead + ch, selStart: ls + lead.length + 1, selEnd: ls + lead.length + 1 };
}

/** O `open` ainda por fechar antes de `at` (contando os pares do mesmo tipo). */
function matchingOpen(text: string, at: number, open: string, close: string): number | null {
  let depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    const c = text[i];
    if (c === close) depth++;
    else if (c === open) {
      if (depth === 0) return i;
      depth--;
    }
  }
  return null;
}

/** Menos um nível: um tab, ou os espaços até à paragem anterior. */
function outdent(lead: string, unit: string): string {
  if (lead.endsWith("\t")) return lead.slice(0, -1);
  const n = unit === "\t" ? 4 : unit.length;
  const spaces = lead.length - lead.trimEnd().length || lead.length;
  const cut = spaces % n || Math.min(n, spaces);
  return lead.slice(0, lead.length - cut);
}

/** Enter: a linha nova fica com a indentação desta, mais um nível depois de um `{`/`(`/`[` (ou de um `:` no
 *  Python); entre `{` e `}` o fecho desce para a sua linha. Uma linha que só tinha espaços fica vazia. */
export function onEnter(s: EditState, r: EditRules): Edit {
  const { text, start } = s;
  let { end } = s;
  const ls = lineStartOf(text, start);
  const line = text.slice(ls, start);
  const lead = leadOf(line);
  // os espaços logo a seguir ao cursor não passam para a linha nova
  while (end < text.length && (text[end] === " " || text[end] === "\t")) end++;
  const blank = !line.trim();
  const from = blank && start === s.end ? ls : start;
  const before = line.trimEnd();
  const last = before[before.length - 1];
  const pair = r.pairs.find(([o]) => o === last);
  const opens = !!pair || (r.colonOpens && last === ":" && !/^\s*#/.test(before));
  const inner = opens ? lead + r.unit : lead;
  const head = "\n" + inner;
  if (pair && text[end] === pair[1]) {
    const insert = head + "\n" + lead;
    return { from, to: end, insert, selStart: from + head.length, selEnd: from + head.length };
  }
  return { from, to: end, insert: head, selStart: from + head.length, selEnd: from + head.length };
}

/** Backspace: apaga o par vazio à volta do cursor (`(|)`, `"|"`) ou, nos espaços à cabeça da linha, um nível. */
export function onBackspace(s: EditState, r: EditRules): Edit | null {
  const { text, start, end } = s;
  if (start !== end || start === 0) return null;
  const prev = text[start - 1], next = text[start];
  if (r.pairs.some(([o, c]) => o === prev && c === next) || (r.quotes.includes(prev) && next === prev)) {
    return { from: start - 1, to: start + 1, insert: "", selStart: start - 1, selEnd: start - 1 };
  }
  const ls = lineStartOf(text, start), before = text.slice(ls, start);
  if (r.unit === "\t" || before.length < 2 || !/^ +$/.test(before)) return null;
  const cut = before.length % r.unit.length || r.unit.length;
  return { from: start - cut, to: start, insert: "", selStart: start - cut, selEnd: start - cut };
}

/** Tab (e Shift+Tab): sem selecção, a unidade (até à paragem seguinte); com várias linhas seleccionadas,
 *  indenta-as (ou tira um nível) todas, e a selecção acompanha-as. */
export function onTab(s: EditState, r: EditRules, shift: boolean): Edit | null {
  const { text, start, end } = s;
  const multi = text.slice(start, end).includes("\n");
  if (!shift && !multi) {
    const ls = lineStartOf(text, start);
    const ins = r.unit === "\t" ? "\t" : " ".repeat(r.unit.length - ((start - ls) % r.unit.length));
    return { from: start, to: end, insert: ins, selStart: start + ins.length, selEnd: start + ins.length };
  }
  const first = lineStartOf(text, start);
  // uma selecção que acaba no início de uma linha não a leva
  const lastAt = end > start && text[end - 1] === "\n" ? end - 1 : end;
  let to = text.indexOf("\n", lastAt);
  if (to < 0) to = text.length;
  const lines = text.slice(first, to).split("\n");
  let delta0 = 0, total = 0;
  const out = lines.map((l, i) => {
    let next: string;
    if (shift) {
      const lead = leadOf(l);
      next = lead ? outdent(lead, r.unit) + l.slice(lead.length) : l;
    } else next = l.trim() || lines.length === 1 ? r.unit + l : l;
    const d = next.length - l.length;
    if (i === 0) delta0 = d;
    total += d;
    return next;
  });
  if (!total) return null;
  // uma selecção que começa no início da linha fica lá (leva a indentação nova), como no VS Code
  const selStart = start === first && start !== end ? first : Math.max(first, start + delta0);
  return { from: first, to, insert: out.join("\n"), selStart, selEnd: start === end ? selStart : end + total };
}
