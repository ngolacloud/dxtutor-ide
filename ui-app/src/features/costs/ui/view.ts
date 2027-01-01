/* ═════════ feature `costs` — vista do separador (só markup) ═════════ */
import { esc } from "../../../core";
import { fmtTokens, fmtUsd, leaders, PERIODS, tokensOf, type Advice, type AgentCost, type AgentCosts, type Who } from "../domain/costs";
import type { CostsState } from "../application/costs-service";
import type { CostsKey } from "./messages";

export interface ViewDeps {
  t(k: CostsKey, p?: Record<string, string | number>): string;
  /** o nome do agente, como o catálogo o diz */
  name(agent: string): string;
  date(ms: number): string;
}

export function renderCosts(d: ViewDeps, s: Readonly<CostsState>, desktop: boolean): string {
  const { t } = d;
  const note = (m: string): string => `<p class="ct-note">${m}</p>`;
  const main = !desktop ? note(t("needDesktop"))
    : !s.folder ? note(t("noFolder"))
    : s.error ? `<p class="ct-note ct-bad" role="alert">${t("failed", { e: esc(s.error) })}</p>`
    : !s.data ? note(t("loading"))
    : !s.data.rows.length ? note(t("empty"))
    : page(d, s.data);
  return `<div class="ct"><header class="ct-top"><h1>${t("title")}</h1><span class="ct-sp"></span><div class="set-seg" role="group">${PERIODS.map(
    (p) => `<button class="${p === s.period ? "on" : ""}" aria-pressed="${p === s.period}" data-action="costs:period" data-on="${p}">${t("days", { n: p })}</button>`,
  ).join("")}</div><button class="mini" data-action="costs:refresh"${s.loading ? " disabled" : ""}>${t("refresh")}</button></header><p class="ct-sub">${t("sub")}</p>${main}
  <footer class="ct-foot"><button class="mini" data-action="costs:settings">${t("settings")}</button>${s.data?.first ? `<span>${t("since", { d: esc(d.date(s.data.first)) })}</span>` : ""}<span>${t("estimate")}</span></footer>
  <details class="ct-how"><summary>${t("how")}</summary><p>${t("howText")}</p></details></div>`;
}

const who = (d: ViewDeps, w: Who): string => esc(w.model ? `${d.name(w.agent)} · ${w.model}` : d.name(w.agent));

function page(d: ViewDeps, c: AgentCosts): string {
  const { t } = d;
  const l = leaders(c.rows);
  const sum = (f: (r: AgentCost) => number): number => c.rows.reduce((n, r) => n + f(r), 0);
  const tile = (k: CostsKey, value: string, sub: string): string => `<div class="ct-tile"><span>${t(k)}</span><b>${value}</b><i>${sub}</i></div>`;
  const lead = (k: CostsKey, r: AgentCost | null, v: (r: AgentCost) => string, none: CostsKey): string => (r ? tile(k, v(r), who(d, r)) : tile(k, "—", t(none)));
  return `<div class="ct-tiles">${tile("total", fmtUsd(sum((r) => r.costUsd)), `${t("turnsN", { n: sum((r) => r.turns) })} · ${t("tokensN", { n: fmtTokens(sum(tokensOf)) })}`)}${
    lead("mostExpensive", l.cost, (r) => fmtUsd(r.costUsd), "noPrice")}${lead("mostTokens", l.tokens, (r) => fmtTokens(tokensOf(r)), "notYet")}${
    lead("bestQuality", l.quality, (r) => `${Math.round(r.firstTimePct ?? 0)}%`, "notYet")}${lead("bestValue", l.value, (r) => fmtUsd(r.costPerGood ?? 0), "notYet")}</div>
  <section><h2>${t("adviceTitle")}</h2><ul class="ct-advice">${c.advice.map((a) => `<li>${advice(d, a)}</li>`).join("") || `<li>${t("adviceNone")}</li>`}</ul></section>
  <div class="ct-scroll"><table class="tbl ct-tbl"><thead><tr>${(["agent", "turns", "tokens", "cost", "first", "perGood", "rework", "cache"] as const).map((k) => `<th scope="col">${t(k)}</th>`).join("")}</tr></thead><tbody>${c.rows.map((r) => row(d, r)).join("")}</tbody></table></div>
  ${days(d, c)}`;
}

function row(d: ViewDeps, r: AgentCost): string {
  const { t } = d;
  const priced = r.unpriced < r.turns;
  const first = r.firstTimePct === null ? "—" : `<b>${Math.round(r.firstTimePct)}%</b> <i>${t("firstOf", { a: r.firstTime, b: r.judged })}${r.enough ? "" : ` · ${t("few")}`}</i>`;
  return `<tr><th scope="row"><b>${esc(d.name(r.agent))}</b><i class="notr">${esc(r.model)}</i></th><td>${r.turns}</td><td title="${t("tokensTip", { i: fmtTokens(r.tokensIn), r: fmtTokens(r.cacheRead), w: fmtTokens(r.cacheWrite), o: fmtTokens(r.tokensOut) })}">${fmtTokens(tokensOf(r))}</td><td>${
    priced ? fmtUsd(r.costUsd) : t("noPrice")}${priced && r.unpriced ? ` <i>${t("unpricedN", { n: r.unpriced })}</i>` : ""}</td><td>${first}</td><td>${r.costPerGood === null ? "—" : fmtUsd(r.costPerGood)}</td><td>${rework(d, r) || (r.judged ? t("rw_none") : "—")}</td><td>${
    r.cachePct === null || r.cacheRead + r.cacheWrite === 0 ? "—" : `${Math.round(r.cachePct)}%`}</td></tr>`;
}

function rework(d: ViewDeps, r: { rejected: number; repairs: number; failed: number; undone: number }): string {
  return (["rejected", "repairs", "failed", "undone"] as const).filter((k) => r[k] > 0).map((k) => d.t(`rw_${k}`, { n: r[k] })).join(", ");
}

function advice(d: ViewDeps, a: Advice): string {
  switch (a.code) {
    case "cheaper": return d.t("ad_cheaper", { from: who(d, a.args.from), to: who(d, a.args.to), saving: a.args.saving, fromPct: a.args.fromPct, toPct: a.args.toPct });
    case "rework": return d.t("ad_rework", { who: who(d, a.args.who), pct: a.args.pct, why: rework(d, a.args) || "—" });
    case "cache": return d.t("ad_cache", { who: who(d, a.args.who), pct: a.args.pct });
    case "unpriced": return d.t("ad_unpriced", { who: who(d, a.args.who), turns: a.args.turns });
    case "wait": return d.t("ad_wait", { need: a.args.need, most: a.args.most });
  }
}

/** Um dia só não é um gráfico. */
function days(d: ViewDeps, c: AgentCosts): string {
  const max = Math.max(...c.days.map((x) => x.costUsd));
  if (c.days.length < 2 || !(max > 0)) return "";
  return `<section><h2>${d.t("perDay")}</h2><div class="ct-days">${c.days
    .map((x) => {
      const tip = d.t("dayTip", { d: esc(d.date(x.day)), c: fmtUsd(x.costUsd), t: fmtTokens(x.tokens), n: x.turns });
      return `<div class="ct-day" title="${tip}" role="img" aria-label="${tip}"><i data-sty-ht="${Math.max(2, Math.round((100 * x.costUsd) / max))}%"></i></div>`;
    })
    .join("")}</div></section>`;
}
