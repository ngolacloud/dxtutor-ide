/* ═════════ Co-Dev — vista: a proposta da fase seguinte do projecto (ADR-0024 N4) ═════════
   Um cartão no fim da conversa à vista, um só de cada vez: onde o projecto está, o que vem a seguir e o botão que o começa
   (`data-action="project-phase"`, a fase em `data-on`). Só números e textos do catálogo. */

import { card } from "./chat-view";
import type { NextPhase, Standing } from "../domain/phase";
import type { CODEV_PHASE_MESSAGES } from "./phase-messages";

type Key = keyof (typeof CODEV_PHASE_MESSAGES)["en"];
type T = (k: Key, p?: Record<string, string | number>) => string;

export function phaseHtml(t: T, s: Standing & { phase: NextPhase }): string {
  const now =
    s.phase === "project" ? t("projectNow", { n: s.issues })
    : s.phase === "backlog" ? t("backlogNow", { n: s.requirements, gaps: s.gaps })
    : s.requirements || s.errors ? t("specOpen", { n: s.requirements, errors: s.errors })
    : t("specNone");
  return `${now} ${t(s.phase)}<div class="u-mt4 u-muted">${t("own")}</div><div class="u-mt8"><button class="mini pri" data-action="project-phase" data-on="${s.phase}">${t(`${s.phase}Do`)}</button></div>`;
}

export const clearPhase = (): void => document.querySelectorAll(".cdv-phase").forEach((e) => e.remove());

export function showPhase(t: T, s: Standing & { phase: NextPhase }): void {
  card(t("speaker"), phaseHtml(t, s)).el.classList.add("cdv-phase");
}

/** O comando que começa a fase. */
export const phaseCommand = (t: T, phase: NextPhase): string => `/${phase} ${t(`${phase}Ask`)}`;
