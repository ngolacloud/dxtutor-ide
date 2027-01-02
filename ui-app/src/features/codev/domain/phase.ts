/* ═════════ Co-Dev — domínio: a fase de um projecto que nasceu de um pedido (ADR-0024 N4) ═════════
   A fase calcula-se no Rust (`codev_project_phase`), dos ficheiros e do Project, nunca do que a conversa se lembra: aqui
   estreita-se a resposta e diz-se que comando a começa. Puro. */

import { asStart, type Start } from "./start";

/** As fases que se propõem. Depois delas há o Project (`build`), que já não propõe nenhuma. */
export type NextPhase = "spec" | "backlog" | "project";

export interface Standing {
  phase: NextPhase | "build";
  requirements: number;
  errors: number;
  gaps: number;
  /** as issues do rascunho, ou as do Project */
  issues: number;
  /** N5: o Project existe e o arranque ainda não acabou */
  start?: Start;
}

const PHASES: ReadonlySet<unknown> = new Set(["spec", "backlog", "project", "build"]);
export const isNextPhase = (v: unknown): v is NextPhase => v !== "build" && PHASES.has(v);

/** A resposta do Rust; `null`: não há fase a propor (ou não se lê). */
export function asStanding(v: unknown): Standing | null {
  const r = (v ?? {}) as Record<string, unknown>;
  if (!PHASES.has(r.phase)) return null;
  const n = (k: string): number => (typeof r[k] === "number" ? (r[k] as number) : 0);
  const start = asStart(r.start);
  return { ...(start ? { start } : {}), phase: r.phase as Standing["phase"], requirements: n("requirements"), errors: n("errors"), gaps: n("gaps"), issues: n("issues") };
}
