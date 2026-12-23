/* Textos de explorer (ADR-0004, U6c). Os valores são os que o motor de tradução produzia para o texto que estava
   no markup; dados puros, sem DOM. */
import type { Messages } from "../app/i18n";

export const EXPLORER_MESSAGES = {
  en: {
    newFilePath: "Path of the new file (relative to dxtutor/) — e.g. desktop/src/new.ts",
    create: "Create",
    exists: "Already exists",
    openAFileTo: "Open a file to see its symbols.",
  },
  ptAO: {
    newFilePath: "Caminho do novo ficheiro (relativo a dxtutor/) — ex.: desktop/src/novo.ts",
    create: "Criar",
    exists: "Já existe",
    openAFileTo: "Abre um ficheiro para ver os símbolos.",
  },
} satisfies Messages<string>;
