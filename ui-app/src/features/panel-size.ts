/* ═════════ dxtutor IDE — feature: a altura do painel inferior ═════════
   A régua no topo do painel (`#rsz-panel`): arrasta-se com o rato, um duplo clique maximiza e repõe, e com o foco nela as
   setas mudam a altura. A altura fica guardada nesta máquina. A `--panel-h` continua a ser a única verdade sobre estar
   aberto (`0px` é fechado, `features/shell.ts`); maximizado é a classe `panel-max` do body, que dá ao painel o espaço do
   editor pelo CSS (`shell.css`) — a altura pedida não muda e é a ela que se volta. */

import { LS } from "../app/store/storage";

export const PANEL_DEFAULT = 230;
export const PANEL_MIN = 100;
/** Largado abaixo disto, o painel fecha. */
export const PANEL_CLOSE = 60;
/** O que fica sempre à vista do editor com o painel aberto (maximizado é outra coisa). */
const EDITOR_MIN = 120;
const STEP = 24;
const KEY = "panelH";

const root = (): HTMLElement => document.body;
const setVar = (px: number): void => root().style.setProperty("--panel-h", `${px}px`);
const watchers = new Set<() => void>();
const changed = (): void => watchers.forEach((f) => f());
/** Avisa quando o painel passa a maximizado ou deixa de o estar. */
export const onPanelMax = (f: () => void): void => { watchers.add(f); };

/** O mais alto que a régua o deixa ficar nesta janela. */
function tallest(): number {
  const p = document.getElementById("panel")?.getBoundingClientRect(), tabs = document.getElementById("tabs")?.getBoundingClientRect();
  const room = p && tabs && p.bottom > tabs.bottom ? p.bottom - tabs.bottom : innerHeight - 100;
  return Math.max(PANEL_MIN, Math.round(room - EDITOR_MIN));
}
const fit = (px: number, max = tallest()): number => Math.min(max, Math.max(PANEL_MIN, Math.round(px)));

/** A altura com que o painel abre: a última que a pessoa escolheu, se couber. */
export function panelHeight(): number {
  const h = LS.get<unknown>(KEY, PANEL_DEFAULT);
  return fit(typeof h === "number" && Number.isFinite(h) ? h : PANEL_DEFAULT);
}
function keep(px: number): void {
  const h = fit(px);
  setVar(h);
  LS.set(KEY, h);
}

export const panelMaximized = (): boolean => root().classList.contains("panel-max");
export function maximizePanel(on: boolean): void {
  if (panelMaximized() === on) return;
  root().classList.toggle("panel-max", on);
  changed();
}

/** Liga a régua `el`. `close` fecha o painel (é da shell). */
export function bindPanelHandle(el: HTMLElement, close: () => void): void {
  const say = (): void => {
    el.setAttribute("aria-valuemin", String(PANEL_MIN));
    el.setAttribute("aria-valuemax", String(tallest()));
    el.setAttribute("aria-valuenow", String(panelMaximized() ? tallest() : panelHeight()));
  };
  el.addEventListener("focus", say);
  el.addEventListener("dblclick", () => maximizePanel(!panelMaximized()));
  el.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? STEP * 4 : STEP;
    if (e.key === "ArrowUp") keep(panelHeight() + step);
    else if (e.key === "ArrowDown") { if (panelMaximized()) maximizePanel(false); else keep(panelHeight() - step); }
    else if (e.key === "Home") { maximizePanel(false); keep(PANEL_MIN); }
    else if (e.key === "End") maximizePanel(true);
    else if (e.key === "Enter") maximizePanel(!panelMaximized());
    else return;
    e.preventDefault();
    say();
  });
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // não selecciona texto; o foco dá-se à mão
    el.focus({ preventScroll: true });
    const y0 = e.clientY, start = document.getElementById("panel")!.getBoundingClientRect().height || panelHeight(), max = tallest();
    let want = start, moved = false, frame = 0;
    /* fora do elemento e da janela o arrasto continua a ser da régua */
    el.setPointerCapture?.(e.pointerId);
    const draw = (): void => { frame = 0; setVar(fit(want, max)); };
    const move = (ev: PointerEvent): void => {
      if (!moved && Math.abs(ev.clientY - y0) < 3) return; // um clique (ou o duplo clique) não é um arrasto
      if (!moved) { moved = true; el.classList.add("drag"); }
      want = start + y0 - ev.clientY;
      maximizePanel(false);
      if (!frame) frame = requestAnimationFrame(draw); // uma medida do editor e do terminal por imagem, não por movimento
    };
    const end = (ev: PointerEvent): void => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      el.classList.remove("drag");
      if (frame) cancelAnimationFrame(frame);
      if (!moved) return;
      if (ev.type === "pointerup" && want < PANEL_CLOSE) { setVar(panelHeight()); close(); return; }
      keep(want);
      say();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  });
}
