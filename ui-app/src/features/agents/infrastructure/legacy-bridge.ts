/* ═════════ feature `agents` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a app desktop (`DXR.root`) e o `CMD` da paleta (a paleta
   em si vem por import — U7p19).
   Lido NO ACTO (o desktop avalia depois). */

import { palette } from "../../palette";
import type { WorkspacePort } from "../application/ports";

interface Globals {
  DXR?: { root?: string };
  CMD?: [string, string, () => unknown][];
}
const G = window as unknown as Globals;

export const desktopApp = (): boolean => !!G.DXR;

export const workspacePort: WorkspacePort = {
  root: () => G.DXR?.root || null,
};

/** Acrescenta (ou substitui) uma entrada da paleta. */
export function paletteCommand(label: string, keys: string, run: () => void): void {
  const cmd = G.CMD;
  if (!cmd) return;
  const i = cmd.findIndex((c) => c[0] === label);
  if (i >= 0) cmd[i] = [label, keys, run];
  else cmd.push([label, keys, run]);
}

/** A paleta como lista: resolve com o id escolhido, ou null se fechar sem escolha. */
export function pick(title: string, items: { id: string; label: string; detail?: string }[]): Promise<string | null> {
  return new Promise((res) => {
    let settled = false;
    const done = (v: string | null): void => { if (!settled) { settled = true; res(v); } };
    /* U7p19: a paleta vem por import; o que pode faltar é o overlay da moldura (uma página sem `#pal`) */
    if (!document.getElementById("pal")) { done(null); return; }
    palette("", { ph: title, items: items.map((i) => ({ l: i.label, d: i.detail, run: () => done(i.id) })) });
    const watch = setInterval(() => {
      if (settled) { clearInterval(watch); return; }
      const pal = document.getElementById("pal");
      if (!pal || !pal.classList.contains("show")) { clearInterval(watch); done(null); }
    }, 300);
  });
}
