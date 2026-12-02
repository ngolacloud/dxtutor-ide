/* Explorer menu — the view: the `#exp-menu` pop-up (the shared `.menu-pop`/`.mi` look) at the pointer, kept inside
   the window. Keyboard: ↑/↓ move, Enter runs, Esc closes. Each entry is a `data-action="explorer-menu:run"` with
   its id in `data-on`. */

import { esc } from "../../../core";
import type { Item } from "../domain/menu";
import type { MenuKey } from "./messages";

type T = (k: MenuKey, p?: Record<string, string | number>) => string;
export const MENU_ID = "exp-menu";

export function menuHtml(items: Item[], t: T, title: string | null): string {
  const head = title ? `<div class="mi ov-title">${esc(title)}</div>` : "";
  const rows = items
    .map((it) =>
      it === "sep"
        ? `<div class="mi-sep"></div>`
        : `<div class="mi${it.detail ? " has-key" : ""}" role="menuitem" tabindex="-1" data-action="explorer-menu:run" data-on="${it.id}">` +
          `<span>${esc(t(it.id))}</span>${it.detail ? `<span class="key">${esc(it.detail)}</span>` : ""}</div>`,
    )
    .join("");
  return head + rows;
}

export function closeMenu(): void {
  document.getElementById(MENU_ID)?.remove();
}

export function isOpen(): boolean {
  return !!document.getElementById(MENU_ID);
}

/** Opens the menu at (x, y), moved left/up when it would leave the window; focuses the first entry. */
export function openMenu(html: string, x: number, y: number): HTMLElement {
  closeMenu();
  const m = document.createElement("div");
  m.id = MENU_ID;
  m.className = "menu-pop show exp-menu";
  m.setAttribute("role", "menu");
  m.innerHTML = html;
  m.style.left = `${x}px`;
  m.style.top = `${y}px`;
  document.body.appendChild(m);
  const r = m.getBoundingClientRect(),
    W = document.documentElement.clientWidth,
    H = document.documentElement.clientHeight;
  if (r.right > W) m.style.left = `${Math.max(4, W - r.width - 4)}px`;
  if (r.bottom > H) m.style.top = `${Math.max(4, H - r.height - 4)}px`;
  entries()[0]?.focus({ preventScroll: true });
  return m;
}

const entries = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(`#${MENU_ID} [role="menuitem"]`),
];

/** ↑/↓ inside the menu (wraps). */
export function move(step: 1 | -1): void {
  const all = entries();
  if (!all.length) return;
  const i = all.indexOf(document.activeElement as HTMLElement);
  all[(i + step + all.length) % all.length].focus({ preventScroll: true });
}

/** The entry with the focus (Enter). */
export const focused = (): HTMLElement | null => entries().find((e) => e === document.activeElement) ?? null;
