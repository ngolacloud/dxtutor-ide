/* Quem responde na conversa vazia: o que está ESCOLHIDO no compositor (o agente da conta ou o modelo), nunca a lista dos
   que poderiam responder — a nota dizia «Ollama answers» com o Opus escolhido em baixo (2026-12-22). Puro. */

export interface AnsweringInput {
  /** o nome do agente da conta escolhido (`null`: responde o modelo) */
  account: string | null;
  /** o fornecedor escolhido no compositor */
  chosen: string;
  /** o fornecedor pode responder (ligado, permitido, com chave ou local) */
  ready(provider: string): boolean;
  name(provider: string): string;
  /** os fornecedores que a política deixa usar */
  providers: string[];
}

/** `answers`: responde esse; `notConnected`: o escolhido não pode responder, mas há outro que pode; `none`: nenhum pode. */
export type Answering = { kind: "answers" | "notConnected"; name: string } | { kind: "none" };

export function answering(i: AnsweringInput): Answering {
  if (i.account) return { kind: "answers", name: i.account };
  if (i.ready(i.chosen)) return { kind: "answers", name: i.name(i.chosen) };
  return i.providers.some((k) => i.ready(k)) ? { kind: "notConnected", name: i.name(i.chosen) } : { kind: "none" };
}
