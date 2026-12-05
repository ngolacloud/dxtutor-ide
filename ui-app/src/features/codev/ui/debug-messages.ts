/* Textos do `/debug` (A1 — texto novo, sem par no motor de tradução): en + ptAO. */
import type { Messages } from "../../../app/i18n";

export const CODEV_DEBUG_MESSAGES = {
  en: {
    needsDesktop:
      "/debug needs the desktop app, with a folder open and a provider with an agent selected (Claude, Codex, Gemini or Ollama): the Co-Dev runs the program in the real debugger (lldb-dap).",
  },
  ptAO: {
    needsDesktop:
      "O /debug precisa do app desktop, com uma pasta aberta e um provedor com agente seleccionado (Claude, Codex, Gemini ou Ollama): o Co-Dev corre o programa no depurador real (lldb-dap).",
  },
} satisfies Messages<string>;
