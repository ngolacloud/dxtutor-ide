/* ═══════════ Co-Dev — chat view (ADR-0002, Phase 3) ═══════════
   The presentation layer for the agent transcript. Owns every byte of HTML and
   all DOM/run-control side-effects that used to be inline in the engine; the
   application use cases (`../application/*`) call these methods with plain data
   and never touch markup themselves.

   This module implements `ChatPresenter` + `ApprovalGate` (see
   `../application/ports.ts`). It reads the running app's shell state through the
   legacy bridge (`run()`, `hhmm()`, panel, log/note/toast) — the bridge is the
   one typed window facade; the use cases stay free of it.

   The low-level helpers it exports (`scrollMsgs`, `user`, `card`, `phase`, `md`,
   `beat`, `runState`, `runLabel`, `agCtl`, `waiting`, `ask`, `tl`, `ctxPill`)
   are published verbatim onto `window` by `../index.ts`, because
   `features/board.ts` drives this same engine through those globals and relies
   on their exact behaviour (including the `RUN.stop`/`RUN.pend`/`STOP`
   cancellation path). That cross-feature coupling is why cancellation here
   still throws the shared `STOP` sentinel rather than an `AbortError`. */

import { $, esc } from "../../../core";
import * as bridge from "../infrastructure/legacy-bridge";
import { composerContext } from "./composer";
import { bus } from "../../../app/bus";
import { explainProviderError, type ProviderError } from "../domain/provider-errors";
import { translator } from "../../../app/i18n";
import { CODEV_CHAT_MESSAGES } from "./chat-messages";
import { CODEV_STREAM_MESSAGES } from "./stream-messages";
import { CODEV_ENGINE_MESSAGES } from "../application/messages";
import { answerPairs, answerText, questionsOf, type AgentQuestion, type AnsweredQuestion } from "../domain/question";
import { fillQuestionCard, type AnswerQuestions } from "./question-card";
import { plannedLabel, rangeLabel, type LinesCheck, type PlanPlace } from "../domain/plan-order";
import { codevAsk } from "../../../app/codev-ask";
import { proposalHtml } from "./backlog-view";
import { CODEV_TURN_DIFF_MESSAGES } from "./turn-diff-messages";
import { CODEV_CHAT_VIEW_MESSAGES } from "./chat-view-messages";
import type { DebugStep } from "../domain/debug-steps";
import { summarizeTurn, type TurnDiffInfo } from "../domain/turn-diff";

const te = translator(CODEV_ENGINE_MESSAGES);
const tc = translator(CODEV_CHAT_MESSAGES);
const ts = translator(CODEV_STREAM_MESSAGES);
const tdf = translator(CODEV_TURN_DIFF_MESSAGES);
const tv = translator(CODEV_CHAT_VIEW_MESSAGES);

/** O botão da tecla «p» na barra da execução: pausar, ou retomar se está em pausa. */
const pauseKey = (paused: boolean): string => `<kbd>p</kbd> ${tv(paused ? "resume" : "pause")}`;
import type {
  ApprovalGate,
  CardRef,
  ChatPresenter,
  QuestionForm,
  ToolHost,
  ToolRef,
} from "../application/ports";
import type { BacklogProposal } from "../domain/backlog";

/* animation speed multiplier; only ever 1 in production, left as a knob the
   engine used to carry locally. */
const SPEED = 1;

/* a card handle: the message element, its body and its tool strip. The use
   cases see only the opaque `CardRef` ({ tools, body }); here we work with the
   full shape. */
interface FullCard {
  el: HTMLElement;
  bd: HTMLElement;
  tools: HTMLElement;
  body: HTMLElement;
}
function asCard(ref: CardRef): FullCard {
  return ref as unknown as FullCard;
}
function el(ref: ToolRef): HTMLElement {
  return ref as HTMLElement;
}

/* ───── low-level transcript helpers (published to window for board.ts) ───── */

export function scrollMsgs(): void {
  const m = $("#ag-msgs")!;
  m.scrollTop = $("#ag-intro") ? 0 : m.scrollHeight;
}

/** Texto do humano → HTML da bolha: escapado; as quebras de linha ficam (a bolha tem
 *  `white-space: pre-wrap`) e os blocos ``` viram `<pre>` (sem as crases à vista). Texto
 *  sem blocos dá exactamente `esc(t)`. */
export function userHtml(t: string): string {
  return esc(t).replace(/\n?```[^\n]*\n([\s\S]*?)\n?```\n?/g, (_m, code: string) => `<pre>${code}</pre>`);
}

