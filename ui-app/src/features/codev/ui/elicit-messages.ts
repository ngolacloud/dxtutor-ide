/* Co-Dev — textos do formulário que um servidor MCP pede (H7, elicitação). */
export const ELICIT_MESSAGES = {
  en: {
    title: "{server} asks you",
    lede: "An MCP server of this conversation needs these values to go on. What you send goes to that server only — never type passwords or keys here.",
    ledeAgent: "The agent needs your answer to go on. Never type passwords or keys here.",
    accept: "Send",
    decline: "Decline",
    cancel: "Cancel",
    required: "required",
    choose: "Choose…",
    yes: "Yes",
    missing: "Fill in: {fields}",
    invalid: "Not a number: {fields}",
    count: "Wrong number of choices: {fields}",
    pick: "Choose {min} to {max}",
    failed: "Not sent: {error}",
  },
  ptAO: {
    title: "{server} pergunta-te",
    lede: "Um servidor MCP desta conversa precisa destes valores para continuar. O que envias vai só para esse servidor — nunca escrevas aqui palavras-passe nem chaves.",
    ledeAgent: "O agente precisa da tua resposta para continuar. Nunca escrevas aqui palavras-passe nem chaves.",
    accept: "Enviar",
    decline: "Recusar",
    cancel: "Cancelar",
    required: "obrigatório",
    choose: "Escolhe…",
    yes: "Sim",
    missing: "Preenche: {fields}",
    invalid: "Não é um número: {fields}",
    count: "Número de escolhas errado: {fields}",
    pick: "Escolhe de {min} a {max}",
    failed: "Não foi enviado: {error}",
  },
} as const;

export type ElicitKey = keyof (typeof ELICIT_MESSAGES)["en"];
