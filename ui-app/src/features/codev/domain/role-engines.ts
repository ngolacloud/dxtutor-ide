/* ADR-0010 G1 — quem faz cada papel do Co-Dev: o modelo com chave (o agente v2) ou um agente da conta da pessoa (ACP).
   Dois papéis têm escolha: o Coder (as conversas, o que o chip do modelo escolhe) e o Planner (o modo Plano e o
   `/plano`). O Planner pode ficar «o mesmo da conversa» (o que já era), ir ao modelo com chave ou a um agente da conta.
   G2a/G2b: o papel Issues — o Co-Dev de uma issue do Project, na própria pasta ou na worktree dela — vai ao modelo
   com chave, a não ser que a pessoa escolha um agente da conta. G2c: o papel Revisor — o revisor independente da
   revisão que uma pessoa pede antes de integrar — também (a autonomia continua no modelo com chave). PURO: sem DOM,
   sem window. */

/** Os papéis que um agente da conta pode fazer. */
export type AcpRole = "code" | "plan" | "issue" | "review";

/** A escolha do Planner: `""` o mesmo da conversa, `"model"` o modelo com chave, senão o id de um agente da conta. */
export const PLAN_SAME = "";
export const PLAN_MODEL = "model";

/** O papel de um arranque: uma issue (na pasta ou na worktree dela) é do papel Issues; o modo Plano do compositor e o
 *  `/plano` são do Planner; o resto, do Coder. */
export function roleOf(o: { mode?: string; planning?: boolean; issue?: boolean }): AcpRole {
  if (o.issue) return "issue";
  return o.mode === "plan" || o.planning ? "plan" : "code";
}

/** O motor que a pessoa ESCOLHEU para um papel (`null`: o agente v2 com o modelo do chip). `code` é a escolha do chip;
 *  `plan`, a do Planner; `issue`, a das issues. ADR-0010 C2: não olha a se o agente está instalado — um que falte não
 *  se troca calado (`application/role-choice.ts` pergunta). */
export function engineForRole(role: AcpRole, code: string | null, plan: string, issue = ""): string | null {
  if (role === "issue") return issue && issue !== PLAN_MODEL ? issue : null;
  if (role === "code" || plan === PLAN_SAME) return code || null;
  return plan === PLAN_MODEL ? null : plan;
}

/** G2c: o agente da conta que faz o papel Revisor (`null`: o modelo com chave) — só um escolhido e ainda instalado.
 *  «Pedir revisão» pergunta antes o que fazer quando ele falta (ADR-0010 C2). */
export function reviewerAgent(choice: string, installed: (id: string) => boolean): string | null {
  return choice && choice !== PLAN_MODEL && installed(choice) ? choice : null;
}

/** A escolha guardada do Planner (e a do papel Issues: `""` é o modelo com chave), validada: um valor que não é uma
 *  das formas vale `""`. */
export function parsePlanChoice(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  return v === PLAN_MODEL || /^[a-z0-9][a-z0-9-]{0,63}$/.test(v) ? v : PLAN_SAME;
}
