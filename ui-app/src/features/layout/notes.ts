/* Notas para a documentação oficial do layout. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const LAYOUT_NOTES: FeatureNotes = {
  id: "layout",
  title: "Personalizar o layout: o que a moldura mostra e onde fica cada parte",
  summary:
    "A barra de título tem a pesquisa, os interruptores das três zonas (barra lateral, painel inferior, Co-Dev) e o «Personalizar o layout…», que abre um diálogo com tudo o resto: esconder a barra de menus, a barra de actividade ou a barra de estado, pôr a barra lateral à direita, abrir a caixa de comandos ao centro, centrar o editor, e os modos Zen e ecrã inteiro. O que escolhes fica guardado nesta máquina.",
  code: ["ui-app/src/features/layout/", "ui-app/src/features/shell.css", "ui-app/src/app/styles.ts"],
  updated: "2026-12-01",
  actions: [
    {
      title: "Personalizar o layout",
      where: [
        "barra de título › «Personalizar o layout…»",
        "paleta › Ver: Personalizar o layout…",
        "menu View › Personalizar o layout…",
      ],
      what:
        "Abre o diálogo com três secções: o que está visível, onde fica cada parte e os modos de ecrã. Cada linha diz o atalho que já existe, quando tem.",
      howTo: [
        "Carrega no ícone da moldura, na barra de título (ou «Ver: Personalizar o layout…» na paleta).",
        "Liga e desliga o que queres ver: barra de menus, barra de actividade, barra lateral primária, barra lateral secundária (o Co-Dev), painel inferior e barra de estado.",
        "Escolhe o lado da barra lateral (esquerda ou direita), onde abre a caixa de comandos (topo ou centro) e onde fica o painel inferior (debaixo do editor, a toda a largura, à esquerda ou à direita).",
        "Em «Modos», liga o ecrã inteiro, o modo Zen ou o layout centrado.",
        "«Repor o layout por omissão» devolve tudo ao início (fica desligado quando já está tudo como nasceu).",
      ],
      flow: [
        "O que é nosso (visibilidades da moldura, lado da barra lateral, caixa de comandos, centrado, Zen) é um estado puro que se transforma em classes na página (`lay-*`); o CSS da feature faz o resto. Fica guardado em `dx-layout`, no armazenamento local, e volta ao arrancar — menos o Zen, que nunca volta guardado (uma app que abrisse em Zen esconderia tudo sem explicação).",
        "A barra lateral primária, a secundária e o painel inferior NÃO têm estado aqui: continuam a ser as larguras que a moldura guarda, com os seus interruptores e atalhos (Ctrl+B, Ctrl+Alt+B, Ctrl+J). O diálogo lê-as no momento em que abre, para nunca mostrar um estado diferente do que se vê.",
        "Com a barra lateral à direita, ela e a secundária trocam de lado (como no VS Code) e o arrasto dos separadores inverte-se: os redimensionadores perguntam o lado no momento em que se agarra.",
        "O painel inferior: «debaixo do editor» (como sempre), «à esquerda»/«à direita» (uma coluna a toda a altura da zona do editor, pelo CSS, sem mexer na árvore da página) e «a toda a largura» — a única que move o nó do painel, da zona do editor para uma faixa da moldura por baixo do meio, para atravessar também as barras laterais. A medida do painel é sempre a mesma variável (`--panel-h`: altura ao centro, largura em coluna), por isso o Ctrl+J e o «✕» do painel fecham-no em qualquer posição.",
        "O ecrã inteiro é da janela da app (ou do ecrã do browser, quando a página o pode pedir). O modo Zen esconde as barras pelo CSS e pede ecrã inteiro; ao sair, volta exactamente o que estava.",
      ],
      tips: [
        "O modo Zen não perde nada: as larguras ficam onde estavam e voltam quando sais.",
        "Ctrl+K Z entra e sai do Zen; F11 é o ecrã inteiro (a depurar, F11 continua a ser o «step into» da sessão).",
      ],
      limits: [
        "O painel não se redimensiona com o rato em nenhuma posição (nunca se redimensionou): a medida vem da variável do layout.",
        "Não há barra de actividade secundária no dxtutor: a barra lateral secundária é o painel do Co-Dev.",
        "O ecrã inteiro aparece desligado, com o motivo, quando a plataforma não o oferece.",
      ],
      covers: [
        "layout:open", "layout:close", "layout:toggle", "layout:choose", "layout:reset",
        "cmd:View: Customize Layout…", "cmd:View: Toggle Menu Bar", "cmd:View: Toggle Activity Bar",
        "cmd:View: Toggle Status Bar", "cmd:View: Move Primary Side Bar to the Other Side",
        "cmd:View: Toggle Centered Layout", "cmd:View: Toggle Zen Mode", "cmd:View: Toggle Full Screen",
        "cmd:View: Align Panel Below the Editor", "cmd:View: Align Panel to the Full Width",
        "cmd:View: Align Panel Left", "cmd:View: Align Panel Right",
      ],
    },
    {
      title: "Pesquisar a partir da barra de título",
      where: ["barra de título › ícone da lupa"],
      what: "Abre o painel de pesquisa do workspace, o mesmo do Ctrl+Shift+F.",
      howTo: ["Carrega na lupa, à esquerda dos interruptores de zonas."],
      flow: ["Abre o pane Search da barra lateral (`goPane('search')`), sem nada de novo por baixo."],
      covers: ["layout:search"],
    },
  ],
};
