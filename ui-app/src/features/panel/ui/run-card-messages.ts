/* Textos NOVOS do painel para o cartão do RUN no Services (R4). Dados puros (o painel usa-os por `translator`). */
import type { Messages } from "../../../app/i18n";

export const PANEL_RUN_CARD_MESSAGES = {
  en: {
    title: "Run", in: "in {dir}", root: "the workspace root", dev: "debug logs",
    starting: "starting", running: "running", up: "up", exited: "exited ({code})", stopped: "stopped",
    services: "Services", ports: "Ports", listening: "listening", notListening: "not listening", reading: "reading…",
    errors: "{n} errors", warnings: "{n} warnings", noProblems: "no errors or warnings",
    log: "Run log", stop: "■ Stop", run: "▶ Run", open: "Open", preview: "Preview", previewTitle: "Open in a preview tab beside the code",
    showErrors: "Show only the errors of {service}", showService: "Show only {service} in the Run log",
  },
  ptAO: {
    title: "Run", in: "em {dir}", root: "a raiz do workspace", dev: "registos de depuração",
    starting: "a arrancar", running: "a correr", up: "de pé", exited: "saiu ({code})", stopped: "parado",
    services: "Serviços", ports: "Portas", listening: "em escuta", notListening: "sem escuta", reading: "a ler…",
    errors: "{n} erros", warnings: "{n} avisos", noProblems: "sem erros nem avisos",
    log: "Run log", stop: "■ Parar", run: "▶ Correr", open: "Abrir", preview: "Pré-visualizar", previewTitle: "Abrir num separador de pré-visualização ao lado do código",
    showErrors: "Mostrar só os erros de {service}", showService: "Mostrar só {service} no Run log",
  },
} satisfies Messages<string>;

export type RunCardKey = keyof typeof PANEL_RUN_CARD_MESSAGES.en;
