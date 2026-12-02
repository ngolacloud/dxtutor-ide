/* Textos do esforço no compositor do Co-Dev (texto novo, sem par no motor de tradução): en + ptAO. */
import type { Messages } from "../../../app/i18n";

export const CODEV_EFFORT_MESSAGES = {
  en: {
    ollamaEffort: "With Ollama, only the lowest one changes anything: the model answers without thinking first (one that can only think writes its reasoning in the reply).",
  },
  ptAO: {
    ollamaEffort: "No Ollama, só o mais baixo muda alguma coisa: o modelo responde sem raciocinar antes (um que só sabe raciocinar escreve o raciocínio na resposta).",
  },
} satisfies Messages<string>;
