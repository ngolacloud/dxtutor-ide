/* ═════════ dxtutor IDE — feature: barra de menus (ADR-0004, U4d2) ═════════
   Dona do MECANISMO dos menus: a barra (`buildMenubar`), abrir/fechar (`showMenu`,
   `closeMenus`) e o desenho de um menu com submenus (`renderPop`). Vivia no boot.ts
   (@ts-nocheck); aqui é tipada, e o menu aberto (`openMenu`) passa a ser estado do
   módulo em vez de uma global.

   O CONTEÚDO dos menus (`MENUS`) continua a ser montado pelo app.ts (`buildMenus`) e
   ajustado no arranque pelo v5/v6/bridge/pair/visualizer (`MENUS.find(…).items = …`) — é
   configuração com closures sobre funções de muitas features; dissolve-se quando cada
   feature registar os seus comandos. Lê-se em runtime pela fachada `G`. */

import { $, $$, toast } from "../core";
import { services } from "../app/services";
import { trText } from "./i18n";
import { scheduleNativeMenus } from "./native-menus";
import { translator } from "../app/i18n";
import { SHELL_MESSAGES, type ShellKey } from "./shell.messages";
import { menuItemLabel } from "./menu-items.messages";

const menuText = translator(SHELL_MESSAGES);

export interface MenuItem {
  l?: string;
  k?: string;
  sep?: boolean;
  on?: boolean;
  check?: boolean;
  sub?: MenuItem[];
  act?: (() => void) | string;
}
interface Menu {
  t: string;
  items: MenuItem[];
}
const G = window as unknown as { MENUS: Menu[] } & Record<string, unknown>;

/** O menu de topo aberto (índice em `MENUS`), ou `null`. */
let openMenu: number | null = null;

/** O nome de um menu de topo na língua da interface (o código continua a procurá-lo pelo nome em inglês). */
function menuTitle(t: string): string {
  const k = `menu_${t}` as ShellKey;
  return k in SHELL_MESSAGES.en ? menuText(k) : t;
}

function buildMenubar(): void {
  const mb = $("#menubar") as HTMLElement;
  /* idempotente: quem redesenha nem sempre limpa antes (o arranque desenhava a barra por cima da que o zoom do
     desktop já tinha desenhado — a app mostrava os menus duas vezes, 2026-12-22) */
  mb.innerHTML = "";
  G.MENUS.forEach((m, i) => {
    const b = document.createElement("button");
    b.className = "menu-top";
    b.textContent = menuTitle(m.t);
    b.onclick = (e) => {
      e.stopPropagation();
      if (openMenu === i) closeMenus();
      else showMenu(i, b);
    };
    b.onmouseenter = () => {
      if (openMenu !== null && openMenu !== i) showMenu(i, b);
    };
    mb.appendChild(b);
  });
  /* macOS: o mesmo conteúdo vai para a barra de menus do sistema (noutros sistemas não faz nada) */
  scheduleNativeMenus(() => G.MENUS, runItem, (s) => { const top = menuTitle(s), item = top !== s ? top : menuItemLabel(s); return item !== s ? item : trText(s, (window as unknown as { LOCALE?: string }).LOCALE === "en") || s; });
}

/** Corre um item de menu (da barra da janela ou da barra do macOS). */
function runItem(it: MenuItem): void {
  if (typeof it.act === "function") it.act();
  else if (it.act && G[it.act]) (G[it.act] as () => void)();
  else toast(it.l as string);
}

function closeMenus(): void {
  $$(".menu-pop").forEach((p) => p.remove());
  $$(".menu-top").forEach((b) => b.classList.remove("open"));
  openMenu = null;
}

function showMenu(i: number, btn: HTMLElement): void {
  closeMenus();
  openMenu = i;
  btn.classList.add("open");
  const r = btn.getBoundingClientRect();
  renderPop(G.MENUS[i].items, r.left, r.bottom + 2);
}

/** Desenha um menu (e os submenus ao passar o rato) na posição dada; devolve o elemento. */
function renderPop(items: MenuItem[], x: number, y: number): HTMLElement {
  const pop = document.createElement("div");
  pop.className = "menu-pop show";
  document.body.appendChild(pop);
  items.forEach((it) => {
    if (it.sep) {
      const s = document.createElement("div");
      s.className = "mi-sep";
      pop.appendChild(s);
      return;
    }
    const mi = document.createElement("div");
    mi.className = "mi" + (it.k ? " has-key" : "");
    let h = "";
    if (it.on !== undefined || it.check !== undefined) h += `<span class="mi-check">${it.on || it.check ? "✓" : ""}</span>`;
    h += `<span>${menuItemLabel(it.l as string)}</span>`;
    if (it.k) h += `<span class="key">${it.k}</span>`;
    if (it.sub) h += `<span class="chev">▶</span>`;
    mi.innerHTML = h;
    if (it.sub) {
      const sub = it.sub;
      mi.onmouseenter = () => {
        pop.querySelectorAll(".menu-pop").forEach((p) => p.remove());
        const r = mi.getBoundingClientRect();
        const sp = renderPop(sub, r.right - 3, r.top - 5);
        pop.appendChild(sp);
      };
      mi.onclick = (e) => e.stopPropagation();
    } else
      mi.onclick = (e) => {
        e.stopPropagation();
        closeMenus();
        runItem(it);
      };
    pop.appendChild(mi);
  });
  const w = pop.offsetWidth;
  if (x + w > innerWidth) x = innerWidth - w - 6;
  pop.style.left = x + "px";
  pop.style.top = y + "px";
  return pop;
}

/* publicação transitória no window (o monólito e as camadas chamam por nome) */

export { buildMenubar, closeMenus, showMenu, renderPop };
/* o boot, a paleta e o shell (avaliam antes) fecham os menus pelo registo (ADR-0004, U7h) */
services.menus = { closeMenus, buildMenubar };
