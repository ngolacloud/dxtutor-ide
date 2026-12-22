/* Textos de «porque é que o Co-Dev responde sem ferramentas» e do `/project` sem backlog (ADR-0017 D3 — texto novo,
   sem par no motor): en + ptAO. */
import type { Messages } from "../../../app/i18n";

export const CODEV_ENGINE_REASON_MESSAGES = {
  en: {
    browser:
      "This is the browser preview: the Co-Dev with tools (editing files, running commands and tests) runs in the desktop app. Here I answer and propose files.",
    legacy:
      "The old Co-Dev is on: I answer and propose files, without running commands or tests. Turn the agent on to work with tools.",
    provider:
      "<b>{provider}</b> has no agent with tools: I answer and propose files, without running commands or tests. Choose Claude, Codex, Gemini, Ollama or the gateway.",
    tools:
      "The model <b>{model}</b> does not call tools: I answer and propose files, without running commands or tests. Choose a model with tools.",
    folder: "No folder is open: the Co-Dev with tools works in a folder on disk. Open one, or ask me to create a project.",
    accountFolder:
      "No folder is open, and this conversation runs on the agent of your account: open the project's folder first. Creating a project by itself, or answering without a folder, would need a model with an API key.",
    needsAgent: "<b>{command}</b> runs in the Co-Dev with tools.",
    pickModel: "Choose a model",
    useAgent: "Use the agent",
    openFolder: "Open Folder…",
    agentOn: "The Co-Dev agent is on: your next message goes to it.",
    projectNeedsBacklog:
      "<b>/project</b> creates the Project from the backlog in <code>{file}</code>, and this folder has none yet. First <b>/backlog</b> with the context (what the product does, for whom), then <b>/project</b>.",
    writeBacklog: "Write /backlog",
    homeTitle: "Co-Dev projects folder",
    homeSub:
      "With no folder open, the Co-Dev creates each new project here and opens it. The first time, the system dialog asks whether it may; only this folder is granted.",
    homeGranted: "allowed",
    homeAsk: "asks on the first project",
    homeChange: "Change…",
    homeDefault: "Use the default",
    homeUnknown: "the default (~/Projects or the first of ~/projects, ~/Code, ~/workspaces, ~/src)",
  },
  ptAO: {
    browser:
      "Esta é a pré-visualização no browser: o Co-Dev com ferramentas (editar ficheiros, correr comandos e testes) corre na app desktop. Aqui respondo e proponho ficheiros.",
    legacy:
      "O Co-Dev antigo está ligado: respondo e proponho ficheiros, sem correr comandos nem testes. Liga o agente para trabalhar com ferramentas.",
    provider:
      "O <b>{provider}</b> não tem agente com ferramentas: respondo e proponho ficheiros, sem correr comandos nem testes. Escolhe o Claude, o Codex, o Gemini, o Ollama ou o gateway.",
    tools:
      "O modelo <b>{model}</b> não chama ferramentas: respondo e proponho ficheiros, sem correr comandos nem testes. Escolhe um modelo com ferramentas.",
    folder: "Não há pasta aberta: o Co-Dev com ferramentas trabalha numa pasta do disco. Abre uma, ou pede-me para criar um projecto.",
    accountFolder:
      "Não há pasta aberta e esta conversa corre no agente da tua conta: abre primeiro a pasta do projecto. Criar um projecto sozinho, ou responder sem pasta, pedia um modelo com chave de API.",
    needsAgent: "O <b>{command}</b> corre no Co-Dev com ferramentas.",
    pickModel: "Escolher modelo",
    useAgent: "Usar o agente",
    openFolder: "Abrir pasta…",
    agentOn: "O agente do Co-Dev está ligado: a próxima mensagem vai para ele.",
    projectNeedsBacklog:
      "O <b>/project</b> cria o Project a partir do backlog em <code>{file}</code>, e esta pasta ainda não o tem. Primeiro o <b>/backlog</b> com o contexto (o que o produto faz, para quem), depois o <b>/project</b>.",
    writeBacklog: "Escrever /backlog",
    homeTitle: "Pasta dos projectos do Co-Dev",
    homeSub:
      "Sem pasta aberta, o Co-Dev cria aqui cada projecto novo e abre-o. Na primeira vez, o diálogo do sistema pergunta se pode; só esta pasta fica autorizada.",
    homeGranted: "autorizada",
    homeAsk: "pergunta no primeiro projecto",
    homeChange: "Mudar…",
    homeDefault: "Usar a por omissão",
    homeUnknown: "a por omissão (~/Projects ou a primeira de ~/projects, ~/Code, ~/workspaces, ~/src)",
  },
} satisfies Messages<string>;
