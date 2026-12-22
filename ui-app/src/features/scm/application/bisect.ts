/* ═══════════ feature `scm` — application: the commit that broke a test (ADR-0018 G4) ═══════════
   The person says where the test passed and where it fails; the backend gives the exact commands, the shared
   approval shows them, they are audited before and with the answer, and only then the temporary worktree exists.
   The search advances one commit at a time, so the screen shows each result and «Stop» works between two of them
   (or as soon as the test in course ends). The open folder is never touched. No DOM, no window. */

import { bisectBlocked, culpritNote, revSuggestions, STOPPED, type BisectPlan, type BisectRequest, type BisectRunner, type BisectState } from "../domain/bisect";
import type { RefsSnapshot } from "../domain/refs";
import type { ApprovalDecision, ApprovalRequest, CodevPort, ScmAuditPort } from "./extras-ports";

export interface BisectPort {
  runners(root: string): Promise<BisectRunner[]>;
  refs(root: string): Promise<RefsSnapshot>;
  show(root: string, sha: string): Promise<string>;
  plan(root: string, r: BisectRequest): Promise<BisectPlan>;
  start(root: string, r: BisectRequest, expected: string): Promise<BisectState>;
  step(root: string): Promise<BisectState>;
  stop(root: string): Promise<boolean>;
}
export type Say = (key: string, params?: Record<string, string | number>) => string;

export interface BisectView {
  request: BisectRequest;
  runners: BisectRunner[];
  suggestions: string[];
  loading: boolean;
  /** «plan»: waiting for the plan or the person; «run»: testing; «stop»: ends after the test in course */
  busy: "plan" | "run" | "stop" | null;
  search: BisectState | null;
  error: string | null;
}

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const fresh = (): BisectRequest => ({ good: "", bad: "HEAD", runner: "", test: "" });

export function makeBisect(deps: {
  git: BisectPort; root: () => string | null; openTab: () => void;
  human: { approve(r: ApprovalRequest): Promise<ApprovalDecision>; toast(m: string): void };
  audit: ScmAuditPort; codev: CodevPort; say: Say;
}) {
  const { git, root, openTab, human, audit, codev, say } = deps;
  const st: BisectView = { request: fresh(), runners: [], suggestions: [], loading: false, busy: null, search: null, error: null };
  let of: string | null = null;
  const subs = new Set<() => void>();
  const emit = (): void => subs.forEach((f) => f());

  async function open(): Promise<void> {
    const r = root();
    if (!r) return;
    openTab();
    if (st.busy) return;
    if (of !== r) { of = r; Object.assign(st, { request: fresh(), runners: [], suggestions: [], search: null, error: null }); }
    st.loading = true; emit();
    try {
      const [runners, refs] = await Promise.all([git.runners(r), git.refs(r).catch(() => null)]);
      if (of !== r) return;
      st.runners = runners; st.suggestions = revSuggestions(refs);
      if (!runners.some((x) => x.id === st.request.runner && x.available)) st.request.runner = (runners.find((x) => x.available) ?? runners[0])?.id ?? "";
    } catch (e) { st.error = msg(e); }
    st.loading = false; emit();
  }

  async function run(): Promise<boolean> {
    const r = root();
    if (!r || st.busy) return false;
    const req: BisectRequest = { ...st.request, good: st.request.good.trim(), bad: st.request.bad.trim(), test: st.request.test.trim() };
    const why = bisectBlocked(req, st.runners);
    if (why) { st.error = say(why); emit(); return false; }
    st.busy = "plan"; st.error = null; st.search = null; emit();
    const end = (error: string | null): false => { st.busy = null; st.error = error; emit(); return false; };
    let p: BisectPlan;
    try { p = await git.plan(r, req); } catch (e) { return end(msg(e)); }
    const scope = say("bisectScope", { good: p.good.short, bad: p.bad.short, n: p.commits, k: p.runs });
    const d = await human.approve({ title: say("bisectApprove"), command: p.display, scope });
    const row = { action: "git.bisect", command: p.display, scope, approved: d.approved, reason: d.reason, decidedAt: d.decidedAt };
    if (!d.approved) { void audit.record(r, row).catch(() => undefined); return end(null); }
    try { await audit.record(r, { ...row, outcome: "sent" }); } catch (e) { return end(say("notAudited", { e: msg(e) })); }
    const done = (outcome: "ok" | "failed", note: string): void => { void audit.record(r, { ...row, command: `${p.display}\n# ${note}`, outcome }).catch(() => undefined); };
    st.busy = "run"; emit();
    try {
      st.search = await git.start(r, req, p.display); emit();
      while (!st.search.outcome) {
        // `stop()` changes it while a step runs
        if ((st.busy as BisectView["busy"]) === "stop") { await git.stop(r); throw new Error(STOPPED); }
        st.search = await git.step(r); emit();
      }
      const o = st.search.outcome;
      done("ok", [o.kind, ...o.commits.map((c) => c.sha)].join(" "));
      st.busy = null; emit();
      human.toast(say(`bisectToast-${o.kind}`, { h: o.commits[0]?.short ?? "", n: o.commits.length }));
      return o.kind === "found";
    } catch (e) {
      // a stop that lands between two tests makes the next step find no search
      const stopped = msg(e) === STOPPED || (st.busy as BisectView["busy"]) === "stop";
      if (!stopped) await git.stop(r).catch(() => false);
      done(stopped ? "ok" : "failed", stopped ? "stopped" : msg(e));
      return end(stopped ? say("bisectStopped") : msg(e));
    }
  }

  function stop(): void {
    const r = of;
    if (st.busy !== "run" || !r) return;
    st.busy = "stop"; emit();
    void git.stop(r).catch(() => false);
  }

  /** The culprit to the Co-Dev: its diff and the failure. */
  async function explain(sha: string): Promise<void> {
    const r = of;
    if (!r || !st.search || !codev.available()) return;
    try {
      const text = await git.show(r, sha);
      codev.ask({ intent: "explain", text: say("askBisect", { h: sha.slice(0, 8), m: culpritNote(st.search) }), context: [{ kind: "hunk", label: sha.slice(0, 8), text: text.slice(0, 16000) }], send: true });
    } catch (e) { human.toast(msg(e)); }
  }

  return {
    state: (): BisectView => st,
    subscribe(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; },
    open, run, stop, explain,
    set: (k: keyof BisectRequest, v: string): void => { if (!st.busy) st.request[k] = v; },
  };
}
export type Bisect = ReturnType<typeof makeBisect>;
