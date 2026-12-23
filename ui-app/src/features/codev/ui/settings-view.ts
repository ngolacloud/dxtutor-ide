/* ═════════ Co-Dev — vista: a página das Definições (2026-12-22) ═════════
   Uma categoria de cada vez, escolhida à esquerda (em cima, numa coluna estreita). Todas estão no documento: a camada
   desktop liga os campos de chave e insere o gateway, e a composição preenche os `set-host-*`. Cada linha diz o que é,
   o que faz e tem o controlo à direita. Só markup: os efeitos estão nas tabelas de acções. */

import { groupShortcuts, type Shortcut } from "../domain/shortcut-groups";
import { esc, svg } from "../../../core";
import type { SETTINGS_PAGE_MESSAGES } from "./settings-page-messages";

type T = (k: keyof typeof SETTINGS_PAGE_MESSAGES.en, p?: Record<string, string | number>) => string;

export const SETTINGS_CATS = ["general", "models", "codev", "agents", "shortcuts"] as const;
export type SettingsCat = (typeof SETTINGS_CATS)[number];
/** A categoria pedida; o que não for uma (um evento de clique, por exemplo) é a primeira. */
export const settingsCat = (v: unknown): SettingsCat => SETTINGS_CATS.find((c) => c === v) ?? "general";

export interface SettingsData {
  cat: SettingsCat;
  desktop: boolean;
  locales: Array<{ id: string; label: string; on: boolean }>;
  themes: Array<{ id: string; label: string; swatch: string; on: boolean }>;
  providers: Array<{ id: string; name: string; vendor: string; model: string; ep: string; on: boolean; local: boolean; col: string; state: string; ready: boolean; open: boolean }>;
  modes: Array<{ id: string; label: string; desc: string; on: boolean }>;
  /** As linhas da tabela da autonomia: a acção e o que se faz em cada modo. */
  policy: string[][];
  roles: Array<{ id: string; label: string; desc: string; col: string; provider: string }>;
  shortcuts: Shortcut[];
}

const row = (label: string, sub: string, control: string): string =>
  `<div class="set-row"><div class="set-l"><b>${label}</b>${sub ? `<span>${sub}</span>` : ""}</div><div class="set-c">${control}</div></div>`;

const segmented = (action: string, xs: Array<{ id: string; on: boolean; html: string }>): string =>
  `<div class="set-seg">${xs.map((x) => `<button class="${x.on ? "on" : ""}" aria-pressed="${x.on}" data-action="${action}" data-on="${esc(x.id)}">${x.html}</button>`).join("")}</div>`;

function provider(t: T, p: SettingsData["providers"][number]): string {
  const id = esc(p.id);
  const key = p.local
    ? ""
    : row(t("key"), "", `<input type="password" autocomplete="off" aria-label="${esc(`${p.name}: ${t("key")}`)}" placeholder="${t("keyBrowser")}">`);
  const body = `set-prov-${id}`;
  return `<div class="pcard set-prov${p.on ? "" : " off"}${p.open ? " open" : ""}"><div class="ph"><button class="set-open" aria-expanded="${p.open}" aria-controls="${body}" data-action="set-prov-open" data-on="${id}"><span class="chev">${svg("chev")}</span><span class="pdot${p.on ? "" : " off"}" style="background:${p.col}"></span><span>${esc(p.name)}</span><span class="set-dim">${esc(p.vendor)}</span><span class="set-dim set-model notr">${esc(p.model)}</span></button><span class="set-state${
    p.ready ? " live" : ""
  }">${esc(p.state)}</span><button class="sw${p.on ? " on" : ""}" role="switch" aria-checked="${p.on}" aria-label="${esc(t("use", { name: p.name }))}" title="${esc(t("use", { name: p.name }))}" data-action="toggle-prov" data-on="${id}"></button></div>
    <div class="set-body" id="${body}"${p.open ? "" : " hidden"}>${row(t("model"), "", `<input value="${esc(p.model)}" aria-label="${esc(`${p.name}: ${t("model")}`)}" data-action="set-prov-model" data-on="${id}">`)}${key}
    <details class="set-more"><summary>${t("server")}</summary>${row(t("server"), t(p.local ? "serverLocalSub" : "serverSub"), `<input value="${esc(p.ep)}" aria-label="${esc(`${p.name}: ${t("server")}`)}" data-action="set-prov-ep" data-on="${id}">`)}</details>
    <div class="set-foot"><button class="mini" data-action="test-prov" data-on="${id}">${t("test")}</button><div class="pd"></div></div></div></div>`;
}

/** Abre ou fecha o fornecedor sem redesenhar a página (uma chave a meio de se escrever não se perde). */
export function showProvider(card: HTMLElement, open: boolean): void {
  card.classList.toggle("open", open);
  card.querySelector<HTMLElement>(".set-body")!.hidden = !open;
  card.querySelector(".set-open")!.setAttribute("aria-expanded", String(open));
}

const table = (t: T, d: SettingsData): string => {
  const mi = d.modes.findIndex((m) => m.on);
  return `<details class="set-more"><summary>${t("table")}</summary><div class="tbl-wrap"><table class="tbl"><tr><th>${t("action")}</th>${d.modes.map((m) => `<th>${esc(m.label)}</th>`).join("")}</tr>${d.policy
    .map((r) => `<tr><td>${r[0]}</td>${r.slice(1).map((c, i) => `<td class="${i === mi ? "on" : "c"}">${c}</td>`).join("")}</tr>`)
    .join("")}</table></div></details>`;
};

