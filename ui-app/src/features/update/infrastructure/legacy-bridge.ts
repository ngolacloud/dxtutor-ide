/* ═════════ feature `update` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a pasta aberta da app desktop (`DXR.root`), onde fica a
   linha de auditoria de uma instalação. Lido NO ACTO. */

interface Globals {
  DXR?: { root?: string };
}
const G = window as unknown as Globals;

export const openRoot = (): string | null => G.DXR?.root || null;
