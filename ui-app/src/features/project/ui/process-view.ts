/* ═════════ feature `project` — the issue's process (requirements → … → review) ═════════
   Draws `project_issue_process` in the issue panel: a strip with the six steps and their state, then each step with
   the items that make it (good, to fix or decide, or only said). The states are Rust's; this only turns each code
   into a sentence. A code this file does not know is shown as it came, never as good. */

import { esc } from "../../../core";
import { translator } from "../../../app/i18n";
import type { ProjectState } from "../application/project-service";
import { METHOD_INFO } from "../domain/board";
import { currentStep, type ProcessItem, type ProcessStep } from "../domain/process";
import { STATES, type Project, type State } from "../domain/types";
import { PROJECT_PROCESS_MESSAGES } from "./process-messages";

const t = translator(PROJECT_PROCESS_MESSAGES);
type Key = keyof (typeof PROJECT_PROCESS_MESSAGES)["en"];
const known = (k: string): k is Key => k in PROJECT_PROCESS_MESSAGES.en;
const say = (k: string, params: Record<string, string | number>, fallback: string): string => (known(k) ? t(k, params) : fallback);

const STATE_MARK: Record<ProcessStep["state"], string> = { done: "✓", doing: "◐", attention: "!", todo: "○" };

/** One item as a sentence. */
export function itemText(it: ProcessItem, p: Project, fmt: (ms: number) => string): string {
  const params: Record<string, string | number> = { subject: it.subject };
  it.args.forEach((a, k) => (params[`a${k}`] = a));
  const when = (s: string | undefined): string => {
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? fmt(n) : "";
  };
  const raw = [it.code, it.subject, ...it.args].filter(Boolean).join(" ");
  switch (it.code) {
    case "NOT_RECORDED": {
      const st = it.args[0] ?? "";
      params.a0 = (STATES as readonly string[]).includes(st) ? METHOD_INFO[p.method].labels[st as State] : st;
      break;
    }
    case "RUN":
      return say(it.args[2] === "true" ? "RUN_DIRTY" : "RUN", params, raw);
    case "CHECK":
      return say(it.ok ? "CHECK_OK" : it.args[1] === "true" ? "CHECK_TIMEOUT" : "CHECK_FAILED", params, raw);
    case "FOLLOW":
      return say(`FOLLOW_${it.args[0] ?? ""}`, params, t("FOLLOW", params));
    case "REVIEW":
      return t("REVIEW", { state: say(`r_${it.subject}`, {}, it.subject), when: when(it.args[0]) });
    case "FUNCTIONAL":
      return t("FUNCTIONAL", { subject: it.subject, when: when(it.args[0]) });
    case "GATE": {
      const part = say(`g_${it.subject}`, {}, it.subject);
      return it.ok ? t("GATE_OK", { part }) : t("GATE_SHUT", { part, code: (it.args[0] ?? "").replace(/_/g, " ") });
    }
  }
  return say(it.code, params, raw);
}

/** The «Process» section of the issue panel. */
export function processBlock(st: ProjectState, p: Project, fmt: (ms: number) => string): string {
  // without the backend (a fake gateway, an older one) the section is not there
  const pr = st.process && st.process.key === st.selected ? st.process : null;
  if (!pr) return "";
  const head = `<div class="pj-sec"><span>${esc(t("section"))}</span><span class="sp"></span><button class="pj-icon" title="${esc(t("reload"))}" data-action="pj-process-reload"${pr.loading ? " disabled" : ""}>⟳</button></div>`;
  if (!pr.data) return `${head}<div class="pj-dim${pr.error ? " bad" : ""}">${esc(pr.error ? t("error", { error: pr.error }) : t("loading"))}</div>`;
  const steps = pr.data.steps;
  const next = currentStep(pr.data);
  const strip = `<ol class="pj-proc-strip">${steps
    .map(
      (s) =>
        `<li class="pj-proc-chip s-${s.state}${s.id === next ? " next" : ""}" title="${esc(t(`st_${s.state}`))}"><span class="pj-proc-mark">${STATE_MARK[s.state]}</span>${esc(t(`s_${s.id}`))}</li>`,
    )
    .join("")}</ol>`;
  const where = `<div class="pj-dim">${esc(next ? t("current", { step: t(`s_${next}`) }) : t("allDone"))}</div>`;
  const body = steps
    .map((s) => {
      const items = s.items
        .map((it) => `<li class="${it.ok === true ? "ok" : it.ok === false ? "bad" : "pj-dim"}">${esc(itemText(it, p, fmt))}</li>`)
        .join("");
      return `<div class="pj-proc-step s-${s.state}"><div class="pj-proc-title"><b>${esc(t(`s_${s.id}`))}</b> <span class="pj-proc-state">${esc(t(`st_${s.state}`))}</span></div><ul class="pj-proc-items">${items}</ul></div>`;
    })
    .join("");
  return `${head}<div class="pj-dim">${esc(t("hint"))}</div>${strip}${where}<div class="pj-proc">${body}</div>`;
}
