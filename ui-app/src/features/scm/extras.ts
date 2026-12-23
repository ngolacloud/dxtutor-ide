/* ═════════ feature scm — composition of the A4 git work (docs/v2/UI-AUDIT.md item 9) ═════════
   Wires the use case (application/git-extras.ts) to the backend (infrastructure/tauri.ts), to
   the desktop and the monolith (infrastructure/legacy-bridge.ts), to Co-Dev (`codev.ask`) and
   to the editor's line annotation (app/line-annotation.ts); registers the «File history»,
   «Compare», «Interactive rebase» and text tabs, and the `gx-*` actions the residue
   (features/scm.ts) binds with its own. Only in the desktop app with a git repository: in the
   browser and in the goldens `active()` is false and nothing shows. No window here. */

import { VIEW } from "../../app/store/registry";
import { tabHostLive } from "../../app/tab-host";
import { lineAnnotation } from "../../app/line-annotation";
import { codevAsk } from "../../app/codev-ask";
import { changeSetsSignal } from "../../app/change-sets-signal";
import { translator } from "../../app/i18n";
import { makeGitExtras } from "./application/git-extras";
import { tauriGitExtras } from "./infrastructure/tauri";
import * as B from "./infrastructure/legacy-bridge";
import { GIT_MESSAGES, type GitKey } from "./ui/git-messages";
import { applyDrawnStyles } from "../../app/drawn-styles";
import { blameText, renderCompare, renderHistory, renderRebase, renderReview, renderSide, renderText, renderUndo } from "./ui/git-views";
import type { ActionTable } from "./ui/actions";
import type { RebaseAction } from "./domain/git-extras";
import { makeHunks } from "./application/hunks";
import { tauriHunks, tauriUndo, tauriScmAudit, tauriMerge, tauriSync } from "./infrastructure/tauri";
import { makeSync } from "./application/sync";
import { makeLaunchpad } from "./application/launchpad";
import { renderLaunchpad } from "./ui/launchpad-view";
import { tauriGh, openExternal, tauriCommits } from "./infrastructure/tauri";
import { makeComposer } from "./application/composer";
import { services } from "../../app/services";
import { renderComposer } from "./ui/composer-view";
import { makeMerge3 } from "./application/merge3";
import { renderMerge3 } from "./ui/merge3-view";
import { makeUndo } from "./application/undo";
import { requestApproval } from "../../app/approval";
import type { GitExtrasPort } from "./application/extras-ports";
import { HUNK_MESSAGES } from "./ui/hunk-messages";
import { renderHunks } from "./ui/hunks-view";
import { makeGitAi } from "./application/git-ai";
import { tauriGitAi } from "./infrastructure/tauri";
import { messageRows } from "./domain/git-ai";
import { makePrNew } from "./application/pr-new";
import { tauriPrNew } from "./infrastructure/tauri";
import { renderPrNew } from "./ui/pr-new-view";
import { makeBisect } from "./application/bisect";
import { tauriBisect } from "./infrastructure/tauri";
import { renderBisect } from "./ui/bisect-view";
import { BISECT_MESSAGES, type BisectKey } from "./ui/bisect-messages";

const t = translator(GIT_MESSAGES);
const say = (k: string, p?: Record<string, string | number>): string => t(k as GitKey, p);

/** A path of the editor (the FS key = ROOT + relative path) as a project path, or null. */
const relOf = (p: string): string | null => { const r = B.rootKey(); return r && p.startsWith(r) ? p.slice(r.length) : null; };

