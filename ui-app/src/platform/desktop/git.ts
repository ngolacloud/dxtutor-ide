/* ═════════ dxtutor IDE — desktop: git real (ADR-0004, U4h1) ═════════
   O grafo, os ramos e as tags lidos do repositório real (`syncGit`), o changelog sobre o
   `git log`/`git show` reais, o `git init`, e o commit/checkout/merge/gitflow que passam a
   git real quando a pasta é um repositório. Era a secção «git» do bridge.ts, verbatim; ainda
   decora commit/checkout/gitMerge/gfFinish (U4h2+: injecção no dono, o scm). */

import { refresh } from "../../features/workspace";
import type { CommitNode } from "./types";
import type { ScmDesktop } from "../../features/scm/application/ports";
import { slug, finishPlan } from "../../features/scm/domain/gitflow";
import { SCM_ENGINE_MESSAGES } from "../../features/scm/application/messages";
import { desktopPorts } from "../../app/desktop";
import { agentStore } from "../../app/store/agent";
import { assistTrailers } from "../../features/scm/domain/trailers";
import type { DesktopContext } from "./context";
import { rerender } from "../../features/tabs";
import { translator } from "../../app/i18n";
import { SHELL_MESSAGES } from "../../features/shell.messages";
import { INIT_COMMAND, repoBusy, repoDone, repoFailed, repoRunning } from "./repo-card";
import { isFlow, commitMsg, setCommitMsg, changes, checkout, stOf } from "../../features/scm";
import { undo, merge3, gitAi } from "../../features/scm/extras";

/** What a failed commit said, whole: the backend's error under a refusal (`cause`), git's full output (`output`). */
const failureText = (e: unknown): string => {
  const x = e as { cause?: unknown; output?: unknown; message?: unknown } | null;
  if (x && x.cause) return failureText(x.cause);
  if (x && typeof x.output === "string" && x.output) return x.output;
  return x && typeof x.message === "string" ? x.message : String(e);
};
import { services } from "../../app/services";
import { COMMITS, GIT, STAGED, gitStore } from "../../app/store/git";
import { workspaceStore } from "../../app/store/workspace";
import { $, toast } from "../../core";

const shellText = translator(SHELL_MESSAGES);
const flowText = translator(SCM_ENGINE_MESSAGES);

