/* A entrada do Co-Dev (a conversa vazia): o que se pode pedir e quem responde (2026-12-22). Texto novo, sem par no motor
   de tradução. Dados puros, sem DOM. */
import type { Messages } from "../../../app/i18n";

export const CODEV_INTRO_MESSAGES = {
  en: {
    lead: "Ask about the code, or describe what you want to build.",
    explain: "Explain the active file", explainSub: "What it does and its architecture risks.",
    answers: "{model} answers. It can read {project} and use the terminal.",
    answersNoFolder: "{model} answers. Open a folder to let it read your code.",
    notConnected: "{model} is not connected yet.",
    noModel: "No model is connected yet.", connect: "Connect a model",
  },
  ptAO: {
    lead: "Pergunta sobre o código ou descreve o que queres construir.",
    explain: "Explica o ficheiro activo", explainSub: "O que faz e os riscos de arquitectura.",
    answers: "Responde: {model}. Pode ler {project} e usar o terminal.",
    answersNoFolder: "Responde: {model}. Abre uma pasta para poder ler o teu código.",
    notConnected: "{model} ainda não está ligado.",
    noModel: "Ainda não há nenhum modelo ligado.", connect: "Ligar um modelo",
  },
} satisfies Messages<string>;
