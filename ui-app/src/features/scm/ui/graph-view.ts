/* ═════════ feature `scm` — ui: the Commit Graph screen (r23 F3, UI-SCM-08) ═════════
   Markup only (the composition gives the data): a sidebar with branches (upstream, ahead/behind), remotes,
   tags, stashes, worktrees and contributors; the bar (branch picker, gitflow, counts); and the DAG with lanes,
   merges and ref labels — the SVG geometry is the old `features/graph.ts`'s, unchanged. Actions go through the
   shared dispatcher (`data-action`/`data-on`). */

import type { GraphLayout } from "../domain/types";
import { refLabelsAt, remoteGroups, trackOf, type RefLabel, type RefsSnapshot } from "../domain/refs";
import { tokenFor, type SearchMode } from "../domain/search";
import type { ActivityBar } from "../domain/activity";
import type { ConflictPrediction } from "../application/extras-ports";
import type { Stage } from "../domain/lifecycle";
import type { GraphScreenKey } from "./graph-screen-messages";
import { svg } from "../../../core";
import { avatarOf, laneClass } from "./pane-view";

export type T = (k: GraphScreenKey, p?: Record<string, string | number>) => string;

const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export interface GraphCommitVm { h: string; m: string; p: string[]; author: { n: string; col: string }; time: string; type: string | null; issue: string | null; match: boolean }
export interface GraphVm {
  repo: boolean;
  layout: GraphLayout;
  /** the tab's width in px (0: not laid out) */
  width: number;
  commits: Record<string, GraphCommitVm>;
  lanes: string[];
  branch: string;
  /** the gitflow buttons: on develop, on a flow branch, or elsewhere */
  flow: "develop" | "flow" | "other";
  goToDevelop: string;
  selected: string | null;
  /** files of the selected commit: undefined = not asked, null = reading */
  files: string[] | null | undefined;
  refs: RefsSnapshot | null;
  /** labels when the refs are not read yet (the residue's `GIT.refs`/`GIT.tags`) */
  fallbackLabels: (h: string) => RefLabel[];
  loading: boolean;
  error: string | null;
  branchCount: number;
  query: string;
  mode: SearchMode;
  /** commits matching the query (all of them without one) and the commits loaded */
  matchCount: number;
  total: number;
  /** uncommitted changes in the working tree (null: none, or not a repository) */
  wip: { files: number; staged: number } | null;
  activity: ActivityBar[];
  /** the time label of a bucket edge */
  when: (t: number) => string;
  /** UI-SCM-13: branches whose merge into HEAD would conflict */
  predictions: Record<string, ConflictPrediction>;
  /** a sync running (its op) */
  syncing: string | null;
  /** UI-SCM-09: the selected commit's lifecycle (null: not a desktop repository) */
  lifecycle: Stage[] | null;
}

