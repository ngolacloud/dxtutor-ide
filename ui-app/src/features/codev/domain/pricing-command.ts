/* ═══════════ Co-Dev — domínio: o `/pricing` (A2, conjunto 23) ═══════════
   `/pricing <contexto>` abre uma sessão de preço: o backend expande o comando no método (medir, perguntar uma vez,
   pesquisa marcada como tal, a conta do anfitrião, o documento da estimativa) e dá-lhe a ferramenta `pricing`. PURO.
   (O `domain/pricing.ts` é outra coisa: o preço dos MODELOS, para o custo da conversa.) */

/** Is this message the `/pricing` command? */
export function pricingCommand(text: string): boolean {
  return /^\/pricing(\s|$)/.test(text.trim());
}
