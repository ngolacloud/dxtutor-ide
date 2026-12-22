/* ═════════ feature `inbox` — legacy bridge ═════════
   O que a feature lê de fora: a paleta (o `CMD` do store desde a U7p26a do ADR-0011; já nada vem do `window`). */

/** Acrescenta (ou substitui) uma entrada da paleta. */
export { setCommand as paletteCommand } from "../../../app/store/commands";
