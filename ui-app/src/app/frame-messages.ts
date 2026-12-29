/* Os textos da moldura da app (o `index.html`: a barra de título, o painel de baixo, o cabeçalho do Co-Dev e a barra de
   estado) e o tempo relativo que várias vistas mostram, por chave (ADR-0011, C2g4b). O inglês é o que o motor de tradução
   dava para o texto que estava no markup; dados puros, sem DOM. */
import type { Messages } from "./i18n";

export const FRAME_MESSAGES = {
  en: {
    toggleSidebar: "Toggle sidebar", togglePanel: "Toggle panel", newFile: "New File", newFolder: "New Folder", refresh: "Refresh", collapse: "Collapse Folders",
    commandCentre: "dxtutor — files and commands", codevPanel: "Co-Dev panel", indentation: "Indentation of this file", encoding: "File encoding",
    clearTerminal: "Clear terminal", closePanel: "Close panel",
    chooseModel: "Choose model", openInCentre: "Open in the centre", missions: "Mission manager", newConversation: "New conversation",
    containers: "Containers", pause: "pause", stop: "stop", log: "log",
    commands: "Commands", switchBranch: "Switch branch", problems: "Problems", tests: "Tests", goToLine: "Go to line",
    contextUsed: "Context used by the conversation", conversationModel: "Conversation model", cycleAutonomy: "Cycle the autonomy mode", notifications: "Notifications",
    now: "now", minAgo: "{n} min ago", hAgo: "{n} h ago", dAgo: "{n} d ago",
    goToLineN: "Go to line {n}",
  },
  ptAO: {
    toggleSidebar: "Mostrar/ocultar barra lateral", togglePanel: "Mostrar/ocultar painel", newFile: "Novo ficheiro", newFolder: "Nova pasta", refresh: "Actualizar", collapse: "Recolher pastas",
    commandCentre: "dxtutor — ficheiros e comandos", codevPanel: "Painel do Co-Dev", indentation: "Indentação deste ficheiro", encoding: "Codificação do ficheiro",
    clearTerminal: "Limpar terminal", closePanel: "Fechar painel",
    chooseModel: "Escolher modelo", openInCentre: "Abrir no centro", missions: "Gestor de missões", newConversation: "Nova conversa",
    containers: "Contentores", pause: "pausar", stop: "parar", log: "registo",
    commands: "Comandos", switchBranch: "Mudar de ramo", problems: "Problemas", tests: "Testes", goToLine: "Ir para a linha",
    contextUsed: "Contexto usado na conversa", conversationModel: "Modelo da conversa", cycleAutonomy: "Alternar o modo de autonomia", notifications: "Notificações",
    now: "agora", minAgo: "há {n} min", hAgo: "há {n} h", dAgo: "há {n} d",
    goToLineN: "Ir para a linha {n}",
  },
} satisfies Messages<string>;

export type FrameKey = keyof typeof FRAME_MESSAGES.en;
