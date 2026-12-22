/* Notas para a documentação oficial do Run and Debug. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const DEBUG_NOTES: FeatureNotes = {
  id: "debug",
  title: "Run and Debug: ver e mudar os valores com o programa parado",
  summary:
    "Com o programa parado, vês quanto vale cada nome sem sair do código, mudas um valor para experimentar uma hipótese e recomeças com o código que acabaste de escrever.",
  code: ["ui-app/src/features/debug/", "ui-app/src/app/hover-value.ts", "crates/tutor-eval/src/dapc.rs", "crates/tutor-eval/src/dbglang.rs"],
  updated: "2026-12-23",
  actions: [
    {
      title: "Depurar um programa ou um teste em Python ou Go",
      where: ["editor › F5", "Run and Debug › depurar um teste"],
      what: "Os breakpoints, os passos, a pilha e as variáveis funcionam em Python e em Go como em Rust, e o Co-Dev conduz a mesma sessão com o /debug.",
      howTo: [
        "Abre a pasta do projecto e põe um breakpoint.",
        "Carrega em F5 e escolhe o programa, ou escolhe um teste pelo nome.",
        "Para o Co-Dev encontrar e corrigir o problema, escreve /debug com o nome do teste que falha.",
      ],
      flow: [
        "Python usa o debugpy do projecto (.venv ou venv) ou o do dxtutor; Go usa o dlv.",
        "Uma excepção que ninguém apanha, um teste que falha ou um panic param o programa nessa linha; a caixa no painel desliga-o.",
      ],
      tips: ["Se faltar o depurador, o dxtutor mostra o comando que o instala: copia-o para o terminal."],
      limits: [
        "O dxtutor não instala o debugpy nem o dlv.",
        "Um projecto Django corre-se com o RUN, não com o F5.",
        "Em Python, passar o rato não mostra uma property: lê-la correria código do teu programa.",
      ],
      covers: ["f5:python-go"],
    },
    {
      title: "Ver o valor ao passar o rato",
      where: ["editor › rato parado sobre um nome, com o programa parado nesse ficheiro"],
      what: "Mostra o tipo e o valor da variável ou do campo debaixo do rato, com os primeiros campos se for uma estrutura.",
      howTo: [
        "Põe um breakpoint, carrega em F5 e espera pela paragem.",
        "Deixa o rato parado meio segundo sobre um nome, p.ex. `total`, ou sobre um campo, p.ex. `head` em `self.order.head`.",
      ],
      flow: [
        "O valor lê-se no frame escolhido na pilha e aparece primeiro; a informação do servidor de linguagem junta-se por baixo quando chega.",
        "Só se avaliam nomes e campos: uma chamada, uma macro ou texto não mostram valor, porque passar o rato não pode correr código do teu programa.",
      ],
      tips: ["Escolhe outro frame na pilha para veres os valores de quem chamou a função."],
      limits: ["Precisa de uma sessão DAP (lldb-dap); com o gdb há só os valores no painel.", "Só no ficheiro do frame escolhido, e enquanto o programa está parado."],
      covers: ["hover:value"],
    },
    {
      title: "Mudar o valor de uma variável",
      where: ["Run and Debug › Variables › «✎» na linha da variável, ou duplo clique nela"],
      what: "Muda o valor na memória do programa parado, para experimentares o que acontece sem recompilar.",
      howTo: ["Com o programa parado, carrega em «✎» na linha da variável.", "Escreve o valor e carrega em Enter; Esc deixa como estava.", "Continua ou anda um passo: o programa segue com o valor novo."],
      flow: ["O depurador recebe o valor (`setVariable`), e o painel, as watches e os valores no editor lêem-se outra vez. Um valor que o depurador recusa não muda nada, e um aviso diz porquê."],
      limits: ["Só valores simples (números, booleanos, caracteres): uma estrutura muda-se campo a campo.", "O ficheiro não muda: no próximo arranque o valor volta a ser o do código.", "Numa gravação (rr) não se muda nada: ela já aconteceu."],
      covers: ["dbg-set"],
    },
    {
      title: "Recomeçar com o código de agora (Restart)",
      where: ["barra do depurador › Recomeçar", "atalho › Ctrl+Shift+F5"],
      what: "Pára a sessão, volta a construir o mesmo programa ou teste e lança-o com os mesmos argumentos e breakpoints.",
      howTo: ["Corrige o código durante a paragem.", "Carrega em «Recomeçar»."],
      flow: ["Se o código não compila, o programa antigo não é lançado: o painel mostra o erro.", "Um teste volta a ser escolhido pelo nome; se já não existir, o painel di-lo."],
      limits: ["Um executável que indicaste à mão é lançado como está: o dxtutor não sabe como se constrói.", "Numa gravação (rr), volta ao princípio da gravação."],
      covers: ["tb:restart"],
    },
  ],
};
