/* ═════════ feature `jump` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a paleta (`palette`), o `CMD` dela, o `show` publicado dos
   separadores (o composto com a barra de acções), o `goPane` da shell e o `focusAgent` do Co-Dev (a conversa). Lido NO ACTO. */

interface PalItem { l: string; d?: string; ic?: string; match?: string; run: () => void }
interface Globals {
  palette?: (pre: string, cfg: { ph?: string; items?: PalItem[] }) => void;
  CMD?: [string, string, () => unknown][];
  show?: (id: string | null) => void;
  goPane?: (p: string) => void;
  focusAgent?: () => void;
}
const G = window as unknown as Globals;

/** Acrescenta (ou substitui) uma entrada da paleta. */
export function paletteCommand(label: string, keys: string, run: () => void): void {
  const cmd = G.CMD;
  if (!cmd) return;
  const i = cmd.findIndex((c) => c[0] === label);
  if (i >= 0) cmd[i] = [label, keys, run];
  else cmd.push([label, keys, run]);
}

/** A paleta como lista de escolhas; o filtro procura no título e no que o descreve (`match`). */
export function pickFrom(title: string, items: PalItem[]): void {
  G.palette?.("", { ph: title, items });
}

export const showTab = (id: string): void => G.show?.(id);
export const goPane = (p: string): void => G.goPane?.(p);
/** Mostra a conversa do Co-Dev (a faixa «Co-Devs» tem as issues à espera). */
export const focusCodev = (): void => G.focusAgent?.();
