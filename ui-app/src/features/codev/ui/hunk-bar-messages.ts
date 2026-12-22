/* Textos novos da barra de um bloco do Co-Dev no editor (sem par no motor de tradução): en + ptAO. Uma alteração com
   vários blocos só vai para o agente quando todos estão decididos: a barra diz quantos faltam, leva ao próximo e deixa
   decidir todos de uma vez (`hunk-overlay-view.ts`). */
import type { Messages } from "../../../app/i18n";

export const HUNK_BAR_MESSAGES = {
  en: {
    leftOne: "{state} — 1 more block of this change to decide",
    leftMany: "{state} — {n} more blocks of this change to decide",
    next: "Next block",
    acceptAll: "Accept all ({n})",
    rejectAll: "Reject all",
  },
  ptAO: {
    leftOne: "{state} — falta decidir 1 bloco desta alteração",
    leftMany: "{state} — faltam decidir {n} blocos desta alteração",
    next: "Próximo bloco",
    acceptAll: "Aceitar todos ({n})",
    rejectAll: "Rejeitar todos",
  },
} satisfies Messages<string>;