/* r23 F3 (UI-SCM-12): undo for git — a snapshot before each operation, an approved and audited restore */
export const undo = makeUndo({
  git: tauriUndo(), root: () => B.gitRoot(), changed: () => B.reloadFromGit(),
  human: { approve: (r) => requestApproval(r), toast: (m) => B.toast(m) },
  audit: tauriScmAudit(), say,
});
undo.subscribe(() => { if (active()) B.panes().scm?.(); });
/** The A4 commands that change the repository take a snapshot first (stash push/apply/drop, amend). */
const withUndo = (g: GitExtrasPort): GitExtrasPort => ({
  ...g,
  stash: async (root, op) => { if (op.op !== "list" && op.op !== "show") await undo.snapshot(`stash ${op.op}`); return g.stash(root, op); },
  rebase: async (root, op) => { if (op.op === "run") await undo.snapshot(`rebase onto ${op.onto}`); return g.rebase(root, op); },
  mergeBranch: async (root, src, message) => { await undo.snapshot(`merge ${src} into ${B.branch()}`); return g.mergeBranch(root, src, message); },
  /* the backend scans what the amend adds (X03); a refusal asks the person through the shared guard, as a commit does */
  amend: async (root, message, allowPublished) => { await undo.snapshot("amend"); return scanned(() => g.amend(root, message, allowPublished)); },
});

export const gitExtras = makeGitExtras({
  git: withUndo(tauriGitExtras()),
  ws: {
    root: () => B.gitRoot(),
    project: () => B.projectName(),
    save: () => B.saveToDisk(),
    changed: () => B.reloadFromGit(),
    branches: () => Object.keys(B.git().refs),
    current: () => B.branch(),
    cursor: () => B.editorCursor(),
    commitMessage: () => B.commitMsg(),
    setCommitMessage: (m) => B.setCommitMsg(m),
    stage: (paths) => { const r = B.rootKey(), s = B.staged(); paths.forEach((p) => s.add(r + p)); B.panes().scm?.(); },
    discard: (paths) => { const r = B.rootKey(), fs = B.files(); void undo.snapshot(`discard ${paths.join(", ")}`).then(() => paths.forEach((p) => { if (fs[r + p]) B.decoratedDiscard(r + p); })); },
    open: (p, l) => B.openRel(p, l),
  },
  audit: tauriScmAudit(),
  human: {
    approve: (r) => requestApproval(r),
    text: (ph, verb, initial) => new Promise((res) => { B.palette(initial ?? "", { ph, verb, text: (q) => res(q) }); }),
    pick: (ph, items) => new Promise((res) => { B.palette("", { ph, items: items.map((i) => ({ l: i.label, d: i.detail, run: () => res(i.value) })) }); }),
    toast: (m) => B.toast(m),
  },
  codev: { available: () => codevAsk.available(), ask: (r) => { void codevAsk.ask(r); } },
  tabs: { open: (id, title, kind) => B.openTab({ id, title, kind }), repaint: (kind) => paint(kind) },
  say,
  conflicts: () => { void merge3.open(); },
});

/* ── r23 F3 (UI-SCM-10): staging part of a file, under its row in the pane (desktop with a repository only) ── */
const th = translator(HUNK_MESSAGES);
export const hunks = makeHunks({ git: tauriHunks(), root: () => B.gitRoot(), changed: async () => { B.panes().scm?.(); } });
hunks.subscribe(() => B.panes().scm?.());
/** The button on a changed file's row that opens its hunks (nothing outside the desktop: the goldens stay). */
export function hunkButton(fsKey: string): string {
  const rel = relOf(fsKey);
  if (!active() || rel === null) return "";
  return `<button title="${th("showHunks")}" data-action="scm-hunks" data-on="${escAttr(rel)}">${hunks.entry(rel) ? "▾" : "▸"}</button>`;
}
/** A changed file's hunks, when open (or nothing). */
export function hunkBox(fsKey: string): string {
  const rel = relOf(fsKey), e = rel === null ? undefined : hunks.entry(rel);
  return active() && rel !== null && e ? renderHunks(th, rel, e) : "";
}
const escAttr = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/* ── r23 F3 (UI-SCM-13): the three-way merge tab ── */
export const merge3 = makeMerge3({
  git: tauriMerge(), root: () => B.gitRoot(), changed: () => B.reloadFromGit(),
  openTab: () => B.openTab({ id: "git-merge", title: t("mergeTab"), kind: "git-merge" }),
  check: async () => { const r = await B.projectCheck(); return r ?? { cmd: null, ok: true, summary: "" }; },
  human: { approve: (r) => requestApproval(r), toast: (m) => B.toast(m) },
  audit: tauriScmAudit(),
  codev: { available: () => codevAsk.available(), ask: (r) => { void codevAsk.ask(r); } },
  say,
});
merge3.subscribe(() => paint("git-merge"));

