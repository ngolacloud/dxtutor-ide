/* ═════════ feature `titlebar` — portas do caso de uso ═════════ */
import type { ControlId, FrameEdge } from "../domain/controls";

export interface FramePort {
  /** há janela própria para controlar (app desktop)? */
  available(): boolean;
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  /** começa a arrastar a janela (o gestor de janelas fica com o ponteiro) */
  startDrag(): Promise<void>;
  startResize(edge: FrameEdge): Promise<void>;
  maximized(): Promise<boolean>;
  /** a janela mudou de tamanho ou de sítio; devolve quem cancela */
  onGeometryChange(handler: () => void): Promise<() => void>;
  /** o sistema desenha os controlos da janela (os semáforos do macOS sobre a barra, `tauri.macos.conf.json`) */
  nativeControls?(): boolean;
}

export interface FrameView {
  /** mostra os controlos e as pegas (só se chama no desktop) */
  mount(maximized: boolean): void;
  /** o estado mudou: o ícone do meio e as pegas acompanham */
  setMaximized(maximized: boolean): void;
  /** os controlos são do sistema: só se abre espaço para eles na barra (sem botões nem pegas nossas) */
  mountNative?(): void;
}

export interface FrameDeps {
  frame: FramePort;
  view: FrameView;
  notifier: { toast(message: string): void };
  copy: (key: "failed", params?: Record<string, string | number>) => string;
}

export type { ControlId, FrameEdge };
