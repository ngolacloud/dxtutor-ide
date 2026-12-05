/* ═══════════ Co-Dev — domínio: o `/debug` (A1, conjunto 22) ═══════════
   `/debug <sintoma>` abre uma sessão de depuração: o backend expande o comando no método (reproduzir, hipóteses,
   o depurador real, a correcção, a prova) e dá-lhe a ferramenta `debug`. PURO. */

/** Is this message the `/debug` command? */
export function debugCommand(text: string): boolean {
  return /^\/debug(\s|$)/.test(text.trim());
}
