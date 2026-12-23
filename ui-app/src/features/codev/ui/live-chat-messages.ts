/* Textos do chat sem ferramentas do Co-Dev (texto novo, sem par no motor de tradução): en + ptAO. */
import type { Messages } from "../../../app/i18n";

export const CODEV_LIVE_MESSAGES = {
  en: {
    answeredBy:
      "Answered by {used}: {chosen}, the model chosen in the Co-Dev, cannot answer here (no API key, or switched off). The Co-Dev agent and /backlog, /project, /plano, /debug run only on {chosen}: give it a key in Settings, or choose {used} in the model picker.",
    error: "error",
  },
  ptAO: {
    answeredBy:
      "Respondido por {used}: {chosen}, o modelo escolhido no Co-Dev, não pode responder aqui (sem chave da API, ou desligado). O agente Co-Dev e os /backlog, /project, /plano, /debug só correm em {chosen}: dá-lhe uma chave nas Definições, ou escolhe {used} no seletor de modelos.",
    error: "erro",
  },
} satisfies Messages<string>;

export type CodevLiveKey = keyof typeof CODEV_LIVE_MESSAGES.en;
