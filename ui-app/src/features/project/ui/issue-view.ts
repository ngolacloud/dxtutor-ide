/* ═════════ feature `project` — the issue panel ═════════
   One issue, from what matters most to what is rarely read: what it is and what to do next, its description, each
   acceptance criterion WITH Co-Dev's answer and proof, what it lacks to start, where it is in the process — and,
   folded with a one-line summary, the story, the properties, the review, the development and the activity.
   A folded section keeps what the person opened across repaints (`data-sec`, restored by `makeProjectView`).
   Nothing is decided here: the rules are the store's. Buttons carry `data-action` (+ `data-on`). */

import { esc } from "../../../core";
import { translator } from "../../../app/i18n";
import { NAVIGATOR_MESSAGE, pairState } from "../../../app/pair-state";
import type { ProjectState } from "../application/project-service";
import { branchName, daysIn, doneProgress, nextState, prevState } from "../domain/board";
import { answeredCriteria, gwtSteps } from "../domain/criteria";
import type { IssueDrift } from "../domain/drift";
import { approvalBlocker } from "../domain/gate";
import { COS, KINDS, PRIORITIES, type Issue, type IssueUsage, type Project } from "../domain/types";
import { KIND_MARK, fmtDate } from "./format";
import { pokerText } from "./poker-view";
import { lb, stateLabels } from "./labels";
import { PROJECT_DRIFT_MESSAGES } from "./drift-messages";
import { PROJECT_GATE_MESSAGES } from "./gate-messages";
import { PROJECT_ISSUE_MESSAGES } from "./issue-messages";
import { PROJECT_METHOD_MESSAGES } from "./method-messages";
import { PROJECT_VIEW_MESSAGES } from "./view-messages";
import { processBlock } from "./process-view";
import { requirementsBlock } from "./spec-view";

const t = translator(PROJECT_ISSUE_MESSAGES);
const dt = translator(PROJECT_DRIFT_MESSAGES);
const gt = translator(PROJECT_GATE_MESSAGES);
const mt = translator(PROJECT_METHOD_MESSAGES);
const vt = translator(PROJECT_VIEW_MESSAGES);
type Key = keyof (typeof PROJECT_ISSUE_MESSAGES)["en"];

const CHEVRON = `<svg class="pj-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M3.5 2l3 3-3 3"/></svg>`;

/** A section that folds: the title, a one-line summary of what is inside, and a short context line. */
function fold(id: string, title: string, sum: string, hint: string, body: string, open = false): string {
  return `<details class="pj-fold" data-sec="${id}"${open ? " open" : ""}><summary>${CHEVRON}<span class="pj-fold-t">${esc(title)}</span><span class="pj-fold-s">${esc(sum)}</span></summary><div class="pj-fold-b">${hint ? `<p class="pj-hint">${esc(hint)}</p>` : ""}${body}</div></details>`;
}

/** ADR-0022 (decision 5): the stable id shows while the issue is in activity. */
const inActivity = (i: Issue): boolean => !!i.uid && i.state !== "todo" && i.state !== "done";

const check = (action: string, on: string, checked: boolean, label: string): string =>
  `<label class="pj-check"><input type="checkbox"${checked ? " checked" : ""} data-action="${action}" data-on="${on}"><span>${esc(label)}</span></label>`;

/* ── acceptance criteria ── */

function criterionText(text: string): string {
  const steps = gwtSteps(text);
  if (!steps) return `<div class="pj-crit-t">${esc(text)}</div>`;
  return `<div class="pj-crit-t pj-gwt">${steps.map(([w, c]) => `<div><b>${esc(w)}</b> ${esc(c)}</div>`).join("")}</div>`;
}

