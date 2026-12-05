/* ═════════ feature `worktrees` — domínio: a criação de uma worktree, passo a passo (fase 5b) ═════════
   O backend diz cada passo da criação pelo evento `worktree://progress` (o `git worktree add`, depois cada ligação e
   cópia do setup): «a correr», depois «feito», «já lá estava» ou «falhou». Aqui estreita-se o evento e junta-se numa
   criação por dono (`codev`: uma issue; `agent`: um agente externo) e chave. PURO. */

export type Owner = "codev" | "agent";
export type StepState = "running" | "done" | "present" | "failed";

/** Um passo, tal como o backend o diz. */
export interface ProgressEvent {
  owner: Owner;
  root: string;
  key: string;
  project: string | null;
  step: number;
  total: number;
  line: string;
  state: StepState;
  error: string | null;
}

export interface Step {
  line: string;
  state: StepState;
  error: string | null;
}

/** Uma criação em curso, falhada (à espera de «tentar outra vez» ou «cancelar») ou acabada. */
export interface Creation {
  id: string;
  owner: Owner;
  key: string;
  project: string | null;
  title: string;
  total: number;
  steps: Step[];
  status: "running" | "failed" | "done";
  /** o erro que a fez falhar (do backend, ou do pedido que não chegou) */
  error: string | null;
  /** a tentativa (1 = a primeira) */
  attempt: number;
}

const STATES: readonly StepState[] = ["running", "done", "present", "failed"];
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const pos = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);

/** O id de uma criação: dono, projecto e chave. */
export const creationId = (owner: Owner, key: string, project?: string | null): string => `${owner}:${project ?? ""}:${key}`;

/** O evento do backend, ou `null` se não tem a forma esperada. */
export function parseProgress(v: unknown): ProgressEvent | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const owner = o.owner === "codev" || o.owner === "agent" ? o.owner : null;
  const state = STATES.find((s) => s === o.state) ?? null;
  const [key, root, line] = [str(o.key), str(o.root), str(o.line)];
  const [step, total] = [pos(o.step), pos(o.total)];
  if (!owner || !state || !key || root === null || line === null || !step || !total || step > total) return null;
  return { owner, root, key, project: str(o.project) || null, step, total, line, state, error: str(o.error) };
}

/** Uma criação nova (antes do primeiro passo chegar), ou a mesma numa tentativa nova. */
export function started(owner: Owner, key: string, title: string, project: string | null, before?: Creation): Creation {
  return {
    id: creationId(owner, key, project),
    owner, key, project, title,
    total: 0, steps: [], status: "running", error: null,
    attempt: before ? before.attempt + 1 : 1,
  };
}

/** A criação com mais um passo dito. */
export function applyProgress(c: Creation, e: ProgressEvent): Creation {
  const steps = c.steps.slice();
  steps[e.step - 1] = { line: e.line, state: e.state, error: e.error };
  return { ...c, total: e.total, steps };
}

export const failed = (c: Creation, error: string): Creation => ({ ...c, status: "failed", error });
export const finished = (c: Creation): Creation => ({ ...c, status: "done", error: null });

/** Quantos passos acabaram (bem ou mal), e o passo em curso (o primeiro que corre), para a linha do resumo. */
export function summary(c: Creation): { done: number; total: number; current: Step | null } {
  const done = c.steps.filter((s) => s && s.state !== "running").length;
  const current = c.steps.find((s) => s && s.state === "running") ?? null;
  return { done, total: c.total, current };
}

/** Os passos do setup que falharam numa criação acabada (a worktree existe; avisa-se). */
export const setupFailures = (c: Creation): Step[] => c.steps.slice(1).filter((s) => s && s.state === "failed");
