/* Notas para a documentação oficial da ajuda dentro da app. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const HELP_NOTES: FeatureNotes = {
  id: "help",
  title: "Ajuda: a documentação e os atalhos dentro da app",
  summary:
    "O separador **Ajuda** traz a documentação das acções da app: o que cada uma faz, como se usa, as dicas e os limites. Funciona sem rede e aparece na língua da interface.",
  code: ["ui-app/src/features/help/", "ui-app/src/app/notes/", "ui-app/src/app/shortcut-table.ts"],
  updated: "2026-12-31",
  actions: [
    {
      title: "Procurar na documentação",
      where: ["menu Ajuda › «Procurar na documentação…»", "paleta › «Ajuda: Procurar na documentação…»"],
      what: "Procura em todas as acções descritas nas notas da app. Cada resultado diz o nome da acção, a que parte da app pertence e o que faz.",
      howTo: [
        "Abre o menu Ajuda e escolhe «Procurar na documentação…».",
        "Escreve uma ou mais palavras; os acentos e as maiúsculas não contam.",
        "Clica num resultado, ou carrega em Enter para abrir o primeiro.",
        "Sem pesquisa, escolhe um tema na coluna da esquerda para ver as acções dele.",
      ],
      flow: [
        "As notas (`features/<f>/notes.ts` e `notes.en.ts`) carregam-se num `import()` quando o separador abre pela primeira vez: o arranque da app não as lê.",
        "Um resultado tem de ter todas as palavras. O título pesa mais, depois o tema, o sítio e o que a acção faz.",
        "O botão «Abrir esta página online» abre a página do tema na documentação do site, no teu browser.",
      ],
      tips: ["Escreve o nome do botão ou do comando que estás a ver: é por aí que as notas dizem onde a acção está."],
      limits: ["Só encontra o que está nas notas: a uma parte da app sem notas chega-se pela documentação online."],
      covers: ["cmd:Help: Search the documentation…", "help:search", "help:open", "help:online", "help:retry", "cmd:Help: Online documentation"],
    },
    {
      title: "Ver as dicas",
      where: ["menu Ajuda › «Dicas»", "paleta › «Ajuda: Dicas»", "separador Ajuda › «Dica do dia»"],
      what: "Junta as dicas de todas as notas, por tema. A página inicial da Ajuda mostra uma por dia.",
      howTo: ["Abre o menu Ajuda e escolhe «Dicas» para ver a lista.", "Na página inicial da Ajuda, «Outra dica» mostra a seguinte."],
      flow: ["As dicas saem do campo `tips` das notas; nenhuma é escrita só para esta lista.", "A dica do dia depende só da data: é a mesma o dia inteiro."],
      covers: ["cmd:Help: Tips", "help:tips", "help:tip"],
    },
    {
      title: "Ver todos os atalhos de teclado",
      where: ["menu Ajuda › «Atalhos de teclado»", "paleta › «Ajuda: Atalhos de teclado»", "Definições › Atalhos"],
      what: "Abre a lista de todas as teclas da app, por tema, com pesquisa.",
      howTo: ["Abre o menu Ajuda e escolhe «Atalhos de teclado».", "Escreve na caixa o nome da acção ou a tecla."],
      flow: ["A lista vem de uma só tabela (`app/shortcut-table.ts`), de que sai também a página dos atalhos do site.", "As teclas de comandos que a tabela não conhece, como os das extensões, aparecem no fim."],
      tips: ["Ctrl+Tab e Ctrl+Shift+Tab mudam de separador, e Ctrl+W fecha o que está aberto."],
      limits: ["As teclas não se podem mudar.", "Num terminal, quase todas as teclas são da shell."],
      covers: ["cmd:Help: Keyboard shortcuts", "help:shortcuts"],
    },
  ],
};
