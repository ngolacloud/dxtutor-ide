/* Textos novos da barra de um bloco do Co-Dev no editor (sem par no motor de tradução): en + ptAO. Uma alteração com
   vários blocos só vai para o agente quando todos estão decididos: a barra diz quantos faltam, leva ao próximo (ou diz que já
   não se pode mostrar) e deixa decidir todos, ou o resto, de uma vez (`hunk-overlay-view.ts`). */
import type { Messages } from "../../../app/i18n";

export const HUNK_BAR_MESSAGES = {
  en: {
    leftOne: "{state} — 1 more block of this change to decide",
    leftMany: "{state} — {n} more blocks of this change to decide",
    next: "Next block",
    acceptAll: "Accept all ({n})",
    rejectAll: "Reject all",
    acceptRest: "Accept the rest ({n})",
    rejectRest: "Reject the rest",
    nextGone: "The blocks left can no longer be shown: the file changed under them. Decide them on this bar with «Accept the rest» or «Reject the rest».",
    reject: "Reject",
    rejectedByYou: "✗ rejected by you",
  },
  ptAO: {
    leftOne: "{state} — falta decidir 1 bloco desta alteração",
    leftMany: "{state} — faltam decidir {n} blocos desta alteração",
    next: "Próximo bloco",
    acceptAll: "Aceitar todos ({n})",
    rejectAll: "Rejeitar todos",
    acceptRest: "Aceitar o resto ({n})",
    rejectRest: "Rejeitar o resto",
    nextGone: "Os blocos que faltam já não se podem mostrar: o ficheiro mudou por baixo deles. Decide-os nesta barra com «Aceitar o resto» ou «Rejeitar o resto».",
    reject: "Rejeitar",
    rejectedByYou: "✗ rejeitada por ti",
  },
} satisfies Messages<string>;

/** Os botões e o estado de um bloco: tinham par no motor de tradução (ADR-0011, C2g2). */
export const HUNK_STATE_MESSAGES = {
  en: {
    accept: "Accept",
    reject: "Reject",
    explain: "Explain",
    writing: "writing…",
    paused: "paused",
    pause: "Pause",
    resume: "Resume",
    faster: "Faster",
    stop: "Stop",
    waiting: "waiting for a decision…",
    back: "Back to Co-Dev",
  },
  ptAO: {
    accept: "Aceitar",
    reject: "Rejeitar",
    explain: "Explicar",
    writing: "a escrever…",
    paused: "em pausa",
    pause: "Pausar",
    resume: "Continuar",
    faster: "Mais rápido",
    stop: "Parar",
    waiting: "a aguardar decisão…",
    back: "Voltar ao Co-Dev",
  },
} satisfies Messages<string>;
