/* O leitor de uma lição interactiva: markup dos blocos (sem estado próprio, sem window). Cada bloco vive num
   `<section data-lesson-block>` que a composição redesenha sozinho; o payload das acções viaja em `data-on`. */

import { readingMinutes, sections, type Block, type Cell, type FailBlock, type Frame, type RunBlock, type Slot } from "../domain/lesson";
import type { LessonState, Run } from "../application/lesson-session";
import type { LessonKey } from "./lesson-messages";

export interface LessonView {
  state: LessonState;
  /** Os programas correm (app de secretária). */
  canRun: boolean;
  /** O Co-Dev está à mão para explicar. */
  canExplain: boolean;
  codeOf(b: Block): string;
  t(key: LessonKey, params?: Record<string, string | number>): string;
  esc(s: unknown): string;
  /** Markdown → HTML. */
  md(s: string): string;
  /** Uma linha de código com realce. */
  hl(line: string): string;
}

/** Markdown de uma linha (célula de tabela, opção): sem o parágrafo à volta. */
const inline = (v: LessonView, s: string): string => v.md(s).replace(/^<p>|<\/p>$/g, "");

/** As linhas com realce; `at` (a contar de 1) é a linha activa. */
export const codeLines = (v: LessonView, code: string, at = 0): string =>
  code
    .split("\n")
    .map((l, i) => `<span class="lb-l${i + 1 === at ? " on" : ""}"><i>${i + 1}</i><code>${v.hl(l) || " "}</code></span>`)
    .join("");

const btn = (action: string, on: string, label: string, v: LessonView, extra = ""): string =>
  `<button class="mini${extra.includes("pri") ? " pri" : ""}" data-action="${action}" data-on="${v.esc(on)}"${extra.includes("off") ? " disabled" : ""}>${v.esc(label)}</button>`;

/** O editor de um programa: o realce por baixo de uma `textarea` transparente, com o mesmo texto. */
function editor(v: LessonView, b: RunBlock | FailBlock): string {
  const code = v.codeOf(b);
  if (!v.canRun) return `<div class="lb-code">${codeLines(v, code)}</div>`;
  const rows = code.split("\n").length;
  return `<div class="lb-code lb-edit"><div class="lb-hl" aria-hidden="true">${codeLines(v, code)}</div><textarea data-action="lb-code" data-on="${v.esc(b.id)}" aria-label="${v.esc(v.t("codeLabel"))}" rows="${rows}" spellcheck="false" wrap="off" autocomplete="off" autocapitalize="off">${v.esc(code)}</textarea></div>`;
}

function outcome(v: LessonView, b: RunBlock | FailBlock, r: Run | undefined): string {
  if (!r || r.phase === "busy") return "";
  if (r.phase === "failed") {
    const why = r.why.includes("GRADER_TOO_OLD") ? v.t("graderOld") : v.t("couldNotRun", { why: r.why });
    return `<div class="lb-out bad"><p>${v.esc(why)}</p></div>`;
  }
  const said = r.ok ? r.stdout : [r.stdout, r.error].filter(Boolean).join("\n");
  const head = r.ok ? v.t(b.kind === "fail" ? "ranOk" : "output") : v.t("failed");
  return `<div class="lb-out${r.ok ? " ok" : " bad"}"><b>${v.esc(head)}</b><pre>${v.esc(said || v.t("noOutput"))}</pre></div>`;
}

