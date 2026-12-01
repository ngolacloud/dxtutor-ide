/* Notas para a documentação oficial dos controlos da janela. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const TITLEBAR_NOTES: FeatureNotes = {
  id: "titlebar",
  title: "A barra de título: minimizar, maximizar, fechar, arrastar e redimensionar",
  summary:
    "A app corre sem a moldura do sistema: a barra de título é da própria IDE, como no Antigravity e no VS Code. Os três botões finos à direita minimizam, maximizam (ou restauram) e fecham a janela; arrastar a barra move a janela; um clique duplo nela maximiza; e as arestas da janela continuam a agarrar-se para redimensionar.",
  code: [
    "ui-app/src/features/titlebar/",
    "ui-app/src/platform/tauri/frame.ts",
    "src-tauri/tauri.conf.json",
    "src-tauri/capabilities/default.json",
  ],
  updated: "2026-12-01",
  actions: [
    {
      title: "Minimizar, maximizar/restaurar e fechar a janela",
      where: ["barra de título › os três botões à direita"],
      what:
        "Os controlos da janela da própria IDE. O botão do meio troca de ícone conforme o estado: um quadrado para maximizar, dois quadrados sobrepostos para restaurar.",
      howTo: [
        "Carrega no traço para minimizar.",
        "Carrega no quadrado para maximizar; com a janela maximizada, o mesmo botão restaura-a.",
        "Carrega no X para fechar a janela (o vermelho só aparece com o ponteiro em cima, para não se fechar por engano).",
      ],
      flow: [
        "Cada botão chama o comando correspondente do plugin de janela do Tauri (minimizar, maximizar/restaurar, fechar), pelas permissões declaradas em `src-tauri/capabilities/default.json`.",
        "O estado «maximizada» pergunta-se SEMPRE à janela — ao arrancar, depois de maximizar e quando a janela muda de tamanho (com uma pausa de 150 ms, para arrastar não fazer um pedido por fotograma). O ícone nunca adivinha o estado.",
        "Se a janela recusar (por exemplo, uma permissão em falta), aparece um aviso com o erro — nunca um botão que não faz nada em silêncio.",
      ],
      tips: ["No browser não há janela para controlar: os botões nem aparecem."],
      limits: ["Só na app desktop."],
      covers: ["win:minimize", "win:maximize", "win:close"],
    },
    {
      title: "Mover e redimensionar a janela",
      where: ["barra de título (arrastar)", "arestas e cantos da janela"],
      what:
        "Arrastar a barra de título move a janela; um clique duplo nela maximiza ou restaura. As quatro arestas e os quatro cantos agarram-se para redimensionar, como numa janela com moldura.",
      howTo: [
        "Agarra um sítio vazio da barra de título e arrasta para mover a janela.",
        "Clique duplo na barra para maximizar; outro clique duplo restaura.",
        "Leva o ponteiro a uma aresta ou canto (o cursor muda) e arrasta para redimensionar.",
      ],
      flow: [
        "Um `mousedown` na barra que não caia num botão nem num campo de texto chama o comando de arrastar do plugin: a partir daí é o gestor de janelas que manda, por isso não há arrasto a saltar.",
        "Um `mousedown` numa das oito pegas (`.rz-grip`, 3 px nas arestas e 8 px nos cantos) chama o comando de redimensionar com a direcção dessa pega.",
        "Com a janela maximizada as pegas desaparecem: não há o que redimensionar.",
      ],
      tips: [
        "Os menus, a caixa de comandos e os interruptores de layout da barra nunca arrastam a janela — são botões, e o clique é deles.",
      ],
      limits: [
        "Só na app desktop. Mover e redimensionar são do gestor de janelas do sistema: num ambiente sem gestor de janelas (um servidor X de teste, por exemplo) o pedido chega mas nada se move.",
      ],
      covers: ["titlebar:drag", "titlebar:resize"],
    },
  ],
};