/* ── r23 F3 (UI-SCM-14): the Launchpad ── */
export const launchpad = makeLaunchpad({
  gh: tauriGh(), git: tauriGitExtras(), root: () => B.gitRoot(), project: () => B.projectName(),
  remote: () => (graphRemote() ?? "origin"),
  human: { approve: (r) => requestApproval(r), text: (ph, verb, initial) => new Promise((res) => { B.palette(initial ?? "", { ph, verb, text: (q) => res(q) }); }), toast: (m) => B.toast(m) },
  audit: tauriScmAudit(), changed: async () => { await gitExtras.refreshSide(); },
  openTab: () => B.openTab({ id: "git-launchpad", title: "Launchpad", kind: "git-launchpad" }), say,
});
launchpad.subscribe(() => paint("git-launchpad"));
/** The remote the Launchpad fetches pull requests from: the current branch's, else origin (from the graph's refs). */
let graphRemote: () => string | null = () => null;
export const setRemoteSource = (f: () => string | null): void => { graphRemote = f; };

/* ── r23 F3 (UI-SCM-14): the Commit Composer (and the lanes, experimental) ── */
/* r23 F4a (X03): a commit the secret scan blocked asks the human (features/protect, which evaluates later) */
const scanned = <T>(f: () => Promise<T>): Promise<T> => (services.protect ? services.protect.guard(f) : f());
const commitsPort = tauriCommits();
export const composer = makeComposer({
  git: tauriGitExtras(),
  commits: {
    commitPaths: (r, ps, m) => scanned(() => commitsPort.commitPaths(r, ps, m)),
    laneCommit: (r, b, ps, m) => scanned(() => commitsPort.laneCommit(r, b, ps, m)),
  }, root: () => B.gitRoot(), snapshot: (l) => undo.snapshot(l),
  changed: () => B.reloadFromGit(), lanesOn: () => B.lanesOn(),
  linked: async (lane) => { await services.project?.linkHead(lane ?? undefined); },
  openTab: () => B.openTab({ id: "git-composer", title: "Commit Composer", kind: "git-composer" }),
  codev: { available: () => codevAsk.available(), ask: (r) => { void codevAsk.ask(r); } },
  toast: (m) => B.toast(m), say,
});
composer.subscribe(() => paint("git-composer"));

/* ── r23 F3: fetch, pull and push, approved and audited ── */
export const sync = makeSync({
  git: tauriSync(), root: () => B.gitRoot(), changed: () => B.reloadFromGit(), snapshot: (l) => undo.snapshot(l),
  human: { approve: (r) => requestApproval(r), toast: (m) => B.toast(m) },
  audit: tauriScmAudit(), say,
});

/* ── UI phase 7a: AI in the git actions — the commit message drafted by the cheap model, «Fix with AI» on a refused
   commit (a repair request in the composer, never a bypass), and a paused rebase/cherry-pick/revert in the Merge tab ── */
/** The project paths the pane would commit: the staged files, else every changed one (the backend reads the index
 *  first when it has something, hunks included). */
const commitRels = (): string[] => {
  const r = B.rootKey(), fs = B.files(), st = B.staged();
  const keys = st.size ? [...st] : Object.keys(fs).filter((k) => fs[k].content !== fs[k].orig);
  return keys.filter((k) => k.startsWith(r)).map((k) => k.slice(r.length));
};
export const gitAi = makeGitAi({
  ai: tauriGitAi(), root: () => B.gitRoot(), paths: commitRels,
  model: () => services.codevReview?.reviewer() ?? null,
  setMessage: (m) => { B.setCommitMsg(m); },
  codev: { available: () => codevAsk.available(), ask: (r) => { void codevAsk.ask(r); } },
  toast: (m) => B.toast(m), say,
});
gitAi.subscribe(() => { if (active()) B.panes().scm?.(); });

