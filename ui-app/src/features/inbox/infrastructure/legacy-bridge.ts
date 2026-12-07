/* ═════════ feature `inbox` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): a paleta (`CMD`). Lido NO ACTO. */

interface Globals {
  CMD?: [string, string, () => unknown][];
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