function sidebar(t: T, vm: GraphVm): string {
  const r = vm.refs;
  if (!r) return `<aside class="gl-side"><p class="gl-dim">${esc(vm.error ? t("refsError", { e: vm.error }) : vm.loading ? t("loading") : "")}</p></aside>`;
  const sec = (title: string, n: number, body: string): string =>
    `<details class="gl-sec"${n ? " open" : ""}><summary>${esc(title)}<span class="gl-n">${n}</span></summary>${n ? body : `<div class="gl-dim gl-item">${esc(t("none"))}</div>`}</details>`;
  const go = (sha: string, inner: string, title = ""): string =>
    `<button class="gl-item" data-action="graph:goto" data-on="${esc(sha)}"${title ? ` title="${esc(title)}"` : ""}>${inner}</button>`;
  const branches = r.branches.map((b) => {
    const tr = trackOf(b);
    const track = tr ? (tr.gone ? `<span class="gl-gone">${esc(t("gone"))}</span>` : `${tr.ahead ? `<span class="gl-ab" title="${esc(t("ahead", { n: tr.ahead }))}">↑${tr.ahead}</span>` : ""}${tr.behind ? `<span class="gl-ab" title="${esc(t("behind", { n: tr.behind }))}">↓${tr.behind}</span>` : ""}`) : "";
    const pr = vm.predictions[b.name], warn = pr && !pr.clean && !pr.error ? `<span class="gl-conf" title="${esc(t("conflictTip", { b: b.name, files: pr.files.join(", ") }))}">⚠</span>` : "";
    return go(b.sha, `${svg("branch-sm")}<span class="gl-nm${b.current ? " cur" : ""}"${dragBranch(t, b.name)}>${b.current ? "● " : ""}${esc(b.name)}</span>${track}${warn}`, b.upstream ?? "");
  }).join("");
  const remotes = remoteGroups(r).map((g) => `<div class="gl-grp">${esc(g.remote)}</div>${g.branches.map((b) => go(b.sha, `${svg("cloud")}<span class="gl-nm"${dragBranch(t, `${b.remote}/${b.name}`)}>${esc(b.name)}</span>`)).join("")}`).join("");
  const tags = r.tags.map((x) => go(x.sha, `${svg("tag")}<span class="gl-nm">${esc(x.name)}</span>`)).join("");
  const stashes = r.stashes.map((s) => `<div class="gl-item" title="${esc(s.message)}">${svg("stash")}<span class="gl-nm">stash@{${s.index}}</span><span class="gl-dim">${esc(s.message)}</span></div>`).join("");
  const wts = r.worktrees.map((w) => `<div class="gl-item" title="${esc(w.path)}">${svg("folder")}<span class="gl-nm${w.current ? " cur" : ""}">${esc(w.branch ?? w.head.slice(0, 7))}</span><span class="gl-dim">${esc(w.path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? w.path)}</span></div>`).join("");
  const people = r.contributors.map((c) => `<button class="gl-item" data-action="graph:token" data-on="${esc(tokenFor("author", c.name))}" title="${esc(c.email)}"><i class="gl-av av-${avatarOf(c.name)}">${esc(initialOf(c.name))}</i><span class="gl-nm">${esc(c.name)}</span><span class="gl-dim">${esc(t("commitsBy", { n: c.commits }))}</span></button>`).join("");
  return `<aside class="gl-side">${sec(t("branches"), r.branches.length, branches)}${sec(t("remotes"), r.remoteBranches.length, remotes)}${sec(t("tags"), r.tags.length, tags)}${sec(t("stashes"), r.stashes.length, stashes)}${sec(t("worktrees"), r.worktrees.length, wts)}${sec(t("contributors"), r.contributors.length, people)}</aside>`;
}

/** A branch label that can be dragged onto another (ADR-0018 G3): only in a real repository. */
const dragBranch = (t: T, name: string): string => ` draggable="true" data-action="graph:branch" data-on="${esc(name)}" title="${esc(`${name} — ${t("dragTip")}`)}"`;

const initialOf = (n: string): string => (n.trim().charAt(0) || "?").toUpperCase();

/** The row's height and the graph column's widest (22% of a narrow tab, `tab` px wide): past it the lanes get closer, so the message never leaves the screen. */
const H = 32, GRAPH_MAX = 260, PAD = 14;
/** The lane pitch and the node radius for `max` lanes: initials while they fit in the node, plain dots when the lanes are tight. */
export function graphScale(max: number, tab = 0): { w: number; r: number; gw: number; initials: boolean } {
  const cap = tab ? Math.round(Math.max(96, Math.min(GRAPH_MAX, tab * 0.22))) : GRAPH_MAX;
  const w = Math.max(4, Math.min(22, (cap - 2 * PAD) / Math.max(1, max - 1)));
  const initials = w >= 18, r = initials ? 9 : Math.max(4, Math.min(5.5, w / 2));
  return { w, r, initials, gw: Math.min(cap, Math.round(2 * PAD + Math.max(0, max - 1) * w)) };
}
/** The message without the type the chip already says: `fix(ui): text` → the scope, muted, and the text. */
const subject = (m: string): string => {
  const x = /^\w+(?:\(([^)]*)\))?(!)?:\s*(.*)$/s.exec(m);
  return x ? `${x[1] || x[2] ? `<span class="gl-scope">${esc((x[1] ?? "") + (x[2] ?? ""))}</span>` : ""}${esc(x[3])}` : esc(m);
};
const n1 = (x: number): number => Math.round(x * 10) / 10;

