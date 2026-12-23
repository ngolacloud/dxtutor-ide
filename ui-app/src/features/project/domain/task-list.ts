/* ═════════ feature `project` — domain: the Project as the Tasks pane lists it (ADR-0014 P4b1) ═════════
   The same issues the board shows, of every sprint, grouped by state with the names of the Project's method. */

import { cardOrder, METHOD_INFO } from "./board";
import { STATES, type Project, type State } from "./types";

export interface TaskRow {
  key: string;
  title: string;
  points: number | null;
  assignee: string;
  blocked: boolean;
}

export interface TaskGroup {
  state: State;
  label: string;
  rows: TaskRow[];
}

export interface TaskList {
  /** Only the states that have issues, in the order of the board. */
  groups: TaskGroup[];
  points: { done: number; total: number };
  /** Issues whose next step is the human's validation. */
  waiting: string[];
}

/** `null`: the folder has no Project, or one without issues — there is nothing to list. */
export function taskList(p: Project | null): TaskList | null {
  if (!p || !p.issues.length) return null;
  const sorted = [...p.issues].sort(cardOrder(p.method));
  const sum = (s: State | null): number => sorted.reduce((n, i) => n + (s === null || i.state === s ? i.points ?? 0 : 0), 0);
  return {
    groups: STATES.map((state) => ({
      state,
      label: METHOD_INFO[p.method].labels[state],
      rows: sorted.filter((i) => i.state === state).map((i) => ({ key: i.key, title: i.title, points: i.points, assignee: i.assignee, blocked: i.blocked !== null })),
    })).filter((g) => g.rows.length),
    points: { done: sum("done"), total: sum(null) },
    waiting: sorted.filter((i) => i.state === "accept").map((i) => i.key),
  };
}