function criteriaBlock(i: Issue, p: Project): string {
  const { criteria, orphans } = answeredCriteria(i);
  const verdict = (met: boolean): string => `<span class="pj-verdict ${met ? "ok" : "bad"}">${met ? "✓" : "✕"} ${esc(t(met ? "met" : "notMet"))}</span>`;
  const proof = (id: string, evidence: string, met: boolean): string =>
    evidence
      ? `<details class="pj-proof" data-sec="${id}"${met ? "" : " open"}><summary>${verdict(met)}<span class="pj-proof-l">${esc(t("proof"))}</span>${CHEVRON}</summary><div class="pj-proof-b">${esc(evidence)}</div></details>`
      : `<div class="pj-proof">${verdict(met)}</div>`;
  const rows = criteria
    .map(
      (c, k) => `<div class="pj-crit"><input type="checkbox"${c.done ? " checked" : ""} data-action="pj-crit" data-on="${k}" title="${esc(t("criterionTick"))}" aria-label="${esc(t("criterionTick"))}"><div class="pj-crit-b">${criterionText(c.text)}${
        c.answer ? proof(`proof-${k}`, c.answer.evidence, c.answer.met) : i.criteriaReport ? `<div class="pj-dim">${esc(t("unanswered"))}</div>` : ""
      }</div><button class="pj-icon" title="${esc(t("criterionRemove"))}" data-action="pj-crit-del" data-on="${k}">✕</button></div>`,
    )
    .join("");
  const old = orphans.length
    ? fold("orphans", t("orphans", { n: orphans.length }), "", t("orphansHint"), orphans.map((r) => `<div class="pj-crit"><div class="pj-crit-b">${criterionText(r.criterion)}${proof(`old-${r.index}`, r.evidence, r.met)}</div></div>`).join(""))
    : "";
  const count = criteria.length ? t("criteriaCount", { ...doneProgress(i, p).criteria }) : "";
  return `<section class="pj-block"><h3>${esc(vt("acceptance"))}<span class="pj-fold-s">${esc(count)}</span></h3><p class="pj-hint">${esc(t("criteriaHint"))}</p>
    ${rows ? `<div class="pj-crits">${rows}</div>` : ""}<input class="pj-input" placeholder="${esc(t("criteriaAdd"))}" data-action="pj-crit-add">${old}</section>`;
}

/* ── readiness ── */

const HUMAN_READY = "aprovação humana (Ready)";

/** What the store says is missing (its codes are Portuguese phrases), as an instruction in the interface's language;
 *  a phrase this file does not know is shown as it came. */
export function missingText(m: string): string {
  const say = (re: RegExp, k: Key): string | null => {
    const x = re.exec(m);
    return x ? t(k, { x: x[1] ?? "" }) : null;
  };
  return (
    say(/^critérios de aceitação$/, "mCriteria") ??
    say(/^critério em Dado\/Quando\/Então: (.*)$/s, "mGwt") ??
    say(/^Como \/ Quero \/ Para$/, "mStory") ??
    say(/^âmbito de ficheiros$/, "mScope") ??
    say(/^dependência (\S+) em Done$/, "mDep") ??
    say(/^dependência (\S+) não existe$/, "mDepGone") ??
    say(/^bloqueio em aberto: (.*)$/s, "mBlocked") ??
    m
  );
}

function readyBlock(i: Issue, p: Project): string {
  // the project's own DoR items have their checkboxes below (Board B)
  const rest = i.missing.filter((m) => m !== HUMAN_READY && !m.startsWith("DoR: "));
  const missing = rest.length
    ? `<div class="pj-missing"><div class="pj-sub">${esc(t("missingTitle"))}</div>${rest.map((m) => `<div class="pj-li bad">${esc(missingText(m))}</div>`).join("")}</div>`
    : "";
  const own = p.dor.length ? `<div class="pj-sub">${esc(mt("dorItems"))}</div>${p.dor.map((x, k) => check("pj-dor", String(k), !!i.dorDone[k], x)).join("")}` : "";
  const label = t("readyTick") + (i.readyBy ? ` (${t("readyBy", { by: i.readyBy })})` : "");
  const sum = i.missing.length ? t("readyNo", { n: i.missing.length }) : t("readyYes");
  return fold("ready", t("ready"), sum, t("readyHint"), missing + own + check("pj-ready", "", i.ready, label), i.state === "todo" && i.missing.length > 0);
}

