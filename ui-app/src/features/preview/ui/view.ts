/* ═════════ feature `preview` — ui: o separador e a camada das molduras ═════════
   O separador desenha no `#ebody` a barra (endereço, recarregar, abrir no browser) e um espaço vazio; a moldura vive
   numa camada (`#pv-layer`) dentro da `.ebody`, posta por cima desse espaço. Porquê: o `#ebody` é esvaziado a cada
   troca de separador, e uma moldura que sai do documento perde a página (o estado de um servidor de desenvolvimento,
   o HMR). Na camada ela fica carregada e só se esconde. Uma moldura por separador. Texto por `textContent`. */

import type { PreviewService, PreviewTab } from "../application/preview-service";
import type { PreviewError } from "../domain/url";
import type { PreviewKey } from "./messages";

type T = (k: PreviewKey, p?: Record<string, string | number>) => string;

const ERR: Record<PreviewError, PreviewKey> = {
  empty: "errEmpty",
  scheme: "errScheme",
  credentials: "errCredentials",
  host: "errHost",
  port: "errPort",
  invalid: "errInvalid",
};

interface Frame {
  wrap: HTMLDivElement;
  iframe: HTMLIFrameElement;
  note: HTMLDivElement;
  /** a navegação que a moldura carregou por último (-1 = nenhuma) */
  nonce: number;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function makePreviewView(svc: PreviewService, t: T) {
  const frames = new Map<string, Frame>();
  let active: string | null = null;
  let slot: HTMLElement | null = null;
  let bar: { input: HTMLInputElement; err: HTMLElement } | null = null;
  let ro: ResizeObserver | null = null;

  const ebody = (): HTMLElement | null => document.getElementById("ebody")?.parentElement ?? null;

  function layer(): HTMLElement | null {
    const host = ebody();
    if (!host) return null;
    let l = document.getElementById("pv-layer");
    if (!l || l.parentElement !== host) {
      l?.remove();
      l = el("div", "pv-layer");
      l.id = "pv-layer";
      l.hidden = true;
      host.append(l);
      for (const f of frames.values()) l.append(f.wrap);
    }
    return l;
  }

  function frameOf(id: string): Frame {
    let f = frames.get(id);
    if (f) return f;
    const wrap = el("div", "pv-frame");
    wrap.dataset.tab = id;
    const iframe = el("iframe", "pv-iframe");
    /* a página é de outra origem (outra porta): não chega ao documento da app; sem janelas novas nem descargas */
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-modals");
    iframe.setAttribute("referrerpolicy", "no-referrer");
    iframe.title = t("tab");
    const note = el("div", "pv-note");
    wrap.append(iframe, note);
    f = { wrap, iframe, note, nonce: -1 };
    frames.set(id, f);
    layer()?.append(wrap);
    return f;
  }

  /** Põe a moldura do separador no estado dele (carrega quando a navegação mudou). */
  function paint(tab: PreviewTab): void {
    const f = frameOf(tab.id);
    const showFrame = (tab.state === "loading" || tab.state === "shown") && !!tab.url;
    if (showFrame && f.nonce !== tab.nonce && tab.url) {
      const n = tab.nonce;
      f.nonce = n;
      f.iframe.onload = () => svc.loaded(tab.id, n);
      f.iframe.src = tab.url;
    }
    f.iframe.hidden = !showFrame;
    const msg =
      tab.state === "empty" ? t("empty")
      : tab.state === "checking" ? t("checking", { port: tab.port ?? "" })
      : tab.state === "down" ? t("down", { port: tab.port ?? "" })
      : tab.state === "loading" ? t("loading", { label: tab.label })
      : "";
    f.note.textContent = msg;
    f.note.hidden = !msg;
    f.note.classList.toggle("pv-over", tab.state === "loading");
  }

  /** A camada por cima do espaço do separador à vista; escondida quando não há separador de pré-visualização. */
  function place(): void {
    const l = layer();
    if (!l) return;
    const tab = active ? svc.get(active) : null;
    if (!tab || !slot || !slot.isConnected) {
      l.hidden = true;
      return;
    }
    const host = l.parentElement as HTMLElement;
    const r = slot.getBoundingClientRect();
    const h = host.getBoundingClientRect();
    l.style.top = `${r.top - h.top}px`;
    l.style.left = `${r.left - h.left}px`;
    l.style.width = `${r.width}px`;
    l.style.height = `${r.height}px`;
    l.hidden = r.width === 0 || r.height === 0;
    for (const [id, f] of frames) f.wrap.hidden = id !== tab.id;
    paint(tab);
  }

  function refreshBar(): void {
    const tab = active ? svc.get(active) : null;
    if (!tab || !bar) return;
    if (document.activeElement !== bar.input) bar.input.value = tab.label || "";
    bar.err.textContent = tab.error ? t(ERR[tab.error]) : "";
    bar.err.hidden = !tab.error;
  }

  svc.onChange(() => {
    for (const id of [...frames.keys()]) if (!svc.has(id)) drop(id);
    refreshBar();
    place();
  });

  function button(cls: string, label: string, title: string, run: () => void): HTMLButtonElement {
    const b = el("button", `mini ${cls}`, label);
    b.title = title;
    b.type = "button";
    b.onclick = run;
    return b;
  }

  /** Desenha o separador `id` no `host` (o `#ebody`). */
  function mount(id: string, host: HTMLElement): void {
    const tab = svc.get(id);
    host.replaceChildren();
    if (!tab) return;
    const root = el("div", "pv");
    const top = el("form", "pv-bar");
    const input = el("input", "inp pv-url");
    input.placeholder = t("placeholder");
    input.title = t("address");
    input.spellcheck = false;
    input.value = tab.label;
    top.onsubmit = (e) => {
      e.preventDefault();
      svc.navigate(id, input.value);
    };
    top.append(
      button("pv-reload", "⟳", t("reload"), () => svc.reload(id)),
      input,
      button("pv-go", t("go"), t("go"), () => svc.navigate(id, input.value)),
      button("pv-ext", "↗", t("external"), () => svc.openExternal(id)),
    );
    const err = el("div", "pv-err");
    err.hidden = true;
    const space = el("div", "pv-slot");
    space.title = t("limitNav");
    root.append(top, err, space);
    host.append(root);
    active = id;
    slot = space;
    bar = { input, err };
    ro?.disconnect();
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => place());
      ro.observe(space);
    }
    refreshBar();
    place();
    if (tab.state === "empty") input.focus();
  }

  /** O separador à vista mudou: a camada só aparece por cima de um separador de pré-visualização. */
  function sync(current: string | null): void {
    if (current && svc.has(current) && current === active && slot?.isConnected) {
      place();
      return;
    }
    if (!current || !svc.has(current)) {
      active = null;
      slot = null;
      bar = null;
      ro?.disconnect();
      ro = null;
      place();
    }
  }

  function drop(id: string): void {
    const f = frames.get(id);
    if (!f) return;
    f.iframe.src = "about:blank";
    f.wrap.remove();
    frames.delete(id);
    if (active === id) sync(null);
  }

  return { mount, sync, drop, place };
}
