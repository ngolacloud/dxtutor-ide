/* ═════════ zoom da janela, como no VS Code ═════════
   Ctrl+= (ou Ctrl++, o + do teclado numérico) aumenta, Ctrl+- diminui, Ctrl+0 repõe; Ctrl+roda do rato também. Cada
   nível é 20% (o `zoomLevel` do VS Code: factor 1,2^nível), de -5 a +8, e fica guardado. Aqui está a regra (pura, com
   o teclado e a roda como dados) e o controlador; quem aplica o factor é a casca: no desktop o zoom da webview
   (`platform/desktop/zoom.ts`). No browser nada disto se instala: o browser já faz zoom com as mesmas teclas. */

export const ZOOM_MIN = -5;
export const ZOOM_MAX = 8;

/** O factor de um nível (1 = 100%). */
export const zoomFactor = (level: number): number => Math.round(1.2 ** level * 1000) / 1000;

/** A percentagem de um nível, para mostrar. */
export const zoomPercent = (level: number): number => Math.round(zoomFactor(level) * 100);

export type ZoomAction = "in" | "out" | "reset";

/** A acção de uma tecla. Pela tecla escrita primeiro (num teclado português o «=» é Shift+0 e o «+» uma tecla própria),
 *  depois pela posição do teclado numérico. Nunca com Alt (o AltGr dá Ctrl+Alt). */
export function zoomKey(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey">): ZoomAction | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  if (e.key === "=" || e.key === "+" || e.code === "NumpadAdd") return "in";
  if (e.key === "-" || e.key === "_" || e.code === "NumpadSubtract") return "out";
  if (e.key === "0" || e.code === "Numpad0") return "reset";
  return null;
}

/** Pixels de roda por nível: um «clique» de uma roda dá 100 (ou 3 linhas); um touchpad soma pedaços pequenos. */
const WHEEL_NOTCH = 50;
const WHEEL_IDLE_MS = 250;

export interface ZoomDeps {
  /** aplica o factor (pode falhar: o nível volta atrás) */
  apply(factor: number): Promise<void> | void;
  load(): number;
  save(level: number): void;
  /** o nível mudou (para o indicador) */
  changed?(level: number): void;
  now?(): number;
}

export interface Zoom {
  level(): number;
  step(a: ZoomAction): Promise<void>;
  set(level: number): Promise<void>;
  /** a roda com Ctrl: `true` se mudou o nível */
  wheel(deltaY: number, deltaMode: number): Promise<boolean>;
}

export function makeZoom(d: ZoomDeps): Zoom {
  const clamp = (n: number): number => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(n)));
  let level = clamp(Number.isFinite(d.load()) ? d.load() : 0);
  let acc = 0, last = 0;
  const now = d.now ?? (() => Date.now());
  const set = async (n: number): Promise<void> => {
    const next = clamp(n);
    if (next === level) return;
    const before = level;
    level = next;
    try {
      await d.apply(zoomFactor(next));
    } catch {
      level = before;
      return;
    }
    d.save(level);
    d.changed?.(level);
  };
  return {
    level: () => level,
    set,
    step: (a) => set(a === "reset" ? 0 : level + (a === "in" ? 1 : -1)),
    async wheel(deltaY, deltaMode) {
      const t = now();
      if (t - last > WHEEL_IDLE_MS) acc = 0;
      last = t;
      acc += deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 800 : deltaY;
      if (Math.abs(acc) < WHEEL_NOTCH) return false;
      const up = acc < 0; // a roda para cima aproxima
      acc = 0;
      const before = level;
      await set(level + (up ? 1 : -1));
      return level !== before;
    },
  };
}
