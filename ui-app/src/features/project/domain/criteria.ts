/* ═════════ feature `project` — domain: each acceptance criterion with Co-Dev's answer ═════════
   The store keeps the criteria (ticked by a person) and Co-Dev's report (met or not, with its proof) apart. The
   panel shows them together: the answer belongs to the criterion with the SAME text, never to a position — a
   criterion edited after the report has no answer yet. Pure: no DOM, no window, no Tauri. */

import type { CriteriaRow, Issue } from "./types";

export interface AnsweredCriterion {
  text: string;
  done: boolean;
  answer: CriteriaRow | null;
}

const norm = (s: string): string => s.trim().replace(/\s+/g, " ");

/** The criteria with their answers, and the answers to criteria the issue no longer has. */
export function answeredCriteria(i: Pick<Issue, "acceptance" | "criteriaReport">): { criteria: AnsweredCriterion[]; orphans: CriteriaRow[] } {
  const left = [...(i.criteriaReport?.criteria ?? [])];
  const criteria = i.acceptance.map((c) => {
    const k = left.findIndex((r) => norm(r.criterion) === norm(c.text));
    return { text: c.text, done: c.done, answer: k < 0 ? null : left.splice(k, 1)[0] };
  });
  return { criteria, orphans: left };
}

const GWT = /^\s*(dad[oa]s?(?:\s+que)?|given(?:\s+that)?)\s+(.+?)[,;.]?\s+(quando|when)\s+(.+?)[,;.]?\s+(então|entao|then)\s+(.+?)\s*$/is;

/** «Given … when … then …» as three [word, clause] steps; `null` when it is not written that way. */
export function gwtSteps(text: string): Array<[string, string]> | null {
  const m = GWT.exec(text);
  return m ? [[m[1], m[2]], [m[3], m[4]], [m[5], m[6]]] : null;
}
