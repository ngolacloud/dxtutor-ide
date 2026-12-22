/* ═════════ dxtutor IDE — os menus da app na barra de menus do macOS (2026-12-22) ═════════
   No macOS os menus de uma app vivem na barra do sistema, não na janela. Este módulo traduz o `MENUS` (o mesmo
   conteúdo que a barra da janela desenha) num menu nativo e entrega-o ao adaptador `platform/tauri/native-menu.ts`;
   quando o menu nativo fica posto, a barra da janela sai (`body.native-menus`, no shell.css).

   - `planNativeMenus` é PURO (testável sem Tauri): o menu da app primeiro (Acerca, Serviços, Ocultar, Sair — o que
     o macOS espera), depois os nossos, com Cortar/Copiar/Colar/Seleccionar tudo do sistema no Edit (sem eles o
     ⌘C/⌘V não chegam aos campos do WKWebView) e o menu Window do sistema antes do Help.
   - As teclas: o WKWebView entrega primeiro a tecla à página, e os nossos atalhos tratam ⌘ como Ctrl e fazem
     `preventDefault` — o menu só recebe a tecla que a página não quis. As teclas dos itens mostram-se como ⌘;
     um acorde («Ctrl+K V») não existe num menu nativo e fica sem tecla; as do sistema (⌘A/⌘C/⌘V/⌘X) são dos itens
     do sistema.
   - Reconstrói-se sempre que a barra da janela se redesenha (`buildMenubar` chama `scheduleNativeMenus`), com uma
     pausa: o arranque redesenha a barra meia dúzia de vezes — e quando o estilo ou as classes do body mudam (os
     vistos: ⌘B, painel, Zen…), mas só se algum texto, tecla ou visto mudou. */

import type { MenuItem } from "./menus";
import { installAppMenu, nativeMenusAvailable, type NativeEntry } from "../platform/tauri/native-menu";

export interface TopMenu {
  t: string;
  items: MenuItem[];
}

export type { NativeEntry };

/** As teclas que são dos itens do sistema no Edit: os nossos itens com elas ficam sem tecla. */
const SYSTEM_KEYS = new Set(["CmdOrCtrl+A", "CmdOrCtrl+C", "CmdOrCtrl+V", "CmdOrCtrl+X"]);