/** O título e o passo seguinte de um erro de provedor reconhecido, na língua da interface. */
export function providerErrorText(e: ProviderError): { title: string; hint: string } {
  const who = e.provider ?? tc("theProvider"), alt = tc("alt");
  const hint = e.kind === "network" ? tc(e.local ? "networkHintLocal" : "networkHint") : tc(`${e.kind}Hint`, { alt });
  return { title: tc(`${e.kind}Title`, { who }), hint };
}

/** Erro de um provedor → HTML do cartão: explicação e passo seguinte quando o caso é
 *  reconhecido (sem créditos, chave recusada, limite, …), com o erro original em detalhe;
 *  senão a mensagem tal-e-qual. */
export function providerErrorHtml(msg: string, active?: string | null): string {
  const e = explainProviderError(msg, active);
  if (!e) return tc("noAnswer", { msg: esc(msg) });
  const { title, hint } = providerErrorText(e);
  const actions = e.kind === "credit" || e.kind === "auth" || e.kind === "nokey" || e.kind === "model"
    ? `<div class="u-mt8"><button class="mini" data-action="open-settings" data-on="models">${tc("openSettings")}</button></div>`
    : "";
  return `<b>${esc(title)}</b><div class="u-mt4">${esc(hint)}</div>${e.url ? `<div class="u-mt6">${tc("fixHere")} <code>${esc(e.url)}</code></div>` : ""}${actions}<details class="u-mt8 u-muted"><summary>${tc("details")}</summary><code class="cd-raw">${esc(e.detail)}</code></details>`;
}

/** O balão do humano. `into`: o transcript de uma sessão Co-Dev que não está à vista (Multi Co-Dev). */
export function user(t: string, into?: HTMLElement): void {
  const i = into ? null : $("#ag-intro");
  if (i) i.remove();
  (into ?? $("#ag-msgs")!).insertAdjacentHTML(
    "beforeend",
    `<div class="m user"><div class="bub"><div class="bh"><span class="br2">${tv("you")}</span><span class="bt">${bridge.hhmm()}</span></div><div class="bd">${userHtml(t)}</div></div></div>`,
  );
  scrollMsgs();
}

export function card(w: string, html: string, into?: HTMLElement): FullCard {
  const i = into ? null : $("#ag-intro");
  if (i) i.remove();
  const d = document.createElement("div");
  d.className = "m ai";
  d.innerHTML = `<div class="bub"><div class="bh"><span class="br2">${esc(w || "co-dev")}</span><span class="bt">${bridge.hhmm()}</span></div><div class="bd">${html}</div><div class="tools"></div></div>`;
  (into ?? $("#ag-msgs")!).appendChild(d);
  scrollMsgs();
  const bd = d.querySelector(".bd") as HTMLElement;
  return { el: d, bd, body: bd, tools: d.querySelector(".tools") as HTMLElement };
}

export function phase(n: number, l: string): void {
  $("#ag-msgs")!.insertAdjacentHTML("beforeend", `<div class="phase"><i>${n}</i>${l}</div>`);
  bridge.run().label = l;
  runLabel();
  bridge.log("co-dev", "fase " + n + " — " + l);
  scrollMsgs();
}

export function md(t: unknown): string {
  const parts = String(t).split(/```/);
  // O código em linha sai do texto enquanto as outras regras correm (um `<code></code>` vazio guarda o lugar: o texto está
  // escapado, por isso não o pode trazer) e volta no fim tal como foi escrito.
  const code: string[] = [];
  let n = 0;
  return parts
    .map((p, i) =>
      i % 2
        ? `<pre>${esc(p.replace(/^[a-z]*\n/, ""))}</pre>`
        : esc(p)
            .replace(/`([^`\n]+)`/g, (_m: string, c: string) => {
              code.push(c);
              return "<code></code>";
            })
            .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
            .replace(/^#{1,4}\s+(.+)$/gm, "<b>$1</b>")
            .replace(/^\s*[-*]\s+(.+)$/gm, "• $1")
            .replace(/\n/g, "<br>")
            .replace(/<code><\/code>/g, () => `<code>${code[n++]}</code>`),
    )
    .join("");
}

/* ───── execution control (published; shared with board.ts) ───── */

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, Math.max(0, ms * SPEED)));

export async function beat(ms: number, signal?: AbortSignal): Promise<void> {
  await sleep(ms);
  const RUN = bridge.run();
  while (RUN.paused && !RUN.stop && !(signal && signal.aborted)) await new Promise((r) => setTimeout(r, 120));
  if (RUN.stop || (signal && signal.aborted)) throw bridge.stopSignal();
}

