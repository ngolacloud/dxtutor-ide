/* ═════════ feature `scm` — composition of the Commit Graph screen (r23 F3, UI-SCM-08) ═════════
   Was `features/graph.ts` (outside the subtree, Portuguese literals in the markup; moved here by the owner's
   decision of 2026-11-25). Composes the use case (application/graph-screen.ts) with the backend
   (`git_refs`/`git_show`), the residue's commit DAG (`GIT`, layout, lanes, authors, gitflow) and the view
   (ui/graph-view.ts); registers `VIEW.graph` and the `graph:*` actions. No window here: the world comes
   through the scm bridge, read at call time. */

import { bus } from "../../app/bus";
import { svg } from "../../app/icons";
import { tabHostLive } from "../../app/tab-host";
import { VIEW } from "../../app/store/registry";
import { registerActions } from "../../app/actions";
import { services } from "../../app/services";
import { translator } from "../../app/i18n";
import { LANE, authorOf, isFlow, graphLayout, graphSel, setGraphSel, gfPrompt, pickBranch, setPaneTrack } from "../scm";
import { makeGraphScreen } from "./application/graph-screen";
import { tauriGitRefs, tauriLifecycle, openExternal } from "./infrastructure/tauri";
import { lifecycleOf } from "./domain/lifecycle";
import * as B from "./infrastructure/legacy-bridge";
import { gitExtras, sync, setRemoteSource } from "./extras";
import { BRANCH_DRAG } from "../../app/drag";
import { GRAPH_MESSAGES } from "./ui/graph.messages";
import { GRAPH_SCREEN_MESSAGES } from "./ui/graph-screen-messages";
import { applyDrawnStyles } from "../../app/drawn-styles";
import { renderGraphDetail, renderGraphScreen, type GraphCommitVm, type GraphVm } from "./ui/graph-view";
import { refLabelsAt, type RefLabel } from "./domain/refs";
import { computeGraphLayout } from "./domain/graph";
import { isEmptyQuery, matches, parseQuery } from "./domain/search";
import { conventionalOf } from "./domain/conventional";
import { issueKeyIn } from "./domain/trailers";
import { activityBuckets } from "./domain/activity";
import { listChanges } from "./domain/status";

const t = translator(GRAPH_SCREEN_MESSAGES);
const tg = translator(GRAPH_MESSAGES);

export const graphScreen = makeGraphScreen({ git: tauriGitRefs(), root: () => B.gitRoot(), life: tauriLifecycle() });
/* the Launchpad fetches pull requests from the current branch's remote (else origin) */
setRemoteSource(() => { const r = graphScreen.state().refs, up = r?.branches.find((b) => b.current)?.upstream; return (up && r?.remotes.find((x) => up.startsWith(x + "/"))) || r?.remotes.find((x) => x === "origin") || r?.remotes[0] || null; });

let host: HTMLElement | null = null;

/** the working tree's uncommitted files (desktop repository only) */
function wipOf(): { files: number; staged: number } | null {
  if (!B.gitRoot()) return null;
  const changed = listChanges(B.files());
  if (!changed.length) return null;
  const staged = B.staged();
  return { files: changed.length, staged: changed.filter((p) => staged.has(p)).length };
}

/** the selected commit's files: the `git log --name-only` ones, else the `git show` read (undefined: not asked) */
function selectedFiles(sel: string | null): string[] | null | undefined {
  const G = B.git(), st = graphScreen.state();
  return sel ? (G.c[sel]?.files?.length ? (G.c[sel].files as string[]) : st.files[sel]) : undefined;
}

/** the selected commit's lifecycle stages (null: not a desktop repository) */
function selectedLifecycle(sel: string | null): GraphVm["lifecycle"] {
  const G = B.git(), st = graphScreen.state();
  return sel && B.gitRoot() && G.c[sel] ? lifecycleOf({ message: G.c[sel].m, ...(st.lifecycle[sel.slice(0, 7)] ?? { tests: undefined, runs: undefined, prs: undefined, ghMissing: null }) }) : null;
}

