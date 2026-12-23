/* ═══════════ feature `debug` — ui: o «Debug assistant» do painel inferior (#pc-dbg) ═══════════
   A disposição do protótipo (2026-12-22, pedido do dono: «o estilo do modo debug não está igual ao protótipo»):
   à esquerda o diário da sessão (`.dbg-feed`, com a faixa «Agora» por cima e uma entrada por acontecimento, a
   etiqueta colorida pelo tipo), à direita a sessão, as variáveis do ponto onde parou e os próximos passos
   (`.dbg-side`, `.dbg-p`). Sem sessão, o cartão `.dbg-empty` com o botão de começar. O diário vem da sessão real
   (`domain/feed.ts`): nada inventado. Markup só: sem DOM, sem `window`, textos por chave, nenhum `style=`. */

import { esc } from "../../../core";
import type { BuildError } from "../domain/build-errors";
import type { FeedEntry, FeedKind } from "../domain/feed";
import type { Session } from "../domain/session";
import { TOOL_KEYS } from "../domain/caps";
import type { T } from "./dap-view";
import { icon, type TX } from "./dbgx-view";
import { findingCard, legLine } from "./usage-view";
import type { TU } from "./usage-text";

/** A etiqueta de cada tipo de entrada (a cor vem da classe `.df.<tipo>`). */
const KIND_KEY: Record<FeedKind, Parameters<T>[0]> = {
  look: "kLook", stop: "kStop", run: "kRun", evidence: "kEvidence", ok: "kOk", root: "kRoot", tip: "kEvidence",
};

const hhmm = (ms: number, now: number, wall: number): string => {
  const d = new Date(wall - (now - ms));
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
};

/** O relógio das horas, e (com medições) os textos delas e o Co-Dev. */
interface Clock { now: number; wall: number; tu?: TU; codev?: boolean }

/** Uma entrada do diário: a etiqueta, a hora e o texto (os valores do programa em `<code>`). */
function entry(t: T, e: FeedEntry, clock: Clock): string {
  const when = `<i class="notr">${hhmm(e.at, clock.now, clock.wall)}</i>`;
  if (e.finding && clock.tu) return `<div class="df tip"><span class="dk">${esc(clock.tu("kTip"))}${when}</span>${findingCard(clock.tu, e.finding.f, e.finding.i, !!clock.codev)}</div>`;
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(e.params)) p[k] = `<code class="notr">${esc(String(v))}</code>`;
  for (const k of ["vars", "msg", "reason"]) if (k in e.params) p[k] = `<span class="notr">${esc(String(e.params[k]))}</span>`;
  return `<div class="df ${e.kind}"><span class="dk">${esc(t(KIND_KEY[e.kind]))}${when}</span>`
    + `<div>${t(e.key as Parameters<T>[0], p)}${e.leg && clock.tu ? legLine(clock.tu, e.leg) : ""}</div></div>`;
}

/** Sem sessão: o que o assistente faz e o botão de começar (F5). */
export function assistEmpty(t: T, bug: string): string {
  return `<div class="dbg-empty">${bug}<div><b>${esc(t("assistTitle"))}</b><p>${esc(t("assistIdle"))}</p>`
    + `<button class="mini pri" data-action="start">${icon("cont", 12)} ${esc(t("startDebug"))}</button></div></div>`;
}