export function runState(on: boolean, label?: string): void {
  const RUN = bridge.run();
  RUN.active = on;
  RUN.paused = false;
  RUN.stop = false;
  RUN.pend = null;
  if (on) {
    RUN.t0 = Date.now();
    RUN.label = label || "";
  }
  if (!on) {
    RUN.abort = null;
    RUN.M = null;
  }
  $("#ag-runctl")!.classList.toggle("hidden", !on);
  $("#rc-pause")!.innerHTML = pauseKey(false);
  runLabel();
  bridge.badges();
  // U3c: quem precisa de saber (o compositor: enviar↔parar e a fila) subscreve o bus
  bus.emit("agent:run", { active: on, label: RUN.label });
}

export function runLabel(): void {
  const RUN = bridge.run();
  if (!RUN.active) return;
  $("#rc-lbl")!.textContent = (RUN.paused ? tv("paused") + " · " : "") + RUN.label;
  const s = Math.round((Date.now() - RUN.t0) / 1000);
  $("#rc-el")!.textContent = s < 60 ? s + "s" : Math.floor(s / 60) + "m" + String(s % 60).padStart(2, "0") + "s";
}

export function agCtl(a: string): void {
  const RUN = bridge.run();
  if (!RUN.active) return;
  if (a === "pause") {
    RUN.paused = !RUN.paused;
    $("#rc-pause")!.innerHTML = pauseKey(RUN.paused);
    runLabel();
  } else if (a === "stop" || a === "esc") {
    // RF-G07: Esc stops Co-Dev like the Stop button (boot.ts sends "esc" outside text fields)
    RUN.stop = true;
    RUN.paused = false;
    if (RUN.abort) RUN.abort.abort();
    if (RUN.pend) RUN.pend();
  } else if (a === "details") {
    bridge.setPanelTab("output");
  }
}

/** What the run bar says while a decision waits for the human. */
export const waitingLabel = (): string => tv("waiting");

export function waiting(): void {
  const RUN = bridge.run();
  if (RUN.label !== waitingLabel()) RUN.resume = RUN.label;
  RUN.label = waitingLabel();
  runLabel();
  bridge.note(tv("needsYou"));
}

/** A decision was taken: the run bar stops saying it waits, unless another decision is still open. */
export function decided(rs: { label: string; resume?: string; pend: (() => void) | null } = bridge.run()): void {
  if (rs.label !== waitingLabel() || rs.pend) return;
  const R = bridge.run();
  if (rs === R && document.querySelector("#ag-msgs .gate button, #ag-msgs .agent-question.waits.open")) return;
  rs.label = rs.resume ?? "";
  if (rs === R) runLabel();
}

/** A barra de decisão. `rs`: onde fica o «parar» pendente — a execução à vista (`RUN`) ou, numa sessão
 *  Co-Dev em segundo plano, o registo dela (Multi Co-Dev); `onWait`: o aviso «à espera da tua decisão». */
export function ask<T>(
  host: ToolHost,
  btns: Array<{ l: string; v: T; pri?: unknown; done?: string }>,
  rs: Waits = bridge.run(),
  onWait: () => void = waiting,
): Promise<T> {
  return awaiting<T>(host, rs, onWait, (settle) => {
    const bar = document.createElement("div");
    bar.className = "gate";
    btns.forEach((b) => {
      const x = document.createElement("button");
      x.className = "gb" + (b.pri ? " pri" : "");
      // texto, nunca HTML: os rótulos podem trazer texto vindo do modelo (comandos, regras)
      x.textContent = b.l;
      x.onclick = () => {
        const done = document.createElement("span");
        done.className = "gdone";
        done.textContent = b.done || b.l;
        bar.replaceChildren(done);
        // o pedido decidido volta a ser uma linha de ferramenta
        (host as HTMLElement).classList?.remove("asking");
        settle(b.v);
      };
      bar.appendChild(x);
    });
    return bar;
  });
}

type Waits = { pend: (() => void) | null; label: string; resume?: string };

/** Põe em `host` o que a pessoa tem de decidir e espera; parar a execução tira-o e rejeita. */
function awaiting<T>(host: ToolHost, rs: Waits, onWait: () => void, build: (settle: (v: T) => void) => HTMLElement): Promise<T> {
  return new Promise((res, rej) => {
    const pend = (): void => {
      box.remove();
      (host as HTMLElement).classList?.remove("asking");
      rej(bridge.stopSignal());
    };
    const box = build((v) => {
      // só o «parar» desta barra: a sessão pode ter mudado de sítio (à vista ↔ segundo plano)
      if (rs.pend === pend) rs.pend = null;
      const R = bridge.run();
      if (R.pend === pend) R.pend = null;
      decided(rs);
      if (rs !== R) decided(R);
      res(v);
    });
    const at = host as HTMLElement;
    at.appendChild(box);
    scrollMsgs();
    // o que espera pela pessoa tem de estar à vista, mesmo com texto por baixo
    (at.classList?.contains("asking") ? at : box).scrollIntoView?.({ block: "nearest" });
    rs.pend = pend;
    onWait();
  });
}

