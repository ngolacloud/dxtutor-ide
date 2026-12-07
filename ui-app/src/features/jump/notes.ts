/* Notas para a documentação oficial da paleta de salto. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const JUMP_NOTES: FeatureNotes = {
  id: "jump",
  title: "Paleta de salto: ir de uma vez para uma conversa, um agente, um separador, uma worktree ou um projecto",
  summary:
    "Com várias conversas do Co-Dev, agentes externos, worktrees e separadores abertos ao mesmo tempo, procurar onde está cada coisa custa cliques. A paleta de salto junta tudo numa lista — primeiro o que precisa de ti, depois o que está a trabalhar, os separadores, o que acabou e ainda não viste — e uma escolha leva-te lá.",
  code: ["ui-app/src/features/jump/", "ui-app/src/features/sessions/domain/tree.ts", "ui-app/src/features/palette.ts"],
  updated: "2026-12-07",
  actions: [
    {
      title: "Saltar para…",
      where: ["atalho › Ctrl+Shift+J", "paleta › Ir: Saltar para…"],
      what: "Abre a paleta com as conversas do Co-Dev, os agentes externos, as issues à espera, os separadores abertos do editor, as worktrees e os projectos do workspace; cada linha diz o tipo, o estado, o projecto, o ramo e há quanto tempo. Escolher uma linha abre-a.",
      howTo: [
        "Carrega em Ctrl+Shift+J (também com o foco num terminal: a tecla é da app).",
        "Escreve para filtrar: o título procura-se letra a letra, como no Ctrl+P; o resto da linha (estado, projecto, ramo, caminho) por palavras — «precisa web» mostra só o que precisa de ti no projecto web.",
        "Enter (ou um clique) leva-te lá; Esc fecha.",
      ],
      flow: [
        "A lista é a MESMA árvore da barra lateral «Sessions» (projecto → checkout → conversa/agente), lida no momento em que a paleta abre, mais os separadores do editor. Nada fica guardado à parte.",
        "A ordem: o que precisa de ti (uma decisão, hunks por rever), o que trabalha, os separadores pela ordem da barra, o que acabou e ainda não viste, o resto das conversas e agentes, as worktrees, os projectos e, por último, o separador onde já estás.",
        "Uma conversa abre-se no painel do Co-Dev e um agente no seu terminal (e deixam de estar por ver); um separador mostra-se; uma issue à espera abre a conversa do Co-Dev, onde está a faixa «Co-Devs».",
        "Uma worktree com alguém a trabalhar nela leva a essa conversa ou a esse agente; uma sem ninguém abre a vista dos recursos das worktrees (o que ocupa, os processos, adormecer, remover).",
        "Um projecto que não é o actual passa a sê-lo (como o clique na barra «Sessions») e a barra abre-se nele.",
      ],
      tips: ["O ponto de cada linha tem a cor do estado, como na barra «Sessions»: amarelo precisa de ti, verde a trabalhar, vermelho falhou."],
      limits: [
        "Sem pasta aberta (e no browser) só há os separadores.",
        "Os projectos só aparecem num workspace com mais de um projecto.",
        "O Ctrl+J continua a abrir e fechar o painel inferior, como no VS Code.",
      ],
      covers: ["cmd:Go: Jump To…"],
    },
  ],
};
