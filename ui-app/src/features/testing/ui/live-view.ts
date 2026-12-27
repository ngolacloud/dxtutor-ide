/* ═════════ feature `testing` — a vista do separador «Tests» do painel ═════════
   Markup puro a partir do estado da corrida (`domain/live.ts`). De cima para baixo (redesenho de 2026-12-22):
   o cabeçalho (o selo do estado — a rodar, passou, falhou, parado —, o título, o comando, quem pediu, o tempo
   e as acções), o resumo (pastilhas passou/falhou/ignorado/feitos e a taxa) com a barra de progresso
   segmentada (animada enquanto corre; indeterminada quando a ferramenta não diz quantos testes há), a faixa
   «a correr agora» com o teste em curso, os filtros (todos/falharam/passaram/ignorados, com as contagens) e a
   lista por suite — cada suite com a sua mini-barra, cada teste com o estado e a duração, e cada falha com o
   sítio clicável e o detalhe (o esperado/obtido realçado), que abre e fecha. Acções `live:*` (despachante da
   feature, `ui/actions.ts`). Sem `window`. */

import { esc, svg } from "../../../core";
import { liveCounts, progress, type LiveRun } from "../domain/live";
import { liveGroups, matchesFilter, passRate, shortName, type ResultFilter } from "../domain/detail";
import { chip, detailLines, segBar, statusIcon, type Tone } from "./bits";
import type { LiveMsgKey } from "./live-messages";

export type LT = (k: LiveMsgKey, p?: Record<string, string | number>) => string;

export interface LiveUi {
  filter: ResultFilter;
  log: boolean;
  /** as falhas fechadas pela pessoa (índices na corrida); as outras vêm abertas */
  closed: Set<number>;
}

