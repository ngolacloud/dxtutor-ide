/* ═════════ feature `panel` — vista do Services ═════════
   Duas secções reais: as PORTAS TCP em escuta (as do workspace primeiro, como o Ports do
   VS Code, com Abrir no browser / Copiar URL) e o COMPOSE do workspace (`docker compose
   ps` lido a sério; Up/Down correm num terminal de tarefa). */

import type { PortInfo } from "../domain/types";
import { portUrl, shortCwd } from "../domain/naming";
import type { PanelCopy } from "./views-messages";

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export interface ServicesModel {
  ports: PortInfo[] | null;
  portsError: string | null;
  showAll: boolean;
  root: string | null;
  rootName: string | null;
  home: string | null;
  compose: string | null;
  stack: { name: string; src: string; url: string; state: string }[] | null;
  stackLoading: boolean;
}

/** `run` = o cartão do RUN (R4, já desenhado), no topo. */
export function renderServices(el: HTMLElement, m: ServicesModel, t: PanelCopy, run = ""): void {
  const ws = (m.ports ?? []).filter((p) => p.inWorkspace);
  const shown = m.showAll ? m.ports ?? [] : ws;
  const others = (m.ports?.length ?? 0) - ws.length;
  const portsBody = m.portsError
    ? `<div class="sec-empty">✖ ${esc(m.portsError)}</div>`
    : m.ports === null
      ? `<div class="sec-empty">${esc(t("readingPorts"))}</div>`
      : !shown.length
        ? `<div class="sec-empty">${esc(t(m.root ? "noPortsHere" : "noPorts"))} ${others > 0 && !m.showAll ? `<a data-action="sv-all">${esc(others === 1 ? t("otherOne") : t("others", { n: others }))}</a>` : ""}</div>`
        : `<table class="tbl sv-tbl"><tr>${(["port", "address", "process", "command", "runningIn"] as const).map((k) => `<th>${esc(t(k))}</th>`).join("")}<th></th></tr>${shown
            .map((p) => {
              const url = portUrl(p);
              return `<tr><td class="sv-port"><span class="pdot${p.inWorkspace ? " sv-live" : ""}"></span>${p.port}</td><td class="c">${esc(p.address)}</td><td>${esc(p.process ?? "?")}${p.pid ? ` <span class="c">${p.pid}</span>` : ""}</td><td class="c sv-cmd" title="${esc(p.command ?? "")}">${esc(p.command ?? "")}</td><td class="c">${esc(shortCwd(p.cwd, m.root, m.rootName, m.home))}</td><td class="sv-act">${url.startsWith("http://localhost:") ? `<button class="mini" data-action="sv-preview" data-on="${esc(url)}" title="${esc(t("previewTip"))}">${esc(t("preview"))}</button> ` : ""}<button class="mini" data-action="sv-open" data-on="${esc(url)}">${esc(t("open"))}</button> <button class="mini" data-action="sv-copy" data-on="${esc(url)}">${esc(t("copy"))}</button></td></tr>`;
            })
            .join("")}</table>`;
  const head = `<div class="svc-h"><b>${esc(t("ports"))}</b><span class="c">${esc(t(m.showAll ? "portsAll" : "portsOurs"))}</span><span class="sp"></span><label class="sv-tg"><input type="checkbox" data-action="sv-toggle-all"${m.showAll ? " checked" : ""}> ${esc(t("showAll"))}</label></div>`;

  let compose: string;
  if (!m.root) compose = "";
  else if (!m.compose) compose = `<div class="svc-h"><b>${esc(t("compose"))}</b><span class="c">${esc(t("noCompose"))}</span></div>`;
  else {
    const rows = m.stack ?? [];
    compose = `<div class="svc-h"><b>${esc(t("compose"))}</b><span class="c notr">${esc(m.compose)}</span>${m.stackLoading ? '<span class="pb-spin"></span>' : rows.length ? `<span class="tag live">${esc(t("running", { n: rows.length }))}</span>` : `<span class="c">${esc(t("notRunning"))}</span>`}<span class="sp"></span><button class="mini" data-action="sv-up">${esc(t("up"))}</button>${rows.length ? `<button class="mini" data-action="sv-down">${esc(t("down"))}</button>` : ""}</div>${rows.length ? `<table class="tbl sv-tbl">${rows.map((s) => `<tr><td><span class="pdot sv-live"></span> ${esc(s.name)}</td><td class="c">${esc(s.src)}</td><td>${s.url === "internal" ? `<span class="c">${esc(t("internal"))}</span>` : `<a data-action="sv-open" data-on="${esc(s.url)}">${esc(s.url)}</a>`}</td><td class="c">${esc(s.state)}</td></tr>`).join("")}</table>` : ""}`;
  }
  el.innerHTML = run + head + portsBody + compose;
}
