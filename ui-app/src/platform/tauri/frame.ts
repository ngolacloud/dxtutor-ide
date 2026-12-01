/* ═════════ cliente IPC da janela da app (plugin do Tauri) ═════════
   As operações da janela — minimizar, maximizar/restaurar, fechar, arrastar pela barra de título e
   redimensionar por uma aresta — são comandos do plugin embutido do Tauri (`plugin:window|…`), não
   comandos nossos: não entram na matriz de IPC. As permissões estão em
   `src-tauri/capabilities/default.json` (`core:window:allow-*`).

   Este é o ÚNICO ficheiro que escreve os nomes desses comandos: a feature `titlebar` fala com ele
   pelo adaptador dela (a subárvore de uma feature não pode nomear o global da página — A8).
   `label: null` = a janela que invoca. */

import { invoke, isDesktop, listen, type Invoker } from "./core";

/** A aresta (ou o canto) por onde o redimensionamento começa — os nomes do `ResizeDirection` do Tauri. */
export type FrameEdge = "North" | "South" | "East" | "West" | "NorthEast" | "NorthWest" | "SouthEast" | "SouthWest";

export interface FrameClient {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  startDragging(): Promise<void>;
  startResizeDragging(edge: FrameEdge): Promise<void>;
  isMaximized(): Promise<boolean>;
  /** Ecrã inteiro (o modo «Full Screen» do layout). */
  isFullscreen(): Promise<boolean>;
  setFullscreen(on: boolean): Promise<void>;
  /** O `tauri://resize` da janela (mover e redimensionar); devolve quem cancela a subscrição. */
  onResize(handler: () => void): Promise<() => void>;
}

const cmd = (name: string): string => `plugin:window|${name}`;

export function frameClient(inv: Invoker = invoke): FrameClient {
  const call = (name: string, args?: Record<string, unknown>): Promise<void> =>
    inv<void>(cmd(name), { label: null, ...(args ?? {}) }).then(() => undefined);
  return {
    minimize: () => call("minimize"),
    toggleMaximize: () => call("toggle_maximize"),
    close: () => call("close"),
    startDragging: () => call("start_dragging"),
    /* o `setter!` do plugin recebe o valor em `value` (PascalCase, como o enum do Rust) */
    startResizeDragging: (edge) => call("start_resize_dragging", { value: edge }),
    isMaximized: () => inv<boolean>(cmd("is_maximized"), { label: null }),
    isFullscreen: () => inv<boolean>(cmd("is_fullscreen"), { label: null }),
    setFullscreen: (on) => call("set_fullscreen", { value: on }),
    onResize: (handler) => listen("tauri://resize", () => handler()),
  };
}

/** Há janela própria para controlar (app desktop)? No browser não há. */
export const hasFrame = (): boolean => isDesktop();