function dag(vm: GraphVm, labelled: (h: string) => boolean): { svg: string; gw: number; X: (c: number) => number } {
  const L = vm.layout, g = graphScale(L.max, vm.width), X = (c: number) => n1(PAD + c * g.w), Y = (i: number) => H / 2 + i * H, LANE = vm.lanes;
  let paths = "", ties = "", nodes = "";
  L.rows.forEach((r, i) => {
    const c = vm.commits[r.h], x0 = X(r.col), y0 = Y(i);
    c.p.forEach((ph, k) => {
      const j = L.idx[ph];
      if (j == null) return;
      /* GitLens-like: straight lanes; a merge leaves its node sideways and a branch enters its parent sideways, round corners */
      const xl = X(r.pl[k]), xp = X(L.rows[j].col), y1 = Y(j), R = Math.min(9, g.w), col = LANE[(k === 0 ? r.col : r.pl[k]) % LANE.length];
      let d = `M${x0} ${y0}`;
      if (xl !== x0) { const s = Math.sign(xl - x0); d += `H${n1(xl - s * R)}Q${xl} ${y0} ${xl} ${y0 + R}`; }
      d += xp === xl ? `V${y1}` : `V${y1 - R}Q${xl} ${y1} ${n1(xl + Math.sign(xp - xl) * R)} ${y1}H${xp}`;
      paths += `<path d="${d}" stroke="${col}"/>`;
    });
    const col = LANE[r.col % LANE.length], merge = c.p.length > 1, dim = c.match ? "" : " dim";
    if (labelled(r.h)) ties += `<line x1="0" y1="${y0}" x2="${x0}" y2="${y0}" stroke="${col}"/>`;
    nodes += merge ? `<circle class="gl-node merge${dim}" cx="${x0}" cy="${y0}" r="${Math.min(4.5, g.r)}" fill="${col}"/>`
      : g.initials ? `<circle class="gl-node av-${avatarOf(c.author.n)}${dim}" cx="${x0}" cy="${y0}" r="${g.r}" stroke="${col}"/><text class="${dim.trim()}" x="${x0}" y="${y0 + 3.5}">${esc(initialOf(c.author.n))}</text>`
      : `<circle class="gl-node dot${dim}" cx="${x0}" cy="${y0}" r="${n1(g.r)}" fill="${col}"/>`;
  });
  return { svg: `<svg class="gl-svg" width="${g.gw}" height="${L.rows.length * H}"><g class="gl-ties">${ties}</g><g class="gl-lines">${paths}</g>${nodes}</svg>`, gw: g.gw, X };
}

function syncButtons(t: T, vm: GraphVm): string {
  const r = vm.refs;
  if (!r || !r.remotes.length) return "";
  const cur = r.branches.find((b) => b.current), dis = vm.syncing ? " disabled" : "";
  const b = (op: string, label: string, title: string) => `<button class="mini" data-action="graph:sync" data-on="${op}" title="${esc(title)}"${dis}>${svg(op === "fetch" ? "refresh" : op === "pull" ? "arrow-down" : "arrow-up")}${esc(label)}</button>`;
  return `<span class="gl-sync">${b("fetch", t("fetch"), t("fetchTip"))}${b("pull", cur?.behind ? `${t("pull")} ↓${cur.behind}` : t("pull"), t("pullTip"))}${b("push", cur?.ahead ? `${t("push")} ↑${cur.ahead}` : t("push"), t("pushTip"))}</span>`;
}

function minimap(t: T, vm: GraphVm): string {
  if (vm.activity.length < 2) return "";
  const max = Math.max(...vm.activity.map((b) => b.count), 1), searching = vm.query.trim() !== "";
  const bars = vm.activity.map((b) => `<button class="gl-mbar" ${b.newest ? `data-action="graph:goto" data-on="${esc(b.newest)}"` : "disabled"} title="${esc(t("activityTip", { n: b.count, from: vm.when(b.from), to: vm.when(b.to) }))}"><span style="height:${Math.round((b.count / max) * 100)}%"></span>${searching && b.matched ? `<i style="height:${Math.round((b.matched / max) * 100)}%"></i>` : ""}</button>`).join("");
  return `<div class="gl-mini" aria-label="${esc(t("activity"))}">${bars}</div>`;
}

export interface GraphDetailVm { commit: (Pick<GraphCommitVm, "h" | "m" | "p"> & Partial<Pick<GraphCommitVm, "author" | "time">>) | undefined; files: GraphVm["files"]; lifecycle: GraphVm["lifecycle"] }

/** The selected commit's panel under the graph (files and lifecycle; "" without a selection). Its own function so
 *  the composition can replace just this panel when a commit is selected or its files arrive — redrawing the whole
 *  screen (hundreds of rows and the SVG) for that took 0.2–0.5 s of the UI thread each time. */
