/* Textos do quadro que nasceram sem par no motor de tradução (o agente real e o backlog por pasta, ADR-0006
   R3a/R3b) — com chave (ADR-0004, U6b): en + ptAO, os valores ptAO iguais aos textos de antes. Ficam fora de
   `./messages` porque esse catálogo é de texto MIGRADO (cada entrada é um par do motor). A porta `copy` do
   motor aceita as chaves dos dois; a composição (`../../board.ts`) junta os dois tradutores. */
import type { Messages } from "../../../app/i18n";

export const BOARD_DESKTOP_MESSAGES = {
  en: {
    noTests: "{id}: no tests — open the project's folder in the desktop app (detected test command or .dxtutor/commands.json)",
    noAgent: "There is no agent available to implement the issue: it needs the desktop app, with a folder open and a provider with tools (Settings).",
    agentRefused: "The agent did not accept the request.",
    needsProject: "Open the project's folder first: every issue belongs to a project (File → Open Folder… in the desktop app).",
    issueCreated: "{key} created in the Project",
    oldBoardMoved: "The {n} issues of this folder's old board are now in the Project.",
    oldBoardMovedPresent: "The {n} issues of this folder's old board are now in the Project. {present} were already there and got a comment.",
    moveFail: "The issues of this folder's old board did not move to the Project: {error}. They are still in the old file; open the folder again to retry.",
    proposalsFailed: "Only {sent} of {n} proposals reached the Project's inbox, so the components stay planned. Dismiss those {sent} there and generate again.",
    proposalsSent: "{n} proposals are in the Project's inbox. Accept the ones you want there; nothing starts before that.",
  },
  ptAO: {
    noTests: "{id}: sem testes — abre a pasta do projecto na app desktop (comando de testes detectado ou .dxtutor/commands.json)",
    noAgent: "Não há um agente disponível para implementar a issue: precisa da app desktop, com uma pasta aberta e um provedor com ferramentas (Definições).",
    agentRefused: "O agente não aceitou o pedido.",
    needsProject: "Abre primeiro a pasta do projecto: cada issue pertence a um projecto (File → Open Folder… na app desktop).",
    issueCreated: "{key} criada no Project",
    oldBoardMoved: "As {n} issues do quadro antigo desta pasta estão agora no Project.",
    oldBoardMovedPresent: "As {n} issues do quadro antigo desta pasta estão agora no Project. {present} já lá estavam e ficaram com um comentário.",
    moveFail: "As issues do quadro antigo desta pasta não passaram para o Project: {error}. Continuam no ficheiro antigo; abre a pasta de novo para tentar outra vez.",
    proposalsFailed: "Só {sent} de {n} propostas chegaram à caixa de entrada do Project, por isso os componentes continuam planeados. Recusa lá essas {sent} e gera de novo.",
    proposalsSent: "{n} propostas estão na caixa de entrada do Project. Aceita lá as que queres; nada começa antes disso.",
  },
} satisfies Messages<string>;

export type BoardDesktopKey = keyof typeof BOARD_DESKTOP_MESSAGES.en;
