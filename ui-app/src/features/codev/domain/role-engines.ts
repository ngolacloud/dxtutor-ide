/* ADR-0010 G1 — quem faz cada papel do Co-Dev: o modelo com chave (o agente v2) ou um agente da conta da pessoa (ACP).
   Dois papéis têm escolha: o Coder (as conversas, o que o chip do modelo escolhe) e o Planner (o modo Plano e o
   `/plano`). O Planner pode ficar «o mesmo da conversa» (o que já era), ir ao modelo com chave ou a um agente da conta.
   O revisor independente, as issues e as worktrees continuam no modelo com chave (G2). PURO: sem DOM, sem window. */

/** Os papéis que um agente da conta pode fazer. */
export type AcpRole = "code" | "plan";

/** A escolha do Planner: `""` o mesmo da conversa, `"model"` o modelo com chave, senão o id de um agente da conta. */
export const PLAN_SAME = "";
export const PLAN_MODEL = "model";

/** O papel de um arranque: o modo Plano do compositor e o `/plano` são do Planner; o resto, do Coder. */
export function roleOf(o: { mode?: string; planning?: boolean }): AcpRole {
  return o.mode === "plan" || o.planning ? "plan" : "code";
}

/** O motor de um papel (`null`: o agente v2 com o modelo do chip). `code` é a escolha do chip; `plan`, a do Planner;
 *  `installed` diz se um agente ainda está instalado: um Planner que aponta para um agente que já lá não está volta
 *  ao da conversa, em vez de falhar no arranque. */
export function engineForRole(role: AcpRole, code: string | null, plan: string, installed: (id: string) => boolean): string | null {
  if (role === "code" || plan === PLAN_SAME) return code || null;
  if (plan === PLAN_MODEL) return null;
  return installed(plan) ? plan : code || null;
}

/** A escolha guardada do Planner, validada: um valor que não é uma das três formas vale «o mesmo da conversa». */
export function parsePlanChoice(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  return v === PLAN_MODEL || /^[a-z0-9][a-z0-9-]{0,63}$/.test(v) ? v : PLAN_SAME;
}