export function installGit(ctx: DesktopContext): void {
const { R, gitc, enqueue, isReal, relOf, say } = ctx;
/* ADR-0012: the backend runs these (rules in `tutor_eval::git`); a refusal reads like the old `gitOk` one —
   «git <op>: <git's words>» in at most 4 lines — so the toasts do not change */
const gitRun = async <T>(op: string, call: () => Promise<T>): Promise<T> => {
  try { return await call(); } catch (e) {
    const out = String((e as { message?: unknown })?.message ?? e).trim();
    throw Object.assign(new Error(("git " + op + ": " + out).trim().split("\n").slice(0, 4).join(" · ")), { output: out });
  }
};
const flushSave = () => ctx.flushSave();
const reloadDisk = () => ctx.reloadDisk();
const markChanged = () => ctx.markChanged();
const envFor = () => ctx.envFor();
const termLine = (t: string, e?: boolean) => ctx.termLine(t, e);
/* ───── git ───── */
async function syncGit(): Promise<void> {
  if (!R.git) return;
  /* ADR-0012: the backend reads the graph (`git_graph`: rev-parse, `git log --all --name-only`, the branches and the
     tags) — r23 F3: each commit's files serve the graph's detail and the `file:` search */
  const G = await gitc.graph(R.root!);
  const head = G.head;
  const s = (h: string) => h.slice(0, 7), c: Record<string, CommitNode> = {}, order: string[] = [];
  G.commits.forEach(x => {
    c[s(x.hash)] = { h: s(x.hash), m: x.subject, p: x.parents.map(s).filter(Boolean), b: null, a: x.author, t: (x.time || 0) * 1000, files: x.files };
    order.push(s(x.hash));
  });
  Object.values(c).forEach(x => { x.p = x.p.filter(p => c[p]); });
  const refs: Record<string, string> = {};
  G.branches.forEach(({ name, sha }) => { refs[name] = s(sha); });
  const rank = (n: string) => /^(main|master)$/.test(n) ? 0 : n === "develop" ? 1 : /^(release|hotfix)\//.test(n) ? 2 : 3;
  Object.keys(refs).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).forEach(n => {
    let h: string | undefined = refs[n];
    while (h && c[h] && !c[h].b) { c[h].b = n; h = c[h].p[0]; }
  });
  Object.values(c).forEach(x => { if (!x.b) x.b = head; });
  const tg: Record<string, string> = {};
  G.tags.forEach(({ name, sha }) => { const h = s(sha); if (c[h]) tg[h] = name; });
  const tree: Record<string, string> = {};
  Object.keys(workspaceStore.files).forEach(k => { if (isReal(k) && workspaceStore.files[k].orig != null) tree[k] = workspaceStore.files[k].orig!; });
  const trees: Record<string, Record<string, string>> = {};
  Object.keys(refs).forEach(n => trees[n] = n === head ? tree : (GIT.trees[n] || {}));
  Object.assign(GIT, { c, order, refs, tags: tg, trees, base: {} });
  gitStore.branch = head === "HEAD" ? "(detached)" : head;
  COMMITS.length = 0;
  order.slice(0, 6).forEach(h => COMMITS.push({ h, m: c[h].m }));
  try { $("#st-branch-l")!.textContent = gitStore.branch; } catch { /* sem status bar */ }
  try { services.terminal!.termRefreshPrompt(); } catch { /* sem terminal */ }
  try { rerender("graph"); } catch { /* sem graph */ }
  refresh(false, true);
}
R.flush = () => flushSave();
R.reloadDisk = () => reloadDisk();
R.syncGit = () => syncGit();
/* feature `changelog` (harvest ui-next): troca a fonte simulada pela timeline git REAL
   do repositório aberto. git_log dá os commits; git_show dá o patch tal-e-qual. Sem pasta
   aberta → vazio honesto (a vista mostra o aviso). Os comandos existem no backend. */
/* o changelog real: porta `desktopPorts.changelog` (U4h5b; antes reatribuía o window.clLog/clShow) */
desktopPorts.changelog = { log: async () => (R.root ? gitc.log(R.root, 30) : []), show: async (hash: string) => (R.root ? gitc.show(R.root, hash) : "") };
R.termLine = (t, e) => termLine(t, e);
R.envFor = () => envFor();
/* the card and the Source Control button show it from the click: the command, what git answered, and why it failed.
   The folder is the one open at the click: another one opened meanwhile does not become a repository */
R.gitInit = () => {
  const root = R.root, name = R.name ?? "";
  if (!root || repoBusy()) return;
  if (R.git) { repoDone(name); toast(shellText("repoExists", { name })); return; }
  repoRunning(name);
  void enqueue(async () => {
    flushSave();
    let said: string;
    try { said = await gitRun("init", () => gitc.init(root)); } catch (e) { repoFailed(name, String((e as { output?: unknown }).output || (e as Error).message)); throw e; }
    say("$ " + INIT_COMMAND); if (said) say(said);
    repoDone(name, said);
    if (R.root !== root) return;
    R.git = true; R.prefix = "";
    await markChanged(); await syncGit();
    toast(shellText("repoToast"));
  });
};
/* `_commit` marks the files as committed and empties the message at once, before git answers: a refused commit (a hook,
   the secret scan) gives the pane back what it had — the changes against the real HEAD, what was staged, and the message
   that was in the box, unless the person already wrote another */