function model(): GraphVm {
  const G = B.git(), br = B.branch(), sel = graphSel(), st = graphScreen.state();
  const fallbackLabels = (h: string): RefLabel[] => [
    ...Object.keys(G.refs).filter((b) => G.refs[b] === h).map((b): RefLabel => ({ kind: b === br ? "head" : "branch", name: b })).sort((a) => (a.kind === "head" ? -1 : 0)),
    ...(G.tags[h] ? [{ kind: "tag" as const, name: G.tags[h] }] : []),
  ];
  const labels = (h: string): RefLabel[] => (st.refs ? refLabelsAt(st.refs, h) : fallbackLabels(h));
  const q = parseQuery(st.query), searching = !isEmptyQuery(q);
  const filesOf = (h: string): string[] => (G.c[h]?.files?.length ? (G.c[h].files as string[]) : st.files[h] ?? []);
  const hit = new Set(G.order.filter((h) => !searching || matches(q, { m: G.c[h].m, a: G.c[h].a, files: filesOf(h), branches: labels(h).map((l) => l.name) })));
  /* filter: the DAG of the matches only (a parent outside them is dropped, so its line goes) */
  const L = searching && st.mode === "filter"
    ? computeGraphLayout({ order: G.order.filter((h) => hit.has(h)), c: Object.fromEntries([...hit].map((h) => [h, { ...G.c[h], p: G.c[h].p.filter((p) => hit.has(p)) }])) })
    : graphLayout();
  const commits: Record<string, GraphCommitVm> = {};
  for (const r of L.rows) {
    const c = G.c[r.h], a = authorOf(c.a);
    commits[r.h] = { h: c.h, m: c.m, p: searching && st.mode === "filter" ? c.p.filter((p) => hit.has(p)) : c.p, author: { n: a.n, col: a.col }, time: B.rel(c.t),
      type: conventionalOf(c.m)?.type ?? null, issue: issueKeyIn(c.m), match: hit.has(r.h) };
  }
  const selFiles = selectedFiles(sel);
  return {
    repo: G.order.length > 0 || !!B.gitRoot(),
    layout: L, width: host?.clientWidth ?? 0, commits, lanes: LANE, branch: br,
    flow: br === "develop" ? "develop" : isFlow(br) ? "flow" : "other", goToDevelop: tg("goToDevelop"),
    selected: sel, files: selFiles, refs: st.refs, fallbackLabels,
    loading: st.loading, error: st.error, branchCount: st.refs ? st.refs.branches.length : Object.keys(G.refs).length,
    query: st.query, mode: st.mode, matchCount: hit.size, total: G.order.length,
    wip: wipOf(), activity: activityBuckets(G.order.map((h) => ({ h, t: G.c[h].t, match: hit.has(h) }))),
    when: (t) => new Date(t).toISOString().slice(0, 10),
    predictions: st.predictions,
    syncing: sync.busy(),
    lifecycle: selectedLifecycle(sel),
  };
}

function paint(): void {
  if (!tabHostLive(host, "graph")) return;
  const body = host.querySelector(".gl-scroll"), top = body ? body.scrollTop : 0;
  const box = host.querySelector<HTMLInputElement>(".gl-search"), typing = !!box && document.activeElement === box, caret = box?.selectionStart ?? null;
  host.innerHTML = renderGraphScreen(t, model());
  applyDrawnStyles(host);
  const nb = host.querySelector(".gl-scroll");
  if (nb) nb.scrollTop = top;
  if (typing) { const nbox = host.querySelector<HTMLInputElement>(".gl-search"); if (nbox) { nbox.focus(); if (caret !== null) nbox.setSelectionRange(caret, caret); } }
}
/* Selecting a commit, or its files and lifecycle arriving, changes only the row's mark and the panel under the graph:
   redraw just those. The whole screen (hundreds of rows and the SVG) cost 0.2–0.5 s of the UI thread per redraw in the
   desktop app, and a click redrew it up to five times. Returns false when only a full redraw is right: no screen, a
   search on (the files take part in it, and a filtered commit has no row), or the selected row is not drawn. */