/* ── UI phase 7b: «Create pull request» — the current branch into a base (a stack on another pull request, or not),
   title and description drafted by the cheap model on request, pushed and opened only after the approval ── */
export const prNew = makePrNew({
  git: tauriPrNew(), root: () => B.gitRoot(),
  model: () => services.codevReview?.reviewer() ?? null,
  human: { approve: (r) => requestApproval(r), toast: (m) => B.toast(m) },
  audit: tauriScmAudit(), guard: (f) => scanned(f),
  openTab: () => B.openTab({ id: "git-pr", title: t("prTitle"), kind: "git-pr" }),
  changed: () => B.reloadFromGit(), say,
});
prNew.subscribe(() => paint("git-pr"));

/* ── ADR-0018 G4: the commit that broke a test (git bisect in a temporary worktree) ── */
const tb = translator(BISECT_MESSAGES);
export const bisect = makeBisect({
  git: tauriBisect(), root: () => B.gitRoot(),
  openTab: () => B.openTab({ id: "git-bisect", title: tb("bisectTitle"), kind: "git-bisect" }),
  human: { approve: (r) => requestApproval(r), toast: (m) => B.toast(m) },
  audit: tauriScmAudit(),
  codev: { available: () => codevAsk.available(), ask: (r) => { void codevAsk.ask(r); } },
  say: (k, p) => (k in BISECT_MESSAGES.en ? tb(k as BisectKey, p) : say(k, p)),
});
bisect.subscribe(() => paint("git-bisect"));

/** The commit message box of the pane on the desktop with a repository: several lines (a body is part of a good
 *  message) and «✦» to draft it. Outside it (browser, goldens) "" — the pane keeps its one-line input. */
export function commitBox(value: string, placeholder: string): string {
  if (!active()) return "";
  const busy = gitAi.busy();
  return `<div class="scm-msgbox"><textarea class="inp" id="scm-msg" rows="${messageRows(value)}" spellcheck="false" placeholder="${escAttr(placeholder)}">${escAttr(value)}</textarea>`
    + `<button class="mini gx-ai scm-ai" data-action="gx-ai-message" title="${escAttr(t(busy ? "aiDrafting" : "aiDraftTitle"))}"${busy ? " disabled" : ""}>${busy ? "…" : "✦"}</button></div>`;
}
/** The last refused commit, under the button: what failed and «✦ Fix with AI» (or nothing). */
export function commitFailureCard(): string {
  const f = active() ? gitAi.failure() : null;
  if (!f) return "";
  const pre = f.text.split("\n").slice(0, 12).join("\n");
  return `<div class="scm-fail scm-fail-${f.kind}"><div class="scm-fail-h">${escAttr(t(`aiFail-${f.kind}` as GitKey))}</div>`
    + `<pre class="scm-fail-pre notr">${escAttr(pre)}</pre><div class="scm-fail-note">${escAttr(t("aiNoBypass"))}</div>`
    + `<div class="gx-bar">${codevAsk.available() ? `<button class="mini gx-ai" data-action="gx-ai-fix">${escAttr(t("aiFixBtn"))}</button>` : ""}`
    + `<span class="gx-sp"></span><button class="mini" data-action="gx-ai-dismiss">${escAttr(t("aiDismiss"))}</button></div></div>`;
}

/** After a pull: a rebase that stopped on conflicts opens the Merge tab (it used to stay paused unseen). */
async function openIfPaused(): Promise<void> {
  await merge3.status();
  const m = merge3.state().merge;
  if (m?.merging && m.conflicts.length) { B.toast(t("mergePausedOpen", { kind: m.kind || "merge" })); await merge3.open(); }
}