/** O que está por baixo do editor de um programa: os botões, o que correu e a nota. */
export function programTail(v: LessonView, b: RunBlock | FailBlock): string {
  const run = v.state.runs[b.id];
  const busy = run?.phase === "busy";
  const fixed = b.kind === "fail" && !!v.state.fixed[b.id];
  const edited = v.state.code[b.id] !== undefined;
  const bar =
    (v.canRun ? btn("lb-run", b.id, busy ? v.t("running") : `▷ ${v.t("run")}`, v, `pri${busy ? " off" : ""}`) : "") +
    (b.kind === "fail" && b.fixed ? btn("lb-fixed", b.id, v.t(fixed ? "seeBroken" : "seeFix"), v) : "") +
    `<button class="mini" data-action="lb-reset" data-on="${v.esc(b.id)}"${edited ? "" : " hidden"}>${v.esc(v.t("reset"))}</button>` +
    (v.canExplain ? btn("lb-explain", b.id, `✦ ${v.t("explain")}`, v) : "");
  let after = outcome(v, b, run);
  /* Sem backend o curso ainda mostra o que o programa escreve: foi provado com o compilador real. */
  if (b.kind === "run" && !v.canRun) after = `<div class="lb-out ok"><b>${v.esc(v.t("courseOutput"))}</b><pre>${v.esc(b.output || v.t("noOutput"))}</pre></div>`;
  /* A leitura do erro vem depois de o ver: ao correr, ou logo, quando aqui não se corre. */
  const seen = !v.canRun || (run?.phase === "done") || fixed;
  const note = b.note && seen ? `<div class="lb-note">${b.kind === "fail" ? `<b>${v.esc(v.t("howToRead"))}</b>` : ""}${v.md(b.note)}</div>` : "";
  return `<div class="lb-tail"><div class="lb-bar">${bar}</div>${after}${note}</div>`;
}

function program(v: LessonView, b: RunBlock | FailBlock): string {
  const broken = b.kind === "fail" && !v.state.fixed[b.id];
  const tag = broken ? `<span class="lb-tag bad">✗ ${v.esc(v.t("failsWith", { error: b.error }))}</span>` : "";
  return `${tag}${editor(v, b)}${programTail(v, b)}`;
}

const slotHtml = (v: LessonView, s: Slot): string => {
  const state = s.state ?? "live";
  const gone = state !== "live";
  const to = s.to && !gone ? `<span class="lb-to" title="${v.esc(v.t("pointsTo", { to: s.to }))}">→ ${v.esc(s.to)}</span>` : "";
  return `<div class="lb-slot ${state}"><b>${v.esc(s.name)}</b><span>${gone ? `<em>${v.esc(v.t(state === "moved" ? "moved" : "dropped"))}</em>` : v.esc(s.value ?? "")}</span>${to}</div>`;
};
const cellHtml = (v: LessonView, c: Cell): string => `<div class="lb-cell"><b>${v.esc(c.id)}</b><span>${v.esc(c.value)}</span></div>`;

/** A pilha e o heap num passo. */
export function memoryHtml(v: LessonView, f: Frame): string {
  const stack = f.stack ?? [];
  const heap = f.heap ?? [];
  const none = `<div class="lb-none">${v.esc(v.t("empty"))}</div>`;
  return `<div class="lb-mem"><div><h4>${v.esc(v.t("stack"))}</h4>${stack.map((s) => slotHtml(v, s)).join("") || none}</div><div><h4>${v.esc(v.t("heap"))}</h4>${heap.map((c) => cellHtml(v, c)).join("") || none}</div></div>`;
}

