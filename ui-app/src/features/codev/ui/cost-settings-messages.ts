/* Textos das Definições › Custo e desempenho: o que cada parâmetro muda e o que se perde com ele. */
import type { Messages } from "../../../app/i18n";

export const COST_SETTINGS_MESSAGES = {
  en: {
    preset: "Profile", presetSub: "Sets everything below at once.",
    economy: "Economy", balanced: "Balanced", thorough: "Thorough", custom: "Custom: none of the profiles.",
    scope: "These apply to new conversations with Co-Dev. An agent of your account (Claude Code, Codex…) has its own model and effort, under Agents.",
    effort: "Effort", effortSub: "How much the model thinks before it acts. Less effort costs less and answers sooner; hard tasks may need more tries.",
    effort_low: "Low", effort_medium: "Medium", effort_high: "High", effort_xhigh: "Extra high", effort_max: "Maximum",
    light: "Light model for research", lightSub: "Sub-agents that only read use the provider's cheaper model.", lightAria: "Use the light model for research sub-agents",
    subagentEffort: "Sub-agents' effort", subagentEffortSub: "Their reports are short: less effort is often enough.", same: "Same as the conversation",
    turnUsd: "Limit per turn", turnUsdSub: "Co-Dev stops before a turn costs more than this. It needs a model with a known price.", noLimit: "No limit",
    maxRequests: "Requests per turn", maxRequestsSub: "How many times Co-Dev may call the model in one turn. A low number stops a turn that goes round in circles, and also a long task.",
    resultChars: "Tool output kept", resultCharsSub: "The output of a command or a search is sent again with every request. Less costs less; Co-Dev may have to ask for the part that was cut.", chars: "{n} characters",
    compactAt: "Summarise the conversation at", compactAtSub: "A long conversation costs more with each request. A summary makes it short again, and loses detail.", tokens: "{n} tokens",
    usual: "{v} (default)", usualModel: "Default for the model",
    see: "See what each agent costs",
  },
  ptAO: {
    preset: "Perfil", presetSub: "Muda tudo o que está abaixo de uma vez.",
    economy: "Económico", balanced: "Equilibrado", thorough: "Rigoroso", custom: "À medida: nenhum dos perfis.",
    scope: "Valem para as conversas novas com o Co-Dev. Um agente da tua conta (Claude Code, Codex…) tem o seu modelo e o seu esforço, em Agentes.",
    effort: "Esforço", effortSub: "Quanto o modelo pensa antes de agir. Menos esforço custa menos e responde mais cedo; tarefas difíceis podem precisar de mais tentativas.",
    effort_low: "Baixo", effort_medium: "Médio", effort_high: "Alto", effort_xhigh: "Muito alto", effort_max: "Máximo",
    light: "Modelo leve para investigar", lightSub: "Os sub-agentes que só lêem usam o modelo mais barato do fornecedor.", lightAria: "Usar o modelo leve nos sub-agentes que investigam",
    subagentEffort: "Esforço dos sub-agentes", subagentEffortSub: "Os relatórios deles são curtos: menos esforço costuma chegar.", same: "Igual ao da conversa",
    turnUsd: "Limite por volta", turnUsdSub: "O Co-Dev pára antes de uma volta custar mais do que isto. Precisa de um modelo com preço conhecido.", noLimit: "Sem limite",
    maxRequests: "Pedidos por volta", maxRequestsSub: "Quantas vezes o Co-Dev pode chamar o modelo numa volta. Um número baixo pára uma volta que anda em círculos, e também uma tarefa longa.",
    resultChars: "Saída das ferramentas", resultCharsSub: "A saída de um comando ou de uma pesquisa volta a ir em cada pedido. Menos custa menos; o Co-Dev pode ter de pedir a parte cortada.", chars: "{n} caracteres",
    compactAt: "Resumir a conversa aos", compactAtSub: "Uma conversa longa custa mais a cada pedido. Um resumo volta a encurtá-la, e perde pormenor.", tokens: "{n} tokens",
    usual: "{v} (por omissão)", usualModel: "O valor do modelo",
    see: "Ver o que cada agente custa",
  },
} satisfies Messages<string>;
export type CostSettingsKey = keyof typeof COST_SETTINGS_MESSAGES.en;
