/* ═════════ feature `layout` — vista: o grupo da barra de título ═════════
   Pela ordem do VS Code: o «Personalizar o layout…» e depois os interruptores (barra lateral · painel · Co-Dev, que já
   existiam). A pesquisa vem primeiro e só se vê quando a caixa de comandos não cabe (shell.css). Os botões nascem aqui, não
   no `index.html`: o grupo é desta feature e nenhum golden muda (a moldura não entra neles). */

import { svg } from "../../../core";
import { translator } from "../../../app/i18n";
import { LAYOUT_MESSAGES } from "./messages";

const t = translator(LAYOUT_MESSAGES);

function button(id: string, icon: string, title: string, action: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = "tb-ic";
  b.id = id;
  b.title = title;
  b.dataset.action = action;
  b.innerHTML = svg(icon);
  return b;
}

/** Põe os dois botões na barra de título. Idempotente. */
export function mountLayoutControls(): void {
  const right = document.querySelector(".tb-right");
  if (!right) return;
  if (!document.getElementById("tgl-search")) {
    const first = document.getElementById("tgl-side");
    const b = button("tgl-search", "search", t("search"), "layout:search");
    right.insertBefore(b, first ?? right.firstChild);
  }
  if (!document.getElementById("tgl-layout")) {
    const b = button("tgl-layout", "layout-all", t("customize"), "layout:open");
    right.insertBefore(b, document.getElementById("tgl-side") ?? right.firstChild);
  }
}

/** O botão do layout fica aceso enquanto o diálogo está aberto. */
export function markLayoutButton(open: boolean): void {
  document.getElementById("tgl-layout")?.classList.toggle("on", open);
}