function body(v: LessonView, b: Block): string {
  switch (b.kind) {
    case "text":
      return v.md(b.md);
    case "note":
      return `<div class="lb-call ${b.tone}"><b>${v.esc(v.t(b.tone))}</b>${v.md(b.md)}</div>`;
    case "run":
    case "fail":
      return program(v, b);
    case "trace": {
      const i = Math.min(v.state.frames[b.id] ?? 0, b.frames.length - 1);
      const f = b.frames[i];
      const last = i === b.frames.length - 1;
      return `<div class="lb-trace"><div class="lb-code">${codeLines(v, b.code, f.line)}</div>${memoryHtml(v, f)}</div><div class="lb-say" aria-live="polite">${v.md(f.note)}</div><div class="lb-bar">${btn("lb-frame", `${b.id}|${i - 1}`, `← ${v.t("previous")}`, v, i ? "" : "off")}<span class="lb-n">${v.esc(v.t("stepOf", { i: i + 1, n: b.frames.length }))}</span>${last ? btn("lb-frame", `${b.id}|0`, `↺ ${v.t("restart")}`, v) : btn("lb-frame", `${b.id}|${i + 1}`, `${v.t("next")} →`, v, "pri")}</div>`;
    }
    case "ask": {
      const given = v.state.answers[b.id];
      const done = given !== undefined;
      const right = given === b.answer;
      const opts = b.options
        .map((o, i) => `<button class="lb-opt${done && i === given ? (right ? " ok" : " bad") : ""}" data-action="lb-answer" data-on="${v.esc(`${b.id}|${i}`)}" aria-pressed="${i === given}"><i>${String.fromCharCode(65 + i)}</i><span>${inline(v, o)}</span></button>`)
        .join("");
      return `<div class="lb-ask"><b class="lb-cap">${v.esc(v.t("question"))}</b>${v.md(b.question)}${b.code ? `<div class="lb-code">${codeLines(v, b.code)}</div>` : ""}<div class="lb-opts">${opts}</div>${done ? `<div class="lb-out ${right ? "ok" : "bad"}" aria-live="polite"><b>${v.esc(v.t(right ? "right" : "wrong"))}</b>${right ? v.md(b.why) : ""}</div>` : ""}</div>`;
    }
    case "table":
      return `<div class="lb-tw"><table class="lb-table"><thead><tr>${b.head.map((h) => `<th scope="col">${inline(v, h)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(v, c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
}

/** O conteúdo de um bloco (o que se redesenha quando ele muda). */
export const blockHtml = (v: LessonView, b: Block): string => body(v, b);

/** A lição inteira: o título, o tempo, o índice e os blocos. */
export function lessonHtml(v: LessonView, title: string, intro: string, blocks: Block[]): string {
  const idx = sections(blocks);
  const toc =
    idx.length > 1
      ? `<nav class="lb-toc" aria-label="${v.esc(v.t("inThisLesson"))}"><b>${v.esc(v.t("inThisLesson"))}</b>${idx.map((s) => `<button data-action="lb-goto" data-on="${v.esc(s.id)}">${inline(v, s.title)}</button>`).join("")}</nav>`
      : "";
  const offline = v.canRun ? "" : `<p class="lt-note">${v.esc(v.t("desktopOnly"))}</p>`;
  return `<article class="lb notr"><header><h2>${v.esc(title)}</h2><span class="lb-time">${v.esc(v.t("minutes", { n: readingMinutes(blocks) }))}</span></header><div class="lb-intro">${v.md(intro)}</div>${offline}${toc}${blocks.map((b) => `<section class="lb-b" id="lb-${v.esc(b.id)}" data-lesson-block="${v.esc(b.id)}">${blockHtml(v, b)}</section>`).join("")}</article>`;
}

/** As pistas já vistas de um desafio e o botão da seguinte; o que a resposta não pode usar. */
export function challengeAids(v: Pick<LessonView, "t" | "esc" | "md">, hints: string[], shown: number, forbid: string[]): string {
  const ban = forbid.length ? `<p class="lt-note">${v.esc(v.t("notAllowed"))} ${forbid.map((f) => `<code>${v.esc(f)}</code>`).join(" ")}</p>` : "";
  const seen = hints
    .slice(0, shown)
    .map((h, i) => `<div class="hint"><b>${v.esc(v.t("hint", { i: i + 1, n: hints.length }))}</b>${v.md(h)}</div>`)
    .join("");
  const more = shown < hints.length ? `<button class="mini" data-action="lb-hint">${v.esc(v.t(shown ? "showAnotherHint" : "showHint"))}</button>` : "";
  return ban || seen || more ? `<div class="lb-aids">${ban}${seen}${more}</div>` : "";
}
