/* Textos do ficheiro do Project (`.dxtutor/board.json`, ADR-0014 P5) nas definições. */
import type { Messages } from "../../../app/i18n";

export const BOARD_FILE_MESSAGES = {
  en: {
    boardFile: "Project file", boardFileHint: "Keeps this Project in .dxtutor/board.json, to share it with the code or take it to another machine. Importing replaces the Project that is here.",
    boardExport: "Export…", boardImport: "Import…",
  },
  ptAO: {
    boardFile: "Ficheiro do Project", boardFileHint: "Guarda este Project em .dxtutor/board.json, para o partilhares com o código ou o levares para outra máquina. Importar substitui o Project que cá está.",
    boardExport: "Exportar…", boardImport: "Importar…",
  },
} satisfies Messages<string>;