function paintDetail(): boolean {
  if (!tabHostLive(host, "graph")) return false;
  const main = host.querySelector(".gl-main"), sel = graphSel(), G = B.git();
  if (!main || !isEmptyQuery(parseQuery(graphScreen.state().query))) return false;
  const row = sel ? Array.from(host.querySelectorAll<HTMLElement>(".gl-row[data-on]")).find((r) => r.dataset.on === sel) : null;
  if (sel && (!row || !G.c[sel])) return false;
  host.querySelectorAll<HTMLElement>(".gl-row.sel").forEach((r) => { if (r !== row) r.classList.remove("sel"); });
  row?.classList.add("sel");
  const html = renderGraphDetail(t, { commit: sel ? { ...G.c[sel], author: authorOf(G.c[sel].a), time: B.rel(G.c[sel].t) } : undefined, files: selectedFiles(sel), lifecycle: selectedLifecycle(sel) });
  const old = main.querySelector(":scope > .gl-det");
  if (old) { if (html) old.outerHTML = html; else old.remove(); }
  else if (html) main.insertAdjacentHTML("beforeend", html);
  return true;
}
/* the Source Control pane shows the current branch against its upstream (GitLens-like), from these same refs: read once
   when the pane draws in a desktop repository, and the pane redraws when they arrive (not while the message is typed) */
setPaneTrack(() => {
  const st = graphScreen.state();
  if (!B.gitRoot()) return null;
  if (!st.refs) { if (!st.loading && !st.error) void graphScreen.load(); return null; }
  const cur = st.refs.branches.find((b) => b.current);
  return cur ? { upstream: cur.upstream ?? null, ahead: cur.ahead, behind: cur.behind, gone: cur.gone, syncing: !!sync.busy() } : null;
});
/* the status bar says how far the branch is from its upstream (`#st-sync`, next to its name): the same refs, read again
   when the branch or its commit changed. A click opens Source Control, where fetch, pull and push are. */
function drawSync(): void {
  const el = document.getElementById("st-sync"), cur = B.gitRoot() ? graphScreen.state().refs?.branches.find((b) => b.current) : null;
  if (!el) return;
  const on = !!cur?.upstream && !cur.gone;
  el.innerHTML = on ? `${svg("sync")}${cur.behind || cur.ahead ? `<span>${cur.behind}↓ ${cur.ahead}↑</span>` : ""}` : "";
  el.title = on ? `${cur.upstream}: ${t("behind", { n: cur.behind })}, ${t("ahead", { n: cur.ahead })}` : "";
}
let syncKey = "";
function readSync(): void {
  const b = B.branch(), key = B.gitRoot() ? `${B.gitRoot()} ${b} ${B.git().refs[b] ?? ""}` : "";
  if (key === syncKey) return;
  syncKey = key;
  if (key) { graphScreen.invalidate(); if (!graphScreen.state().loading) void graphScreen.load(); } else drawSync();
}
let paneRefs: unknown = null;
graphScreen.subscribe((what) => {
  const refs = graphScreen.state().refs;
  if (refs !== paneRefs) { paneRefs = refs; drawSync(); if (document.activeElement?.id !== "scm-msg") B.panes().scm?.(); }
  if (what === "detail" && paintDetail()) return; paint();
});
sync.subscribe(() => { paint(); if (document.activeElement?.id !== "scm-msg") B.panes().scm?.(); if (!sync.busy()) graphScreen.invalidate(); });

/* the graph column takes a share of the tab's width: draw again when that share changed (a drag of the side bar, the panel) */
let watched: ResizeObserver | null = null;
function watchWidth(h: HTMLElement): void {
  watched?.disconnect();
  if (typeof ResizeObserver === "undefined") return;
  let step = Math.round(h.clientWidth / 60), timer = 0;
  watched = new ResizeObserver(() => {
    const now = Math.round(h.clientWidth / 60);
    if (now === step || !h.clientWidth) return;
    step = now;
    clearTimeout(timer);
    timer = setTimeout(() => { if (host === h) paint(); }, 120) as unknown as number;
  });
  watched.observe(h);
}

