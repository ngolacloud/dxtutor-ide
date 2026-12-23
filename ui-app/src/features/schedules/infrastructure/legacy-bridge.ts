/* ═════════ feature `schedules` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a pasta aberta da app desktop (`DXR.root`) e o `CMD` da
   paleta. Lido NO ACTO (o desktop avalia depois). */
import type { WorkspacePort } from "../application/ports";

interface Globals {
  DXR?: { root?: string };
}
const G = window as unknown as Globals;

export const workspacePort: WorkspacePort = { root: () => G.DXR?.root || null };

/** Acrescenta (ou substitui) uma entrada da paleta. */
export { setCommand as paletteCommand } from "../../../app/store/commands";
