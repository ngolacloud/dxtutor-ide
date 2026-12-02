/* Notas para a documentação oficial do botão direito no explorador. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const EXPLORER_MENU_NOTES: FeatureNotes = {
  id: "explorer-menu",
  title: "Botão direito numa pasta do explorador: o fluxo do projecto à mão",
  summary:
    "Uma pasta que é um projecto do workspace traz no botão direito o fluxo de desenvolvimento dele — o backlog feito pelo Co-Dev a partir do código, o quadro do Project, uma conversa do Co-Dev nesse projecto, os testes e o linter, o RUN e um terminal na pasta. Qualquer pasta tem Novo ficheiro, Nova pasta, Abrir no terminal e Copiar o caminho.",
  code: ["ui-app/src/features/explorer-menu/", "ui-app/src/app/workspace-projects.ts"],
  updated: "2026-12-02",
  actions: [
    {
      title: "Criar o backlog de um projecto com o Co-Dev",
      where: ["explorador › botão direito na pasta de um projecto › Criar o backlog com o Co-Dev…"],
      what: "Delega ao Co-Dev a leitura do projecto inteiro (código, testes, README, documentação e configuração): ele identifica as funcionalidades que já existem e o que falta ou está partido (funcionalidades e correcções) e propõe o backlog completo, que aparece no chat para criares o Project.",
      howTo: [
        "No explorador, clica com o botão direito na pasta do projecto (a raiz do workspace ou um projecto lá dentro, como `apps/web`).",
        "Escolhe «Criar o backlog com o Co-Dev…». O projecto passa a ser o projecto actual e a conversa abre-se com o pedido.",
        "Quando o Co-Dev acabar, o cartão do rascunho no chat oferece «Create the Project» (e «Create and approve Ready»).",
      ],
      flow: [
        "O menu selecciona o projecto (`workspaceProjects.select`) e manda `/backlog …` ao chat (`handlePrompt`), como se fosse escrito: abre uma sessão de backlog (conjunto 11) no projecto actual (H2).",
        "O pedido é `domain/menu.ts::backlogRequest`; as regras do rascunho (critérios, âmbito com ficheiros reais, dependências) são as do `/backlog` (`tutor_board::project::backlog::validate`).",
      ],
      limits: [
        "Só na app desktop, com uma pasta aberta e um provedor com agente.",
        "Só as pastas que são projectos do workspace (as de `workspace_projects`) têm as entradas do projecto.",
      ],
      covers: ["explorer-menu:run"],
    },
    {
      title: "O resto do fluxo de um projecto pelo botão direito",
      where: ["explorador › botão direito na pasta de um projecto"],
      what: "Abre o quadro do Project desse projecto, começa uma conversa nova do Co-Dev nele, corre os testes ou o linter declarados (num terminal de tarefa, na pasta do projecto), corre o RUN (na raiz do workspace) ou abre um terminal na pasta. Com vários projectos, «Trabalhar neste projecto» torna-o o projecto actual.",
      howTo: [
        "Botão direito na pasta do projecto; escolhe a entrada (as setas e o Enter também servem; Esc fecha).",
        "Os testes e o linter mostram o comando à direita: são os do projecto (`package.json`, `Cargo.toml`… ou o `.dxtutor/workspace.json`).",
      ],
      flow: [
        "Cada entrada do projecto selecciona-o primeiro: o quadro do Project, a conversa nova e a sessão de backlog trabalham no projecto actual.",
        "Os testes e o linter correm pelo `DXR.term.runTask` com o `cwd` do projecto; «Abrir no terminal» pelo `DXR.term.open(cwd)` do painel.",
      ],
      tips: [
        "Numa pasta que não é um projecto ficam Novo ficheiro, Nova pasta (já com a pasta no caminho), Abrir no terminal e Copiar o caminho (absoluto ou relativo).",
      ],
      limits: [
        "Com o PairCode a anfitrião, o botão direito continua a marcar ficheiros e pastas como privados.",
        "Num ficheiro, o botão direito não tem menu próprio.",
      ],
      covers: ["explorer-menu:run"],
    },
  ],
};
