/* Notas para a documentação oficial do separador «Agentes: custo e qualidade». Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const COSTS_NOTES: FeatureNotes = {
  id: "costs",
  title: "Agentes: custo e qualidade: o que cada agente e modelo gastou, e quanto do trabalho dele teve de ser refeito",
  summary:
    "Cada volta do Co-Dev, ou de um agente da tua conta (Claude Code, Codex…), fica medida: os tokens, o custo, se saiu bem à primeira e o retrabalho que deu. O separador compara os agentes e os modelos no projecto aberto e diz o que os números sugerem mudar.",
  code: ["ui-app/src/features/costs/", "src-tauri/src/agent_turns.rs", "crates/tutor-board/src/project/turns.rs"],
  updated: "2026-12-31",
  actions: [
    {
      title: "Ver o que cada agente custou e quanto acertou",
      where: ["paleta › Co-Dev: Custo e qualidade dos agentes", "Definições › Custo e desempenho › «Ver o que cada agente custa»"],
      what: "Mostra o total, quem gastou mais, quem usou mais tokens, quem acertou mais à primeira e quem saiu mais barato por volta boa; por baixo, uma tabela por agente e modelo, e o custo por dia.",
      howTo: [
        "Abre a paleta (Ctrl+Shift+P) e escolhe «Co-Dev: Custo e qualidade dos agentes».",
        "Escolhe 7, 30 ou 90 dias; «Actualizar» lê outra vez (no fim de cada volta lê sozinho).",
        "Lê «O que os números sugerem» e carrega em «Definições de custo e desempenho» para mudar os parâmetros.",
      ],
      flow: [
        "No fim de cada volta, a app grava uma linha na base local (`agent_turns`): agente, modelo, esforço, tokens, custo, blocos aceites e recusados, reparações, verificações, e como acabou. Os sub-agentes contam na volta que os pediu.",
        "Uma volta fica avaliada quando aceitas ou recusas blocos, quando as verificações do projecto correm, ou quando voltas ao checkpoint dela. Saiu bem à primeira se acabou sem blocos recusados, sem reparações, sem verificações a falhar, e não foi desfeita.",
        "O custo por volta boa divide tudo o que as voltas avaliadas custaram pelas boas: o retrabalho conta. A qualidade só compara quem já tem 5 voltas avaliadas.",
      ],
      tips: ["Para comparar dois modelos, usa-os no mesmo tipo de trabalho: um que só recebe as tarefas difíceis parece pior do que é."],
      limits: [
        "Só há números das voltas feitas a partir da versão que os mede, e só nesta máquina.",
        "Os valores são o preço dos tokens na API. Com uma subscrição não te são cobrados: servem para comparar.",
        "Um agente que não diz o custo (hoje, o Codex) aparece com os tokens e «sem preço conhecido», e fica fora dos totais em dinheiro.",
      ],
      covers: ["cmd:Co-Dev: Agents' cost and quality", "costs:period", "costs:refresh", "costs:settings"],
    },
  ],
};