function body(t: T, d: SettingsData, cat: SettingsCat): string {
  switch (cat) {
    case "general":
      return `<div class="set-box">${row(t("language"), t("languageSub"), segmented("codev:setLocale", d.locales.map((l) => ({ ...l, html: `<span class="notr">${esc(l.label)}</span>` }))))}${row(
        t("theme"),
        t("themeSub"),
        segmented("set-theme", d.themes.map((x) => ({ ...x, html: `<i class="set-sw ${esc(x.swatch)}"></i>${esc(x.label)}` }))),
      )}</div>`;
    case "models":
      return `<p class="set-note">${t("keysNote")}</p><div class="pgrid set-provs">${d.providers.map((p) => provider(t, p)).join("")}</div>`;
    case "codev":
      return `<h2>${t("autonomy")}</h2><div class="sub">${t("autonomySub")}</div><div class="set-box set-modes" role="radiogroup" aria-label="${t("autonomy")}">${d.modes
        .map((m) => `<button class="set-mode${m.on ? " on" : ""}" role="radio" aria-checked="${m.on}" data-action="set-mode" data-on="${esc(m.id)}"><i></i><span><b>${esc(m.label)}</b><span>${m.desc}</span></span></button>`)
        .join("")}</div>${table(t, d)}<div class="cdv-projects-home-host"></div>
      <h2>${t("roles")}</h2><div class="sub">${t("rolesSub")}</div><div class="set-box">${d.roles
        .map((r) =>
          row(
            `<span class="pdot" style="background:${r.col}"></span>${esc(r.label)}`,
            r.desc,
            `<select aria-label="${esc(r.label)}" data-action="set-route" data-on="${esc(r.id)}">${d.providers.map((p) => `<option value="${esc(p.id)}"${p.id === r.provider ? " selected" : ""}>${esc(p.on ? p.name : t("off", { name: p.name }))}</option>`).join("")}</select>`,
          ),
        )
        .join("")}</div>`;
    case "agents":
      return `<div class="cdv-acp-engine-host"></div><div class="cdv-agents-config-host"></div>`;
    case "shortcuts":
      return `<input class="inp set-find" type="search" placeholder="${t("find")}" aria-label="${t("find")}" data-action="set-find">${groupShortcuts(d.shortcuts)
        .map(
          (g) => `<div class="set-kgrp"><h2>${t(`keys_${g.group}`)}</h2><div class="set-box set-keys">${g.rows
            .map((s) => `<div class="rowline" data-q="${esc(`${s.full} ${s.key}`)}"><span class="notr">${esc(s.label)}</span><span class="sp"></span><kbd>${esc(s.key)}</kbd></div>`)
            .join("")}</div></div>`,
        )
        .join("")}<p class="set-note" hidden>${t("findNone")}</p>`;
  }
}

const SUB: Partial<Record<SettingsCat, "generalSub" | "modelsSub" | "codevSub" | "shortcutsSub">> = { general: "generalSub", models: "modelsSub", codev: "codevSub", shortcuts: "shortcutsSub" };

export function settingsPageHtml(t: T, d: SettingsData): string {
  // os agentes da conta só existem na app desktop
  const cats = SETTINGS_CATS.filter((c) => c !== "agents" || d.desktop);
  const cat = cats.includes(d.cat) ? d.cat : "general";
  return `<div class="page set"><nav class="set-nav" aria-label="${t("nav")}">${cats
    .map((c) => `<button class="${c === cat ? "on" : ""}"${c === cat ? ' aria-current="page"' : ""} data-action="set-cat" data-on="${c}">${t(c)}</button>`)
    .join("")}</nav><div class="set-main">${cats
    .map((c) => `<section class="set-cat" data-cat="${c}"${c === cat ? "" : " hidden"}><h1>${t(c)}</h1>${SUB[c] ? `<div class="sub">${t(SUB[c]!)}</div>` : ""}${body(t, d, c)}</section>`)
    .join("")}</div></div>`;
}

/** Mostra a categoria `cat` na página já desenhada (sem a redesenhar: um campo a meio de se escrever não se perde). */
export function showSettingsCat(page: HTMLElement, cat: SettingsCat): void {
  page.querySelectorAll<HTMLElement>(".set-cat").forEach((s) => { s.hidden = s.dataset.cat !== cat; });
  page.querySelectorAll<HTMLElement>(".set-nav button").forEach((b) => {
    const on = b.dataset.on === cat;
    b.classList.toggle("on", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
}

/** Deixa à vista só os atalhos que têm `q` no nome ou na tecla (escrita «Ctrl+P» ou como se vê), e os grupos com algum. */
export function filterShortcuts(section: HTMLElement, q: string): void {
  const needle = q.trim().toLowerCase();
  let n = 0;
  section.querySelectorAll<HTMLElement>(".set-kgrp").forEach((g) => {
    let here = 0;
    g.querySelectorAll<HTMLElement>(".rowline").forEach((r) => {
      r.hidden = !`${r.dataset.q ?? ""} ${r.textContent ?? ""}`.toLowerCase().includes(needle);
      if (!r.hidden) here++;
    });
    g.hidden = here === 0;
    n += here;
  });
  section.querySelector<HTMLElement>(".set-note")!.hidden = n !== 0;
}