/** Com sessão: o diário e a coluna da sessão. */
export function assistSession(t: T, tx: TX, s: Session, feed: FeedEntry[], o: { codev: boolean; investigate?: boolean; now: number; wall: number; tu?: TU; usage?: string }): string {
  const st = s.stop, stopped = s.status === "stopped" && !!st && !st.exited;
  const focus = stopped
    ? `<div class="dbg-focus">${esc(t("nowAt"))} <b class="notr">${esc(st!.func || "?")}</b> <span class="notr">${esc((st!.file || "").split("/").pop() || "")}:${st!.line}</span></div>`
    : `<div class="dbg-focus">${esc(t("nowRunning"))} <b class="notr">${esc(s.program.split("/").pop() || s.program)}</b></div>`;
  const clock: Clock = o;
  const list = feed.length ? feed.map((e) => entry(t, e, clock)).join("") : `<div class="dbg-note">${esc(t(s.status === "starting" ? "startingGdb" : "runningWait"))}</div>`;
  /* a coluna: o estado, as variáveis do ponto (as primeiras 10), e os próximos passos */
  const state = t(s.status === "stopped" ? "stateStopped" : s.status === "running" ? "stateRunning" : "stateStarting");
  const vars = s.locals.length ? s.locals.slice(0, 10) : (s.scopes ?? []).slice(0, 10).map((v) => ({ name: v.name, value: v.value }));
  const kv = vars.length
    ? `<div class="dbg-kv">${vars.map((v) => `<span class="k notr">${esc(v.name)}</span><span class="v notr" title="${esc(v.value)}">${esc(v.value)}</span>`).join("")}</div>`
    : `<div class="dbg-note">${esc(t(stopped ? "noLocals" : "notStopped"))}</div>`;
  const next = (action: string, k: "cont" | "over" | "into" | "stop", label: string, on = true): string =>
    `<button class="dbg-p${k === "stop" ? " red" : ""}" data-action="${action}"${on ? "" : " disabled"}>${icon(k, 13)}<span>${esc(label)}</span><kbd>${esc(TOOL_KEYS[k])}</kbd></button>`;
  const steps = next("continue", "cont", tx("tb-cont"), stopped) + next("step", "over", tx("tb-over"), stopped) + next("step-into", "into", tx("tb-into"), stopped)
    + (stopped && o.investigate ? `<button class="dbg-p ai" data-action="dbg-investigate" title="${esc(t("investigateTitle"))}">${icon("spark", 13)}<span>${esc(t("investigate").replace(/^✦\s*/, ""))}</span></button>` : "")
    + (stopped && o.codev ? `<button class="dbg-p ai" data-action="ask-explain">${icon("spark", 13)}<span>${esc(t("askExplain").replace(/^✦\s*/, ""))}</span></button>` : "")
    + next("stop", "stop", tx("tb-stop"));
  return `<div class="dbg dbg-live"><div class="dbg-feed" id="dbg-feed">${focus}${list}</div>`
    + `<div class="dbg-side"><div class="dbg-t">${esc(t("session"))}</div>`
    + `<div class="dbg-sum"><span class="pdot st-${s.status}"></span><b class="notr">${esc(s.program.split("/").pop() || s.program)}</b><span class="dbg-state">${esc(state)}</span></div>`
    + `<div class="dbg-sum2"><span>${esc(s.stops === 1 ? t("stops1") : t("stopsN", { n: s.stops ?? 0 }))}</span><span class="notr">${esc(s.engine === "dap" ? s.adapter || "lldb-dap" : "gdb")}</span></div>`
    + (o.usage && o.tu ? `<div class="dbg-t">${esc(o.tu("resources"))}</div>${o.usage}` : "")
    + `<div class="dbg-t">${esc(t("variables"))}</div>${kv}`
    + `<div class="dbg-t">${esc(t("next"))}</div>${steps}</div></div>`;
}

/** A sessão acabou: o diário fica à vista (o fim é a última entrada) e o passo seguinte é começar outra — ou limpá-lo,
 *  e o painel volta a mostrar os comandos falhados e os erros do workspace (features/panel). */
export function assistEnded(t: T, feed: FeedEntry[], o: Clock & { usage?: string; total?: string }): string {
  const clock: Clock = o;
  return `<div class="dbg dbg-live"><div class="dbg-feed" id="dbg-feed"><div class="dbg-focus">${esc(t("sessionEnded"))}</div>${feed.map((e) => entry(t, e, clock)).join("")}${o.total ?? ""}</div>`
    + `<div class="dbg-side">${o.usage && o.tu ? `<div class="dbg-t">${esc(o.tu("resources"))}</div>${o.usage}` : ""}<div class="dbg-t">${esc(t("next"))}</div>`
    + `<button class="dbg-p" data-action="start">${icon("cont", 13)}<span>${esc(t("startDebug"))}</span></button>`
    + `<button class="dbg-p" data-action="dbg-feed-clear">${icon("stop", 13)}<span>${esc(t("feedClear"))}</span></button></div></div>`;
}

/** A compilação do F5 falhou: os erros (cada um abre o sítio no editor), a saída do compilador e o que fazer a
 *  seguir. Sem isto o assistente ficava igual e o F5 parecia não fazer nada (2026-12-22). */
export function assistBuildFailed(t: T, head: string, out: string, errs: BuildError[], codev: boolean): string {
  const list = errs.map((e) => `<button class="df root dbg-err" data-action="open-frame" data-on="${esc(`${e.file}:${e.line}`)}">`
    + `<span class="dk">${esc(t("kError"))}<i class="notr">${esc(`${e.file.split("/").pop()}:${e.line}`)}</i></span>`
    + `<div class="notr">${esc(e.msg)}</div></button>`).join("");
  const n = errs.length;
  return `<div class="dbg dbg-live"><div class="dbg-feed" id="dbg-feed">`
    + `<div class="dbg-focus red">${esc(t("buildFailedTitle"))} <span class="notr">${esc(head)}</span></div>`
    + (n ? `<div class="dbg-note">${esc(t(n === 1 ? "buildErrors1" : "buildErrorsN", { n }))}</div>${list}` : "")
    + `<pre class="dbg-out notr">${esc(out.trim())}</pre></div>`
    + `<div class="dbg-side"><div class="dbg-t">${esc(t("next"))}</div>`
    + (codev ? `<button class="dbg-p ai" data-action="dbg-build-fix">${icon("spark", 13)}<span>${esc(t("buildAskFix"))}</span></button>` : "")
    + `<button class="dbg-p" data-action="start">${icon("restart", 13)}<span>${esc(t("buildRetry"))}</span><kbd>F5</kbd></button>`
    + `<button class="dbg-p" data-action="dbg-feed-clear">${icon("stop", 13)}<span>${esc(t("feedClear"))}</span></button></div></div>`;
}
