/* As dicas dos botões da barra do painel inferior (2026-12-23), por chave. */
import type { Messages } from "../../../app/i18n";

export const PANEL_TOOLBAR_MESSAGES = {
  en: {
    newTerminal: "New Terminal (Ctrl+Shift+`)", profiles: "Launch Profile…", split: "Split Terminal (Ctrl+Shift+5)", kill: "Kill Terminal", clearTerminal: "Clear Terminal",
    filter: "Filter", filterTip: "Text to find; !text leaves it out", errors: "Show Errors", warnings: "Show Warnings", infos: "Show Infos", collapse: "Collapse All", rescan: "Check the workspace again",
    clearOutput: "Clear Output", refresh: "Refresh", close: "Close Panel", maximize: "Maximise Panel", restore: "Restore Panel Size",
    systemTerminal: "Open in the System Terminal", cmdSystemTerminal: "Terminal: Open in the System Terminal", noFolder: "Open a folder first.", systemFailed: "The system terminal did not open: {error}",
    optionMeta: "Option Key as Meta",
  },
  ptAO: {
    newTerminal: "Novo terminal (Ctrl+Shift+`)", profiles: "Escolher a shell…", split: "Dividir o terminal (Ctrl+Shift+5)", kill: "Terminar o terminal", clearTerminal: "Limpar o terminal",
    filter: "Filtrar", filterTip: "O texto a procurar; !texto deixa-o de fora", errors: "Mostrar erros", warnings: "Mostrar avisos", infos: "Mostrar informações", collapse: "Recolher tudo", rescan: "Verificar o projecto outra vez",
    clearOutput: "Limpar a saída", refresh: "Actualizar", close: "Fechar o painel", maximize: "Maximizar o painel", restore: "Repor o tamanho do painel",
    systemTerminal: "Abrir no terminal do sistema", cmdSystemTerminal: "Terminal: Abrir no terminal do sistema", noFolder: "Abre primeiro uma pasta.", systemFailed: "O terminal do sistema não abriu: {error}",
    optionMeta: "Tecla Option como Meta",
  },
} satisfies Messages<string>;