export function renderGraphDetail(t: T, d: GraphDetailVm): string {
  const sc = d.commit;
  /* a panel under the graph (inline, it pushed the rows away from the SVG's dots) */
  const life = d.lifecycle && sc ? `<ol class="gl-life">${d.lifecycle.map((st) => {
    const label = t(`life-${st.key}` as GraphScreenKey), val = st.state === "pending" ? t("lifeReading") : st.state === "none" ? t(`lifeNone-${st.key}` as GraphScreenKey)
      : st.state === "not-installed" ? t("lifeGhMissing") : st.state === "not-connected" ? t("lifeNotConnected") : st.state === "error" ? t("lifeError", { e: st.detail ?? "" })
      : st.key === "tests" ? t("lifeTests", { p: st.text.split("/")[0], f: st.text.split("/")[1], i: st.text.split("/")[2] }) : st.key === "ci" ? t("lifeCi", { n: st.text, name: st.detail ?? "" }) : st.text + (st.detail && st.key === "pr" ? ` · ${st.detail}` : "");
    const link = st.url ? ` <button class="gl-life-link" data-action="graph:open-url" data-on="${esc(st.url)}">↗</button>` : "";
    return `<li class="gl-st s-${st.state}"><span class="gl-dot"></span><b>${esc(label)}</b> <span class="gl-dim" title="${esc(st.key === "tests" ? st.detail ?? "" : "")}">${esc(val)}</span>${link}</li>`;
  }).join("")}</ol>` : "";
  const file = (p: string): string => { const at = p.lastIndexOf("/") + 1; return `<button class="gl-file" data-action="graph:file" data-on="${esc(p)}" title="${esc(p)}">${svg("file")}<span class="gl-fn">${at ? `<span class="gl-dir">${esc(p.slice(0, at))}</span>` : ""}${esc(p.slice(at))}</span></button>`; };
  const who = sc?.author ? `<i class="gl-av av-${avatarOf(sc.author.n)}">${esc(initialOf(sc.author.n))}</i>` : "";
  return !sc ? "" : `<div class="gl-det gl-det-panel"><div class="gl-det-hd">${who}<div class="gl-det-t"><span class="gl-msg">${esc(sc.m)}</span><span class="gl-det-by">${sc.author ? `<span class="notr">${esc(sc.author.n)}</span>${sc.time ? ` · <span>${esc(sc.time)}</span>` : ""} · ` : ""}<b class="gl-h">${esc(sc.h)}</b>${sc.p.length > 1 ? `<span class="tag">${esc(t("mergeOf", { n: sc.p.length }))}</span>` : ""}</span></div><button class="gl-x" data-action="graph:select" data-on="${esc(sc.h)}" title="${esc(t("closeDetail"))}" aria-label="${esc(t("closeDetail"))}">${svg("close")}</button></div>`
    + `<div class="gl-det-b"><div class="gl-files">${d.files === null || d.files === undefined ? `<span class="gl-dim">${esc(t("readingFiles"))}</span>` : d.files.length ? d.files.map(file).join("") : `<span class="gl-dim">${esc(t("noFiles"))}</span>`}</div>${life}</div></div>`;
}

