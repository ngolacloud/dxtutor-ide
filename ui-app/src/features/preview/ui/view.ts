/* ═════════ feature `preview` — ui: o separador e a camada das molduras ═════════
   O separador desenha no `#ebody` a barra (endereço, recarregar, abrir no browser) e um espaço vazio; a moldura vive
   numa camada (`#pv-layer`) dentro da `.ebody`, posta por cima desse espaço. Porquê: o `#ebody` é esvaziado a cada
   troca de separador, e uma moldura que sai do documento perde a página (o estado de um servidor de desenvolvimento,
   o HMR). Na camada ela fica carregada e só se esconde. Uma moldura por separador. Texto por `textContent`.
   O modo de design (fase 9): depois de cada carga a vista pergunta à moldura se o inspector da app lá está
   (`hello` → `ready`); só então o «◎» se liga. Armado, a moldura destaca o elemento sob o rato e o clique devolve-o
   (`pick`); a vista só aceita mensagens cuja origem é a PRÓPRIA moldura (`event.source`). */

import type { PreviewService, PreviewTab } from "../application/preview-service";
import type { PreviewError } from "../domain/url";
import { designCommand, parseDesignMessage, type DesignCommand, type PickedElement } from "../domain/design";
import { captureBox, type Box } from "../domain/capture";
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
  /** o inspector da app respondeu nesta carga (o modo de design pode armar) */
  design: boolean;
  /** armado: à espera de um clique na página */
  picking: boolean;
}

/** O modo de design: ouvir as molduras e o que fazer com o elemento escolhido. Sem ele, o «◎» não aparece. */
export interface DesignHooks {
  listen(handler: (e: MessageEvent) => void): () => void;
  pick(tabId: string, element: PickedElement): void;
  /** a captura de uma região (fase 9b): `box` em píxeis CSS do webview, `viewport` a largura dele. Sem ela (ou com
   *  `canCapture` falso: o browser) o «▭» não aparece. */
  capture?(tabId: string, box: Box, viewport: number): Promise<void>;
  canCapture?(): boolean;
}

