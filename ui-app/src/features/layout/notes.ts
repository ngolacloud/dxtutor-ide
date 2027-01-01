/* Notas para a documentação oficial do layout. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const LAYOUT_NOTES: FeatureNotes = {
  id: "layout",
  title: "Personalizar o layout: o que a moldura mostra e onde fica cada parte",
  summary:
    "A barra de título tem a pesquisa, os interruptores das três zonas (barra lateral, painel inferior, Co-Dev) e o «Personalizar o layout…», que abre um diálogo com tudo o resto: esconder a barra de menus, a barra de actividade ou a barra de estado, pôr a barra lateral à direita, alinhar o painel inferior, abrir a caixa de comandos ao centro, centrar o editor, e os modos Zen e ecrã inteiro. O que escolhes fica guardado nesta máquina.",
  code: ["ui-app/src/features/layout/", "ui-app/src/features/shell.css", "ui-app/src/features/shell.ts", "ui-app/src/features/manage-menu.ts", "ui-app/src/app/styles.ts"],
  updated: "2026-12-29",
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
        "Escolhe o lado da barra lateral (esquerda ou direita), o alinhamento do painel inferior e onde abre a caixa de comandos (topo ou centro).",
        "Em «Modos», liga o ecrã inteiro, o modo Zen ou o layout centrado.",
        "«Repor o layout por omissão» devolve tudo ao início (fica desligado quando já está tudo como nasceu).",
      ],
      flow: [
        "O que é nosso (visibilidades da moldura, lado da barra lateral, caixa de comandos, centrado, Zen) é um estado puro que se transforma em classes na página (`lay-*`); o CSS da feature faz o resto. Fica guardado em `dx-layout`, no armazenamento local, e volta ao arrancar — menos o Zen, que nunca volta guardado (uma app que abrisse em Zen esconderia tudo sem explicação).",
        "A barra lateral primária, a secundária e o painel inferior NÃO têm estado aqui: continuam a ser as larguras que a moldura guarda, com os seus interruptores e atalhos (Ctrl+B, Ctrl+Alt+B, Ctrl+J). O diálogo lê-as no momento em que abre, para nunca mostrar um estado diferente do que se vê.",
        "Com a barra lateral à direita, ela e a secundária trocam de lado (como no VS Code) e o arrasto dos separadores inverte-se: os redimensionadores perguntam o lado no momento em que se agarra.",
        "O ecrã inteiro é da janela da app (ou do ecrã do browser, quando a página o pode pedir). O modo Zen esconde as barras pelo CSS e pede ecrã inteiro; ao sair, volta exactamente o que estava.",
      ],
      tips: [
        "O modo Zen não perde nada: as larguras ficam onde estavam e voltam quando sais.",
        "Ctrl+K Z entra e sai do Zen; F11 é o ecrã inteiro (a depurar, F11 continua a ser o «step into» da sessão).",
      ],
      limits: [
        "Não há barra de actividade secundária no dxtutor: a barra lateral secundária é o painel do Co-Dev.",
        "O ecrã inteiro aparece desligado, com o motivo, quando a plataforma não o oferece.",
      ],
      covers: [
        "layout:open", "layout:close", "layout:toggle", "layout:choose", "layout:reset",
        "cmd:View: Customize Layout…", "cmd:View: Toggle Menu Bar", "cmd:View: Toggle Activity Bar",
        "cmd:View: Toggle Status Bar", "cmd:View: Move Primary Side Bar to the Other Side",
        "cmd:View: Toggle Centered Layout", "cmd:View: Toggle Zen Mode", "cmd:View: Toggle Full Screen",
      ],
    },
    {
      title: "A barra de actividade, a engrenagem e a barra de estado",
      where: ["barra de actividade (à esquerda)", "barra de actividade › engrenagem", "barra de estado (ao fundo)"],
      what:
        "A barra de actividade abre as vistas, pela ordem do VS Code e depois as do dxtutor; a conta e a engrenagem ficam ao fundo. A engrenagem abre um menu com a paleta, as Definições, as extensões, os atalhos, os temas, o layout e as actualizações. A barra de estado diz, à esquerda, a ligação remota, o ramo, a distância ao upstream e os problemas; à direita, o que é do ficheiro (autor da linha, posição, indentação, codificação, linguagem) e do Co-Dev.",
      howTo: [
        "Carrega num ícone para abrir a vista; outra vez para recolher a barra lateral.",
        "Numa janela baixa, as vistas que não cabem estão no «…».",
        "Carrega na engrenagem para o menu; Ctrl+, abre logo as Definições.",
        "Carrega no «2↓ 1↑» para abrir o Source Control, onde estão o fetch, o pull e o push.",
      ],
      flow: [
        "A moldura mede a barra a cada mudança de altura e esconde as vistas de baixo para cima até caber; a aberta nunca se esconde.",
        "O «↓ ↑» vem das mesmas refs do Commit Graph e volta a ler-se quando o ramo ou o commit dele muda.",
      ],
      tips: ["Um item da barra de estado sem nada para dizer não ocupa espaço."],
      limits: [
        "O «↓ ↑» conta face ao que o último fetch trouxe, e só aparece na app desktop, num ramo com upstream.",
        "A codificação é sempre UTF-8: o IDE não abre texto noutra. As actualizações só aparecem na app desktop.",
      ],
      covers: ["chrome:goPane"],
    },
    {
      title: "Alinhar o painel inferior",
      where: [
        "«Personalizar o layout…» › Posição › Alinhamento do painel",
        "paleta › Ver: Alinhar o painel ao centro / Justificar o painel / Alinhar o painel à esquerda / à direita",
      ],
      what:
        "Decide até onde o painel inferior (terminal, problemas, saída) se estende, como no VS Code: só por baixo do editor (centro, o normal), de ponta a ponta (justificado), ou até à borda esquerda ou direita, por baixo da barra lateral que lá estiver.",
      howTo: [
        "Abre «Personalizar o layout…» e escolhe o alinhamento em «Posição».",
        "Ou, na paleta, procura «painel» e escolhe um dos quatro.",
      ],
      flow: [
        "O alinhamento é estado da feature (`panel` no `dx-layout`) e vira a classe `lay-panel-justify`/`-left`/`-right` (o centro não tem classe).",
        "Nenhum nó muda de sítio: com uma dessas classes, a zona do editor deixa de ter caixa própria (`display:contents`) e os seus filhos — separadores, migalhas, editor e painel — entram na grelha da moldura; o painel atravessa as colunas do alinhamento e a barra lateral que ele cobre acaba por cima dele.",
        "Com a barra lateral à direita as colunas trocam, e «esquerda» passa a cobrir o Co-Dev.",
      ],
      tips: ["O justificado dá o terminal mais largo possível, útil para saídas longas.", "Arrasta o topo do painel para mudar a altura; um duplo clique ali, ou o botão à direita do painel, maximiza-o."],
      limits: ["Não há painel vertical (à esquerda ou à direita do editor)."],
      covers: [
        "cmd:View: Set Panel Alignment to Center", "cmd:View: Set Panel Alignment to Justify",
        "cmd:View: Set Panel Alignment to Left", "cmd:View: Set Panel Alignment to Right",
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
