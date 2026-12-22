/* ═════════ zoom da janela na app desktop (app/zoom.ts) ═════════
   O factor vai para a webview inteira (`set_webview_zoom` do Tauri: o mesmo zoom do browser, a disposição inteira
   cresce), as teclas e a roda são apanhadas na captura do documento antes de qualquer outro (também com o foco no
   terminal, como o VS Code), o nível fica no LS e volta ao arrancar. A paleta e o menu View ganham os três comandos
   e a barra de estado mostra o nível enquanto não for 100% (um clique repõe). */
import { makeZoom, zoomFactor, zoomKey, zoomPercent, type Zoom } from "../../app/zoom";
import { invoke } from "../tauri/core";
import { CMD } from "../../app/commands";
import { buildMenubar } from "../../features/menus";
import { registerActions } from "../../app/actions";
import { translator } from "../../app/i18n";
import { ZOOM_MESSAGES } from "./zoom-messages";
import type { AppMenu } from "../../app/ide-globals";

declare const MENUS: AppMenu[];

const KEY = "dx-zoom";
const t = translator(ZOOM_MESSAGES);

function load(): number {
  try {
    return Number(localStorage.getItem(KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function save(level: number): void {
  try {
    if (level) localStorage.setItem(KEY, String(level));
    else localStorage.removeItem(KEY);
  } catch {
    /* sem LS o zoom vale até fechar */
  }
}

function label(): string {
  const w = window.__TAURI__ as unknown as { webview?: { getCurrentWebview?: () => { label?: string } } } | undefined;
  return w?.webview?.getCurrentWebview?.().label ?? "main";
}

/** O factor em CSS (`--zoom`): o que tem medida do sistema (os semáforos do macOS) não cresce com a página, e o espaço
 *  que a barra lhes abre divide-se por ele (`body.frame-native`, shell.css). */
function cssZoom(factor: number): void {
  document.documentElement.style.setProperty("--zoom", String(factor));
}

function indicator(level: number): void {
  let el = document.getElementById("st-zoom");
  if (!level) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("button");
    el.className = "si";
    el.id = "st-zoom";
    el.dataset.action = "desktop:zoomReset";
    document.getElementById("st-lang")?.insertAdjacentElement("beforebegin", el);
  }
  const pct = zoomPercent(level);
  el.textContent = `${pct}%`;
  el.title = t("status", { pct });
}

export function installZoom(): Zoom {
  const zoom = makeZoom({
    apply: (factor) => invoke<void>("plugin:webview|set_webview_zoom", { label: label(), value: factor }),
    load,
    save,
    changed: (level) => {
      cssZoom(zoomFactor(level));
      indicator(level);
    },
  });
  // o nível guardado volta ao arrancar
  const saved = zoom.level();
  if (saved) {
    void invoke<void>("plugin:webview|set_webview_zoom", { label: label(), value: zoomFactor(saved) })
      .then(() => cssZoom(zoomFactor(saved)))
      .catch(() => {});
    indicator(saved);
  }
  document.addEventListener(
    "keydown",
    (e) => {
      const a = zoomKey(e);
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      void zoom.step(a);
    },
    true,
  );
  window.addEventListener(
    "wheel",
    (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
      void zoom.wheel(e.deltaY, e.deltaMode);
    },
    { capture: true, passive: false },
  );
  registerActions({ "desktop:zoomReset": { click: () => void zoom.step("reset") } });
  CMD.push([t("zoomIn"), "Ctrl+=", () => zoom.step("in")], [t("zoomOut"), "Ctrl+-", () => zoom.step("out")], [t("zoomReset"), "Ctrl+0", () => zoom.step("reset")]);
  const vm = MENUS.find((m) => m.t === "View");
  if (vm) {
    const ds = Object.getOwnPropertyDescriptor(vm, "items")!, g = () => (ds.get ? ds.get.call(vm) : ds.value);
    Object.defineProperty(vm, "items", {
      configurable: true,
      get: () => [...g(), { sep: 1 }, { l: t("menuIn"), k: "Ctrl+=", act: () => zoom.step("in") }, { l: t("menuOut"), k: "Ctrl+-", act: () => zoom.step("out") }, { l: t("menuReset"), k: "Ctrl+0", act: () => zoom.step("reset") }],
    });
    try {
      document.getElementById("menubar")!.innerHTML = "";
      buildMenubar();
    } catch {
      /* menubar ainda não montada */
    }
  }
  return zoom;
}
