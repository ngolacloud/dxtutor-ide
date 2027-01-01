/* feature `help` — vista: o markup do separador Ajuda. As acções são `help:*` (index.ts). */
import { esc } from "../../../core";
import type { HelpAction, HelpFeature, HelpHit, HelpTip } from "../domain/help";
import type { Help } from "../application/help-service";
import type { HelpKey } from "./messages";

type T = (k: HelpKey, p?: Record<string, string | number>) => string;

/** O texto de uma nota: escapado, com o que está entre plicas como código. */
export const rich = (s: string): string => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");

const list = (title: string, items: readonly string[], ordered = false): string =>
  items.length ? `<h4>${esc(title)}</h4><${ordered ? "ol" : "ul"}>${items.map((i) => `<li>${rich(i)}</li>`).join("")}</${ordered ? "ol" : "ul"}>` : "";

const action = (t: T, a: HelpAction, open: boolean): string =>
  `<details class="hp-act" data-key="${esc(a.key)}"${open ? " open" : ""}><summary>${rich(a.title)}</summary><div class="hp-body"><p>${rich(a.what)}</p>${list(t("where"), a.where)}${list(t("howTo"), a.howTo, true)}${list(t("tipsOf"), a.tips)}${list(t("limits"), a.limits)}</div></details>`;

const feature = (t: T, f: HelpFeature, open?: string): string =>
  `<h2>${rich(f.title)}</h2><p class="hp-lede">${rich(f.summary)}</p><button class="mini" data-action="help:online" data-on="${esc(f.id)}">${esc(t("onlinePage"))}</button>
   <div class="hp-acts">${f.actions.map((a) => action(t, a, a.key === open || f.actions.length === 1)).join("")}</div>`;

/** A ligação a uma acção: `id#chave` (o id de uma feature não tem `#`). */
const link = (f: HelpFeature, a: HelpAction, body: string): string =>
  `<button class="hp-hit" data-action="help:open" data-on="${esc(`${f.id}#${a.key}`)}">${body}</button>`;

const tip = (t: T, x: HelpTip): string =>
  `<div class="hp-tip"><h3>${esc(t("tipToday"))}</h3><p>${rich(x.text)}</p><div class="hp-row">${link(x.feature, x.action, esc(t("from", { name: x.action.title })))}<button class="mini" data-action="help:tip">${esc(t("another"))}</button></div></div>`;

const home = (t: T, help: Help): string => {
  const x = help.tip();
  return `<h2>${esc(t("title"))}</h2><p class="hp-lede">${esc(t("lede"))}</p>${x ? tip(t, x) : ""}
   <div class="hp-row"><button class="mini" data-action="help:walkthroughs">${esc(t("walkthroughs"))}</button><button class="mini" data-action="help:shortcuts">${esc(t("shortcuts"))}</button><button class="mini" data-action="help:online">${esc(t("online"))}</button></div>`;
};

const tips = (t: T, all: readonly HelpTip[]): string => {
  const by = new Map<HelpFeature, HelpTip[]>();
  all.forEach((x) => by.set(x.feature, [...(by.get(x.feature) ?? []), x]));
  return `<h2>${esc(t("tips"))}</h2><p class="hp-lede">${esc(t("tipsLede", { n: all.length }))}</p>${[...by].map(([f, xs]) => `<h3>${rich(f.title)}</h3><ul class="hp-tips">${xs.map((x) => `<li>${rich(x.text)}</li>`).join("")}</ul>`).join("")}`;
};

const hits = (t: T, q: string, found: readonly HelpHit[]): string =>
  `<p class="hp-lede" role="status">${esc(found.length ? t(found.length === 1 ? "oneResult" : "results", { n: found.length, q }) : t("none", { q }))}</p>
   ${found.map(({ feature: f, action: a }) => link(f, a, `<b>${rich(a.title)}</b><small>${rich(f.title)}</small><span>${rich(a.what)}</span>`)).join("")}`;

/** A parte da direita: os resultados, enquanto há pesquisa; senão a página escolhida. */
export function renderMain(t: T, help: Help): string {
  const st = help.state(), page = st.page;
  if (st.status === "failed") return `<p class="hp-lede">${esc(t("failed"))}</p><button class="mini" data-action="help:retry">${esc(t("retry"))}</button>`;
  if (st.status !== "ready") return `<p class="hp-lede">${esc(t("loading"))}</p>`;
  if (st.query.trim()) return hits(t, st.query.trim(), help.hits());
  if (page.kind === "tips") return tips(t, help.tips());
  const f = page.kind === "feature" ? st.features.find((x) => x.id === page.id) : undefined;
  return f ? feature(t, f, page.kind === "feature" ? page.action : undefined) : home(t, help);
}

export function renderHelp(t: T, help: Help): string {
  const st = help.state(), page = st.page;
  const nav = (on: boolean, act: string, data: string, label: string): string =>
    `<button class="hp-nav${on ? " on" : ""}"${on ? ' aria-current="page"' : ""} data-action="${act}" data-on="${esc(data)}">${label}</button>`;
  return `<div class="page hp"><nav class="hp-side" aria-label="${esc(t("topics"))}">
    <input class="inp" id="hp-q" type="search" placeholder="${esc(t("search"))}" aria-label="${esc(t("search"))}" value="${esc(st.query)}" data-action="help:search" autocomplete="off" spellcheck="false">
    ${nav(page.kind === "home", "help:open", "", esc(t("home")))}${nav(page.kind === "tips", "help:tips", "", esc(t("tips")))}
    ${st.features.length ? `<h3>${esc(t("topics"))}</h3>` : ""}${st.features.map((f) => nav(page.kind === "feature" && page.id === f.id, "help:open", f.id, rich(f.title))).join("")}
   </nav><main class="hp-main" id="hp-main">${renderMain(t, help)}</main></div>`;
}
