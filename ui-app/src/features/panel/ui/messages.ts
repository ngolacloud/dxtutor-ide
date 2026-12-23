/* Textos dos estados vazios do painel inferior (2026-12-22). Texto novo, sem par no motor de tradução. */
import type { Messages } from "../../../app/i18n";

export const PANEL_MESSAGES = {
  en: {
    assistTitle: "Nothing has failed",
    assistIdle: "A command that fails in the terminal, or an error found by a checker, appears here with its output, ready to send to Co-Dev.",
    assistShell: "Terminal commands are only followed in bash or zsh.",
    showTerminal: "Show terminal",
  },
  ptAO: {
    assistTitle: "Nada falhou",
    assistIdle: "Um comando que falhe no terminal, ou um erro encontrado por um verificador, aparece aqui com a saída, pronto a enviar ao Co-Dev.",
    assistShell: "Os comandos do terminal só são seguidos em bash ou zsh.",
    showTerminal: "Mostrar terminal",
  },
} satisfies Messages<string>;