export function renderGraphScreen(t: T, vm: GraphVm): string {
  if (!vm.repo) return `<div class="gl"><div class="gl-empty">${esc(t("noRepo"))}</div></div>`;
  const L = vm.layout, labelsOf = (h: string): RefLabel[] => (vm.refs ? refLabelsAt(vm.refs, h) : vm.fallbackLabels(h));
  const { svg: graph, gw, X } = dag(vm, (h) => labelsOf(h).length > 0);
  const bar = `<div class="gl-bar"><button class="mini" data-action="graph:pickBranch">${svg("branch-sm")}<span class="gl-bn">${esc(vm.branch)}</span>${svg("chev", "gl-car")}</button>${
    vm.flow === "develop" ? `<button class="mini" data-action="graph:gfPrompt" data-on="feature">+ feature</button><button class="mini" data-action="graph:gfPrompt" data-on="fix">+ fix</button><button class="mini" data-action="graph:gfPrompt" data-on="release">+ release</button>`
    : vm.flow === "flow" ? `<button class="mini pri" data-action="graph:gfFinish">${esc(t("finish", { b: vm.branch }))}</button>`
    : `<button class="mini" data-action="graph:toDevelop">${esc(vm.goToDevelop)}</button>`
  }${syncButtons(t, vm)}<span class="gl-find"><input class="gl-search inp" type="search" data-action="graph:search" value="${esc(vm.query)}" placeholder="${esc(t("searchPh"))}" spellcheck="false">`
    + `<button class="mini${vm.mode === "filter" ? " on" : ""}" data-action="graph:mode" title="${esc(t(vm.mode === "filter" ? "modeFilterTip" : "modeHighlightTip"))}">${esc(t(vm.mode === "filter" ? "modeFilter" : "modeHighlight"))}</button></span>`
    + `<span class="gl-dim gl-count${vm.query.trim() ? " on" : ""}">${esc(vm.query.trim() ? t("matchCount", { n: vm.matchCount, total: vm.total }) : t("count", { c: vm.total, b: vm.branchCount }))}</span></div>`;
  const rows = L.rows.map((r) => {
    const c = vm.commits[r.h], sel = vm.selected === r.h;
    const labels = labelsOf(r.h);
    /* GitLens-like pills (2026-12-22): an icon per kind (branch, remote, tag); HEAD stays the filled one with its dot */
    const refsHtml = labels.map((l) => l.kind === "tag" ? `<span class="gl-ref tagr">${svg("tag")}${esc(l.name)}</span>`
      : `<span class="gl-ref${l.kind === "head" ? " head" : l.kind === "remote" ? " remote" : ""}"${vm.refs ? dragBranch(t, l.name) : ""}>${l.kind === "head" ? "● " : svg(l.kind === "remote" ? "cloud" : "branch-sm")}${esc(l.name)}</span>`).join("") + (labels.length > 1 ? `<span class="gl-more">+${labels.length - 1}</span>` : "");
    const chips = `${c.type ? `<button class="gl-chip t-${esc(c.type)}" data-action="graph:token" data-on="${esc(tokenFor("type", c.type))}">${esc(c.type)}</button>` : ""}${c.issue ? `<button class="gl-chip gl-issue" data-action="graph:token" data-on="${esc(tokenFor("issue", c.issue))}">${esc(c.issue)}</button>` : ""}`;
    return `<div class="gl-row ${laneClass(r.col)}${sel ? " sel" : ""}${c.match ? "" : " dim"}" data-action="graph:select" data-on="${esc(r.h)}"><span class="gl-refs">${refsHtml}</span><span class="gl-lane"></span><span class="gl-msg${c.p.length > 1 ? " merge" : ""}" title="${esc(c.m)}">${chips}${c.type ? subject(c.m) : esc(c.m)}</span><span class="gl-au"><i class="gl-av av-${avatarOf(c.author.n)}">${esc(initialOf(c.author.n))}</i><span>${esc(c.author.n)}</span></span><span class="gl-h">${esc(r.h)}</span><span class="gl-t">${esc(c.time)}</span></div>`;
  }).join("");
  const det = renderGraphDetail(t, { commit: vm.selected ? vm.commits[vm.selected] : undefined, files: vm.files, lifecycle: vm.lifecycle });
  const headRow = vm.layout.rows.find((r) => vm.refs ? r.h.slice(0, 7) === (vm.refs.headSha ?? "").slice(0, 7) : vm.fallbackLabels(r.h).some((l) => l.kind === "head"));
  const wipX = X(headRow ? headRow.col : 0), wipCol = vm.lanes[(headRow ? headRow.col : 0) % vm.lanes.length];
  const wip = vm.wip ? `<div class="gl-row gl-wip" data-action="graph:wip"><svg class="gl-wipdot" width="${gw}" height="32"><circle cx="${wipX}" cy="16" r="5" fill="none" stroke="${wipCol}" stroke-width="2" stroke-dasharray="3 2"/>${headRow ? `<line x1="${wipX}" y1="21" x2="${wipX}" y2="32" stroke="${wipCol}" stroke-width="2" stroke-dasharray="3 2"/>` : ""}</svg><span class="gl-refs"></span><span class="gl-lane"></span><span class="gl-msg">${esc(t("wip", { n: vm.wip.files }))}${vm.wip.staged ? ` <span class="gl-dim">· ${esc(t("wipStaged", { n: vm.wip.staged }))}</span>` : ""}</span><span></span><span class="gl-h">WIP</span><span></span></div>` : "";
  const clash = Object.values(vm.predictions).filter((p) => !p.clean && !p.error);
  const banner = clash.length ? `<div class="gl-banner" title="${esc(clash.map((p) => `${p.branch}: ${p.files.join(", ")}`).join("\n"))}">⚠ ${esc(t("conflictBanner", { n: clash.length, head: vm.refs?.head ?? vm.branch, list: clash.map((p) => p.branch).slice(0, 3).join(", ") + (clash.length > 3 ? "…" : "") }))}</div>` : "";
  /* the columns' names (GitLens-like), over the rows and always in sight */
  const cols = `<div class="gl-cols"><span>${esc(t("colRefs"))}</span><span>${esc(t("colGraph"))}</span><span>${esc(t("colMessage"))}</span><span class="gl-au">${esc(t("colAuthor"))}</span><span class="gl-hc">${esc(t("colCommit"))}</span><span class="gl-t">${esc(t("colDate"))}</span></div>`;
  return `<div class="gl gl-screen">${sidebar(t, vm)}<div class="gl-main">${bar}${banner}${minimap(t, vm)}<div class="gl-scroll" style="--gw:${gw}px">${cols}${wip}<div class="gl-body">${graph}${rows}</div></div>${det}</div></div>`;
}
