/* ═════════ feature scm — ui: the Source Control pane, in the GitLens style (2026-12-22) ═════════
   Markup only, from a view model the composition (features/scm.ts) builds: the repository card (branch, upstream
   with ahead/behind, the sync buttons, the last commit), the commit box, the sections (Staged, Changes, Gitflow,
   Branches, Commits) with a header that folds, a count and hover actions, the file rows with a status badge and the
   «+n −n» of the change, the branches with their lane colour, and the recent commits on a small graph rail with
   initials, relative dates, ref pills and a hover card. Lane colours and avatar colours are classes (`ln-N`, `av-N`),
   never an inline style. Texts from the catalogs, the rest escaped. Actions: data-action + data-on. No window. */

import { esc, svg } from "../../../core";
import type { GitKey } from "./git-messages";
import type { ScmKey } from "./messages";

export type TG = (k: GitKey, p?: Record<string, string | number>) => string;
export type TS = (k: ScmKey, p?: Record<string, string | number>) => string;

export interface PaneFile { key: string; name: string; dir: string; st: "M" | "U"; add: number; del: number; icon: string; hunkBtn: string; hunkBox: string }
export interface PaneBranch { name: string; lane: number; head: boolean; subject: string; when: string }
export interface PaneRef { kind: "head" | "branch" | "tag"; name: string }
export interface PaneCommit { h: string; m: string; author: string; av: number; when: string; lane: number; merge: boolean; refs: PaneRef[] }
export interface PaneTrack { upstream: string | null; ahead: number; behind: number; gone: boolean; syncing: boolean }
export interface PaneVm {
  project: string;
  branch: string;
  staged: PaneFile[];
  changes: PaneFile[];
  branches: PaneBranch[];
  commits: PaneCommit[];
  total: number;
  /** the folded sections, by id */
  folded: ReadonlySet<string>;
  /** the commit box (the desktop's textarea with «✦»), or "" for the plain input */
  commitBox: string;
  message: string;
  failure: string;
  flow: string;
  side: string;
  /** the current branch against its upstream (desktop, once the refs are read); null: not known */
  track: PaneTrack | null;
}

const LANES = 7;
const AVATARS = 8;
/** A colour class for an author: the same name always gets the same of the 8 (GitLens-like generated avatars). */
export function avatarOf(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h % AVATARS;
}
export const laneClass = (lane: number): string => `ln-${((lane % LANES) + LANES) % LANES}`;
const initial = (n: string): string => esc((n.trim().charAt(0) || "?").toUpperCase());

function section(tg: TG, vm: PaneVm, id: string, title: string, count: number | null, acts: string, body: string): string {
  const off = vm.folded.has(id);
  return `<div class="scm-grp sc-sec${off ? " off" : ""}"><button class="sc-tog" data-action="scm-sec" data-on="${esc(id)}" aria-expanded="${off ? "false" : "true"}" title="${esc(tg("paneCollapse", { s: title }))}">${svg("chev", "sc-chev")}<span>${title}</span></button>${acts ? `<span class="sc-acts">${acts}</span>` : ""}${count === null ? "" : `<span class="cnt">${count}</span>`}</div>${off ? "" : body}`;
}

function fileRow(t: TS, tg: TG, f: PaneFile, staged: boolean): string {
  const delta = f.add || f.del ? `<span class="sc-delta" title="${esc(`${tg("paneAdded", { n: f.add })} · ${tg("paneRemoved", { n: f.del })}`)}">${f.add ? `<span class="sc-add">+${f.add}</span>` : ""}${f.del ? `<span class="sc-del">−${f.del}</span>` : ""}</span>` : "";
  const path = f.dir ? `${f.dir}/${f.name}` : f.name;
  return `<div class="scm-row sc-file" role="button" tabindex="0" data-action="open-diff" data-on="${esc(f.key)}" title="${esc(`${path} · ${tg(`paneSt-${f.st}` as GitKey)}`)}">${f.icon}<span class="nm">${esc(f.name)}</span><span class="pth">${esc(f.dir)}</span>`
    + `<span class="ra"><button title="${t("openFile")}" data-action="open-path" data-on="${esc(f.key)}">${svg("popout")}</button><button title="${t("discard")}" data-action="discard" data-on="${esc(f.key)}">${svg("discard")}</button><button title="${staged ? t("unstage") : "Stage"}" data-action="stage" data-on="${esc(f.key)}">${svg(staged ? "minus" : "plus")}</button>${f.hunkBtn}</span>`
    + `${delta}<span class="g ${f.st} sc-st">${f.st}</span></div>${f.hunkBox}`;
}

function refPills(refs: PaneRef[]): string {
  return refs.map((r) => `<span class="sc-ref${r.kind === "head" ? " head" : r.kind === "tag" ? " tag" : ""}">${svg(r.kind === "tag" ? "tag" : "branch-sm")}${esc(r.name)}</span>`).join("");
}

function commitRow(tg: TG, c: PaneCommit, i: number, n: number): string {
  const card = `<div class="sc-card" role="tooltip"><div class="sc-card-h"><span class="sc-av av-${c.av}">${initial(c.author)}</span><b>${esc(c.author)}</b><span class="sc-dim">${esc(c.when)}</span></div>`
    + `<div class="sc-card-m">${esc(c.m)}</div><div class="sc-card-f"><span class="sc-hash">${svg("commit")}${esc(c.h)}</span>${c.merge ? `<span class="sc-pill">${tg("paneMerge")}</span>` : ""}${refPills(c.refs)}<span class="sc-dim sc-card-go">${tg("paneOpenInGraph")}</span></div></div>`;
  return `<div class="sc-log ${laneClass(c.lane)}${i === 0 ? " first" : ""}${i === n - 1 ? " last" : ""}${c.merge ? " merge" : ""}" role="button" tabindex="0" data-action="open-graph-sel" data-on="${esc(c.h)}">`
    + `<span class="sc-rail"><i></i></span><span class="sc-av av-${c.av}">${initial(c.author)}</span><span class="sc-cm"><span class="sc-msg">${esc(c.m)}</span>${refPills(c.refs)}</span><span class="sc-when">${esc(c.when)}</span>${card}</div>`;
}

