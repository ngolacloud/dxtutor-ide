/* Textos do menu da engrenagem (texto novo, 2026-12-29). Dados puros. */
import type { Messages } from "../app/i18n";

export const MANAGE_MESSAGES = {
  en: {
    palette: "Command Palette…", settings: "Settings", extensions: "Extensions", shortcuts: "Keyboard Shortcuts",
    themes: "Themes", layout: "Customize Layout…", updates: "Check for Updates…",
  },
  ptAO: {
    palette: "Paleta de comandos…", settings: "Definições", extensions: "Extensões", shortcuts: "Atalhos de teclado",
    themes: "Temas", layout: "Personalizar o layout…", updates: "Procurar actualizações…",
  },
} satisfies Messages<string>;
