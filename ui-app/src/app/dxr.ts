/* ═════════ dxtutor IDE — a porta do desktop, tipada ═════════
   O `DXR` é o único nome que a app publica no window (ADR-0011, U7p27): nasce no `platform/desktop/context.ts`, só na app
   Tauri e depois das features. Por isso lê-se sempre no acto, por aqui, e nunca ao avaliar um módulo. */
import type { Desktop } from "../platform/desktop/types";

/** O desktop, ou `undefined` no browser. */
export const dxr = (): Desktop | undefined => window.DXR as Desktop | undefined;
