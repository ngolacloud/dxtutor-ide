/* ═════════ feature `schedules` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a pasta aberta da app desktop (`DXR.root`) e o `CMD` da
   paleta. Lido NO ACTO (o desktop avalia depois). */
import type { WorkspacePort } from "../application/ports";

interface Globals {
  DXR?: { root?: string };
  CMD?: [string, string, () => unknown][];
}
const G = window as unknown as Globals;

export const workspacePort: WorkspacePort = { root: () => G.DXR?.root || null };

/** Acrescenta (ou substitui) uma entrada da paleta. */
export function paletteCommand(label: string, keys: string, run: () => void): void {
  const cmd = G.CMD;
  if (!cmd) return;
  const i = cmd.findIndex((c) => c[0] === label);
  if (i >= 0) cmd[i] = [label, keys, run];
  else cmd.push([label, keys, run]);
}
