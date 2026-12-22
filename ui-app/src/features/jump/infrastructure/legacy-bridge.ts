/* ═════════ feature `jump` — legacy bridge ═════════
   O ÚNICO ficheiro da feature que toca em `window` (A8): o `CMD` da paleta, o `show` publicado dos separadores (o
   composto com a barra de acções) e o `focusAgent` do Co-Dev (a conversa). Lido NO ACTO.
   A paleta (U7p19) e o `goPane` da shell (U7p17) já não vêm do `window`: avaliam antes desta feature e entram por import. */

import { services } from "../../../app/services";
import { goPane as shellGoPane } from "../../shell";

import { palette } from "../../palette";
import type { PalItem } from "../../palette";

interface Globals {
  CMD?: [string, string, () => unknown][];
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
  palette("", { ph: title, items });
}

export const showTab = (id: string): void => services.tabs?.show(id);
export const goPane = (p: string): void => shellGoPane(p);
/** Mostra a conversa do Co-Dev (a faixa «Co-Devs» tem as issues à espera). */
export const focusCodev = (): void => G.focusAgent?.();
