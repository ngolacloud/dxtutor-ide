/* Os textos da conversa do Co-Dev, da barra da execução e dos painéis à volta dela, com chave (ADR-0011, C2f): en + ptAO,
   os valores que o motor de tradução (`features/i18n.ts`) produzia. O `tests/i18n.catalogs.test.ts` prova-os contra os
   pares do motor. `noFile` e `live` nunca tiveram par: estão no `CODEV_CHAT_MESSAGES`. */
import type { Messages } from "../../../app/i18n";

export const CODEV_CHAT_VIEW_MESSAGES = {
  en: {
    you: "you", pause: "pause", resume: "resume", paused: "paused", waiting: "waiting for your decision",
    needsYou: "Co-Dev needs your decision", noChanges: "no changes", viewDiff: "view diff", thinking: "thinking…",
    interrupted: "Answer interrupted.", todos: "Tasks", acceptAll: "Accept all", rejectAll: "Reject all", showInEditor: "Show in the editor",
    off: "off", dock: "Dock to the right", settings: "Settings", manager: "Mission manager", simulated: "simulated",
    localSimulated: "local · simulated", liveUnavailable: "live unavailable here",
    team: "Team", readOnly: "read-only", board: "Board", emptyChat: "The conversation is empty",
    explainHunk: "Explain this proposed change: what it changes and why.",
    runTab: "Co-Dev run",
    turnReport: "Turn report",
    approve: "Approve",
    approvedByYou: "✓ approved by you",
  },
  ptAO: {
    you: "tu", pause: "pausar", resume: "retomar", paused: "em pausa", waiting: "à espera da tua decisão",
    needsYou: "O Co-Dev precisa da tua decisão", noChanges: "sem alterações", viewDiff: "ver diff", thinking: "a pensar…",
    interrupted: "Resposta interrompida.", todos: "Tarefas", acceptAll: "Aceitar todas", rejectAll: "Rejeitar todas", showInEditor: "Ver no editor",
    off: "desligado", dock: "Fixar à direita", settings: "Definições", manager: "Gestor de missões", simulated: "simulado",
    localSimulated: "local · simulado", liveUnavailable: "ao vivo indisponível aqui",
    team: "Equipa", readOnly: "só leitura", board: "Quadro", emptyChat: "A conversa está vazia",
    explainHunk: "Explica esta alteração proposta: o que muda e porquê.",
    runTab: "Execução do Co-Dev",
    turnReport: "Relatório do turno",
    approve: "Aprovar",
    approvedByYou: "✓ aprovada por ti",
  },
} satisfies Messages<string>;