/** The graph tab's renderer (was `renderGraphView`; the desktop self-test and the tests call it). */
export function renderGraphView(_t: unknown, h: HTMLElement): void {
  host = h;
  paint();
  watchWidth(h);
  if (B.gitRoot() && !graphScreen.state().refs && !graphScreen.state().loading) void graphScreen.load();
}
VIEW.graph = renderGraphView;

/* the repository changed outside the editor (a commit, checkout, the desktop's syncGit): read the refs again */
bus.on("workspace:changed", ({ fromEditor }) => { if (!fromEditor && tabHostLive(host, "graph")) { graphScreen.invalidate(); paint(); } if (!fromEditor) readSync(); });

const select = (h: string | null): void => {
  setGraphSel(h);
  /* the `git log --name-only` of the graph already has most commits' files: `git show` only for the others */
  if (h) { if (!B.git().c[h]?.files?.length) void graphScreen.filesOf(h); void graphScreen.lifecycleOf(h); }
  if (!paintDetail()) services.tabs!.rerender("graph");
};

/* ADR-0018 G3: a branch label (on a row or in the sidebar) dragged onto another one. While dragging, the browser hides
   what it carries: only its type says it is a branch */
const dragOf = (ev: Event): DataTransfer | null => (ev as DragEvent).dataTransfer;
const isBranchDrag = (ev: Event): boolean => Array.from(dragOf(ev)?.types ?? []).includes(BRANCH_DRAG);
const clashOf = (b: string): string[] => { const p = graphScreen.state().predictions[b]; return p && !p.clean && !p.error ? p.files : []; };

registerActions({
  "graph:branch": {
    dragstart: (c) => { const dt = dragOf(c.ev); if (dt) { dt.setData(BRANCH_DRAG, c.on); dt.effectAllowed = "link"; } },
    dragover: (c) => { if (!isBranchDrag(c.ev)) return; c.ev.preventDefault(); dragOf(c.ev)!.dropEffect = "link"; c.el.classList.add("drop"); },
    dragleave: (c) => c.el.classList.remove("drop"),
    drop: (c) => {
      c.el.classList.remove("drop");
      if (!isBranchDrag(c.ev)) return;
      c.ev.preventDefault();
      void gitExtras.dropBranch(dragOf(c.ev)!.getData(BRANCH_DRAG), c.on, clashOf);
    },
  },
  "graph:gfFinish": { click: () => void services.scm!.finishFlow() },
  "graph:pickBranch": { click: () => pickBranch() },
  "graph:gfPrompt": { click: (c) => gfPrompt(c.on as Parameters<typeof gfPrompt>[0]) },
  "graph:toDevelop": { click: () => { services.scm!.checkout("develop"); services.tabs!.rerender("graph"); } },
  "graph:select": { click: (c) => select(graphSel() === c.on ? null : c.on) },
  "graph:goto": { click: (c) => {
    const h = c.on.slice(0, 7);
    if (!B.git().c[h]) return;
    select(h);
    host?.querySelector(`.gl-row[data-on="${h}"]`)?.scrollIntoView?.({ block: "center" });
  } },
  "graph:search": { input: (c) => graphScreen.setQuery((c.el as HTMLInputElement).value) },
  "graph:mode": { click: () => graphScreen.setMode(graphScreen.state().mode === "filter" ? "highlight" : "filter") },
  "graph:token": { click: (c) => { c.stop(); graphScreen.addToken(c.on); } },
  "graph:sync": { click: (c) => { void sync.run(c.on as "fetch" | "pull" | "push"); } },
  "graph:open-url": { click: (c) => { c.stop(); openExternal(c.on, B.desktopOs()); } },
  "graph:wip": { click: () => B.goPane("scm") },
  "graph:file": { click: (c) => { c.stop(); if (B.files()[B.rootKey() + c.on]) B.openRel(c.on); else B.toast(t("notInBranch")); } },
});
