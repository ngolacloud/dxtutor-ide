/* ═════════ feature `project` — ui: the running sprint in the status bar (PROJ-06, ADR-0018 G5a) ═════════
   `#st-sprint`: the name, the days left and what is done; a click opens the board. Not there without a running sprint. */

import { translator } from "../../../app/i18n";
import type { SprintNow } from "../domain/team";
import { PROJECT_TEAM_MESSAGES } from "./team-messages";

const t = translator(PROJECT_TEAM_MESSAGES);

export function sprintLabel(s: SprintNow): string {
  const pts = s.points > 0;
  const p = { name: s.name, d: s.daysLeft, done: pts ? s.donePoints : s.doneIssues, total: pts ? s.points : s.issues };
  return t(s.daysLeft <= 0 ? "sprintLate" : pts ? "sprintBar" : "sprintBarIssues", p);
}

export function drawSprint(s: SprintNow | null): void {
  let el = document.getElementById("st-sprint");
  if (!s) return el?.remove();
  if (!el) {
    const anchor = document.getElementById("st-tests");
    if (!anchor) return;
    el = document.createElement("button");
    el.id = "st-sprint";
    // the name is the person's: the pair engine must not touch it
    el.className = "si opt notr";
    el.dataset.action = "pj-sprint-open";
    anchor.insertAdjacentElement("beforebegin", el);
  }
  el.textContent = sprintLabel(s);
  el.classList.toggle("late", s.daysLeft <= 0);
  el.title = t("sprintTitle", { goal: s.goal || s.name, di: s.doneIssues, i: s.issues, dp: s.donePoints, p: s.points });
}
