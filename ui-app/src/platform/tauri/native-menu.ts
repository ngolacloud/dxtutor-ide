/* ═════════ cliente do menu da app (plugin de menus do Tauri) — só macOS ═════════
   No macOS a barra de menus é do sistema: o `features/native-menus.ts` faz o plano a partir do `MENUS` e este
   adaptador entrega-o ao Tauri (`@tauri-apps/api/menu`, carregado só aqui e só quando é preciso). Não são comandos
   nossos: não entram na matriz de IPC; a permissão é a `core:menu:default` (dentro do `core:default` da
   capability). Cada reconstrução troca o menu da app e fecha o anterior. */

import { isDesktop } from "./core";

type Predefined =
  | "Separator" | "Copy" | "Cut" | "Paste" | "SelectAll" | "Undo" | "Redo" | "Minimize" | "Maximize" | "Fullscreen"
  | "Hide" | "HideOthers" | "ShowAll" | "CloseWindow" | "Quit" | "Services"
  | { About: { name: string } };

/** Um item do plano: o MESMO formato das opções do `Menu.new` do Tauri (item, item com visto, do sistema, submenu). */
export type NativeEntry =
  | { text: string; accelerator?: string; action: () => void }
  | { text: string; checked: boolean; accelerator?: string; action: () => void }
  | { item: Predefined }
  | { text: string; items: NativeEntry[] };

/** Só na app desktop do macOS (lá os menus são da barra do sistema). */
export function nativeMenusAvailable(): boolean {
  return isDesktop() && typeof navigator !== "undefined" && /Mac OS X|Macintosh/.test(navigator.userAgent);
}

let current: { close(): Promise<void> } | null = null;

/** Põe o plano como menu da app; o menu anterior é libertado. */
export async function installAppMenu(plan: NativeEntry[]): Promise<void> {
  const { Menu } = await import("@tauri-apps/api/menu");
  /* o plano tem a forma das opções do Tauri; a acção recebe o id, que aqui não interessa */
  const menu = await Menu.new({ items: plan as never });
  await menu.setAsAppMenu();
  const old = current;
  current = menu;
  if (old) await old.close().catch(() => undefined);
}