/** «Ctrl+Shift+F» → «CmdOrCtrl+Shift+F»; um acorde ou uma tecla que o menu não conhece → sem tecla. */
export function acceleratorOf(k: string | undefined, keepSystem = false): string | undefined {
  if (!k || /\s/.test(k.trim())) return undefined;
  const parts = k.split("+").map((p) => p.trim());
  const key = parts.pop();
  if (!key) return undefined;
  const mods: string[] = [];
  for (const p of parts) {
    const m = p.toLowerCase();
    if (m === "ctrl" || m === "cmd") mods.push("CmdOrCtrl");
    else if (m === "shift") mods.push("Shift");
    else if (m === "alt" || m === "option") mods.push("Alt");
    else return undefined;
  }
  let name: string;
  if (/^[a-z0-9]$/i.test(key)) name = key.toUpperCase();
  else if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(key)) name = key.toUpperCase();
  else if (/^[=\-,./`;'[\]\\]$/.test(key)) name = key;
  else if (key === "+") name = "=";
  else if (/^(Esc|Escape|Enter|Tab|Space|Delete|Backspace|Home|End|PageUp|PageDown)$/i.test(key)) name = key;
  else return undefined;
  const acc = [...mods, name].join("+");
  return !keepSystem && SYSTEM_KEYS.has(acc) ? undefined : acc;
}

/** O texto de um item como o menu da janela o mostra (sem marcação; traduzido como o motor traduz o DOM). */
const isSep = (e: NativeEntry | undefined): boolean => !!e && "item" in e && e.item === "Separator";

const plain = (s: string, tr: (s: string) => string): string => tr(s.replace(/<[^>]*>/g, "").trim());

function entriesOf(items: MenuItem[], run: (it: MenuItem) => void, tr: (s: string) => string): NativeEntry[] {
  const out: NativeEntry[] = [];
  for (const it of items) {
    if (it.sep) {
      /* nada de separadores no início, no fim ou seguidos */
      if (out.length && !isSep(out[out.length - 1])) out.push({ item: "Separator" });
      continue;
    }
    if (!it.l) continue;
    const text = plain(it.l, tr);
    if (it.sub) {
      out.push({ text, items: entriesOf(it.sub, run, tr) });
      continue;
    }
    const accelerator = acceleratorOf(it.k);
    const action = (): void => run(it);
    if (it.on !== undefined || it.check !== undefined) out.push({ text, checked: !!(it.on || it.check), accelerator, action });
    else out.push({ text, accelerator, action });
  }
  while (isSep(out[out.length - 1])) out.pop();
  return out;
}

/** O menu nativo inteiro, a partir do `MENUS`. Puro: `run` corre um item, `tr` traduz um texto. */
export function planNativeMenus(menus: TopMenu[], appName: string, run: (it: MenuItem) => void, tr: (s: string) => string = (s) => s): NativeEntry[] {
  const app: NativeEntry = {
    text: appName,
    items: [
      { item: { About: { name: appName } } },
      { item: "Separator" },
      { item: "Services" },
      { item: "Separator" },
      { item: "Hide" },
      { item: "HideOthers" },
      { item: "ShowAll" },
      { item: "Separator" },
      { item: "Quit" },
    ],
  };
  const ours: NativeEntry[] = [];
  let sawEdit = false;
  for (const m of menus) {
    /* no Edit, um item nosso com a tecla de um do sistema (o «Select all» com Ctrl+A) daria dois iguais: fica o do sistema */
    const own = m.t === "Edit" ? m.items.filter((it) => !(it.k && SYSTEM_KEYS.has(acceleratorOf(it.k, true) ?? ""))) : m.items;
    let items = entriesOf(own, run, tr);
    if (m.t === "Edit") {
      sawEdit = true;
      items = [...items, ...(items.length ? [{ item: "Separator" } as NativeEntry] : []), { item: "Cut" }, { item: "Copy" }, { item: "Paste" }, { item: "SelectAll" }];
    }
    if (m.t === "Help") ours.push(windowMenu(tr));
    ours.push({ text: plain(m.t, tr), items });
  }
  if (!sawEdit) ours.unshift({ text: plain("Edit", tr), items: [{ item: "Undo" }, { item: "Redo" }, { item: "Separator" }, { item: "Cut" }, { item: "Copy" }, { item: "Paste" }, { item: "SelectAll" }] });
  if (!menus.some((m) => m.t === "Help")) ours.push(windowMenu(tr));
  return [app, ...ours];
}

const windowMenu = (tr: (s: string) => string): NativeEntry => ({
  text: plain("Window", tr),
  items: [{ item: "Minimize" }, { item: "Maximize" }, { item: "Fullscreen" }, { item: "Separator" }, { item: "CloseWindow" }],
});

/** O que se vê de um plano (textos, teclas, vistos, ordem) — sem as acções. Dois planos iguais aqui dão o mesmo menu. */
export function planSignature(plan: NativeEntry[]): string {
  return JSON.stringify(plan, (_k, v: unknown) => (typeof v === "function" ? undefined : v));
}

let timer: ReturnType<typeof setTimeout> | null = null;
let installed = false;
let lastSig = "";
let last: { menus: () => TopMenu[]; run: (it: MenuItem) => void; tr?: (s: string) => string } | null = null;
let watching = false;

/** Pede a reconstrução do menu nativo (com pausa). No browser, no Linux e no Windows não faz nada. Só reconstrói
 *  quando o que se vê mudou: um texto, uma tecla ou um visto. */
export function scheduleNativeMenus(menus: () => TopMenu[], run: (it: MenuItem) => void, tr?: (s: string) => string): void {
  if (!nativeMenusAvailable()) return;
  last = { menus, run, tr };
  watchFrame();
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    const plan = planNativeMenus(menus(), "dxtutor IDE", run, tr);
    const sig = planSignature(plan);
    if (installed && sig === lastSig) return;
    installAppMenu(plan)
      .then(() => {
        lastSig = sig;
        if (!installed) document.body.classList.add("native-menus");
        installed = true;
      })
      .catch((e: unknown) => {
        /* a barra da janela continua: nunca uma app sem menus */
        console.warn("native menus:", e);
      });
  }, 80);
}

/* Os vistos (Barra lateral, Painel, Co-Dev, Zen…) mudam sem a barra da janela se redesenhar — o ⌘B só muda o
   `--side-w` no estilo do body. A barra do macOS não pergunta à app ao abrir um menu, por isso segue-se o que muda a
   moldura: o estilo do body (as larguras da shell) e as classes dele (as `lay-*` do layout). O plano refaz-se e o
   menu só se troca se algum visto ou texto mudou (arrastar um separador não troca nada). */
function watchFrame(): void {
  if (watching || typeof MutationObserver === "undefined") return;
  watching = true;
  new MutationObserver(() => {
    if (last) scheduleNativeMenus(last.menus, last.run, last.tr);
  }).observe(document.body, { attributes: true, attributeFilter: ["style", "class"] });
}
