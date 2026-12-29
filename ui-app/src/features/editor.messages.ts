/* Textos do editor e da vista de diferenças, por chave (ADR-0011, C2g4b): dados puros, sem DOM. */
import type { Messages } from "../app/i18n";

export const EDITOR_MESSAGES = {
  en: {
    proposalLines: "These lines are a Co-Dev proposal: accept or reject them first",
    openFileFirst: "Open a file first",
    plainText: "Text", tabs: "Tabs", spaces: "Spaces: {n}",
    openFile: "Open file",
    noDifferences: "No differences.",
    headVsTree: "HEAD ↔ working tree",
    proposal: "proposal",
  },
  ptAO: {
    proposalLines: "Estas linhas são uma proposta do Co-Dev: aceita ou rejeita primeiro",
    openFileFirst: "Abre um ficheiro primeiro",
    plainText: "Texto", tabs: "Tabs", spaces: "Espaços: {n}",
    openFile: "Abrir ficheiro",
    noDifferences: "Sem diferenças.",
    headVsTree: "HEAD ↔ área de trabalho",
    proposal: "proposta",
  },
} satisfies Messages<string>;