async function keepAfterRefusal(staged: string[], message: string): Promise<void> {
  if (message && !commitMsg().trim()) setCommitMsg(message);
  await markChanged();
  staged.filter(p => workspaceStore.files[p] && stOf(p)).forEach(p => STAGED.add(p));
}
function realMerge(src: string, author?: string): CommitNode {
  const dst = gitStore.branch, m = `Merge ${src} into ${dst}`;
  enqueue(async () => {
    await undo.snapshot(`merge ${src} into ${dst}`);
    /* ADR-0012: the backend merges (`git_merge_branch`, rules in `tutor_eval::git::merge_branch`) — r23 F3
       (UI-SCM-13): conflicts stay in progress and open the three-way merge tab; anything else is undone */
    const failed = (e: unknown) => new Error(`merge of ${src} into ${dst} failed: ${String((e as { message?: unknown })?.message ?? e).trim().split("\n")[0]}`);
    const r = await gitc.mergeBranch(R.root!, src, m).catch((e: unknown) => Promise.reject(failed(e)));
    if (r.kind === "conflicts") { await reloadDisk(); await syncGit(); void merge3.open(); toast(`merge of ${src} into ${dst} has conflicts — resolve them in the Merge tab`); return; }
    await reloadDisk();
    await syncGit();
  });
  return { h: "pending", m, p: [], b: dst, a: author || "w", t: Date.now(), files: [] };
}
/* a porta desktop do scm (ADR-0004, U4h2): o scm.ts consulta-a nas versões publicadas do
   commit/checkout/gitMerge/gfFinish — antes estas quatro eram reatribuídas no `window`. Os
   corpos são os mesmos; a versão simulada chega como último argumento (`_commit`, …). O gfFinish
   corre os passos todos num só trabalho e pára no primeiro que falha (2026-12-31). */
