/* ═════════ feature `jump` — legacy bridge ═════════
   O que a feature lê de fora: o `CMD` da paleta (do store), o `show` dos separadores (o composto com a barra de acções)
   e o `focusAgent` do Co-Dev (a conversa), pelo registo, no acto. Já nada vem do `window` (U7p26a do ADR-0011).
   A paleta (U7p19) e o `goPane` da shell (U7p17) já não vêm do `window`: avaliam antes desta feature e entram por import. */

import { services } from "../../../app/services";
import { goPane as shellGoPane } from "../../shell";

import { palette } from "../../palette";
import type { PalItem } from "../../palette";

/** Acrescenta (ou substitui) uma entrada da paleta. */
export { setCommand as paletteCommand } from "../../../app/store/commands";

/** A paleta como lista de escolhas; o filtro procura no título e no que o descreve (`match`). */
export function pickFrom(title: string, items: PalItem[]): void {
  palette("", { ph: title, items });
}

export const showTab = (id: string): void => services.tabs?.show(id);
export const goPane = (p: string): void => shellGoPane(p);
/** Mostra a conversa do Co-Dev (a faixa «Co-Devs» tem as issues à espera). */
export const focusCodev = (): void => services.codev?.focusAgent();
