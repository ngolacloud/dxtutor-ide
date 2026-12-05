/* ═════════ feature `worktrees` — ui: o cartão das worktrees a serem criadas (fase 5b) ═════════
   `#wt-progress`, no canto inferior direito, criado à primeira criação (fora dos goldens). Cada criação mostra os
   passos (as linhas do comando aprovado) com o estado; uma que falhou mostra o erro e «Tentar outra vez»/«Cancelar»
   (`data-action`, o despachante partilhado). Só DOM. */
import { esc } from "../../../core";
import { setupFailures, summary, type Creation, type StepState } from "../domain/progress";
import type { WorktreesKey } from "./messages";

type T = (key: WorktreesKey, params?: Record<string, string | number>) => string;

const ICON: Record<StepState, string> = { running: "◌", done: "✓", present: "=", failed: "✗" };
const LABEL: Record<StepState, WorktreesKey> = { running: "stRunning", done: "stDone", present: "stPresent", failed: "stFailed" };

function card(c: Creation, t: T): string {
  const s = summary(c);
  const head = c.status === "failed" ? t("failedTitle", { title: c.title }) : c.status === "done" ? t("created", { title: c.title }) : t("creating", { title: c.title });
  const count = c.total ? `<span class="wt-pc-n">${esc(t("stepOf", { done: s.done, total: s.total }))}</span>` : "";
  const steps = c.steps.length
    ? `<ol class="wt-pc-steps">${c.steps
        .map((x) => (x ? `<li class="wt-st-${x.state}" title="${esc(t(LABEL[x.state]))}"><span class="wt-pc-i" aria-label="${esc(t(LABEL[x.state]))}">${ICON[x.state]}</span><code>${esc(x.line)}</code>${x.error ? `<div class="wt-pc-e">${esc(x.error)}</div>` : ""}</li>` : ""))
        .join("")}</ol>`
    : c.status === "running" ? `<div class="wt-dim">${esc(t("waiting"))}</div>` : "";
  const failedStep = c.steps.some((x) => x && x.state === "failed" && x.error === c.error);
  const err = c.status === "failed" && c.error && !failedStep ? `<div class="wt-pc-e">${esc(c.error)}</div>` : "";
  const partial = c.status === "done" && setupFailures(c).length > 0;
  const acts = c.status === "failed"
    ? `<div class="wt-pc-a"><button class="btn" data-action="worktrees:retry" data-on="${esc(c.id)}" title="${esc(t("retryD"))}">${esc(t("retry"))}</button><button class="btn ghost" data-action="worktrees:cancel" data-on="${esc(c.id)}">${esc(t("cancel"))}</button></div>`
    : partial
      ? `<div class="wt-dim">${esc(t("partial"))}</div><div class="wt-pc-a"><button class="btn ghost" data-action="worktrees:dismiss" data-on="${esc(c.id)}">${esc(t("close"))}</button></div>`
      : "";
  return `<section class="wt-pc wt-pc-${c.status}" role="status"><div class="wt-pc-h"><b>${esc(head)}</b>${count}</div>${steps}${err}${acts}</section>`;
}

export function renderCreations(list: Creation[], t: T): string {
  return list.map((c) => card(c, t)).join("");
}

/** O contentor (criado uma vez, no fim do body). */
export function creationsHost(): HTMLElement {
  let o = document.getElementById("wt-progress");
  if (!o) {
    o = document.createElement("div");
    o.id = "wt-progress";
    o.setAttribute("aria-live", "polite");
    o.setAttribute("aria-label", "worktrees");
    document.body.appendChild(o);
  }
  return o;
}
