/* ═════════ feature `sessions` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a app desktop (`DXR.root`) e o ramo em uso na pasta
   principal (`BRANCH`, que o git do desktop mantém). Lido NO ACTO. */

interface Globals {
  DXR?: { root?: string };
  BRANCH?: string;
}
const G = window as unknown as Globals;

/** A pasta aberta na app desktop (`null`: nenhuma, ou o browser). */
export const desktopRoot = (): string | null => G.DXR?.root || null;

/** O ramo da pasta principal; vazio sem repositório («no git» é o que o desktop escreve sem git). */
export const currentBranch = (): string => {
  const b = G.BRANCH || "";
  return b === "no git" ? "" : b;
};
