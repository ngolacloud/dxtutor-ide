/* Notas para a documentação oficial da caixa «Precisa de ti». Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const INBOX_NOTES: FeatureNotes = {
  id: "inbox",
  title: "A caixa «Precisa de ti»",
  summary:
    "Uma só lista do que está à espera de ti: decisões e perguntas do Co-Dev, alterações por rever, worktrees que não se criaram, passos da autonomia que pararam, agentes externos que acabaram ou estão calados, e conversas que acabaram enquanto olhavas para outra. Com o dxtutor em segundo plano, uma notificação do sistema avisa quando chega algo novo.",
  code: ["ui-app/src/features/inbox/", "src-tauri/src/commands/notify.rs (notify_desktop)"],
  updated: "2026-12-06",
  actions: [
    {
      title: "Ver o que precisa de ti",
      where: ["barra de estado › sino com o número (antes do ctx)", "paleta › Inbox: Mostrar o que precisa de ti"],
      what: "O sino diz quantas coisas esperam por ti e fica com a cor de aviso quando alguma não deixa o trabalho andar (uma decisão, uma revisão, uma worktree, a autonomia). Um clique abre a lista: cada linha diz o quê, porquê e há quanto tempo, com o botão que leva ao sítio onde se resolve.",
      howTo: [
        "Clica no sino da barra de estado (ou escolhe «Inbox: Mostrar o que precisa de ti» na paleta).",
        "Em cada linha, «Decidir», «Rever» ou «Abrir» leva-te à conversa, à revisão, ao painel de integração ou ao terminal do agente.",
        "Numa worktree que falhou, «Tentar outra vez» corre o mesmo comando aprovado e «Cancelar» desiste; «Mostrar» leva ao cartão com os passos.",
        "✕ tira da lista o que pode sair sem nada se fazer (um turno acabado, um agente que acabou ou está calado, uma paragem da autonomia); «Limpar os acabados» tira todos esses de uma vez.",
        "Esc, ✕ no topo ou um clique fora fecham a lista.",
      ],
      flow: [
        "A lista não guarda nada seu: pergunta a cada dono, no acto, o que está à espera — as sessões do Co-Dev (decisão pendente ou hunks por rever), os agentes externos, as criações de worktree falhadas e as paragens da autonomia — e arruma pela urgência (`buildInbox`, puro).",
        "Uma decisão ou uma revisão só sai quando a resolves no sítio dela; as outras saem com ✕ ou quando o dono deixa de as ter (abrir o painel de integração de uma issue esquece a paragem dela).",
        "Um turno acabado aparece só para uma conversa que não está à vista e que acabou depois da última vez que a abriste; um agente calado aparece ao fim de 30 s sem saída no terminal.",
        "A lista refaz-se quando um dono avisa que mudou e de 5 em 5 segundos (para as idades e os silêncios).",
      ],
      tips: [
        "«Calado» é só o silêncio no terminal: as CLIs dos agentes não dizem se estão à tua espera.",
      ],
      limits: [
        "Só existe na app desktop; no browser o sino não aparece.",
      ],
      covers: ["inbox:toggle", "inbox:close", "inbox:open", "inbox:dismiss", "inbox:retry", "inbox:cancel", "inbox:clear"],
    },
    {
      title: "Ser avisado com o dxtutor em segundo plano",
      where: ["lista «Precisa de ti» › caixa «Avisar-me quando o dxtutor está em segundo plano»"],
      what: "Quando chega à lista algo NOVO e o dxtutor não está à frente (outra aplicação tem o foco, ou está minimizado), o sistema mostra uma notificação com o que é. Ligada por omissão; a caixa desliga-a.",
      howTo: [
        "Abre a lista pelo sino e marca ou desmarca a caixa no fim.",
      ],
      flow: [
        "Só conta o que chegou depois de a app abrir: o que já esperava no arranque não notifica. Uma coisa que volta a acontecer (outra paragem, outra falha, outro turno) conta como nova.",
        "As chegadas juntam-se durante 1,5 s: várias de uma vez dão uma notificação («N coisas precisam de ti»).",
        "O backend (`notify_desktop`) corre um programa fixo — `notify-send` no Linux, `osascript` no macOS (o texto vai como argumento, nunca dentro do script) — com o texto passado pela redacção de segredos, cortado e sem começar por `-`.",
        "A preferência guarda-se nesta máquina (`dx-inbox-notify`).",
      ],
      limits: [
        "No Linux precisa do `notify-send` (pacote `libnotify-bin`); sem ele não há notificação e a lista continua a funcionar.",
        "No Windows ainda não há notificação.",
      ],
      covers: ["inbox:notify", "notify_desktop"],
    },
  ],
};
