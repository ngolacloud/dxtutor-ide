/* Notas para a documentação oficial das quotas na barra de estado. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const QUOTA_NOTES: FeatureNotes = {
  id: "quota",
  title: "Quotas dos fornecedores na barra de estado",
  summary:
    "Mostra quanto já gastaste da quota do fornecedor que o Co-Dev usa e quando ela repõe, tal como o fornecedor o diz: os limites que a API devolve em cada resposta e, se usas o Codex CLI, as janelas de 5 horas e semanal do teu plano. Nada é estimado: sem números, o item não aparece.",
  code: ["ui-app/src/features/quota/", "crates/tutor-agent/src/quota.rs", "src-tauri/src/commands/llm_policy.rs (quota_status)"],
  updated: "2026-12-05",
  actions: [
    {
      title: "Ver as quotas dos fornecedores",
      where: ["barra de estado › item com o medidor (antes do ctx)"],
      what: "O item diz a percentagem gasta da janela mais apertada do fornecedor activo do Co-Dev e quanto falta para repor (fica amarelo a partir de 80 %, vermelho com o limite atingido). Um clique abre a lista de todos os fornecedores com cada janela, o que falta, a hora a que repõe e de onde e quando se leu.",
      howTo: [
        "Conversa com o Co-Dev: depois da primeira resposta, o item aparece com os números da API.",
        "Passa o rato por cima para ver a janela e a hora de reposição; clica para a lista completa.",
        "Esc, ✕ ou um clique fora fecham a lista.",
      ],
      flow: [
        "Cada resposta do modelo ao Co-Dev traz cabeçalhos de limite (`anthropic-ratelimit-*` da Anthropic, `x-ratelimit-*` do formato OpenAI); o backend guarda os da última resposta de cada fornecedor, uma resposta 429 incluída (`tutor_agent::quota`).",
        "Os limites do plano do Codex CLI lêem-se do fim da sessão mais recente que ele gravou em `~/.codex/sessions` (ou `$CODEX_HOME`), só se tiver menos de 8 dias.",
        "A UI pergunta ao `quota_status` no arranque, no fim de cada volta do Co-Dev e de minuto a minuto. Uma janela cuja hora de reposição já passou conta como reposta.",
        "Nenhuma credencial é lida para isto e nada é enviado: só se lêem respostas que já chegaram e ficheiros desta máquina.",
      ],
      tips: [
        "Trocar de fornecedor do Co-Dev muda a janela que o item mostra.",
      ],
      limits: [
        "O Claude Code e o Gemini CLI não gravam o uso do plano nesta máquina: aparecem como «não reportado».",
        "Os números da API são do último pedido: com vários programas a usar a mesma chave, podem estar atrasados até à próxima resposta.",
        "O Ollama (local) não tem quota. No browser o item não existe.",
      ],
      covers: ["quota:toggle", "quota:close", "quota_status"],
    },
  ],
};
