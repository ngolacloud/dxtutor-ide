/* ═════════ feature `preview` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a app desktop (`DXR.root`, `DXR.info.os`), lida NO ACTO
   (o desktop avalia depois). A paleta já não vem do `window` (U7p19): lê-se do registo. */

import { services } from "../../../app/services";
import type { WorkspacePort } from "../application/ports";

interface Globals {
  DXR?: { root?: string; info?: { os?: string } };
}
const G = window as unknown as Globals;

export const workspacePort = (desktop: () => boolean): WorkspacePort => ({
  root: () => G.DXR?.root || null,
  desktop: () => desktop() && !!G.DXR,
});

export const os = (): string => G.DXR?.info?.os ?? "linux";

/** Acrescenta (ou substitui) uma entrada da paleta. */
export { setCommand as paletteCommand } from "../../../app/store/commands";

/** A paleta como lista de escolhas. */
export function pickFrom(title: string, items: { label: string; detail?: string; run: () => void }[]): void {
  services.palette?.open("", { ph: title, items: items.map((i) => ({ l: i.label, d: i.detail, run: i.run })) });
}

/** As mensagens que as molduras mandam à app (o modo de design). Devolve como deixar de ouvir. */
export function listenFrames(handler: (e: MessageEvent) => void): () => void {
  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}
