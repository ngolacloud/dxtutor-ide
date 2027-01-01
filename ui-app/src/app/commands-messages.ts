/* Textos que nasceram em português sem par no motor de tradução — com chave (ADR-0004, U6b): en + ptAO,
   os valores ptAO iguais aos textos de antes. */
import type { Messages } from "./i18n";

export const COMMANDS_MESSAGES = {
  en: {
    theme: "Preferences: Theme — {name}", themeGrafite: "Graphite orange", themeSlate: "Slate indigo", themePapel: "Light paper", themeVscode: "VS Code dark", about: "dxtutor IDE · {version}", checkUpdates: "Check for updates",
    hookDesktopOnly: "The pre-commit hook is installed by the desktop app, in an open folder.",
    runProjects: "Run: Projects and commands…", runTests: "Run: Project tests",
    toggleChat: "Co-Dev: Open or close the conversation", toggleChatMenu: "Open or close the conversation",
  },
  ptAO: {
    theme: "Preferências: Tema — {name}", themeGrafite: "Grafite laranja", themeSlate: "Slate índigo", themePapel: "Papel claro", themeVscode: "VS Code escuro", about: "dxtutor IDE · {version}", checkUpdates: "Procurar actualizações",
    hookDesktopOnly: "O hook de pre-commit instala-se na app desktop, numa pasta aberta.",
    runProjects: "Run: Projectos e comandos…", runTests: "Run: Testes do projecto",
    toggleChat: "Co-Dev: Abrir ou fechar a conversa", toggleChatMenu: "Abrir ou fechar a conversa",
  },
} satisfies Messages<string>;

/** O nome de um tema na língua da interface (o id do tema — a chave de `THEMES`, gravada nas definições — não muda). */
export const THEME_LABEL: Record<string, "themeGrafite" | "themeSlate" | "themePapel" | "themeVscode"> = {
  "Grafite laranja": "themeGrafite", "Slate índigo": "themeSlate", "Papel claro": "themePapel", "VS Code escuro": "themeVscode",
};