export const fmtElapsed = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const fmtMs = (ms: number | null): string => (ms === null ? "" : ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`);

function title(r: LiveRun, t: LT): string {
  switch (r.phase) {
    case "starting": return t("starting");
    case "building": return t("building");
    case "running": return t("running");
    case "passed": return t("passed");
    case "failed": return t("failed");
    case "stopped": return t("stopped");
    default: return t("error");
  }
}

const TONE: Record<string, Tone> = { pass: "pass", fail: "fail", skip: "skip" };

function badge(r: LiveRun, busy: boolean): string {
  const inner = busy ? `<span class="tl-spin"></span>` : r.phase === "passed" ? svg("check") : r.phase === "stopped" ? `<i class="tl-sq"></i>` : svg("close");
  return `<span class="tl-st st-${r.phase}" aria-hidden="true">${inner}</span>`;
}

export function renderLive(r: LiveRun | null, ui: LiveUi, t: LT, elapsed: number): string {
  if (!r) return `<div class="tl"><div class="tl-empty"><span class="tl-empty-ic" aria-hidden="true">${svg("test")}</span><p>${esc(t("empty"))}</p></div></div>`;
  const busy = r.phase === "starting" || r.phase === "building" || r.phase === "running";
  const c = liveCounts(r);
  const p = progress(r);
  const rate = passRate(c.pass, c.fail);

  const actions = `<button class="tl-btn${ui.log ? " on" : ""}" data-action="live:log" aria-pressed="${ui.log}">${esc(t(ui.log ? "list" : "log"))}</button>${busy
    ? `<button class="tl-btn stop" data-action="live:stop"><i class="tl-sq" aria-hidden="true"></i>${esc(t("stop"))}</button>`
    : `<button class="tl-btn pri" data-action="live:rerun">${svg("refresh")}${esc(t("rerun"))}</button>`}`;
  const head = `<div class="tl-hd">${badge(r, busy)}<div class="tl-ttl"><b>${esc(title(r, t))}</b><span class="tl-sub">${r.command ? `<code class="notr">${esc(r.command)}</code>` : ""}${r.source ? `<small>${esc(t("from", { s: r.source }))}</small>` : ""}</span></div><span class="sp"></span><span class="tl-clock" title="${esc(t("elapsed"))}">${svg("history")}<span class="tl-time notr" data-live-time>${fmtElapsed(elapsed)}</span></span>${actions}</div>`;

  const pct = p === null ? "" : `${Math.round(p * 100)}%`;
  const stats = `<div class="tl-stats tl-counts notr">${chip("pass", c.pass, t("cPassed"))}${chip("fail", c.fail, t("cFailed"))}${chip("skip", c.skip, t("cSkipped"))}${r.total ? chip("tot", `${c.done}/${r.total}`, t("cDone")) : chip("tot", c.done, t("cDone"))}${rate !== null ? chip("rate", `${rate}%`, t("cRate")) : ""}<span class="sp"></span>${pct ? `<span class="tl-pct">${pct}</span>` : ""}</div>`;
  const bar = segBar({ pass: c.pass, fail: c.fail, skip: c.skip, total: busy ? r.total ?? (p !== null && p > 0 ? Math.round(c.done / p) : null) : null, running: busy, indeterminate: busy && p === null, size: "lg", label: t("progress") });
  const prog = `<div class="tl-prog tl-ph-${r.phase}">${stats}${bar}</div>`;
  const nowLine = busy ? `<div class="tl-now notr"><span class="tl-spin sm" aria-hidden="true"></span><span class="tl-now-lbl">${esc(t("nowRunning"))}</span><span class="tl-now-name">${esc(r.now || t("waiting"))}</span></div>` : "";

  if (r.phase === "error") {
    const msg = r.error === "no-folder" ? t("noFolder") : r.error === "no-command" ? t("noCommand") : r.error ?? "";
    return `<div class="tl">${head}<div class="tl-msg bad">${statusIcon("fail")}<span>${esc(msg)}</span></div></div>`;
  }
  if (ui.log) return `<div class="tl">${head}${prog}${nowLine}<pre class="tl-log notr" data-live-log>${esc(r.log.slice(-1500).join("\n"))}</pre></div>`;

  const n: Record<ResultFilter, number> = { all: c.done, failed: c.fail, passed: c.pass, skipped: c.skip };
  const fbtn = (f: ResultFilter, k: LiveMsgKey) => `<button class="tl-f f-${f}${ui.filter === f ? " on" : ""}" data-action="live:filter" data-on="${f}" aria-pressed="${ui.filter === f}"${f !== "all" && !n[f] ? " disabled" : ""}>${esc(t(k))}<span class="tl-fn">${n[f]}</span></button>`;
  const filters = r.cases.length ? `<div class="tl-filters" role="group" aria-label="${esc(t("filter"))}">${fbtn("all", "all")}${fbtn("failed", "onlyFailed")}${fbtn("passed", "onlyPassed")}${fbtn("skipped", "onlySkipped")}</div>` : "";

  const groups = liveGroups(r.cases), named = groups.length > 1 && groups.some((g) => g.group); // um só grupo: sem cabeçalho e com o nome inteiro
  const list = groups.map((g) => {
    const idx = g.idx.filter((i) => matchesFilter(ui.filter, r.cases[i].status));
    if (!idx.length) return "";
    const hd = named
      ? `<div class="tl-grp${g.fail ? " has-fail" : ""}">${statusIcon(g.fail ? "fail" : g.pass ? "pass" : "skip")}<span class="tl-gname notr">${esc(g.group || t("other"))}</span>${segBar({ pass: g.pass, fail: g.fail, skip: g.skip, size: "sm", label: g.group || t("other") })}<span class="tl-gcnt notr">${g.pass}/${g.idx.length}</span></div>`
      : "";
    const rows = idx.map((i) => {
      const x = r.cases[i], hasDetail = x.status === "fail" && (!!x.spot || x.detail.length > 0), open = hasDetail && !ui.closed.has(i);
      const tog = hasDetail ? `<button class="tl-tg${open ? " open" : ""}" data-action="live:toggle" data-on="${i}" aria-expanded="${open}" title="${esc(t("toggleDetail"))}">${svg("chev")}</button>` : `<span class="tl-tg-sp"></span>`;
      const row = `<div class="tl-row ${x.status}" data-action="live:open" data-on="${i}" role="button" tabindex="0" title="${esc(t("openHint"))}">${tog}${statusIcon(TONE[x.status], t(x.status === "pass" ? "cPassed" : x.status === "fail" ? "cFailed" : "cSkipped"))}<span class="nm notr">${esc(named ? shortName(x.name, g.group) : x.name)}</span>${x.suite && !named ? `<span class="suite notr">${esc(x.suite)}</span>` : ""}<span class="sp"></span><span class="ms notr${x.ms !== null && x.ms >= 1000 ? " slow" : ""}">${fmtMs(x.ms)}</span></div>`;
      if (!open) return row;
      const spot = x.spot ? `<div class="tl-spot"><button class="tl-loc notr" data-action="live:open" data-on="${i}" title="${esc(t("jump"))}">${svg("popout")}${esc(x.spot.file)}:${x.spot.line}</button><span class="tl-spot-msg">${esc(x.spot.message)}</span></div>` : "";
      const detail = x.detail.length ? `<pre class="tl-detail notr">${detailLines(x.detail.slice(-14))}</pre>` : "";
      return `${row}<div class="tl-fail">${spot}${detail}</div>`;
    }).join("");
    return `<div class="tl-group">${hd}${rows}</div>`;
  }).join("");
  const ghost = busy && r.phase === "running" && r.now && ui.filter === "all" ? `<div class="tl-row tl-ghost notr"><span class="tl-tg-sp"></span>${statusIcon("run")}<span class="nm">${esc(r.now)}</span></div>` : "";
  const none = r.cases.length && !list ? `<div class="tl-msg">${esc(t("noMatch"))}</div>` : "";

  let tail = "";
  if (!busy && r.phase !== "stopped") {
    if (!r.cases.length && r.phase === "failed") tail = `<div class="tl-msg bad">${statusIcon("fail")}<span>${esc(t(r.cause === "command" ? "commandFailed" : "buildFailed"))}</span>${r.error ? `<pre class="tl-detail notr">${detailLines(r.error.split("\n"))}</pre>` : ""}</div>`;
    else if (!r.cases.length) tail = `<div class="tl-msg">${esc(t("noTests"))}</div>`;
    else tail = `<div class="tl-sum notr ${c.fail ? "bad" : "ok"}">${esc(t("summary", { n: c.done, p: c.pass, f: c.fail, s: c.skip }))} · ${fmtElapsed(elapsed)}</div>`;
  }
  const waiting = busy && !r.cases.length ? `<div class="tl-msg tl-wait"><span class="tl-spin sm" aria-hidden="true"></span>${esc(t("waiting"))}</div>` : "";
  return `<div class="tl">${head}${prog}${nowLine}${filters}<div class="tl-list" data-live-list>${list}${ghost}${none}${waiting}${tail}</div></div>`;
}
