/* ═════════ feature `project` — the «Spec» view and the issue's requirements (E2b) ═════════
   Draws the folder's specification as the store reads it (`project_spec`): the counts, the
   problems its rules found (each opens the file at its line), one table per kind of item
   (id, title, priority, status, code, criteria, confidence and the issues that implement it)
   and the ADRs. In the issue panel, the requirements the issue implements: linked by hand
   (removable) or named in its text, with the ones the specification does not have flagged.
   Nothing is decided here: the rules are Rust's. Buttons carry `data-action` (+ `data-on`). */

import { esc } from "../../../core";
import { translator } from "../../../app/i18n";
import type { ProjectState } from "../application/project-service";
import { METHOD_INFO } from "../domain/board";
import { STATES, type Issue, type Project, type State } from "../domain/types";
import { SPEC_KINDS, issueRequirementIds, priorityOf, problemsOf, specIds, statusOf, type SpecItem, type SpecKind, type SpecView } from "../domain/spec";
import { PROJECT_SPEC_MESSAGES } from "./spec-messages";

const t = translator(PROJECT_SPEC_MESSAGES);

/** `file|line` for `pj-spec-open` (the file may have a `|`? never: specification paths are relative names). */
const at = (file: string, line: number): string => `${file}|${line}`;

const openLink = (file: string, line: number, label: string): string =>
  file ? `<span class="pj-link" data-action="pj-spec-open" data-on="${esc(at(file, line))}" title="${esc(t("openTitle", { file, line }))}">${label}</span>` : label;

function stateLabel(p: Project, s: string): string {
  return (STATES as readonly string[]).includes(s) ? METHOD_INFO[p.method].labels[s as State] : s;
}

function issueChips(p: Project, s: SpecView, id: string): string {
  const list = s.issues[id] ?? [];
  if (!list.length) return `<span class="pj-dim">${esc(t("noIssues"))}</span>`;
  return list
    .map(
      (i) =>
        `<span class="pj-req${i.linked ? " linked" : ""}" data-action="pj-open" data-on="${esc(i.key)}" title="${esc(`${i.title} — ${stateLabel(p, i.state)} · ${t(i.linked ? "linkedTitle" : "namedTitle")}`)}">${esc(i.key)}</span>`,
    )
    .join(" ");
}

function row(p: Project, s: SpecView, kind: SpecKind, it: SpecItem): string {
  const probs = problemsOf(s, it.id);
  const inferred = s.inferredIds.includes(it.id);
  const err = probs.some((x) => x.severity === "error");
  const mark = probs.length ? ` <span class="${err ? "bad" : "pj-dim"}" title="${esc(probs.map((x) => x.message).join("\n"))}">${err ? "✖" : "◌"} ${probs.length}</span>` : "";
  const code = it.code.length ? it.code.map((c) => `<code>${esc(c)}</code>`).join(" ") : `<span class="pj-dim">—</span>`;
  const crit = kind === "requirements" ? `<td>${it.criteria.length}</td>` : "";
  return `<tr><td>${openLink(it.file, it.line, `<b>${esc(it.id)}</b>`)}</td><td>${esc(it.title)}${inferred ? ` <span class="pj-tag-inf" title="${esc(t("inferredTitle"))}">${esc(t("inferredTag"))}</span>` : ""}${mark}</td><td>${esc(priorityOf(it))}</td><td>${esc(statusOf(it))}</td><td>${code}</td>${crit}<td>${issueChips(p, s, it.id)}</td></tr>`;
}

function table(p: Project, s: SpecView, kind: SpecKind): string {
  const list = s[kind];
  if (!list.length) return "";
  const crit = kind === "requirements" ? `<th>${esc(t("colCriteria"))}</th>` : "";
  return `<div class="pj-card-box"><div class="pj-sec"><span>${esc(t(`k_${kind}`))}</span> <span class="pj-dim">${list.length}</span></div>
    <table class="pj-crit-table pj-spec-table"><tr><th>${esc(t("colId"))}</th><th>${esc(t("colTitle"))}</th><th>${esc(t("colPriority"))}</th><th>${esc(t("colStatus"))}</th><th>${esc(t("colCode"))}</th>${crit}<th>${esc(t("colIssues"))}</th></tr>${list
      .map((it) => row(p, s, kind, it))
      .join("")}</table></div>`;
}

