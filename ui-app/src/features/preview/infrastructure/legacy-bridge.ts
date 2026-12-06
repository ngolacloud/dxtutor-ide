/* ═════════ feature `preview` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a app desktop (`DXR.root`, `DXR.info.os`), a paleta e o
   `CMD` dela. Lido NO ACTO (o desktop avalia depois). */

import type { WorkspacePort } from "../application/ports";

interface PalItem { l: string; d?: string; run: () => void }
interface Globals {
  DXR?: { root?: string; info?: { os?: string } };
  palette?: (pre: string, cfg: { ph?: string; items?: PalItem[] }) => void;
  CMD?: [string, string, () => unknown][];
}
const G = window as unknown as Globals;

export const workspacePort = (desktop: () => boolean): WorkspacePort => ({
  root: () => G.DXR?.root || null,
  desktop: () => desktop() && !!G.DXR,
});

export const os = (): string => G.DXR?.info?.os ?? "linux";

/** Acrescenta (ou substitui) uma entrada da paleta. */
export function paletteCommand(label: string, keys: string, run: () => void): void {
  const cmd = G.CMD;
  if (!cmd) return;
  const i = cmd.findIndex((c) => c[0] === label);
  if (i >= 0) cmd[i] = [label, keys, run];
  else cmd.push([label, keys, run]);
}

/** A paleta como lista de escolhas. */
export function pickFrom(title: string, items: { label: string; detail?: string; run: () => void }[]): void {
  G.palette?.("", { ph: title, items: items.map((i) => ({ l: i.label, d: i.detail, run: i.run })) });
}

/** As mensagens que as molduras mandam à app (o modo de design). Devolve como deixar de ouvir. */
export function listenFrames(handler: (e: MessageEvent) => void): () => void {
  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}