/** As perguntas de um agente a meio do turno: um cartão entre as ferramentas dele, que espera como a barra de decisão. */
export function askQuestions(ref: CardRef, form: QuestionForm, decide: AnswerQuestions, rs: Waits = bridge.run(), onWait: () => void = waiting): Promise<void> {
  // na sequência das ferramentas: o que o agente fizer (ou pedir) a seguir aparece por baixo
  const host = asCard(ref).tools;
  return awaiting<void>(host, rs, onWait, (settle) => {
    const box = document.createElement("div");
    box.className = "waits";
    const card = { title: tc("questionFrom", { who: form.who }), message: form.message, questions: form.questions, skippable: true };
    fillQuestionCard(box, card, tc, async (a) => {
      const e = await decide(a);
      // o cartão fecha-se primeiro: a etiqueta «à espera» lê os cartões ainda abertos
      if (e === null) {
        box.classList.remove("open");
        settle();
      }
      return e;
    });
    return box;
  });
}

/* ───── Multi Co-Dev: a execução de cada sessão (a à vista é o `RUN` partilhado) ───── */

/** O que a barra de execução mostra de uma sessão. */
export interface RunRecord {
  active: boolean;
  paused: boolean;
  stop: boolean;
  pend: (() => void) | null;
  label: string;
  resume?: string;
  t0: number;
  abort: AbortController | null;
}

export const idleRun = (): RunRecord => ({ active: false, paused: false, stop: false, pend: null, label: "", t0: 0, abort: null });

/** A execução à vista (para a guardar quando a sessão sai de vista). */
export function snapshotRun(): RunRecord {
  const R = bridge.run();
  return { active: R.active, paused: R.paused, stop: R.stop, pend: R.pend, label: R.label, resume: R.resume, t0: R.t0, abort: R.abort };
}

/** Põe à vista a execução de uma sessão: a barra, o tempo e o compositor (enviar ↔ parar). */
export function applyRun(r: RunRecord): void {
  const R = bridge.run();
  Object.assign(R, { active: r.active, paused: r.paused, stop: r.stop, pend: r.pend, label: r.label, resume: r.resume, t0: r.t0, abort: r.abort });
  if (!r.active) R.M = null;
  $("#ag-runctl")?.classList.toggle("hidden", !r.active);
  const p = $("#rc-pause");
  if (p) p.innerHTML = pauseKey(r.paused);
  runLabel();
  bridge.badges();
  bus.emit("agent:run", { active: r.active, label: r.label });
}

export function tl(host: ToolHost, name: string, arg: unknown): HTMLElement {
  const d = document.createElement("div");
  d.className = "tool";
  d.innerHTML = `<span class="tn">${esc(name)}</span><span class="ta">${esc(arg)}</span><span class="tr"></span>`;
  (host as HTMLElement).appendChild(d);
  scrollMsgs();
  return d;
}

/* ───── context pill (published; used by the glue's updateAgentUI + live chat) ───── */
export function ctxPill(): void {
  const tab = bridge.tabOf(bridge.monolith.currentTabId);
  // a file the Co-Dev proposes is not on disk until accepted: it is no context for a request
  const t = tab && tab.kind !== "codev-new" ? tab : undefined;
  const pill = $("#pill-ctx");
  if (!pill) return;
  pill.textContent = "@ " + (t && t.path ? t.title : tc("noFile"));
  pill.classList.toggle("on", bridge.monolith.contextEnabled && !!(t && t.path));
  composerContext(t && t.path ? (t.title ?? t.path) : null);
  /* o `ctx` da barra de estado já não é uma percentagem de um orçamento inventado (caracteres/4
     sobre 2000 tokens): é o uso real que o provider reporta, desenhado por features/codev.ts
     (ADR-0006, R2e1). */
}

/* ═══════════ ChatPresenter + ApprovalGate implementation ═══════════ */

export const gate: ApprovalGate = {
  ask<T>(host: ToolHost, btns: Array<{ l: string; v: T; pri?: unknown; done?: string }>): Promise<T> {
    return ask(host, btns);
  },
};