/* ── review ── */

/** Multi Co-Dev (the integration gate): the functional approval recorded on the issue, and the
 *  button to record it (only with criteria) or to withdraw it. */
function functionalBlock(i: Issue): string {
  const a = i.functional;
  const block = approvalBlocker(i);
  const body = a
    ? `<div class="pj-line pj-functional ok"><span>✓ ${esc(gt("functionalBy", { by: a.by, when: fmtDate(a.at) }))}${a.note ? ` — ${esc(a.note)}` : ""}</span><button class="pj-btn" data-action="pj-functional-revoke" title="${esc(gt("revokeTitle"))}"><span>${esc(gt("revoke"))}</span></button></div>`
    : `<div class="pj-dim">${esc(gt(block === "noCriteria" ? "functionalNeedsCriteria" : "functionalNone"))}</div><button class="pj-btn" data-action="pj-functional-approve"${block ? " disabled" : ""} title="${esc(gt("approveTitle", { who: i.assignee || gt("nobody") }))}"><span>${esc(gt("approve"))}</span></button>`;
  return `<div class="pj-sub">${esc(gt("functional"))}</div>${body}`;
}

/** Multi Co-Dev (phase 4): an issue with a branch opens its «Review & integrate» panel (the gate's three
 *  conditions with their evidence; the integration itself is the backend's). */
function integrationBlock(i: Issue): string {
  const head = `<div class="pj-sub">${esc(gt("integration"))}</div>`;
  if (!i.branch) return `${head}<div class="pj-dim">${esc(t("reviewNoBranch"))}</div>`;
  return `${head}<div class="pj-dim">${esc(gt("integrationHint", { branch: i.branch }))}</div><button class="pj-btn" data-action="pj-integration"><span>${esc(gt("integrationOpen"))}</span></button>`;
}

/* ── development and Co-Dev ── */

/** RF-A05: the architect's rules broken in the files Co-Dev changed for the issue. */
function driftBlock(d: IssueDrift): string {
  if (!d.files.length) return "";
  const head = `<div class="pj-sub">${esc(dt("driftTitle"))}</div>`;
  if (!d.violations.length) return head + `<div class="pj-li ok">✓ ${esc(dt("driftNone", { n: d.files.length }))}</div>`;
  const rows = d.violations
    .map((v) => `<div class="pj-li pj-link bad" title="${esc(v.rule)}" data-action="pj-drift-open" data-on="${v.line ?? 1}:${esc(v.path)}"><code>${esc(v.path)}${v.line ? `:${v.line}` : ""}</code> ${esc(v.message)}</div>`)
    .join("");
  return head + rows + `<button class="pj-btn" data-action="pj-drift-problems" title="${esc(dt("driftProblemsTitle", { n: d.files.length }))}"><span>${esc(dt("driftProblems"))}</span></button>`;
}

/** `12.3k` — a token count, short. */
const kTokens = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const turns = (n: number): string => lb(n === 1 ? "turn" : "turns", { n });

/** RF-B08/T04: what Co-Dev used on the issue — turns, sessions, the real models, tokens and cost. */
function usageLine(u: IssueUsage): string {
  const cost = `$${u.costUsd.toFixed(2)}${u.unpriced ? ` <span class="pj-dim">${esc(lb("notPriced", { turns: turns(u.unpriced) }))}</span>` : ""}`;
  const models = u.models.map((m) => `<code>${esc(m)}</code>`).join(", ") || esc(lb("modelUnknown"));
  return `<div class="pj-usage" title="${esc(lb("usageTitle"))}">${lb("usage", { turns: turns(u.turns), sessions: lb(u.sessions === 1 ? "session" : "sessions", { n: u.sessions }), models, in: kTokens(u.tokensIn), out: kTokens(u.tokensOut), cost })}</div>`;
}

