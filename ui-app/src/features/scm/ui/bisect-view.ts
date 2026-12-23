/* ═════════ feature `scm` — ui: the «find the commit that broke a test» tab (ADR-0018 G4) ═════════
   The form, the search as it goes (each tested commit with its result) and the answer. Markup only. */

import { bisectBlocked, goodUnconfirmed, seconds, type BisectCommit, type BisectTried } from "../domain/bisect";
import type { BisectView } from "../application/bisect";
import type { BisectKey } from "./bisect-messages";

export type T = (k: BisectKey, p?: Record<string, string | number>) => string;
const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const commitRow = (c: BisectCommit, extra = ""): string =>
  `<div class="bs-row"><span class="gx-hash notr">${esc(c.short)}</span><span class="gx-subj notr" title="${esc(c.subject)}">${esc(c.subject)}</span><span class="gx-meta notr">${esc(c.author)}</span>${extra}</div>`;

function triedRow(t: T, x: BisectTried): string {
  const mark = `<span class="bs-v bs-${x.verdict}">${esc(t(`bisectVerdict-${x.verdict}`))}</span>`;
  const time = x.durationMs ? `<span class="gx-meta">${esc(t("bisectSeconds", { s: seconds(x.durationMs) }))}</span>` : "";
  return commitRow(x.commit, time + mark) + (x.note ? `<div class="bs-note notr">${esc(x.note)}</div>` : "");
}

function answer(t: T, s: BisectView, canAsk: boolean): string {
  const o = s.search?.outcome;
  if (!s.search || !o) return "";
  if (o.kind === "found" && o.commits[0]) {
    const c = o.commits[0];
    const ask = canAsk ? `<div class="gx-bar"><button class="mini gx-ai" data-action="gx-bs-explain" data-on="${esc(c.sha)}">${esc(t("bisectExplain"))}</button></div>` : "";
    return `<div class="bs-answer bs-found"><b>${esc(t("bisectFound"))}</b>${commitRow(c)}${ask}</div>`;
  }
  const text = ({ found: "bisectCandidates", candidates: "bisectCandidates", badPasses: "bisectBadPasses", badDidNotRun: "bisectBadDidNotRun", goodFails: "bisectGoodFails" } as const)[o.kind];
  return `<div class="bs-answer"><div>${esc(t(text))}</div>${o.commits.map((c) => commitRow(c)).join("")}</div>`;
}

export function renderBisect(t: T, s: BisectView, canAsk: boolean): string {
  const r = s.request, off = s.busy ? " disabled" : "";
  const field = (k: "good" | "bad" | "test", label: string, ph: string, list = ""): string =>
    `<label class="bs-lbl" for="bs-${k}">${esc(label)}</label><input class="inp notr" id="bs-${k}" data-action="gx-bs-${k}" spellcheck="false" autocomplete="off" value="${esc(r[k])}" placeholder="${esc(ph)}"${list}${off}>`;
  const runners = s.runners.map((x) => `<option value="${esc(x.id)}"${x.id === r.runner ? " selected" : ""}${x.available ? "" : " disabled"}>${esc(x.command)}${x.dir === "." ? "" : ` · ${esc(x.dir)}`}${x.available ? "" : ` — ${esc(x.reason)}`}</option>`).join("");
  const none = !s.loading && bisectBlocked({ ...r, good: "x", bad: "x" }, s.runners) ? `<div class="pr-note pr-warn">${esc(t("bisectNoRunner"))}</div>` : "";
  const button = s.busy === "run" ? `<button class="btn" data-action="gx-bs-stop">${esc(t("bisectStop"))}</button>`
    : s.busy ? `<button class="btn" disabled>${esc(t(s.busy === "stop" ? "bisectStopping" : "bisectPlanning"))}</button>`
      : `<button class="btn" data-action="gx-bs-run"${none || s.loading ? " disabled" : ""}>${esc(t("bisectRun"))}</button>`;
  const form = `<div class="bs-form">${field("good", t("bisectGood"), t("bisectGoodPh"), ' list="bs-revs"')}${field("bad", t("bisectBad"), "HEAD", ' list="bs-revs"')}`
    + `<label class="bs-lbl" for="bs-runner">${esc(t("bisectRunner"))}</label><select class="inp notr" id="bs-runner" data-action="gx-bs-runner"${off}>${runners}</select>`
    + `${field("test", t("bisectTest"), t("bisectTestPh"))}<span></span><span class="gx-meta">${esc(t("bisectTestHint"))}</span></div>`
    + `<datalist id="bs-revs">${s.suggestions.map((x) => `<option value="${esc(x)}"></option>`).join("")}</datalist><div class="gx-bar"><span class="gx-sp"></span>${button}</div>`;
  const q = s.search;
  const now = q && s.busy && q.next && q.phase !== "done"
    ? `<div class="bs-now" role="status"><b>${esc(t(`bisectPhase-${q.phase}`, { h: q.next.short }))}</b> <span class="notr">${esc(q.next.subject)}</span><span class="gx-sp"></span><span class="gx-meta">${esc(t("bisectLeft", { n: q.left }))}</span></div>` : "";
  const warn = q && goodUnconfirmed(q) ? `<div class="pr-note pr-warn">${esc(t("bisectUnconfirmed"))}</div>` : "";
  const tried = q ? [...q.tried].reverse().map((x) => triedRow(t, x)).join("") : "";
  return `<div class="gx bs"><div class="gx-head"><b>${esc(t("bisectTitle"))}</b></div><div class="gx-meta">${esc(t("bisectLede"))}</div>${none}${form}`
    + `${s.error ? `<div class="pr-note pr-warn notr" role="alert">${esc(s.error)}</div>` : ""}${answer(t, s, canAsk)}${now}${warn}${tried}</div>`;
}
