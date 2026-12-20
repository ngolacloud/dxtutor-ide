/* ═══════════ Co-Dev — domínio: porque é que o Co-Dev responde sem ferramentas (ADR-0017 D3) ═══════════
   Quando o agente v2 não está disponível, a conversa continua no chat antigo (responde e propõe ficheiros, não corre
   comandos nem testes). Isso nunca acontece em silêncio: a razão diz-se uma vez por conversa, com a acção que a
   resolve. Puro: sem DOM nem window. */

/** O que falta ao agente v2: o do gateway (`browser`, `legacy`, `provider`, `folder`) ou um modelo sem tool calling
 *  nativo (`tools`, descoberto no 1.º pedido). */
export type EngineReason = "browser" | "legacy" | "provider" | "tools" | "folder";

/** A acção que resolve cada razão: escolher outro modelo, ligar o agente, abrir uma pasta; o browser não tem nenhuma
 *  (não tem disco nem processos). */
export type EngineFix = "pickModel" | "useAgent" | "openFolder";

export function engineFix(r: EngineReason): EngineFix | null {
  switch (r) {
    case "provider":
    case "tools":
      return "pickModel";
    case "legacy":
      return "useAgent";
    case "folder":
      return "openFolder";
    case "browser":
      return null;
  }
}

const REASONS: readonly EngineReason[] = ["browser", "legacy", "provider", "tools", "folder"];
/** O `data-on` de um botão volta a ser uma razão (outro texto: `null`). */
export const parseEngineReason = (s: string): EngineReason | null => REASONS.find((r) => r === s) ?? null;

/** Diz-se uma vez por conversa e por razão (a nova conversa volta a dizer). */
export function makeNoticeOnce(): { first(r: EngineReason): boolean; reset(): void } {
  const said = new Set<EngineReason>();
  return {
    first: (r) => {
      if (said.has(r)) return false;
      said.add(r);
      return true;
    },
    reset: () => said.clear(),
  };
}

/** `/project` cria o Project a partir de `.dxtutor/backlog.json`: sem ele, primeiro o `/backlog`. A resposta da leitura
 *  diz se o ficheiro falta (só «não existe»; outro erro deixa o agente decidir, como antes). */
export const BACKLOG_DRAFT = ".dxtutor/backlog.json";
export const isMissingFileError = (message: string): boolean => /os error 2\b|no such file|not found|cannot find the (file|path)/i.test(message);
