/* ═════════ dxtutor IDE — arrastar um caminho do workspace (fase 8) ═════════
   O tipo de dados que o explorador põe num arrastar (um ficheiro ou uma pasta, pela chave do workspace) e quem o
   recebe lê. Um tipo próprio, para nunca se confundir com texto nem com ficheiros do sistema arrastados de fora. */

export const PATH_DRAG = "application/x-dxtutor-path";

/** A etiqueta de um ramo no Commit Graph (ADR-0018 G3): viaja o nome do ramo. */
export const BRANCH_DRAG = "application/x-dxtutor-branch";

/** O que viaja: a chave do workspace (o caminho absoluto, como o `FS` o guarda) e se é uma pasta. */
export interface PathDrag {
  key: string;
  dir: boolean;
}

export const pathDragData = (d: PathDrag): string => JSON.stringify({ key: d.key, dir: d.dir });

/** Lê o que veio num arrastar; null se não for um caminho válido. */
export function parsePathDrag(s: string | null | undefined): PathDrag | null {
  if (!s) return null;
  try {
    const v = JSON.parse(s) as Partial<PathDrag>;
    if (typeof v.key !== "string" || !v.key || v.key.includes("\0")) return null;
    return { key: v.key, dir: v.dir === true };
  } catch {
    return null;
  }
}
