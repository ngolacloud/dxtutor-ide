/* ═════════ feature `scm` — ui: the «Create pull request» tab (UI phase 7b) ═════════
   The branch and the base (a select: the remote's default, a stack on another pull request, another branch it was
   built on), what goes in (commits, files, what is left out uncommitted), the title, the body, «draft», «✦» and
   «Create». An open pull request of the branch shows instead of the form; one just opened shows with its link.
   Markup only. */

import { blocked, chosenBase, fileRow, type PrBase } from "../domain/pr-new";
import type { PrNewState } from "../application/pr-new";
import type { GitKey } from "./git-messages";

export type T = (k: GitKey, p?: Record<string, string | number>) => string;
const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

function baseLabel(t: T, b: PrBase): string {
  const kind = b.kind === "default" ? t("prBaseDefault") : b.kind === "stack" ? t("prBaseStack", { n: b.pr ?? 0 }) : t("prBaseBranch");
  return `${b.branch} — ${kind} · ${t("prAhead", { n: b.ahead })}`;
}

const MAX_FILES_SHOWN = 40;

export function renderPrNew(t: T, s: PrNewState, canAi: boolean): string {
  const p = s.plan;
  const head = `<div class="gx-head"><b>${esc(t("prTitle"))}</b><span class="gx-sp"></span>${p?.gh.installed ? `<span class="gx-meta">${esc(p.gh.version)}</span>` : ""}<button class="mini" data-action="gx-pr-refresh"${s.loading || s.busy ? " disabled" : ""}>${esc(t("refresh"))}</button></div>`;
  if (!p) {
    const body = s.loading ? `<div class="sec-empty">${esc(t("loading"))}</div>` : s.error ? `<div class="sec-empty notr pr-err">${esc(s.error)}</div>` : `<div class="sec-empty">${esc(t("prNoPlan"))}</div>`;
    return `<div class="gx pr">${head}${body}</div>`;
  }
  const opened = s.opened ? `<div class="pr-opened"><b>${esc(t("prOpenedCard", { n: s.opened.number }))}</b> <span class="gx-meta notr">${esc(s.opened.branch)} → ${esc(s.opened.base)}</span><span class="gx-sp"></span><button class="mini lp-link" data-action="gx-lp-open" data-on="${esc(s.opened.url)}" title="${esc(s.opened.url)}">GitHub ↗</button></div>` : "";
  const options = p.bases.map((b) => `<option value="${esc(b.branch)}"${b.branch === p.base ? " selected" : ""}>${esc(baseLabel(t, b))}</option>`).join("");
  const where = `<div class="pr-where"><span class="gx-meta">${esc(t("prFrom"))}</span> <b class="notr">${esc(p.branch)}</b> <span class="gx-meta">→</span> <select class="inp pr-base notr" data-action="gx-pr-base"${s.busy ? " disabled" : ""}>${options}</select> <span class="gx-meta notr">${esc(p.remote)}</span></div>`;
  const base = chosenBase(p);
  const stack = base?.kind === "stack" ? `<div class="pr-note">${esc(t("prStackNote", { n: base.pr ?? 0, k: p.total, b: base.branch }))}</div>` : "";
  const gh = !p.gh.installed ? `<div class="pr-note pr-warn">${esc(t("lpNotInstalled"))} <span class="notr">${esc(p.gh.notes)}</span></div>` : !p.gh.signedIn ? `<div class="pr-note pr-warn">${esc(t("lpSignedOut"))}</div>` : "";
  const left = p.uncommitted ? `<div class="pr-note pr-warn">${esc(t("prUncommitted", { n: p.uncommitted }))}</div>` : "";
  if (p.existing) {
    const e = p.existing;
    return `<div class="gx pr">${head}${opened}${where}<div class="pr-existing"><b>${esc(t("prExistingCard", { n: e.number }))}</b> <span class="notr">${esc(e.title)}</span> <span class="gx-meta notr">${esc(e.head)} → ${esc(e.base)}</span><span class="gx-sp"></span><button class="mini lp-link" data-action="gx-lp-open" data-on="${esc(e.url)}" title="${esc(e.url)}">GitHub ↗</button></div><div class="gx-meta">${esc(t("prExistingHint"))}</div>${left}</div>`;
  }
  const commits = p.commits.map((c) => `<div class="gx-commit"><span class="gx-hash notr">${esc(c.short)}</span><span class="gx-subj notr">${esc(c.subject)}</span></div>`).join("")
    + (p.total > p.commits.length ? `<div class="gx-meta">${esc(t("prMoreCommits", { n: p.total - p.commits.length }))}</div>` : "");
  const files = p.files.slice(0, MAX_FILES_SHOWN).map((l) => { const f = fileRow(l); return `<div class="pr-file"><span class="pr-st pr-st-${esc(f.status)}">${esc(f.status)}</span> <span class="notr">${esc(f.path)}</span></div>`; }).join("")
    + (p.files.length > MAX_FILES_SHOWN ? `<div class="gx-meta">${esc(t("prMoreFiles", { n: p.files.length - MAX_FILES_SHOWN }))}</div>` : "");
  const why = blocked(p, s.title, s.busy !== null);
  const ai = canAi ? `<button class="mini gx-ai" data-action="gx-pr-ai"${s.busy ? " disabled" : ""} title="${esc(t("prAiTitle"))}">${esc(s.busy === "ai" ? t("aiDrafting") : t("prAiBtn"))}</button>` : "";
  const form = `<label class="pr-lbl">${esc(t("prTitleLbl"))}</label><input class="inp pr-title" data-action="gx-pr-title" spellcheck="false" maxlength="240" value="${esc(s.title)}" placeholder="${esc(t("prTitlePh"))}">`
    + `<label class="pr-lbl">${esc(t("prBodyLbl"))}</label><textarea class="inp pr-body" data-action="gx-pr-body" rows="10" spellcheck="false" placeholder="${esc(t("prBodyPh"))}">${esc(s.body)}</textarea>`
    + `<div class="gx-bar"><label class="pr-draft"><input type="checkbox" data-action="gx-pr-draft"${s.draft ? " checked" : ""}> ${esc(t("prDraftLbl"))}</label>${ai}<span class="gx-sp"></span>`
    + `<button class="btn" data-action="gx-pr-create"${why ? ` disabled title="${esc(t(why, { n: 0 }))}"` : ""}>${esc(s.busy === "create" ? t("prCreating") : t("prCreateBtn"))}</button></div>`
    + `<div class="gx-meta">${esc(t("prSafety"))}</div>`;
  const err = s.error ? `<div class="sec-empty notr pr-err">${esc(s.error)}</div>` : "";
  return `<div class="gx pr">${head}${opened}${where}${stack}${gh}${left}${err}<div class="pr-grid"><div class="pr-form">${form}</div>`
    + `<div class="pr-side"><div class="gx-ct">${esc(t("prCommits", { n: p.total }))}</div>${commits}<div class="gx-ct">${esc(t("prFiles", { n: p.files.length }))}</div>${files}</div></div></div>`;
}
