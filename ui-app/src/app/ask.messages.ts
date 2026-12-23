/* Textos das perguntas da app (app/ask.ts). Texto NOVO, sem par no motor de tradução. */
import type { Messages } from "./i18n";

export const ASK_MESSAGES = {
  en: { confirmTitle: "Confirm before continuing", textTitle: "One more thing is needed", cancel: "Cancel", ok: "Continue" },
  ptAO: { confirmTitle: "Confirma antes de continuar", textTitle: "Falta um dado", cancel: "Cancelar", ok: "Continuar" },
} satisfies Messages<string>;