/** The A4 git work is on (desktop app, the open folder is a git repository). */
export const active = (): boolean => B.gitRoot() !== null;

/* ── the tabs: mounted hosts repaint on every change while on screen ── */
const hosts: Record<string, HTMLElement | null> = {};
const RENDER: Record<string, () => string> = {
  "git-history": () => renderHistory(t, gitExtras.state().history, codevAsk.available(), Date.now()),
  "git-compare": () => renderCompare(t, gitExtras.state().compare, Date.now()),
  "git-rebase": () => renderRebase(t, gitExtras.state().rebase),
  "git-text": () => renderText(gitExtras.state().text),
  "git-review": () => renderReview(t, gitExtras.state().review, codevAsk.available()),
  "git-composer": () => renderComposer(t, composer.state(), { canAsk: codevAsk.available(), lanes: B.lanesOn(), branches: Object.keys(B.git().refs), current: B.branch(), problem: (d) => composer.problem(d) }),
  "git-launchpad": () => renderLaunchpad(t, launchpad.state()),
  "git-merge": () => renderMerge3(t, merge3.state(), codevAsk.available(), (p) => merge3.blocks(p)),
  "git-bisect": () => renderBisect(tb, bisect.state(), codevAsk.available()),
  "git-pr": () => renderPrNew(t, prNew.state(), Boolean(services.codevReview?.reviewer())),
};
function paint(kind: string): void {
  const h = hosts[kind];
  if (!tabHostLive(h, kind)) return;
  const a = document.activeElement;
  // never under the typing (a checkbox or a select is not typing)
  if (a && h.contains(a) && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && !["checkbox", "radio", "range"].includes((a as HTMLInputElement).type)))) return;
  h.innerHTML = RENDER[kind]();
  applyDrawnStyles(h);
}
for (const kind of Object.keys(RENDER)) VIEW[kind] = (_t, host) => { hosts[kind] = host; host.innerHTML = RENDER[kind](); applyDrawnStyles(host); };
gitExtras.subscribe(() => {
  Object.keys(RENDER).forEach(paint);
  /* the pane too, unless the human is typing the commit message there */
  if (active() && document.activeElement?.id !== "scm-msg") B.panes().scm?.();
});

/* ── the editor's line annotation and the status bar's blame ── */
lineAnnotation.set({
  inline: (p, line) => { const r = active() ? relOf(p) : null; const b = r ? gitExtras.lineBlame(r, line) : null; return b ? blameText(t, b, Date.now()) : null; },
  status: (p, line) => {
    const r = active() ? relOf(p) : null;
    if (!r) return null;
    const b = gitExtras.lineBlame(r, line);
    return { text: b ? blameText(t, b, Date.now()) : "", title: t("blameTitle"), open: () => { void gitExtras.openHistory(r, [line, line]); } };
  },
});
gitExtras.onBlame(() => lineAnnotation.redraw());
/* saved files and git changes make their blame stale */
document.addEventListener("dx:saved", (e) => {
  const files = (e as CustomEvent<{ files?: unknown }>).detail?.files;
  gitExtras.invalidate(Array.isArray(files) ? files.filter((f): f is string => typeof f === "string") : undefined);
  lineAnnotation.redraw();
});
document.addEventListener("dx:workspace", () => { gitExtras.invalidate(); });
/* RF-E08: Co-Dev recorded change sets (a block applied, Auto's validation ended) */
changeSetsSignal.subscribe(() => { if (active()) void gitExtras.refreshChangeSets(); });

/** RF-E08: what the changed files of the editor look like (path and size) — when it changes (a
 *  Co-Dev block applied, a save, a discard, a commit), the change sets are asked again. Cheap, and
 *  it cannot loop: the answer repaints the pane with the same signature. */
