/* ═════════ feature `layout` — vista: o diálogo «Personalizar o layout» ═════════
   Um modal (`#lay`, no body) com as linhas que o domínio dá: o que está visível, onde fica cada parte e os
   modos. Cada linha diz o atalho que já existe, quando tem. O que não funciona nesta plataforma aparece
   DESLIGADO com o motivo (o ecrã inteiro no browser), nunca um interruptor que não faz nada. */

import { esc } from "../../../core";
import type { Row, Section } from "../domain/layout";
import type { LayoutKey } from "./messages";

type T = (key: LayoutKey, params?: Record<string, string | number>) => string;

const sectionTitle = (id: Section["id"]): LayoutKey => (id === "visible" ? "secVisible" : id === "position" ? "secPosition" : "secModes");

function rowHtml(t: T, r: Row): string {
  const label = esc(t(r.id as LayoutKey));
  const key = "key" in r && r.key ? `<kbd>${esc(r.key)}</kbd>` : "";
  if (r.kind === "switch") {
    return `<div class="lay-row${r.disabled ? " off" : ""}"><span class="lay-l">${label}</span>${key}<button class="lay-sw${r.on ? " on" : ""}" role="switch" aria-checked="${r.on}" aria-label="${label}" data-action="layout:toggle" data-on="${esc(r.id)}"${r.disabled ? " disabled" : ""}></button></div>`;
  }
  const options = r.options
    .map((o) => `<option value="${esc(o)}"${o === r.value ? " selected" : ""}>${esc(t(`${r.id}.${o}` as LayoutKey))}</option>`)
    .join("");
  return `<div class="lay-row${r.disabled ? " off" : ""}"><span class="lay-l">${label}</span>${key}<select class="lay-sel" aria-label="${label}" data-action="layout:choose" data-on="${esc(r.id)}"${r.disabled ? " disabled" : ""}>${options}</select></div>`;
}

export function renderLayoutDialog(t: T, secs: Section[], canReset: boolean, canFullscreen: boolean): string {
  const body = secs
    .map((s) => `<h3>${esc(t(sectionTitle(s.id)))}</h3>${s.rows.map((r) => rowHtml(t, r)).join("")}`)
    .join("");
  const notes = [t("zenNote"), canFullscreen ? "" : t("noFullscreen")].filter(Boolean);
  return `<div class="dlg-box lay-box"><h2>${esc(t("title"))}</h2><p class="lay-dim">${esc(t("intro"))}</p>${body}
${notes.map((n) => `<p class="lay-dim">${esc(n)}</p>`).join("")}
<div class="dlg-f"><button class="lnk" data-action="layout:reset"${canReset ? "" : " disabled"}>${esc(t("reset"))}</button><button class="mini pri" data-action="layout:close">${esc(t("close"))}</button></div></div>`;
}

/** O modal, criado à primeira abertura (fora dos goldens: nada disto existe antes de ser pedido). */
export function layoutHost(onBackdrop: () => void): HTMLElement {
  let o = document.getElementById("lay");
  if (!o) {
    o = document.createElement("div");
    o.id = "lay";
    document.body.appendChild(o);
    o.addEventListener("click", (e) => {
      if (e.target === o) onBackdrop();
    });
  }
  return o;
}
