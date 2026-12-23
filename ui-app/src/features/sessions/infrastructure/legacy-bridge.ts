/* ═════════ feature `sessions` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a app desktop (`DXR.root`) e o ramo em uso na pasta
   principal (do `gitStore`, que o git do desktop mantém). Lido NO ACTO. */

import { gitStore } from "../../../app/store/git";

interface Globals {
  DXR?: { root?: string };
}
const G = window as unknown as Globals;

/** A pasta aberta na app desktop (`null`: nenhuma, ou o browser). */
export const desktopRoot = (): string | null => G.DXR?.root || null;

/** O ramo da pasta principal; vazio sem repositório («no git» é o que o desktop escreve sem git). */
export const currentBranch = (): string => {
  const b = gitStore.branch;
  return b === "no git" ? "" : b;
};