const dirtySignature = (): string => {
  const r = B.rootKey(), fs = B.files();
  return Object.keys(fs).filter((k) => k.startsWith(r) && fs[k].content !== fs[k].orig).sort().map((k) => `${k}:${fs[k].content.length}`).join("|");
};
let csSig: string | null = null;

/** The Source Control pane's extra sections (empty outside the desktop with a repository). */
let sideAsked = false;
export function sideSections(): string {
  if (!active()) { sideAsked = false; csSig = null; return ""; }
  if (!sideAsked) { sideAsked = true; csSig = dirtySignature(); void gitExtras.refreshSide(); void undo.refresh(); }
  else { const sig = dirtySignature(); if (sig !== csSig) { csSig = sig; void gitExtras.refreshChangeSets(); } }
  return renderSide(t, gitExtras.state(), codevAsk.available(), Date.now()) + renderUndo(t, undo.entries(), undo.busy(), Math.floor(Date.now() / 1000));
}

/** Discarding a file from the pane: snapshot first on the desktop (the browser discards at once). */
export function discardWithUndo(fsKey: string, discard: (p: string) => void): void {
  if (!active()) { discard(fsKey); return; }
  void undo.snapshot(`discard ${relOf(fsKey) ?? fsKey}`).then(() => discard(fsKey));
}

/** The palette's git commands (app/commands.ts): outside the desktop with a repository they say why. */
const guard = (f: () => unknown) => (): void => { if (!active()) { B.toast(t("needRepo")); return; } void f(); };
export const GIT_COMMANDS: Array<[string, () => void]> = [
  ["Git: File History", guard(() => gitExtras.openHistory())],
  ["Git: Line History (selection)", guard(() => { const c = B.editorCursor(); return c ? gitExtras.openHistory(c.path, [c.start, c.end]) : gitExtras.openHistory(); })],
  ["Git: Compare Branches…", guard(() => gitExtras.openCompare())],
  ["Git: Interactive Rebase…", guard(() => gitExtras.openRebase())],
  ["Git: Merge or Rebase with a Branch…", guard(() => gitExtras.openMergeOrRebase())],
  ["Git: Undo Last Operation", guard(() => undo.undoLast())],
  ["Git: Resolve Merge Conflicts", guard(() => merge3.open())],
  ["Git: Launchpad (pull requests)", guard(() => launchpad.open())],
  ["Git: Create Pull Request…", guard(() => prNew.open())],
  ["Git: Find the Commit That Broke a Test (bisect)…", guard(() => bisect.open())],
  ["Git: Commit Composer", guard(() => composer.open())],
  ["Git: Lanes (experimental) on/off", guard(() => { B.setLanes(!B.lanesOn()); B.toast(t(B.lanesOn() ? "lanesOn" : "lanesOff")); paint("git-composer"); })],
  ["Git: Fetch", guard(() => sync.run("fetch"))],
  ["Git: Pull", guard(async () => { await sync.run("pull"); await openIfPaused(); })],
  ["Git: Push", guard(() => sync.run("push"))],
  ["Git: Stash Changes", guard(() => gitExtras.stashPush(false))],
  ["Git: Stash Including Untracked", guard(() => gitExtras.stashPush(true))],
  ["Git: New Worktree…", guard(() => gitExtras.worktreeAdd())],
  ["Git: Amend Last Commit…", guard(() => gitExtras.amend())],
  ["Co-Dev: Write Commit Message", guard(() => gitAi.draft())],
  ["Git: Review Changes (working tree)", guard(() => gitExtras.openReview("worktree"))],
  ["Git: Review Branch…", guard(() => gitExtras.openReview("branch"))],
  ["Co-Dev: Review Staged Changes", guard(() => gitExtras.askReviewStaged())],
];

