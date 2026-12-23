/* ═════════ feature `runner` — a vista do separador «Run log» (R3) ═════════
   Cabeçalho (estado, níveis com contagens, serviços, filtro de texto, modo debug, terminal, limpar, parar/correr) e
   o corpo com as linhas, coloridas pelo nível, com o serviço e os `ficheiro:linha` clicáveis. O corpo é INCREMENTAL:
   uma linha nova acrescenta um nó; só redesenha tudo quando a corrida ou os filtros mudam (um servidor manda
   milhares de linhas — redesenhar o painel inteiro a cada uma era o que tornava a UI lenta). O campo do filtro
   nasce uma vez e nunca é redesenhado (não perde o foco). Acções `runlog:*` no despachante partilhado. */

import { esc } from "../../../core";
import { detectLinks } from "../../panel/domain/links";
import { filterKey, LEVELS, passes, type Level, type LogLine } from "../domain/log";
import type { RunLogState } from "../application/run-log";
import type { RunKey } from "./messages";
import { applyDrawnStyles } from "../../../app/drawn-styles";

export type RT = (k: RunKey, p?: Record<string, string | number>) => string;
/** No máximo, as linhas no documento (as do registo são mais; o filtro escolhe de entre todas). */
export const MAX_DOM_LINES = 2000;

const LV_KEY: Record<Level, RunKey> = { error: "lvError", warn: "lvWarn", info: "lvInfo", debug: "lvDebug" };

/** Uma cor estável por serviço (o mesmo serviço, a mesma cor, em todas as corridas). */
export function hueOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

/** O texto de uma linha, com os `ficheiro:linha` como acções. */
export function linkify(text: string, t: RT): string {
  let out = "", at = 0;
  for (const l of detectLinks(text)) {
    out += esc(text.slice(at, l.start));
    const seg = esc(text.slice(l.start, l.end));
    out += l.kind === "file" && l.path
      ? `<span class="rl-a" data-action="runlog:open" data-on="${esc(`${l.path}|${l.line ?? ""}|${l.col ?? ""}`)}" title="${esc(t("openHint", { file: l.path }))}">${seg}</span>`
      : `<span class="rl-u">${seg}</span>`;
    at = l.end;
  }
  return out + esc(text.slice(at));
}

export function lineHtml(l: LogLine, t: RT): string {
  const svc = l.service ? `<span class="rl-svc notr" data-sty-h="${hueOf(l.service)}">${esc(l.service)}</span>` : "";
  return `<div class="rl-l lv-${l.level ?? "none"}${l.err ? " err" : ""}">${svc}<span class="rl-t notr">${linkify(l.text, t)}</span></div>`;
}

export function statusHtml(s: RunLogState, t: RT): string {
  if (!s.label) return "";
  const text = s.status === "starting" ? t("stStarting") : s.status === "running" ? t("stRunning") : s.status === "up" ? t("stUp")
    : s.status === "exited" ? t("stExited", { code: s.code ?? "?" }) : s.status === "stopped" ? t("stStopped") : "";
  const cls = s.status === "exited" && s.code !== 0 && s.code !== 130 ? "bad" : s.status === "running" || s.status === "up" || s.status === "starting" ? "live" : "";
  return `<span class="rl-dot ${cls}"></span><b class="notr">${esc(s.label)}</b><span class="rl-st ${cls}">${esc(text)}</span>`;
}

export function levelsHtml(s: RunLogState, t: RT): string {
  const f = s.filter.levels, c = s.buffer.counts;
  return `<button class="rl-chip${f.length ? "" : " on"}" data-action="runlog:levels-all">${esc(t("all"))}</button>` + LEVELS.map((l) =>
    `<button class="rl-chip lv-${l}${f.includes(l) ? " on" : ""}" data-action="runlog:level" data-on="${l}">${esc(t(LV_KEY[l]))}${c[l] ? ` <span class="n notr">${c[l]}</span>` : ""}</button>`).join("");
}

export function servicesHtml(s: RunLogState): string {
  const f = s.filter.services;
  return s.buffer.services.map((x) =>
    `<button class="rl-chip svc${f.includes(x) ? " on" : ""}" data-sty-h="${hueOf(x)}" data-action="runlog:service" data-on="${esc(x)}"><span class="notr">${esc(x)}</span></button>`).join("");
}

