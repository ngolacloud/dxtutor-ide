/* ═════════ feature `titlebar` — adaptador da janela ═════════
   A porta `FramePort` sobre o cliente IPC do plugin da janela (`platform/tauri/frame.ts`, o único
   sítio que nomeia os comandos dele). Aqui não há nada decidido: só tradução de chamadas. */

import { frameClient, hasFrame, type FrameClient } from "../../../platform/tauri/frame";
import type { FramePort } from "../application/ports";

export function tauriFrame(client: FrameClient = frameClient()): FramePort {
  return {
    available: hasFrame,
    minimize: () => client.minimize(),
    toggleMaximize: () => client.toggleMaximize(),
    close: () => client.close(),
    startDrag: () => client.startDragging(),
    startResize: (edge) => client.startResizeDragging(edge),
    maximized: () => client.isMaximized(),
    onGeometryChange: (handler) => client.onResize(handler),
    /* só o macOS: lá a janela abre com os semáforos do sistema por cima da barra (`src-tauri/tauri.macos.conf.json`) */
    nativeControls: () => typeof navigator !== "undefined" && /Mac OS X|Macintosh/.test(navigator.userAgent),
  };
}