const scmDesktop: ScmDesktop = {
commit(msg, author, _commit) {
  if (!R.git) return _commit(msg, author);
  const m = (msg || commitMsg() || "").trim();
  const fileStaged = STAGED.size > 0;
  const list = (fileStaged ? [...STAGED] : changes()).filter(p => workspaceStore.files[p] && stOf(p));
  const staged = [...STAGED];
  const r = _commit(msg, author);
  if (!r) return r;
  flushSave();
  const rels = list.map(relOf);
  const agents = services.team!.AGENTS;
  const by = author && agents[author] ? agents[author].n : null;
  enqueue(async () => {
    /* r23 F3 (UI-SCM-10): what is already in the index (hunks staged in the pane, or by hand) is committed as it
       is — the files staged whole join it, and without any, nothing else is added (like VS Code) */
    await undo.snapshot(`commit: ${m}`);
    // RF-T02: the model that helped and the issue, as trailers (a paragraph of their own); the author is the human
    const model = by ? agentStore.providers[agentStore.provider]?.model || by : null;
    const trailers = assistTrailers(m, model);
    const message = trailers.length ? `${m}\n\n${trailers.join("\n")}` : m;
    /* ADR-0012: the backend commits (`git_commit_changes`): what is already in the index as it is, the files
       staged whole join it, and without any, the pane's files (like VS Code) — r23 F4a (X03): the secret scan
       first; a blocked commit asks the human (with a reason) */
    const run = () => gitRun("commit", () => gitc.commitChanges(R.root!, message, rels, fileStaged));
    let c: string;
    try {
      c = await (services.protect ? services.protect.guard(run) : run());
    } catch (e) {
      /* UI phase 7a: the refusal stays under the button with «Fix with AI» (the toast of `enqueue` still says it) */
      await keepAfterRefusal(staged, msg ? "" : m).catch((x: unknown) => say(String(x)));
      gitAi.commitFailed(failureText(e), rels);
      await syncGit().catch((x: unknown) => say(String(x)));
      throw e;
    }
    gitAi.committed();
    await syncGit();
    /* ADR-0014 P2: the commit links to its issues by its branch too (Rust reads HEAD; never creates a Project) */
    void services.project?.linkHead();
    say(c);
  });
  return r;
},
checkout(b, create, _checkout) {
  if (!R.git) return _checkout(b, create);
  if (create && GIT.refs[b]) { toast("Branch already exists: " + b); return false; }
  if (!create && !GIT.refs[b] && !/^(main|develop)$/.test(b)) { toast("Unknown branch: " + b); return false; }
  if (!create && !GIT.refs[b]) create = true;
  flushSave();
  if (create) { GIT.refs[b] = GIT.refs[gitStore.branch]; GIT.trees[b] = { ...(GIT.trees[gitStore.branch] || {}) }; }
  gitStore.branch = b;
  try { $("#st-branch-l")!.textContent = b; } catch { /* sem status bar */ }
  STAGED.clear();
  enqueue(async () => { await undo.snapshot(`checkout ${create ? "-b " : ""}${b}`); await gitRun("checkout", () => (create ? gitc.createBranch(R.root!, b) : gitc.checkout(R.root!, b))); await reloadDisk(); await syncGit(); })
    .then(() => { if (R.git) void gitc.branch(R.root!).then(h => { if ((h || "").trim() !== gitStore.branch) void syncGit(); }); });
  return true;
},
gitMerge(src, author, _gitMerge) {
  if (!R.git) return _gitMerge(src, author);
  if (!GIT.refs[src] || src === gitStore.branch) return null;
  flushSave();
  return realMerge(src, author);
},
gfStart(kind, name, _gfStart) {
  if (!R.git) return _gfStart(kind, name);
  /* the same branch name and base as the simulated engine, created in the real repository;
     `checkout(…)` is the one scm.ts exports, so it goes back through this port */
  const b = kind + "/" + slug(name), base = kind === "hotfix" ? (GIT.refs.main ? "main" : GIT.refs.master ? "master" : "main") : "develop";
  if (gitStore.branch !== base) checkout(base);
  if (GIT.refs[b]) checkout(b); else checkout(b, true);
  say(`gitflow: started ${b} from ${base}`);
  return b;
},
gfFinish(b, author, _gfFinish) {
  if (!R.git) return _gfFinish(b, author);
  const bn = b || gitStore.branch;
  if (!isFlow(bn) || !GIT.refs[bn]) return null;
  const plan = finishPlan(bn, x => !!GIT.refs[x]);
  if (plan.missing) { toast(flowText("flowNoTarget", { b: plan.missing, branch: bn })); return null; }
  flushSave();
  const root = R.root!, dst = plan.into[0], m = `Merge ${bn} into ${dst}`;
  /* one job, and it stops at the first step that fails or leaves conflicts: a release is never tagged without its merge,
     and the branch is only deleted when everything is in */
  let ok = false, step = "";
  const done = enqueue(async () => {
    try {
      for (const [i, into] of plan.into.entries()) {
        step = `git checkout ${into}`;
        await undo.snapshot(`checkout ${into}`);
        await gitRun("checkout", () => gitc.checkout(root, into));
        step = `git merge ${bn}`;
        await undo.snapshot(`merge ${bn} into ${into}`);
        const r = await gitc.mergeBranch(root, bn, `Merge ${bn} into ${into}`);
        if (r.kind === "conflicts") {
          STAGED.clear(); await reloadDisk(); await syncGit(); void merge3.open();
          toast(flowText("flowConflicts", { branch: bn, b: into }));
          return;
        }
        if (plan.tag && i === 0) { step = `git tag ${plan.tag}`; await gitRun("tag", () => gitc.tag(root, plan.tag!, `Release ${plan.tag}`)); }
      }
      step = `git branch -d ${bn}`;
      await undo.snapshot(`delete branch ${bn}`);
      await gitRun("branch", () => gitc.deleteBranch(root, bn));
      ok = true;
      say(`gitflow: finished ${bn}`);
    } catch (e) {
      const why = String((e as { message?: unknown } | null)?.message ?? e).trim().split("\n")[0];
      toast(flowText("flowStopped", { step, why })); say(`gitflow: ${step}: ${why}`);
    }
    STAGED.clear(); await reloadDisk(); await syncGit();
  }).then(() => ok);
  return { h: "pending", m, p: [], b: dst, a: author || "w", t: Date.now(), files: [], done } as CommitNode & { done: Promise<boolean> };
},
};
desktopPorts.scm = scmDesktop;
ctx.syncGit = syncGit;
}
