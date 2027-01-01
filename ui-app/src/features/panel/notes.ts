/* Notas para a documentação oficial do painel inferior e do terminal. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const PANEL_NOTES: FeatureNotes = {
  id: "panel",
  title: "Terminal e painel inferior",
  summary:
    "O painel inferior tem o terminal, os problemas, a saída e os serviços do projecto. O terminal corre a tua shell verdadeira, na pasta aberta, com o teu histórico e as tuas configurações.",
  code: ["ui-app/src/features/panel/", "ui-app/src/features/panel-size.ts", "src-tauri/src/pty.rs", "src-tauri/src/system_terminal.rs"],
  updated: "2026-12-31",
  actions: [
    {
      title: "Usar o terminal",
      where: ["Ctrl+` (Control também no Mac)", "Ctrl+Shift+` (outro terminal)", "Ctrl+Shift+5 (dividir)", "barra do painel › Terminal"],
      what: "Abre a tua shell na pasta do projecto. Os programas que usam o rato, como o vim, o htop ou o lazygit, recebem os cliques e a roda.",
      howTo: [
        "Carrega em Ctrl+` para abrir ou fechar o terminal.",
        "Usa o «+» para outro terminal e a seta ao lado para escolher a shell.",
        "Selecciona com o rato e copia: Cmd+C no Mac, Ctrl+Shift+C no Linux e no Windows.",
        "Cola com Cmd+V no Mac, ou com Ctrl+Shift+V no Linux e no Windows.",
      ],
      flow: [
        "O backend abre um terminal do sistema (PTY) e arranca a shell. No macOS é uma shell de login, como no Terminal da Apple, para o PATH ser o mesmo.",
        "A saída chega em lotes de 5 ms. Se a página ficar para trás, o programa espera um pouco, como em qualquer terminal, e a app não enche a memória.",
        "O que escreves entra numa fila com ordem. Colar um texto grande num programa que não está a ler já não prende a janela.",
      ],
      tips: [
        "No Mac, as teclas com Control são da shell: Ctrl+R procura no histórico e Ctrl+C pára o programa. Cmd+K limpa o terminal.",
        "Num programa que usa o rato, segura Shift (Option no Mac) para seleccionar texto.",
        "No Mac, a tecla Option escreve caracteres. Para a usar como Meta, liga «Tecla Option como Meta» no menu da seta.",
      ],
      limits: [
        "No browser o terminal é uma imitação: só conhece os ficheiros e o git desta pasta.",
        "Desenha-se dentro da janela da app, não é a aplicação de terminal do sistema. Para essa, vê «Abrir no terminal do sistema».",
      ],
      covers: ["xt-new", "xt-profiles", "xt-split", "xt-kill", "xt-clear"],
    },
    {
      title: "Abrir no terminal do sistema",
      where: ["barra do terminal › Abrir no terminal do sistema", "paleta › Terminal: Abrir no terminal do sistema"],
      what: "Abre a pasta onde estás na aplicação de terminal do teu sistema.",
      howTo: ["Abre uma pasta.", "Carrega no botão da barra do terminal."],
      flow: [
        "O backend confirma que a pasta é a do projecto ou está dentro dela.",
        "Arranca o Terminal no macOS, o Windows Terminal ou o PowerShell no Windows, e o terminal escolhido pela distribuição no Linux. A pasta vai como argumento, sem passar por uma shell.",
      ],
      limits: ["Não se escolhe outra aplicação: no macOS abre sempre o Terminal da Apple."],
      covers: ["xt-system"],
    },
    {
      title: "Mudar o tamanho do painel",
      where: ["borda de cima do painel", "barra do painel › Maximizar o painel"],
      what: "Aumenta, diminui, maximiza ou fecha o painel. A altura fica guardada.",
      howTo: [
        "Arrasta a borda de cima para mudar a altura.",
        "Faz duplo clique na borda para maximizar, e outra vez para repor.",
        "Com o teclado, põe o foco na borda e usa as setas, Home, End e Enter.",
      ],
      flow: ["Enquanto arrastas só muda a altura. O programa do terminal recebe o tamanho novo quando paras."],
      tips: ["Larga a borda no fundo da janela para fechar o painel.", "Abrir um ficheiro repõe o tamanho de um painel maximizado."],
      covers: ["panel:size"],
    },
  ],
};