function branchRow(tg: TG, b: PaneBranch): string {
  return `<div class="scm-row sc-branch ${laneClass(b.lane)}${b.head ? " cur" : ""}" role="button" tabindex="0" data-action="checkout" data-on="${esc(b.name)}" title="${esc(b.head ? tg("paneHeadTip") : tg("paneSwitchTo", { b: b.name }))}">`
    + `<span class="sc-lane"></span>${svg("branch-sm")}<span class="nm">${esc(b.name)}</span>${b.head ? `<span class="sc-pill head">HEAD</span>` : ""}<span class="sc-dim sc-subj">${esc(b.subject)}</span><span class="sc-when">${esc(b.when)}</span></div>`;
}

function repoCard(tg: TG, vm: PaneVm, n: number): string {
  const tr = vm.track, last = vm.commits[0];
  const track = !tr ? "" : tr.gone || !tr.upstream ? `<span class="sc-up off" title="${esc(tg("paneNoUpstream"))}">${svg("cloud")}</span>`
    : `<span class="sc-up" title="${esc(tr.ahead || tr.behind ? [tr.ahead ? tg("paneAhead", { n: tr.ahead }) : "", tr.behind ? tg("paneBehind", { n: tr.behind }) : ""].filter(Boolean).join(" · ") : tg("paneInSync", { u: tr.upstream }))}">${svg("cloud")}<span class="sc-upn">${esc(tr.upstream)}</span>${tr.behind ? `<span class="sc-ab down">${svg("arrow-down")}${tr.behind}</span>` : ""}${tr.ahead ? `<span class="sc-ab up">${svg("arrow-up")}${tr.ahead}</span>` : ""}</span>`;
  const dis = tr?.syncing ? " disabled" : "";
  const sync = tr && tr.upstream && !tr.gone ? `<span class="sc-sync"><button data-action="scm-sync" data-on="fetch" title="${tg("sync-fetch")}"${dis}>${svg("sync")}</button><button data-action="scm-sync" data-on="pull" title="${tg("sync-pull")}"${dis}>${svg("arrow-down")}</button><button data-action="scm-sync" data-on="push" title="${tg("sync-push")}"${dis}>${svg("arrow-up")}</button></span>` : "";
  return `<div class="sc-repo"><div class="sc-repo-top"><span class="sc-br">${svg("branch-sm")}<b>${esc(vm.branch)}</b></span>${track}<span class="sc-sp"></span>${sync}</div>`
    + `<div class="sc-repo-sub"><span>${esc(vm.project)}</span>${last ? `<span class="sc-dot">·</span><span>${tg("paneLastCommit", { when: esc(last.when) })}</span>` : `<span class="sc-dot">·</span><span>${tg("paneNoCommits")}</span>`}${n ? `<span class="sc-sp"></span><span class="sc-chg">${tg("paneChanges", { n })}</span>` : ""}</div></div>`;
}

/** The whole pane under its header (the composition adds the `side-hd`). */
export function renderPane(t: TS, tg: TG, vm: PaneVm): string {
  const n = vm.staged.length + vm.changes.length;
  const commitBtn = `<button class="btn sc-commit-btn" data-action="commit">${svg("check")}<span>${tg(vm.staged.length ? "paneCommitStagedTo" : "paneCommitTo", { branch: esc(vm.branch) })}</span></button>`;
  const box = `<div class="sc-commit">${vm.commitBox || `<input class="inp" id="scm-msg" placeholder="${t("message")}" value="${esc(vm.message)}">`}${commitBtn}</div>${vm.failure}`;
  const staged = vm.staged.length
    ? section(tg, vm, "staged", t("staged"), vm.staged.length, `<button title="${tg("paneUnstageAll")}" data-action="scm-unstage-all">${svg("minus")}</button>`, vm.staged.map((f) => fileRow(t, tg, f, true)).join(""))
    : "";
  const changes = section(tg, vm, "changes", t("changes"), vm.changes.length, vm.changes.length ? `<button title="${tg("paneStageAll")}" data-action="scm-stage-all">${svg("plus")}</button>` : "",
    vm.changes.map((f) => fileRow(t, tg, f, false)).join("") || `<div class="sec-empty sc-clean">${svg("check")}<span>${t("clean")}</span></div>`);
  const flow = section(tg, vm, "flow", t("gitflowNext"), null, "", `<div class="sc-flow">${vm.flow}</div>`);
  const branches = section(tg, vm, "branches", t("branches"), vm.branches.length, "", vm.branches.map((b) => branchRow(tg, b)).join(""));
  const commits = section(tg, vm, "commits", t("commits"), vm.total, `<button title="${t("graph")}" data-action="open-graph">${svg("graph")}</button>`,
    (vm.commits.length ? `<div class="sc-logs">${vm.commits.map((c, i) => commitRow(tg, c, i, vm.commits.length)).join("")}</div>` : `<div class="sec-empty">${tg("paneNoCommits")}</div>`)
    + `<button class="btn ghost sc-more" data-action="open-graph">${svg("graph")}<span>${vm.total > vm.commits.length ? tg("paneShowAll", { n: vm.total }) : t("openGraph")}</span></button>`);
  return `<div class="sections sc">${repoCard(tg, vm, n)}${box}${staged}${changes}${flow}${branches}${commits}${vm.side}</div>`;
}