function developmentBlock(st: ProjectState, i: Issue): string {
  const d = st.detail;
  const commits = i.links.filter((l) => l.kind === "commit");
  const cmd = `git checkout -b ${branchName(i)}`;
  const branch = i.branch
    ? `<code>${esc(i.branch)}</code>`
    : `<button class="pj-btn" data-action="pj-branch" title="${esc(cmd)}"><span>${vt("createBranch")}</span></button><code class="pj-cmd">${esc(cmd)}</code>`;
  const changes = d?.changeSets.length
    ? `<div class="pj-sub">${esc(t("changes"))}</div>${d.changeSets
        .map((c) => `<div class="pj-li pj-link" title="${esc(t("openDiff"))}" data-action="pj-diff" data-on="${esc(c.path)}"><code>${esc(c.path)}:${c.start}</code> <span class="ok">+${c.added}</span> <span class="bad">−${c.removed}</span> <span class="pj-dim">${esc(c.decidedBy)}</span></div>`)
        .join("")}`
    : "";
  const body = `<div class="pj-sub">${esc(t("branch"))}</div><div class="pj-dev">${branch}</div><div class="pj-sub">${esc(t("commits"))}</div>${
    commits.map((c) => `<div class="pj-li"><code>${esc(c.ref.slice(0, 7))}</code> ${esc(c.title)}</div>`).join("") || `<div class="pj-dim">${vt("noCommits")}</div>`
  }${changes}${st.drift ? driftBlock(st.drift) : ""}`;
  const sum = [i.branch ?? t("devNoBranch"), commits.length ? t("commitsN", { n: commits.length }) : ""].filter(Boolean).join(" · ");
  return fold("dev", vt("development"), sum, t("devHint"), body, !!st.drift?.violations.length);
}

function promptBlock(st: ProjectState, i: Issue): string {
  const p = st.prompt;
  if (!p || p.key !== i.key) return "";
  const own = p.source !== "builtin";
  return `<div class="pj-prompt"><div class="pj-prompt-head"><b>${esc(lb("prompt"))}</b> <span class="pj-dim">${esc(lb("promptLine", { n: p.tokens, lang: p.lang, source: p.source, version: p.version }))}</span><span class="sp"></span><button class="pj-btn" data-action="pj-template" title="${esc(lb(own ? "templateOpen" : "templateCreate"))}"><span>${esc(lb("editTemplate"))}</span></button>${
    own ? `<button class="pj-btn" data-action="pj-template-commit" title="${esc(lb("commitTemplateTitle", { file: p.source }))}"><span>${esc(lb("commitTemplate"))}</span></button>` : ""
  }<button class="pj-icon" title="${esc(t("close"))}" data-action="pj-prompt-close">✕</button></div><pre class="pj-prompt-text">${esc(p.text)}</pre></div>`;
}

function codevBlock(st: ProjectState, i: Issue): string {
  const u = st.detail?.usage;
  const n = i.spentUsd.toFixed(2);
  const sum = i.budgetUsd !== null ? t("spentOf", { n, limit: i.budgetUsd.toFixed(2) }) : t("spent", { n });
  const body = `${u?.turns ? usageLine(u) : ""}
    <div class="pj-props"><label><span>${esc(t("limit"))}</span><input class="pj-input" type="number" min="0" step="0.5" data-action="pj-field" data-on="budget_usd" value="${i.budgetUsd ?? ""}" placeholder="${esc(t("limitPh"))}"></label></div>
    <p class="pj-hint">${esc(t("limitHint"))}</p>
    <div class="pj-btns"><button class="pj-btn" data-action="pj-prompt" title="${esc(t("promptTitle"))}"><span>${esc(t("prompt"))}</span></button><button class="pj-btn" data-action="pj-audit" title="${esc(t("auditTitle"))}"><span>${esc(t("audit"))}</span></button></div>${promptBlock(st, i)}`;
  return fold("codev", t("codev"), sum, t("codevHint"), body, st.prompt?.key === i.key);
}