export const presenter: ChatPresenter = {
  /* general */
  scrollMsgs,
  userMessage: user,
  beginRun: (label: string) => runState(true, label),
  endRun: () => runState(false),
  startAbort(): AbortSignal {
    const ctl = new AbortController();
    bridge.run().abort = ctl;
    return ctl.signal;
  },
  trackFile(path: string) {
    const m = bridge.run().M;
    if (m) m.files.add(path);
  },
  phase,
  revealTerminal() {
    if (bridge.getVar("--panel-h") !== "0px") bridge.setPanelTab("terminal", true);
  },
  stopValue: () => bridge.stopSignal(),

  /* tool lines */
  toolLine: (host, name, arg) => tl(host, name, arg),
  toolOk(ref: ToolRef) {
    el(ref).querySelector(".tr")!.innerHTML = '<span class="okc">✓</span>';
  },
  toolNoChange(host: ToolHost, shortPath: string) {
    tl(host, "edit_file", shortPath).querySelector(".tr")!.textContent = tv("noChanges");
  },
  toolEdit(host, o) {
    const d = tl(host, o.create ? "create_file" : "edit_file", o.shortPath);
    d.querySelector(".tr")!.innerHTML = `<span class="pls">+${o.add}</span><span class="mns">−${o.del}</span><button class="lnk">${tv("viewDiff")}</button>`;
    (d.querySelector(".lnk") as HTMLElement).onclick = () => o.onDiff();
    return d;
  },
  toolRun: (host, cmd) => tl(host, "$", cmd),
  toolRunResult(ref: ToolRef, ok: boolean, sum: string, opts?: { quiet?: boolean }) {
    const t = el(ref);
    if (ok) {
      t.querySelector(".tr")!.innerHTML = `<span class="okc" title="${esc(sum || "")}">✓ ${esc(sum || "")}</span>`;
      return;
    }
    if (opts?.quiet) {
      // the agent's own slip, sent back for it to correct: grey, one line, the whole reason a click away
      t.classList.add("quiet");
      t.querySelector(".tr")!.innerHTML = '<span class="qmark">✕</span>';
      if (sum) {
        const w = document.createElement("span");
        w.className = "why quiet tres";
        w.textContent = sum; // text, never HTML
        w.title = sum;
        w.onclick = () => w.classList.toggle("open");
        t.appendChild(w);
      }
      return;
    }
    // a refusal or an error says why: on a line of its own, wrapped — never cut off at the card's edge
    t.querySelector(".tr")!.innerHTML = '<span class="bad">✖</span>';
    if (sum) {
      const w = document.createElement("span");
      w.className = "why bad tres";
      w.textContent = sum; // text, never HTML
      t.appendChild(w);
    }
  },

  /* mission cards */
  /* live chat */
  providerOff(name: string) {
    card("sistema", tc("providerOff", { name: `<b>${name}</b>` }));
  },
  providerNeedsDesktop(name: string, ep: string) {
    card(
      "sistema",
      tc("providerNeedsDesktop", { name: `<b>${name}</b>`, ep: esc(ep) }),
    );
  },
  liveUnavailable() {
    card("sistema", tc("liveUnavailable"));
  },
  thinking(speaker: string): CardRef {
    return card(speaker, `<span class="spin"></span> ${tv("thinking")}`);
  },
  speaks(ref: CardRef, speaker: string) {
    const w = asCard(ref).el.querySelector(".br2");
    if (w && speaker) w.textContent = speaker;
  },
  assistantText(ref: CardRef, text: string) {
    const bd = asCard(ref).bd;
    bd.innerHTML = md(text);
    // RF-S01 (F3.2): where a long code block was left out of the chat, a button asks Co-Dev to make
    // the change in the editor (edit_lines/edit) instead
    const code = te("codeInEditor");
    if (text.includes(code)) {
      bd.innerHTML = bd.innerHTML.split(esc(code)).join(`<span class="cd-code-ed">${esc(code)}</span>`);
      bd.querySelectorAll<HTMLElement>(".cd-code-ed").forEach((span) => {
        const b = document.createElement("button");
        b.className = "mini cd-apply";
        b.textContent = ts("applyCode");
        b.disabled = !codevAsk.available();
        b.onclick = () => { b.disabled = true; void codevAsk.ask({ intent: "chat", text: ts("applyAsk"), context: [], send: true }); };
        span.after(b);
      });
    }
    scrollMsgs();
  },
  liveError(ref: CardRef, aborted: boolean, code: string | undefined, msg: string) {
    asCard(ref).bd.innerHTML =
      bridge.run().stop || aborted
        ? tv("interrupted")
        : code === "not_granted"
          ? tc("notGranted")
          : code === "rate_limited"
            ? tc("rateLimited")
            : providerErrorHtml(msg, bridge.monolith.activeProvider);
    scrollMsgs();
  },
  refreshCtx: ctxPill,

  /* agente v2 (ADR-0003, F4) */
  agentReasoning(ref: CardRef, text: string) {
    const c = asCard(ref);
    let box = c.el.querySelector(".agent-reason") as HTMLElement | null;
    if (!box) {
      box = document.createElement("details");
      box.className = "agent-reason";
      box.innerHTML = `<summary>${tc("reasoning")}</summary><div class="ar-b"></div>`;
      c.bd.before(box);
    }
    (box.querySelector(".ar-b") as HTMLElement).innerHTML = md(text);
  },
  agentNote(ref: CardRef, key: string, text: string) {
    const c = asCard(ref);
    let notes = c.el.querySelector(".agent-notes") as HTMLElement | null;
    if (!notes) {
      notes = document.createElement("div");
      notes.className = "agent-notes";
      c.el.querySelector(".bub")!.appendChild(notes);
    }
    let n = notes.querySelector(`[data-k="${CSS.escape(key)}"]`) as HTMLElement | null;
    if (!n) {
      n = document.createElement("div");
      n.dataset.k = key;
      notes.appendChild(n);
    }
    n.textContent = text;
    scrollMsgs();
  },
  agentQuestion(ref: CardRef, q: AgentQuestion, onAnswer?: (said: AnsweredQuestion[]) => void) {
    // RF-G06: the agent stopped to ask — a box of its own, with each option as an answer in one click
    const c = asCard(ref);
    let box = c.el.querySelector(".agent-question") as HTMLElement | null;
    if (!box) {
      box = document.createElement("div");
      box.className = "agent-question";
      c.el.querySelector(".bub")!.appendChild(box);
    }
    box.className = "agent-question";
    const questions = questionsOf(q);
    const choices = questions.some((x) => x.options.length || x.custom);
    const card = { title: tc("questionTitle"), questions, skippable: false, hint: tc(choices ? "questionHintOptions" : "questionHint") };
    fillQuestionCard(box, card, tc, async (a) => {
      if (a) onAnswer?.(answerPairs(questions, a));
      if (a) void codevAsk.ask({ intent: "chat", text: answerText(questions, a), context: [], send: true });
      return null;
    }, !codevAsk.available());
    scrollMsgs();
  },
  agentTodos(ref: CardRef, todos: Array<{ content: string; status: string }>) {
    const c = asCard(ref);
    let box = c.el.querySelector(".agent-todos") as HTMLElement | null;
    if (!box) {
      box = document.createElement("div");
      box.className = "agent-todos";
      c.tools.before(box);
    }
    const done = todos.filter((t) => t.status === "completed").length;
    box.innerHTML =
      `<div class="at-h">${tv("todos")} · ${done}/${todos.length}</div>` +
      todos
        .map((t) => {
          const mark = t.status === "completed" ? "☑" : t.status === "in_progress" ? "◐" : "☐";
          return `<div class="at-i ${esc(t.status)}"><span class="at-m">${mark}</span>${esc(t.content)}</div>`;
        })
        .join("");
    scrollMsgs();
  },
  /* the turn's report (HARNESS-07): built from the events, collapsed under the reply */
  agentReport(ref: CardRef, title: string, markdown: string) {
    const c = asCard(ref);
    const d = document.createElement("details");
    d.className = "agent-report";
    const sum = document.createElement("summary");
    const b = document.createElement("span");
    b.textContent = tv("turnReport");
    sum.appendChild(b);
    const t = document.createElement("span");
    t.className = "ar-t";
    t.textContent = " · " + title; // text, never HTML
    sum.appendChild(t);
    d.appendChild(sum);
    const body = document.createElement("div");
    body.innerHTML = md(markdown);
    d.appendChild(body);
    c.el.querySelector(".bub")!.appendChild(d);
    scrollMsgs();
  },
  /* `/backlog` and `/project`: the proposal and what the human can do with it, under the reply */
  backlogProposal(ref: CardRef, proposal: BacklogProposal) {
    const c = asCard(ref);
    const box = document.createElement("div");
    box.innerHTML = proposalHtml(proposal);
    const card = box.firstElementChild!;
    /* the same proposal again (the model called the tool twice for the same file): one card, the latest — two cards
       made the person create the Project twice (2026-12-22) */
    const key = proposal.kind + ":" + proposal.hash;
    const same = [...c.el.querySelectorAll<HTMLElement>(".bl-card[data-proposal]")].find((x) => x.dataset.proposal === key);
    if (same) same.replaceWith(card);
    else c.el.querySelector(".bub")!.appendChild(card);
    scrollMsgs();
  },
  agentPlan(ref: ToolRef, markdown: string) {
    const box = document.createElement("div");
    box.className = "agent-plan";
    box.innerHTML = md(markdown || "(plano vazio)");
    el(ref).appendChild(box);
    scrollMsgs();
  },
  toolDiffLink(ref: ToolRef, onDiff: () => void) {
    const b = document.createElement("button");
    b.className = "lnk";
    b.textContent = tv("viewDiff");
    b.onclick = onDiff;
    el(ref).querySelector(".tr")!.appendChild(b);
  },
  toolProgress(ref: ToolRef, text: string, done: boolean) {
    const t = el(ref);
    let p = t.querySelector<HTMLElement>(":scope > .tprog");
    if (!p) {
      p = document.createElement("span");
      p.className = "why tprog";
      t.appendChild(p);
    }
    p.classList.toggle("done", done);
    // text, never HTML: the tool line carries what the model wrote
    p.textContent = (done ? "" : "⟳ ") + text;
    scrollMsgs();
  },
  toolReason(ref: ToolRef, reason: string, dangerous: boolean) {
    const t = el(ref);
    const w = document.createElement("span");
    w.className = "why" + (dangerous ? " care" : "");
    w.textContent = reason;
    t.appendChild(w);
  },
  toolAsk(ref: ToolRef, ask: { title: string; body: string; code: boolean; careful?: string }) {
    const t = el(ref);
    t.classList.add("asking");
    const head = document.createElement("div");
    head.className = "ask-h";
    const title = document.createElement("span");
    title.className = "ask-t";
    title.textContent = ask.title;
    head.appendChild(title);
    if (ask.careful) {
      const care = document.createElement("span");
      care.className = "ask-care";
      care.textContent = ask.careful;
      head.appendChild(care);
    }
    t.appendChild(head);
    if (ask.body) {
      const body = document.createElement("pre");
      body.className = "ask-b" + (ask.code ? " code" : "");
      body.tabIndex = 0; // um comando comprido percorre-se com o teclado
      body.textContent = ask.body;
      t.appendChild(body);
    }
    scrollMsgs();
  },
  /* live hunks (RF-CODEV-STREAM): the review bar of a call; per-hunk choices live in the editor */
  stopReview(ref: CardRef, info: { checkpoint: number; files: string[] }, on: { keep(): void; discard(): void }) {
    const c = asCard(ref);
    const bar = document.createElement("div");
    bar.className = "gate stop-review";
    const lead = document.createElement("div");
    lead.className = "sr-lead";
    lead.textContent = ts("stopReviewLead", { n: info.files.length, files: info.files.slice(0, 6).join(", ") + (info.files.length > 6 ? ` … (+${info.files.length - 6})` : "") });
    bar.appendChild(lead);
    const btn = (label: string, pri: boolean, run: () => void) => {
      const x = document.createElement("button");
      x.className = "gb" + (pri ? " pri" : "");
      x.textContent = label; // text, never HTML
      x.onclick = run;
      bar.appendChild(x);
    };
    btn(ts("stopKeep"), true, () => on.keep());
    btn(ts("stopDiscard", { id: info.checkpoint }), false, () => on.discard());
    c.bd.after(bar);
    scrollMsgs();
    return {
      settle(label: string) {
        const done = document.createElement("span");
        done.className = "gdone";
        done.textContent = label;
        bar.replaceChildren(done);
      },
    };
  },
  /* phase 3: what the turn changed, under its reply */
  turnDiff(ref: CardRef, info: TurnDiffInfo, open: () => void, steps: DebugStep[] = []) {
    const c = asCard(ref);
    const sum = summarizeTurn(info);
    const line = document.createElement("div");
    line.className = "td-sum";
    const n = document.createElement("span");
    n.className = "td-n";
    n.textContent = sum.files === 1 ? tdf("fileChanged") : tdf("filesChanged", { n: sum.files });
    const add = document.createElement("span");
    add.className = "td-add";
    add.textContent = `+${sum.added}`;
    const del = document.createElement("span");
    del.className = "td-del";
    del.textContent = `−${sum.removed}`;
    const b = document.createElement("button");
    b.className = "lnk td-open";
    b.textContent = tdf("openDiff");
    b.onclick = open;
    line.append(n, " ", add, " ", del, " · ");
    if (steps.length) {
      const d = document.createElement("span");
      d.className = "td-dbg-n";
      d.textContent = steps.length === 1 ? tdf("debugStep") : tdf("debugSteps", { n: steps.length });
      line.append(d, " · ");
    }
    line.append(b);
    // at the end of the card, after its tools (A6.5: after the text it was out of sight in a long turn)
    c.el.querySelector(".bub")!.appendChild(line);
    scrollMsgs();
  },
  hunkWriting(ref: CardRef, info: { path: string; start: number; end: number; place: PlanPlace; lines?: LinesCheck }, open: () => void) {
    const c = asCard(ref);
    const line = document.createElement("div");
    line.className = "cd-writing";
    line.append(ts("writing") + " ");
    const a = document.createElement("a");
    a.className = "cd-writing-path";
    a.textContent = info.path; // text, never HTML
    a.title = ts("openAt", { path: info.path, line: info.start });
    a.onclick = (ev) => { ev.preventDefault(); open(); };
    line.appendChild(a);
    line.append(" " + (info.end > info.start ? ts("lineRange", { range: rangeLabel(info.start, info.end) }) : ts("lineOne", { n: info.start })));
    const p = info.place;
    if (p.kind !== "none") {
      const tag = document.createElement("span");
      tag.className = "tag cd-plan" + (p.kind === "in-order" ? "" : " warn");
      tag.textContent = p.kind === "in-order" ? ts("planStep", { step: p.step }) : p.kind === "ahead" ? ts("aheadOfPlan", { step: p.step, pending: p.pending.join(", ") }) : ts("outsidePlan");
      line.append(" ", tag);
    }
    // RF-G08: outside the lines the plan gave for this file (a warning)
    if (info.lines?.kind === "out") {
      const tag = document.createElement("span");
      tag.className = "tag cd-plan cd-lines warn";
      tag.textContent = ts("outsideLines", { planned: plannedLabel(info.lines.planned) });
      line.append(" ", tag);
    }
    (c.tools ?? c.bd).appendChild(line);
    scrollMsgs();
  },
  hunkReview(ref: ToolRef, info: { path: string; count: number; reason: string; outside?: { n: number; planned: string }; violations?: string[]; where?: string }, on: { acceptAll(): void; rejectAll(): void; open(): void; override?(): void }) {
    const t = el(ref);
    const bar = document.createElement("div");
    bar.className = "gate hk-gate";
    const lead = document.createElement("span");
    lead.className = "hk-lead";
    const n = document.createElement("span");
    n.textContent = tc("editorChanges", { n: info.count });
    lead.appendChild(n);
    // Multi Co-Dev (fase 3): a sessão trabalha numa worktree — os blocos são do ramo dela, não do editor
    if (info.where) {
      const w = document.createElement("span");
      w.className = "tag hk-where notr";
      w.textContent = info.where; // text, never HTML
      lead.append(" ", w);
    }
    if (info.outside?.n) {
      const w = document.createElement("span");
      w.className = "tag warn hk-plan";
      w.textContent = ts("blocksOutside", { n: info.outside.n, planned: info.outside.planned });
      lead.append(" ", w);
    }
    bar.appendChild(lead);
    const btn = (label: string, pri: boolean, run: () => void) => {
      const x = document.createElement("button");
      x.className = "gb" + (pri ? " pri" : "");
      x.textContent = label; // text, never HTML
      x.onclick = run;
      bar.appendChild(x);
    };
    // RF-A03/A04: breaks the architect's rules — red, «accept» off until the architect's override
    if (info.violations?.length) {
      bar.classList.add("hk-violation");
      const w = document.createElement("div");
      w.className = "hk-rules";
      w.textContent = ts("violatesRules") + ": " + info.violations.join("; ");
      bar.appendChild(w);
    }
    btn(tv("acceptAll"), true, () => on.acceptAll());
    const acceptAll = bar.querySelector<HTMLButtonElement>("button.gb.pri");
    if (info.violations?.length && acceptAll) {
      acceptAll.disabled = true;
      acceptAll.title = ts("acceptNeedsOverride");
    }
    btn(tv("rejectAll"), false, () => on.rejectAll());
    btn(tv("showInEditor"), false, () => on.open());
    const ov = on.override;
    if (info.violations?.length && ov) btn(ts("overrideAdr"), false, () => ov());
    t.appendChild(bar);
    scrollMsgs();
    waiting();
    return {
      unblock(adr: string) {
        bar.classList.remove("hk-violation");
        if (acceptAll) { acceptAll.disabled = false; acceptAll.title = ""; }
        const w = bar.querySelector(".hk-rules");
        if (w) w.textContent = `${w.textContent} — override: ${adr}`;
      },
      settle(label: string) {
        const done = document.createElement("span");
        done.className = "gdone";
        done.textContent = label;
        bar.replaceChildren(done);
        decided();
      },
    };
  },
};