const n = (s: string): number => Number(s) || 0;
export const GIT_ACTIONS: ActionTable = {
  "gx-merge-file": { on: "click", run: (e) => { void merge3.select(e.on); } },
  "gx-merge-draft": { on: "input", run: (e) => merge3.setDraft(e.on, e.value) },
  "gx-merge-take": { on: "click", run: (e) => { const [p, side] = e.on.split("|"); merge3.take(p, side as "ours" | "theirs" | "both"); } },
  "gx-merge-ask": { on: "click", run: (e) => merge3.askCodev(e.on) },
  "gx-merge-resolve": { on: "click", run: (e) => { void merge3.resolve(e.on); } },
  "gx-merge-complete": { on: "click", run: () => { void merge3.complete(); } },
  "gx-merge-abort": { on: "click", run: () => { void merge3.abort(); } },
  "gx-merge-ask-all": { on: "click", run: () => { void merge3.askAll(); } },
  "gx-ai-message": { on: "click", run: () => { void gitAi.draft(); } },
  "gx-ai-fix": { on: "click", run: () => gitAi.fixWithAi() },
  "gx-ai-dismiss": { on: "click", run: () => gitAi.dismiss() },
  "gx-cp-msg": { on: "input", run: (e) => composer.setMessage(e.on, e.value) },
  "gx-cp-lane": { on: "change", run: (e) => composer.setLane(e.on, e.value || null) },
  "gx-cp-move": { on: "change", run: (e) => { if (e.value) composer.move(e.on, e.value); } },
  "gx-cp-toggle": { on: "change", run: (e) => composer.toggle(e.on) },
  "gx-cp-ask": { on: "click", run: () => composer.askCodev() },
  "gx-cp-reload": { on: "click", run: () => { void composer.load(); } },
  "gx-cp-commit": { on: "click", run: () => { void composer.commitAll(); } },
  "gx-composer": { on: "click", run: () => { void composer.open(); } },
  "gx-lp-open": { on: "click", run: (e) => openExternal(e.on, B.desktopOs()) },
  "gx-lp-refresh": { on: "click", run: () => { void launchpad.load(); } },
  "gx-lp-worktree": { on: "click", run: (e) => { void launchpad.checkoutWorktree(n(e.on)); } },
  "gx-launchpad": { on: "click", run: () => { void launchpad.open(); } },
  "gx-pr": { on: "click", run: () => { void prNew.open(); } },
  "gx-pr-refresh": { on: "click", run: () => { void prNew.load(); } },
  "gx-pr-base": { on: "change", run: (e) => { void prNew.setBase(e.value); } },
  "gx-pr-title": { on: "input", run: (e) => prNew.setTitle(e.value) },
  "gx-pr-body": { on: "input", run: (e) => prNew.setBody(e.value) },
  "gx-pr-draft": { on: "change", run: (e) => prNew.setDraft((e.el as HTMLInputElement).checked) },
  "gx-pr-ai": { on: "click", run: () => { void prNew.draftWithAi(); } },
  "gx-pr-create": { on: "click", run: () => { void prNew.create(); } },
  "gx-bs-good": { on: "input", run: (e) => bisect.set("good", e.value) },
  "gx-bs-bad": { on: "input", run: (e) => bisect.set("bad", e.value) },
  "gx-bs-test": { on: "input", run: (e) => bisect.set("test", e.value) },
  "gx-bs-runner": { on: "change", run: (e) => bisect.set("runner", e.value) },
  "gx-bs-run": { on: "click", run: () => { void bisect.run(); } },
  "gx-bs-stop": { on: "click", run: () => bisect.stop() },
  "gx-bs-explain": { on: "click", run: (e) => { void bisect.explain(e.on); } },
  "gx-undo": { on: "click", run: (e) => { void undo.undo(n(e.on)); } },
  "scm-hunks": { on: "click", run: (e) => { void hunks.toggle(e.on); } },
  "scm-hunk": { on: "change", run: (e) => { const [path, id, op] = e.on.split("|"); void (op === "unstage" ? hunks.unstage(path, id) : hunks.stage(path, id)); } },
  "gx-stash-push": { on: "click", run: () => { void gitExtras.stashPush(false); } },
  "gx-stash-push-all": { on: "click", run: () => { void gitExtras.stashPush(true); } },
  "gx-stash-show": { on: "click", run: (e) => { void gitExtras.stashShow(n(e.on)); } },
  "gx-stash-apply": { on: "click", run: (e) => { void gitExtras.stashApply(n(e.on), false); } },
  "gx-stash-pop": { on: "click", run: (e) => { void gitExtras.stashApply(n(e.on), true); } },
  "gx-stash-drop": { on: "click", run: (e) => { void gitExtras.stashDrop(n(e.on)); } },
  "gx-wt-add": { on: "click", run: () => { void gitExtras.worktreeAdd(); } },
  "gx-wt-remove": { on: "click", run: (e) => { void gitExtras.worktreeRemove(e.on); } },
  "gx-history": { on: "click", run: () => { void gitExtras.openHistory(); } },
  "gx-history-file": { on: "click", run: (e) => { void gitExtras.openHistory(e.on, null); } },
  "gx-history-refresh": { on: "click", run: () => { const h = gitExtras.state().history; if (h) void gitExtras.openHistory(h.path, h.range); } },
  "gx-select-commit": { on: "click", run: (e) => { void gitExtras.selectCommit(e.on); } },
  "gx-select-commit-short": { on: "click", run: (e) => { const c = gitExtras.state().history?.commits.find((x) => x.hash.startsWith(e.on)); if (c) void gitExtras.selectCommit(c.hash); } },
  "gx-explain-commit": { on: "click", run: (e) => { void gitExtras.explainCommit(e.on); } },
  "gx-compare": { on: "click", run: () => { void gitExtras.openCompare(); } },
  "gx-compare-swap": { on: "click", run: () => { const c = gitExtras.state().compare; if (c) void gitExtras.compare(c.target, c.base); } },
  "gx-open-file": { on: "click", run: (e) => B.openRel(e.on) },
  "gx-rebase": { on: "click", run: () => { void gitExtras.openRebase(); } },
  "gx-rb-up": { on: "click", run: (e) => gitExtras.move(n(e.on), -1) },
  "gx-rb-down": { on: "click", run: (e) => gitExtras.move(n(e.on), 1) },
  "gx-rb-action": { on: "change", run: (e) => gitExtras.setAction(n(e.on), e.value as RebaseAction) },
  "gx-rb-msg": { on: "input", run: (e) => gitExtras.setMessage(n(e.on), e.value) },
  "gx-rb-reset": { on: "click", run: () => gitExtras.resetPlan() },
  "gx-rb-run": { on: "click", run: () => { void gitExtras.runRebase(); } },
  "gx-amend": { on: "click", run: () => { void gitExtras.amend(); } },
  "gx-ask-message": { on: "click", run: () => { void gitAi.draft(); } },
  "gx-ask-review": { on: "click", run: () => { void gitExtras.askReviewStaged(); } },
  "gx-review": { on: "click", run: () => { void gitExtras.openReview("worktree"); } },
  "gx-review-mode": { on: "click", run: (e) => { void gitExtras.openReview(e.on === "branch" ? "branch" : "worktree"); } },
  "gx-review-file": { on: "click", run: (e) => { void gitExtras.toggleReviewFile(e.on); } },
  "gx-review-mark": { on: "change", run: (e) => gitExtras.markReviewed(e.on, (e.el as HTMLInputElement).checked) },
  "gx-review-group": { on: "click", run: (e) => { void gitExtras.askReviewGroup(e.on); } },
  "gx-review-summary": { on: "click", run: () => gitExtras.askSummary() },
  /* RF-E08: a Co-Dev change set (data-on = the issue key, empty without one) and its files */
  "gx-cs-stage": { on: "click", run: (e) => gitExtras.stageSet(e.on) },
  "gx-cs-discard": { on: "click", run: (e) => { void gitExtras.discardSet(e.on); } },
  "gx-cs-open": { on: "click", run: (e) => B.openDiffRel(e.on) },
};