/** Dois quadros: o que a camada de selecção tapava sai do ecrã antes da fotografia. */
const twoFrames = (): Promise<void> =>
  new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function makePreviewView(svc: PreviewService, t: T, design?: DesignHooks) {
  const frames = new Map<string, Frame>();
  let active: string | null = null;
  let slot: HTMLElement | null = null;
  let bar: { input: HTMLInputElement; err: HTMLElement; pick: HTMLButtonElement | null; shot: HTMLButtonElement | null; hint: HTMLElement } | null = null;
  /** a captura em curso: a camada de selecção por cima da moldura do separador `id` */
  let drawing: { id: string; layer: HTMLElement } | null = null;
  let shooting = false;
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
    f = { wrap, iframe, note, nonce: -1, design: false, picking: false };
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
      f.design = false;
      f.picking = false;
      f.iframe.onload = () => {
        svc.loaded(tab.id, n);
        /* uma página nova (ou a mesma recarregada): o inspector volta a ser perguntado */
        f.design = false;
        f.picking = false;
        send(f, "hello");
        refreshBar();
      };
      f.iframe.src = tab.url;
      refreshBar();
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
    const f = frames.get(tab.id);
    const ready = !!f && f.design && tab.state === "shown";
    const picking = ready && !!f?.picking;
    if (bar.pick) {
      bar.pick.disabled = !ready;
      bar.pick.title = !ready ? t("designOff") : picking ? t("designCancel") : t("designTitle");
      bar.pick.classList.toggle("on", picking);
      bar.pick.setAttribute("aria-pressed", String(picking));
    }
    bar.hint.textContent = picking ? t("designPicking") : "";
    bar.hint.hidden = !picking;
    if (bar.shot) {
      const can = !!f && tab.state === "shown" && !shooting;
      const on = drawing?.id === tab.id;
      bar.shot.disabled = !can;
      bar.shot.title = shooting ? t("shotBusy") : can ? (on ? t("shotCancel") : t("shotTitle")) : t("shotOff");
      bar.shot.classList.toggle("on", on);
      bar.shot.setAttribute("aria-pressed", String(on));
    }
  }

  function stopDrawing(): void {
    if (!drawing) return;
    drawing.layer.remove();
    drawing = null;
    refreshBar();
  }

  /** Desenha a região por cima da moldura (no documento da app: a página não recebe estes cliques). Um clique sem
   *  arrastar captura a moldura inteira; Esc cancela. */
  function startDrawing(id: string): void {
    const f = frames.get(id);
    if (!f || !design?.capture) return;
    if (drawing) {
      const same = drawing.id === id;
      stopDrawing();
      if (same) return;
    }
    arm(id, false);
    const layer = el("div", "pv-region");
    layer.tabIndex = -1;
    const sel = el("div", "pv-sel");
    sel.hidden = true;
    const tip = el("div", "pv-region-tip", t("shotDrawing"));
    layer.append(sel, tip);
    f.wrap.append(layer);
    drawing = { id, layer };
    let start: { x: number; y: number } | null = null;
    const local = (e: MouseEvent) => {
      const r = layer.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    layer.onmousedown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      start = { x: e.clientX, y: e.clientY };
      tip.hidden = true;
    };
    layer.onmousemove = (e) => {
      if (!start) return;
      const r = layer.getBoundingClientRect();
      const a = { x: start.x - r.left, y: start.y - r.top };
      const b = local(e);
      sel.hidden = false;
      sel.style.left = `${Math.min(a.x, b.x)}px`;
      sel.style.top = `${Math.min(a.y, b.y)}px`;
      sel.style.width = `${Math.abs(b.x - a.x)}px`;
      sel.style.height = `${Math.abs(b.y - a.y)}px`;
    };
    layer.onmouseup = (e) => {
      if (!start || e.button !== 0) return;
      const fr = f.iframe.getBoundingClientRect();
      const box = captureBox(start, { x: e.clientX, y: e.clientY }, { x: fr.left, y: fr.top, width: fr.width, height: fr.height });
      start = null;
      stopDrawing();
      void shoot(id, box);
    };
    layer.onkeydown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        stopDrawing();
      }
    };
    layer.focus();
    refreshBar();
  }

  async function shoot(id: string, box: Box): Promise<void> {
    if (!design?.capture || shooting) return;
    shooting = true;
    refreshBar();
    try {
      await twoFrames();
      await design.capture(id, box, document.documentElement.clientWidth);
    } finally {
      shooting = false;
      refreshBar();
    }
  }

  /** Uma ordem à moldura. O destino é `*`: a ordem não leva nada e a página pode ter mudado de origem. */
  function send(f: Frame, cmd: DesignCommand): void {
    try {
      f.iframe.contentWindow?.postMessage(designCommand(cmd), "*");
    } catch {
      /* a moldura foi-se */
    }
  }

  function arm(id: string, on: boolean): void {
    const f = frames.get(id);
    if (!f || !f.design) return;
    if (f.picking === on) return;
    f.picking = on;
    send(f, on ? "arm" : "disarm");
    if (on) f.iframe.focus();
    refreshBar();
  }

  /** Pára de escolher em todas as molduras menos a `keep`. */
  function disarmOthers(keep: string | null): void {
    for (const [id, f] of frames) if (id !== keep && f.picking) arm(id, false);
  }

  if (design) {
    design.listen((e) => {
      let id: string | null = null;
      let f: Frame | null = null;
      for (const [k, v] of frames) {
        if (e.source && v.iframe.contentWindow === e.source) {
          id = k;
          f = v;
          break;
        }
      }
      if (!id || !f) return;
      const m = parseDesignMessage(e.data);
      if (!m) return;
      if (m.kind === "ready") {
        f.design = true;
      } else if (m.kind === "cancel") {
        f.picking = false;
      } else if (m.kind === "pick") {
        /* só conta um clique que a app pediu: uma página não põe nada no compositor por iniciativa dela */
        if (!f.picking) return;
        f.picking = false;
        design.pick(id, m.element);
      }
      refreshBar();
    });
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
    let pick: HTMLButtonElement | null = null;
    let shot: HTMLButtonElement | null = null;
    if (design) {
      pick = button("pv-design", t("design"), t("designOff"), () => {
        stopDrawing();
        arm(id, !frames.get(id)?.picking);
      });
      pick.disabled = true;
      top.append(pick);
      if (design.capture && (design.canCapture?.() ?? true)) {
        shot = button("pv-shot", t("shot"), t("shotOff"), () => startDrawing(id));
        shot.disabled = true;
        top.append(shot);
      }
    }
    const err = el("div", "pv-err");
    err.hidden = true;
    const hint = el("div", "pv-hint");
    hint.hidden = true;
    const space = el("div", "pv-slot");
    space.title = t("limitNav");
    root.append(top, err, hint, space);
    host.append(root);
    active = id;
    slot = space;
    bar = { input, err, pick, shot, hint };
    disarmOthers(id);
    if (drawing && drawing.id !== id) stopDrawing();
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
      disarmOthers(null);
      stopDrawing();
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
    if (drawing?.id === id) stopDrawing();
    f.iframe.src = "about:blank";
    f.wrap.remove();
    frames.delete(id);
    if (active === id) sync(null);
  }

  /** H7: a moldura do separador `id` à vista (píxeis CSS do webview) e a largura dele, para a fotografia que o Co-Dev
   *  pediu; `null` quando não se vê (outro separador, escondida, sem tamanho). */
  function frameBox(id: string): { box: Box; viewport: number } | null {
    const f = frames.get(id);
    if (!f || active !== id || f.wrap.hidden || f.iframe.hidden) return null;
    const r = f.iframe.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    const box = { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
    return { box, viewport: document.documentElement.clientWidth };
  }

  return {
    mount, sync, drop, place, frameBox,
    arm: (id: string, on: boolean) => arm(id, on),
    capture: (id: string) => startDrawing(id),
    /** dois quadros (o que a pintura ainda deve ao ecrã) */
    settle: twoFrames,
  };
}