/* ── the panel ── */

/** The issue panel for the selected issue ("" without one). */
export function issuePanel(st: ProjectState, p: Project, now: number): string {
  const i = p.issues.find((x) => x.key === st.selected);
  if (!i) return "";
  const labels = stateLabels(p.method);
  const prev = prevState(i.state);
  const next = nextState(i.state);
  const row = (label: string, control: string, title = ""): string => `<label${title ? ` title="${esc(title)}"` : ""}><span>${esc(label)}</span>${control}</label>`;
  const sel = (f: string, pre: string, opts: readonly string[], v: string): string =>
    `<select class="pj-select" data-action="pj-field" data-on="${f}">${opts.map((o) => `<option value="${o}"${o === v ? " selected" : ""}>${esc(t(`${pre}_${o}` as Key))}</option>`).join("")}</select>`;
  const txt = (f: string, v: string, ph: string): string => `<input class="pj-input" data-action="pj-field" data-on="${f}" value="${esc(v)}" placeholder="${esc(ph)}">`;

  const drive = pairState.canDrive();
  const why = i.missing.length ? t("workNotReady", { n: i.missing.length }) : drive ? "" : NAVIGATOR_MESSAGE;
  // Co-Dev is the next step while there is code to write; from the review on, the next step is the next column
  const coding = i.state === "todo" || i.state === "progress";
  const work = i.state === "done" ? "" : `<button class="pj-btn${coding ? " pri" : ""}" data-action="pj-work"${why ? " disabled" : ""}><span>${esc(t("work"))}</span></button>`;
  const forward = next ? `<button class="pj-btn${coding ? "" : " pri"}" data-action="pj-move" data-on="${next}" title="${esc(t("moveTo", { state: labels[next] }))}"><span>${esc(labels[next])} →</span></button>` : "";
  const back = prev ? `<button class="pj-btn" data-action="pj-move" data-on="${prev}" title="${esc(t("moveBack", { state: labels[prev] }))}" aria-label="${esc(t("moveBack", { state: labels[prev] }))}"><span>← ${esc(labels[prev])}</span></button>` : "";

  const storyWritten = [i.storyAs, i.storyWant, i.storySo].some((x) => x.trim());
  const storySum = [storyWritten ? i.storyWant || i.storyAs : i.kind === "story" ? t("storyEmpty") : "", i.scope.length ? t("scopeSum", { n: i.scope.length }) : ""].filter(Boolean).join(" · ");
  const story = `<div class="pj-props">${row(t("storyAs"), txt("story_as", i.storyAs, t("storyAsPh")))}${row(t("storyWant"), txt("story_want", i.storyWant, t("storyWantPh")))}${row(t("storySo"), txt("story_so", i.storySo, t("storySoPh")))}${row(t("scope"), txt("scope", i.scope.join(", "), t("scopePh")))}${row(t("deps"), txt("deps", i.deps.join(", "), t("depsPh")))}</div>${requirementsBlock(st, i)}`;

  const props = `<div class="pj-props">${row(t("kind"), sel("kind", "k", KINDS, i.kind))}${row(t("priority"), sel("priority", "p", PRIORITIES, i.priority))}${row(t("cos"), sel("cos", "c", COS, i.cos), t("cosTitle"))}${row(
    t("points"),
    `<span class="pj-est"><input class="pj-input" type="number" min="0" data-action="pj-field" data-on="points" value="${i.points ?? ""}" placeholder="–">${
      i.state === "done" ? "" : `<button type="button" class="pj-btn" data-action="pj-poker" title="${esc(pokerText("openTitle"))}"><span>${esc(pokerText("open"))}</span></button>`
    }</span>`,
  )}${row(t("assignee"), txt("assignee", i.assignee, t("nobody")))}${row(t("pair"), txt("pair", i.pair, t("nobody")))}${row(t("epic"), txt("epic", i.epic, t("none")))}${row(t("component"), txt("component", i.component, t("none")))}${row(t("blocked"), txt("blocked", i.blocked ?? "", t("blockedPh")))}</div>`;
  const propsSum = [t(`k_${i.kind}` as Key), t(`p_${i.priority}` as Key), i.assignee || t("nobody")].join(" · ");

  const inReview = i.state === "review" || i.state === "accept";
  const dp = doneProgress(i, p);
  const dod = p.dod.length
    ? fold("dod", t("dod"), t("criteriaCount", { ...dp.dod }), t("dodHint"), p.dod.map((x, k) => check("pj-dod", String(k), !!i.dodDone[k], x)).join(""), inReview && dp.dod.done < dp.dod.total)
    : "";

  const d = st.detail;
  const activity = `<input class="pj-input" placeholder="${vt("comment")}" data-action="pj-comment">${
    d
      ? d.activity
          .map(
            (a) => `<div class="pj-act"><span class="pj-dim">${fmtDate(a.at)}</span> <b>${esc(a.actor)}</b> <span>${esc(a.kind)}</span>${
              a.to ? ` <span class="pj-dim">${esc(a.from ? labels[a.from] + " → " : "")}${esc(labels[a.to])}</span>` : ""
            }${a.note ? ` — ${esc(a.note)}` : ""}</div>`,
          )
          .join("")
      : `<div class="pj-dim">…</div>`
  }`;
  const last = d?.activity[0];

  return `<aside class="pj-issue" data-key="${esc(i.key)}">
    <header class="pj-issue-head">
      <div class="pj-issue-bar"><span class="pj-kind k-${i.kind}" title="${esc(t(`k_${i.kind}` as Key))}">${KIND_MARK[i.kind]}</span><span class="pj-key">${esc(i.key)}${inActivity(i) ? ` · <span class="pj-uid" title="${esc(t("uidHint"))}">${esc(i.uid)}</span>` : ""}</span><span class="pj-pill s-${i.state}" title="${esc(t("inState", { n: daysIn(i, now) }))}">${esc(labels[i.state])}</span><span class="sp"></span>
        <button class="pj-icon" title="${esc(t("delete"))}" aria-label="${esc(t("delete"))}" data-action="pj-delete" data-on="${esc(i.key)}"><svg class="ico" viewBox="0 0 16 16"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5M7 7v3.5M9 7v3.5"/></svg></button><button class="pj-icon" title="${esc(t("close"))}" aria-label="${esc(t("close"))}" data-action="pj-close"><svg class="ico" viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>
      <textarea class="pj-issue-title" rows="1" aria-label="${esc(t("title"))}" data-action="pj-field" data-on="title">${esc(i.title)}</textarea>
      <div class="pj-move">${work}<div class="pj-steps">${back}${forward}</div></div>${why && work ? `<p class="pj-hint">${esc(why)}</p>` : ""}
    </header>
    <section class="pj-block"><textarea class="pj-desc" aria-label="${vt("whatAndWhy")}" data-action="pj-field" data-on="description" placeholder="${vt("whatAndWhy")}">${esc(i.description)}</textarea></section>
    ${criteriaBlock(i, p)}
    ${processBlock(st, p, fmtDate)}
    ${readyBlock(i, p)}
    ${fold("story", t("story"), storySum, t("storyHint"), story, i.state === "todo" && i.missing.length > 0)}
    ${fold("props", t("props"), propsSum, "", props)}
    ${fold("review", t("review"), t(i.functional ? "reviewApproved" : "reviewWaiting"), t("reviewHint"), functionalBlock(i) + integrationBlock(i), inReview)}
    ${dod}
    ${developmentBlock(st, i)}
    ${codevBlock(st, i)}
    ${fold("activity", t("activity"), last ? `${last.actor} · ${fmtDate(last.at)}` : "", t("activityHint"), activity)}
  </aside>`;
}
