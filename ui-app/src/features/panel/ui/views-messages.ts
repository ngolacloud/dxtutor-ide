/* Textos dos separadores, do Problems, do Output e do Services (2026-12-23): existiam só em inglês, sem par no motor. */
import type { Messages } from "../../../app/i18n";

export const PANEL_VIEWS_MESSAGES = {
  en: {
    tab_problems: "Problems", tab_output: "Output", tab_services: "Services", tab_dbg: "Debug assistant",
    noFolder: "Open a folder to see its problems.", checking: "Checking the workspace…", notChecked: "Not checked yet",
    noChecker: "No checker applies to this folder", checkedAt: "Checked at {time}",
    noneYet: "No problems have been detected in the workspace yet.", none: "No problems have been detected in the workspace.",
    hidden: "No results with the current filter ({n} hidden).", clearFilter: "Clear filter",
    at: "Ln {line}, Col {col}",
    nothingLogged: "Nothing has been logged yet.", emptyChannel: "This channel is empty.",
    ports: "Ports", portsOurs: "Opened by this workspace", portsAll: "All of your user's", showAll: "Show all", readingPorts: "Reading listening ports…",
    noPortsHere: "No process started from this workspace is listening on a TCP port.", noPorts: "No listening ports.",
    otherOne: "Show the 1 other port of your user", others: "Show the {n} other ports of your user",
    port: "Port", address: "Address", process: "Process", command: "Command", runningIn: "Running in",
    preview: "Preview", previewTip: "Open in a preview tab beside the code", open: "Open", copy: "Copy URL", copied: "Copied {url}",
    compose: "Compose", noCompose: "No docker-compose.yml or compose.yaml in this workspace", running: "{n} running", notRunning: "Not running",
    up: "Up", down: "Down", internal: "internal",
  },
  ptAO: {
    tab_problems: "Problemas", tab_output: "Saída", tab_services: "Serviços", tab_dbg: "Assistente de depuração",
    noFolder: "Abre uma pasta para ver os problemas dela.", checking: "A verificar o projecto…", notChecked: "Ainda não verificado",
    noChecker: "Nenhum verificador se aplica a esta pasta", checkedAt: "Verificado às {time}",
    noneYet: "Ainda não foi encontrado nenhum problema no projecto.", none: "Nenhum problema no projecto.",
    hidden: "Sem resultados com o filtro actual ({n} escondidos).", clearFilter: "Limpar o filtro",
    at: "Ln {line}, Col {col}",
    nothingLogged: "Ainda não há registos.", emptyChannel: "Este canal está vazio.",
    ports: "Portas", portsOurs: "Abertas por este projecto", portsAll: "Todas as do teu utilizador", showAll: "Mostrar todas", readingPorts: "A ler as portas em escuta…",
    noPortsHere: "Nenhum processo iniciado neste projecto está à escuta numa porta TCP.", noPorts: "Nenhuma porta em escuta.",
    otherOne: "Mostrar a outra porta do teu utilizador", others: "Mostrar as outras {n} portas do teu utilizador",
    port: "Porta", address: "Endereço", process: "Processo", command: "Comando", runningIn: "Corre em",
    preview: "Pré-visualizar", previewTip: "Abrir num separador de pré-visualização ao lado do código", open: "Abrir", copy: "Copiar o URL", copied: "Copiado: {url}",
    compose: "Compose", noCompose: "Este projecto não tem docker-compose.yml nem compose.yaml", running: "{n} a correr", notRunning: "Parado",
    up: "Arrancar", down: "Parar", internal: "interno",
  },
} satisfies Messages<string>;

export type PanelViewKey = keyof (typeof PANEL_VIEWS_MESSAGES)["en"];
export type PanelCopy = (k: PanelViewKey, p?: Record<string, string | number>) => string;
