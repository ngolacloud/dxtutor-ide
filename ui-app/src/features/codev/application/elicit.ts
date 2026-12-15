/* ═══════════ Co-Dev — caso de uso: responder ao formulário de um servidor MCP (H7, elicitação) ═══════════
   Um formulário de cada vez (os outros esperam por ordem). A resposta vai ao Rust, que a valida contra o formulário:
   recusada, o motivo fica no formulário e a pessoa corrige; `false` = já ninguém espera (acabou o tempo, a sessão
   parou) e o formulário fecha. Deps injectadas; sem DOM. */

import type { ElicitForm } from "../domain/elicit";

export type ElicitAction = "accept" | "decline" | "cancel";

export interface ElicitDeps {
  /** mostra o formulário; `decide` devolve o erro a mostrar ou `null` (fecha); devolve o que o fecha de fora */
  show(form: ElicitForm, decide: (c: { action: ElicitAction; content?: Record<string, unknown> }) => Promise<string | null>): () => void;
  reply(form: ElicitForm, action: ElicitAction, content?: Record<string, unknown>): Promise<boolean>;
  /** o texto de uma resposta recusada */
  failed(error: string): string;
}

export function makeElicit(deps: ElicitDeps) {
  const queue: ElicitForm[] = [];
  let open: ElicitForm | null = null;

  function next(): void {
    if (open) return;
    const form = queue.shift();
    if (!form) return;
    open = form;
    deps.show(form, async (c) => {
      try {
        await deps.reply(form, c.action, c.content);
      } catch (e) {
        return deps.failed(String((e as Error)?.message ?? e));
      }
      open = null;
      setTimeout(next, 0);
      return null;
    });
  }

  return {
    /** Um formulário chegou. */
    ask(form: ElicitForm): void {
      queue.push(form);
      next();
    },
    /** Quantos esperam (o aberto incluído). */
    waiting: (): number => queue.length + (open ? 1 : 0),
  };
}
