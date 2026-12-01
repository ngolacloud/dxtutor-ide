/* Textos do RUN (texto NOVO, sem par no motor de tradução). */
import type { Messages } from "../../../app/i18n";

export const RUN_MESSAGES = {
  en: {
    cmdRun: "Run: Run Project", cmdSelect: "Run: Select Configuration…", cmdStop: "Run: Stop",
    pickFirst: "How does this project run? (remembered for this folder — change it with «Run: Select Configuration…»)",
    pick: "Run configuration for this folder", recommended: "recommended",
    missingTool: "needs {tool}", missing: "RUN needs {tool}: {hint}",
    scope: "folder {dir}", approveTitle: "Run the project: {label}", definedBy: "Defined in {file}",
    approveNote: "Asked once; again only if the command or the text that defines it changes.",
    auditFailed: "RUN did not start: the audit log could not record it ({error}).",
    planFailed: "RUN could not read how this project runs: {error}", badResponse: "invalid response from run_plan",
    nothing: "RUN found no way to run this folder (devcontainer, Compose, Delonix, Makefile, package.json, Cargo, Go, Python). Describe it in .dxtutor/run.json.",
    openFolder: "RUN needs the desktop app with a folder open.",
    alreadyRunning: "{label} is already running (Shift+F5 stops it).",
    devcontainerUp: "Bringing the devcontainer up…", devcontainerFailed: "The devcontainer did not start: {error}",
    starting: "▶ {label}: {command}", up: "{label} is up (Shift+F5 stops it).", exited: "{label} exited with code {code}.",
    stopping: "■ {command}", stopFailed: "«{command}» exited with code {code}.", nothingRunning: "Nothing is running.",
  },
  ptAO: {
    cmdRun: "Run: Run Project", cmdSelect: "Run: Select Configuration…", cmdStop: "Run: Stop",
    pickFirst: "Como corre este projecto? (fica lembrado para esta pasta — muda-se em «Run: Select Configuration…»)",
    pick: "Configuração do RUN para esta pasta", recommended: "recomendada",
    missingTool: "precisa de {tool}", missing: "O RUN precisa de {tool}: {hint}",
    scope: "pasta {dir}", approveTitle: "Correr o projecto: {label}", definedBy: "Definido em {file}",
    approveNote: "Pergunta-se uma vez; outra vez só se o comando ou o texto que o define mudar.",
    auditFailed: "O RUN não arrancou: o registo de auditoria não o gravou ({error}).",
    planFailed: "O RUN não conseguiu ler como este projecto corre: {error}", badResponse: "resposta inválida do run_plan",
    nothing: "O RUN não encontrou como correr esta pasta (devcontainer, Compose, Delonix, Makefile, package.json, Cargo, Go, Python). Descreve-o em .dxtutor/run.json.",
    openFolder: "O RUN precisa da app desktop com uma pasta aberta.",
    alreadyRunning: "{label} já está a correr (Shift+F5 pára-o).",
    devcontainerUp: "A levantar o devcontainer…", devcontainerFailed: "O devcontainer não arrancou: {error}",
    starting: "▶ {label}: {command}", up: "{label} está de pé (Shift+F5 pára-o).", exited: "{label} saiu com o código {code}.",
    stopping: "■ {command}", stopFailed: "«{command}» saiu com o código {code}.", nothingRunning: "Nada a correr.",
  },
} satisfies Messages<string>;

export type RunKey = keyof typeof RUN_MESSAGES.en;
