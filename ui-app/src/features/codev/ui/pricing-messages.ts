/* Textos do `/pricing` (A2 — texto novo, sem par no motor de tradução): en + ptAO. */
import type { Messages } from "../../../app/i18n";

export const CODEV_PRICING_MESSAGES = {
  en: {
    needsDesktop:
      "/pricing needs the desktop app, with a folder open and a provider with an agent selected (Claude, Codex, Gemini or Ollama): the Co-Dev measures the folder and the IDE does the estimate's arithmetic.",
  },
  ptAO: {
    needsDesktop:
      "O /pricing precisa do app desktop, com uma pasta aberta e um provedor com agente seleccionado (Claude, Codex, Gemini ou Ollama): o Co-Dev mede a pasta e o IDE faz a conta da estimativa.",
  },
} satisfies Messages<string>;
