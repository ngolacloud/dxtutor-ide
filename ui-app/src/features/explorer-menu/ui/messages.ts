/* Explorer menu — the texts (en + ptAO). New text: no pair in the translation engine. */
import type { Messages } from "../../../app/i18n";

export const EXPLORER_MENU_MESSAGES = {
  en: {
    project: "Project {name}",
    backlog: "Create backlog with Co-Dev…",
    board: "Open the Project board",
    codev: "New Co-Dev conversation here",
    select: "Work in this project",
    test: "Run the tests",
    lint: "Run the linter",
    run: "Run (RUN)",
    terminal: "Open in Terminal",
    newFile: "New File…",
    newFolder: "New Folder…",
    copyPath: "Copy Path",
    copyRel: "Copy Relative Path",
    copied: "Copied: {text}",
  },
  ptAO: {
    project: "Projecto {name}",
    backlog: "Criar o backlog com o Co-Dev…",
    board: "Abrir o quadro do Project",
    codev: "Nova conversa do Co-Dev aqui",
    select: "Trabalhar neste projecto",
    test: "Correr os testes",
    lint: "Correr o linter",
    run: "Correr (RUN)",
    terminal: "Abrir no terminal",
    newFile: "Novo ficheiro…",
    newFolder: "Nova pasta…",
    copyPath: "Copiar o caminho",
    copyRel: "Copiar o caminho relativo",
    copied: "Copiado: {text}",
  },
} satisfies Messages<string>;
export type MenuKey = keyof typeof EXPLORER_MENU_MESSAGES.en;
