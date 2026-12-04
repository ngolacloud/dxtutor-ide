/* Notas para a documentação oficial da barra lateral «Sessões». Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const SESSIONS_NOTES: FeatureNotes = {
  id: "sessions",
  title: "Sessões: projectos, worktrees, conversas do Co-Dev e agentes num só sítio",
  summary:
    "A vista «Sessões» da barra de actividade mostra tudo o que trabalha na pasta aberta: cada projecto do workspace, os checkouts onde se trabalha — a pasta principal, no ramo em uso, e as worktrees dos Co-Devs e dos agentes externos — e, em cada checkout, as conversas do Co-Dev e os agentes, com o estado, o modelo e há quanto tempo. O que precisa de ti conta na barra de actividade; o que acabou e ainda não viste aparece a negrito.",
  code: ["ui-app/src/features/sessions/", "ui-app/src/features/codev.ts", "ui-app/src/features/agents/index.ts"],
  updated: "2026-12-04",
  actions: [
    {
      title: "Ver e abrir o que corre",
      where: ["barra de actividade › Sessões"],
      what: "Cada linha é uma conversa do Co-Dev ou um agente externo, dentro do checkout em que trabalha. Clicar numa conversa mostra-a no painel do Co-Dev; clicar num agente abre o separador com o terminal dele. Uma issue à espera de que outra sessão feche também aparece, com a issue com que choca.",
      howTo: [
        "Abre a pasta do projecto e carrega no ícone «Sessões» da barra de actividade.",
        "Procura a conversa ou o agente no checkout onde trabalha (a pasta principal ou uma worktree).",
        "Clica na linha para a abrir.",
      ],
      flow: [
        "O Co-Dev regista `services.codevWork` (as sessões da faixa «Co-Devs», com o pedido, o modelo e as horas do mapa de agentes, e as worktrees `codev_worktrees`); os agentes registam `services.agents` (as corridas e as worktrees sobradas).",
        "`sessions/domain/tree.ts` arruma-os: uma conversa vai para o projecto da sua issue (H2), um agente para o projecto da pasta onde corre (a raiz, numa worktree), e cada um para o checkout em que trabalha. Primeiro o que precisa de ti, depois o que trabalha, depois o resto.",
        "A vista ouve as mudanças dos donos e redesenha-se no máximo a cada 50 ms; enquanto algo trabalha, a idade anda de segundo a segundo.",
      ],
      tips: [
        "O número na barra de actividade conta as conversas com uma decisão à tua espera.",
        "Um agente «calado» não escreveu nada há uns segundos: pode estar à tua espera ou a pensar — as CLIs não dizem qual.",
        "Uma worktree sem nada a correr fica em itálico («nada a correr aqui»); limpa-a na faixa «Co-Devs» ou na faixa «Agentes».",
      ],
      limits: [
        "Só na app desktop com uma pasta aberta.",
        "Mostra o que está aberto nesta janela: as conversas gravadas que não estão abertas retomam-se pelo Co-Dev.",
      ],
      covers: ["sessions:open"],
    },
    {
      title: "Trocar de projecto e arrumar a vista",
      where: ["Sessões › nome do projecto", "Sessões › ramo do checkout", "Sessões › ◉ (só o activo)", "Sessões › ＋ (lançar um agente)"],
      what: "Clicar num projecto que não é o actual torna-o o actual (o mesmo que o `◫` da barra de estado: o Project e as conversas novas passam a ser dele); clicar no actual fecha-o ou abre-o. Clicar no ramo de um checkout fecha ou abre a lista dele. O ◉ mostra só o que trabalha, espera ou está por ver. O ＋ lança um agente externo.",
      howTo: [
        "Clica no nome de outro projecto para trabalhar nele.",
        "Carrega em ◉ para esconder o que já acabou e já viste.",
      ],
      flow: [
        "Trocar de projecto chama `workspaceProjects.select` (lembrado por pasta). O que está aberto ou fechado e o filtro são só desta vista (não se gravam).",
        "O ＋ é o mesmo «Agents: Lançar um Agente…» da paleta (`services.agents.start`).",
      ],
      tips: ["Um projecto fechado mostra quantas coisas estão activas nele."],
      limits: ["O ＋ só aparece com os agentes externos disponíveis (app desktop com pasta)."],
      covers: ["sessions:project", "sessions:checkout", "sessions:filter", "sessions:startAgent"],
    },
  ],
};