export function toolsHtml(s: RunLogState, t: RT): string {
  const live = s.status === "starting" || s.status === "running" || s.status === "up";
  return `<button class="rl-btn${s.dev ? " on" : ""}" data-action="runlog:dev" title="${esc(t("devHint"))}">🐞 ${esc(t("dev"))}</button>`
    + `<button class="rl-btn" data-action="runlog:terminal" title="${esc(t("terminalHint"))}"${s.label ? "" : " disabled"}>⌨ ${esc(t("terminal"))}</button>`
    + `<button class="rl-btn" data-action="runlog:clear">${esc(t("clear"))}</button>`
    + (live ? `<button class="rl-btn stop" data-action="runlog:stop">■ ${esc(t("stop"))}</button>` : `<button class="rl-btn pri" data-action="runlog:rerun">↻ ${esc(t("rerun"))}</button>`);
}

/** Monta o separador num `.pcontent` e devolve quem o desenha (chamado por `requestAnimationFrame`). */
export function mountRunLog(pc: HTMLElement, t: RT): { draw(s: RunLogState): void } {
  pc.innerHTML = `<div class="rl"><div class="rl-hd"><span class="rl-status" data-rl-status></span><span class="rl-levels" data-rl-levels></span><span class="rl-svcs" data-rl-svcs></span><span class="sp"></span><input class="inp rl-q" type="search" data-action="runlog:query" placeholder="${esc(t("search"))}" spellcheck="false"><span class="rl-tools" data-rl-tools></span></div><div class="rl-body" data-rl-body></div><div class="rl-ft" data-rl-foot></div></div>`;
  const q = <T extends HTMLElement>(sel: string): T => pc.querySelector(sel) as T;
  const status = q("[data-rl-status]"), levels = q("[data-rl-levels]"), svcs = q("[data-rl-svcs]"), tools = q("[data-rl-tools]"), body = q("[data-rl-body]"), foot = q("[data-rl-foot]");
  let drawnRun = -1, drawnKey = "", lastSeq = 0, shown = 0;
  const set = (el: HTMLElement, html: string): void => { if (el.dataset.html !== html) { el.innerHTML = html; applyDrawnStyles(el); el.dataset.html = html; } };

  return {
    draw(s) {
      set(status, statusHtml(s, t));
      set(levels, levelsHtml(s, t));
      set(svcs, servicesHtml(s));
      set(tools, toolsHtml(s, t));
      const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 40;
      const key = filterKey(s.filter);
      const lines = s.buffer.lines;
      if (s.run !== drawnRun || key !== drawnKey) {
        const pick: LogLine[] = [];
        for (let i = lines.length - 1; i >= 0 && pick.length < MAX_DOM_LINES; i--) if (passes(lines[i], s.filter)) pick.push(lines[i]);
        pick.reverse();
        body.innerHTML = pick.map((l) => lineHtml(l, t)).join("");
        applyDrawnStyles(body);
        shown = pick.length;
        drawnRun = s.run;
        drawnKey = key;
      } else {
        let html = "";
        for (let i = lines.length - 1; i >= 0 && lines[i].seq > lastSeq; i--) if (passes(lines[i], s.filter)) html = lineHtml(lines[i], t) + html;
        if (html) {
          // só as linhas novas: as que já lá estão têm a sua cor
          const before = body.lastElementChild;
          body.insertAdjacentHTML("beforeend", html);
          for (let el = before ? before.nextElementSibling : body.firstElementChild; el; el = el.nextElementSibling) applyDrawnStyles(el);
          while (body.childElementCount > MAX_DOM_LINES) body.firstElementChild!.remove();
          shown = body.childElementCount;
        }
      }
      lastSeq = lines.length ? lines[lines.length - 1].seq : 0;
      if (atEnd) body.scrollTop = body.scrollHeight;
      const notes: string[] = [];
      if (!s.label && !lines.length) notes.push(t("empty"));
      else if (lines.length && !shown) notes.push(t("noMatch"));
      if (s.buffer.dropped) notes.push(t("dropped", { n: s.buffer.dropped }));
      set(foot, notes.map((n) => `<span>${esc(n)}</span>`).join(" · "));
    },
  };
}