function problems(s: SpecView): string {
  if (!s.problems.length) return `<div class="pj-dim">${esc(t("noProblems"))}</div>`;
  const errors = s.problems.filter((x) => x.severity === "error").length;
  const sorted = [...s.problems].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));
  return `<div class="pj-card-box"><div class="pj-sec"><span>${esc(t("problems", { errors, gaps: s.problems.length - errors }))}</span></div>${sorted
    .map(
      (x) =>
        `<div class="pj-li ${x.severity === "error" ? "bad" : ""}">${openLink(x.file, x.line, `<code>${esc(x.file)}${x.line ? `:${x.line}` : ""}</code>`)} <span class="pj-dim">${esc(x.code)}</span>${x.id ? ` <b>${esc(x.id)}</b>` : ""} — ${esc(x.message)}</div>`,
    )
    .join("")}</div>`;
}

/** The «Spec» view. */
export function specView(st: ProjectState, p: Project): string {
  const sp = st.spec;
  const reload = `<button class="pj-btn" data-action="pj-spec-reload"><span>${esc(t("reload"))}</span></button>`;
  if (!sp || (sp.loading && !sp.data)) return `<div class="pj-dim">${esc(t("loading"))}</div>`;
  if (sp.error) return `<div class="pj-empty"><p>${esc(t("error", { error: sp.error }))}</p>${reload}</div>`;
  const s = sp.data;
  if (!s) return `<div class="pj-empty"><p>${esc(t("needsDesktop"))}</p></div>`;
  if (!s.exists) return `<div class="pj-empty"><b>${esc(t("emptyTitle"))}</b><p>${esc(t("emptyBody"))}</p>${reload}</div>`;
  const counts = t("counts", { rf: s.requirements.length, rn: s.rules.length, rnf: s.quality.length, rt: s.constraints.length, adr: s.adrs.length });
  const adrs = s.adrs.length
    ? `<div class="pj-card-box"><div class="pj-sec"><span>${esc(t("adrs"))}</span> <span class="pj-dim">${s.adrs.length}</span></div>${s.adrs
        .map((a) => `<div class="pj-li">${openLink(a.file, 1, `<b>${esc(a.id)}</b>`)} ${esc(a.title)} <span class="pj-dim">${esc(a.status)}</span></div>`)
        .join("")}</div>`
    : "";
  return `<div class="pj-spec"><div class="pj-sec"><span>${esc(s.title || "docs/spec")}</span> <span class="pj-dim">${esc(counts)}${s.inferred ? ` · ${esc(t("inferred", { n: s.inferred }))}` : ""}</span><span class="sp"></span>${reload}</div>
    ${problems(s)}${SPEC_KINDS.map((k) => table(p, s, k)).join("")}${adrs}</div>`;
}

/** The issue panel's «Requirements»: what the issue implements, linked here or named in its text. */
export function requirementsBlock(st: ProjectState, i: Issue): string {
  const s = st.spec?.data ?? null;
  const known = s && s.exists ? new Set(specIds(s)) : null;
  const ids = issueRequirementIds(i);
  const titleOf = (id: string): string => {
    if (!s) return "";
    for (const k of SPEC_KINDS) {
      const it = s[k].find((x) => x.id === id);
      if (it) return it.title;
    }
    return "";
  };
  const chips = ids.length
    ? ids
        .map(({ id, linked }) => {
          const unknown = known !== null && !known.has(id);
          const note = [titleOf(id), linked ? "" : t("issueNamed"), unknown ? t("issueUnknown") : ""].filter(Boolean).join(" · ");
          return `<span class="pj-req${linked ? " linked" : ""}${unknown ? " bad" : ""}" title="${esc(note)}">${esc(id)}${
            linked ? `<button class="pj-icon" title="${esc(t("issueUnlink"))}" data-action="pj-req-del" data-on="${esc(id)}">✕</button>` : ""
          }</span>`;
        })
        .join(" ")
    : `<span class="pj-dim">${esc(t("issueNone"))}</span>`;
  const options = s && s.exists ? `<datalist id="pj-req-ids">${specIds(s).map((id) => `<option value="${esc(id)}">${esc(titleOf(id))}</option>`).join("")}</datalist>` : "";
  return `<div class="pj-sec"><span>${esc(t("issueSection"))}</span></div><div class="pj-dim">${esc(t("issueHint"))}</div><div class="pj-reqs">${chips}</div>
    <input class="pj-input" list="pj-req-ids" placeholder="${esc(t("issueAdd"))}" data-action="pj-req-add">${options}`;
}
