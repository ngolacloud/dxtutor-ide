/* Textos dos controlos da janela (texto NOVO, sem par no motor de tradução). */
import type { Messages } from "../../../app/i18n";

export const TITLEBAR_MESSAGES = {
  en: {
    minimize: "Minimize",
    maximize: "Maximize",
    restore: "Restore",
    close: "Close",
    failed: "The app did not respond: {error}",
  },
  ptAO: {
    minimize: "Minimizar",
    maximize: "Maximizar",
    restore: "Restaurar",
    close: "Fechar a janela",
    failed: "A janela não respondeu: {error}",
  },
} satisfies Messages<string>;

export type TitlebarKey = keyof typeof TITLEBAR_MESSAGES.en;
