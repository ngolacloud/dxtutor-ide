/* ═══════════ feature `deploy` — application: the guided deploy (r23 F4c2, docs/v2/AUDIT-r23.md §4.4 — D01–D04) ═══════════
   Target → Identity → Secrets → Preflight → Strategy → Approve → Rollout → Record. The plan comes from the backend
   (every check, what blocks, what can be waived); a waiver needs a reason; the deploy is the shared approval dialog
   with the exact commands (production: a reason and «production» typed); the backend checks the plan again, audits,
   rolls out (lines arrive as they come) and records it. No DOM, no window.
   The canary (NOTAS-r23 point 4) is the Strategy step made real: the backend says what can be canaried and
   with what share, starting it touches no stable workload, the analysis says what its pods and the
   project's metrics are doing, and promote/abort are two more approved, audited steps. */
import { canaryBlocking, stillBlocking } from "../domain/rules";
import type { CanaryAnalysis, CanaryPlan, DeployPlan, DeployRecord } from "../domain/types";
import type { DeployPort, HumanPort, WorldPort } from "./ports";

export type Say = (key: string, params?: Record<string, string | number>) => string;

export interface DeployState {
  env: string | null;
  plan: DeployPlan | null;
  busy: "plan" | "rollout" | "canary" | null;
  error: string | null;
  waivers: Record<string, string>;
  lines: string[];
  record: DeployRecord | null;
  /** the project's recent deploys (Environments' history, the wizard's Record) */
  recent: DeployRecord[];
  open: string | null;
  /* ── the canary (NOTAS-r23 point 4) ── */
  strategy: "rolling" | "canary";
  /** the share asked for; each workload gets the share its pod counts allow */
  share: number;
  period: string;
  /** what a canary of this plan would be — null until the strategy is the canary */
  canary: CanaryPlan | null;
  /** it is running: what its pods and the project's metrics say */
  analysis: CanaryAnalysis | null;
  canaryWaivers: Record<string, string>;
}

const msg = (e: unknown): string => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e));

export function makeDeploy(deps: { deploy: DeployPort; world: WorldPort; human: HumanPort; say: Say }) {
  const { deploy, world, human, say } = deps;
  const st: DeployState = {
    env: null, plan: null, busy: null, error: null, waivers: {}, lines: [], record: null, recent: [], open: null,
    strategy: "rolling", share: 25, period: "15m", canary: null, analysis: null, canaryWaivers: {},
  };
  const subs = new Set<() => void>();
  const emit = (): void => { subs.forEach((f) => f()); };

  deploy.onOutput((id, line) => {
    // a canary's abort has no plan behind it (the cluster is the truth), so it sends an empty id
    const mine = st.plan && (id === st.plan.id || id === "");
    if (mine && (st.busy === "rollout" || st.busy === "canary")) { st.lines.push(line); emit(); }
  });

  async function loadRecent(): Promise<void> {
    const root = world.root();
    if (!root) { st.recent = []; emit(); return; }
    st.recent = await deploy.records(root, null).catch(() => st.recent);
    emit();
  }

  /** Plans a deploy to `env` (the wizard opens on it). */
  async function plan(env: string): Promise<void> {
    const root = world.root();
    if (!root || st.busy) return;
    Object.assign(st, { env, plan: null, busy: "plan", error: null, waivers: {}, lines: [], record: null, open: null, canary: null, analysis: null, canaryWaivers: {} });
    emit();
    try { st.plan = await deploy.plan(root, world.target(env)); }
    catch (e) { st.error = msg(e); }
    st.busy = null; emit();
    if (st.plan && st.strategy === "canary") await planCanary();
  }
  function open(env: string): void { world.openTab(); void plan(env); }

  async function waive(gate: string): Promise<void> {
    const p = st.plan;
    if (!p || !p.waivable.includes(gate)) return;
    const why = await human.text(say("waivePh", { gate }), st.waivers[gate] ?? "");
    if (why === null) return;
    if (why.trim().length < 3) { human.toast(say("waiveNeedsReason")); return; }
    st.waivers = { ...st.waivers, [gate]: why.trim() };
    emit();
  }
  function unwaive(gate: string): void { const w = { ...st.waivers }; delete w[gate]; st.waivers = w; emit(); }

  /** The deploy: the shared dialog with the exact commands; the backend does the rest. */
  async function rollout(): Promise<void> {
    const p = st.plan, root = world.root();
    if (!p || !root || st.busy) return;
    if (stillBlocking(p, st.waivers).length) return;
    const prod = p.env === "production";
    const waived = Object.entries(st.waivers).filter(([g]) => p.waivable.includes(g));
    const d = await human.approve({
      title: say("approveWhat", { v: p.version.slice(0, 10), env: p.env }),
      command: p.commands.join("\n") + (waived.length ? `\n# ${say("waivedList", { l: waived.map(([g, r]) => `${g} (${r})`).join(", ") })}` : ""),
      scope: say("scope", { ctx: p.context, ns: p.namespace }),
      destructive: prod, reasonRequired: prod, confirmText: prod ? "production" : undefined,
    });
    if (!d.approved) return;
    st.busy = "rollout"; st.lines = []; st.error = null; emit();
    try {
      st.record = await deploy.rollout(root, p.id, prod ? "production" : null, d.reason || null, waived.map(([gate, reason]) => ({ gate, reason })));
      human.toast(say(st.record.ok ? "deployedOk" : "deployedFailed", { env: p.env, step: st.record.failedStep ?? "" }));
    } catch (e) { st.error = msg(e); }
    st.busy = null; emit();
    void loadRecent();
  }

  /* ── the canary. Every rule (what can be canaried, what holds a promote) is the backend's; here we ask
     it, show it, and never compose a command of our own. ── */

  /** What a canary of the current plan would be, with the chosen share. Reads only. */
  async function planCanary(): Promise<void> {
    const p = st.plan;
    if (!p) return;
    st.error = null;
    try { st.canary = await deploy.canaryPlan(p.id, st.share, st.period); }
    catch (e) { st.canary = null; st.error = msg(e); }
    emit();
  }

  async function setStrategy(s: string): Promise<void> {
    const want = s === "canary" ? "canary" : "rolling";
    if (st.strategy === want) return;
    st.strategy = want;
    if (want === "rolling") { st.canary = null; st.analysis = null; st.canaryWaivers = {}; emit(); return; }
    emit();
    await planCanary();
  }

  async function setShare(v: string): Promise<void> {
    const n = Number(v);
    if (!Number.isFinite(n) || n === st.share) return;
    st.share = n; emit();
    if (st.strategy === "canary") await planCanary();
  }

  async function setPeriod(v: string): Promise<void> {
    if (!v.trim() || v === st.period) return;
    st.period = v.trim(); emit();
    if (st.analysis) { await refreshCanary(); return; }
    if (st.strategy === "canary") await planCanary();
  }

  /** Starts the canary: the shared dialog with the exact commands. The stable workload is not touched. */
  async function startCanary(): Promise<void> {
    const p = st.plan, cp = st.canary, root = world.root();
    if (!p || !cp || !root || st.busy || cp.blocked) return;
    if (stillBlocking(p, st.waivers).length) return;
    const d = await human.approve({
      title: say("canaryApproveWhat", { v: p.version.slice(0, 10), env: p.env }),
      command: cp.commands.join("\n"),
      scope: say("scope", { ctx: p.context, ns: p.namespace }),
    });
    if (!d.approved) return;
    st.busy = "canary"; st.lines = []; st.error = null; emit();
    try {
      st.canary = await deploy.canaryStart(root, p.id, st.share, st.period, d.reason || null);
      human.toast(say("canaryStarted", { env: p.env }));
    } catch (e) { st.error = msg(e); }
    st.busy = null; emit();
    if (!st.error) await refreshCanary();
  }

  /** What the canary is doing now (the cluster and the metrics). Reads only. */
  async function refreshCanary(): Promise<void> {
    const p = st.plan, root = world.root();
    if (!p || !root) return;
    try { st.analysis = await deploy.canaryStatus(root, world.target(p.env), p.version, st.period, p.deployments); }
    catch (e) { st.error = msg(e); }
    emit();
  }

  async function waiveCanary(point: string): Promise<void> {
    const a = st.analysis;
    if (!a || !a.waivable.includes(point)) return;
    const why = await human.text(say("waivePh", { gate: point }), st.canaryWaivers[point] ?? "");
    if (why === null) return;
    if (why.trim().length < 3) { human.toast(say("waiveNeedsReason")); return; }
    st.canaryWaivers = { ...st.canaryWaivers, [point]: why.trim() };
    emit();
  }
  function unwaiveCanary(point: string): void {
    const w = { ...st.canaryWaivers }; delete w[point]; st.canaryWaivers = w; emit();
  }

  /** Promotes the canary: the whole version, then the canary goes. The backend asks both gates again. */
  async function promoteCanary(): Promise<void> {
    const p = st.plan, a = st.analysis, root = world.root();
    if (!p || !a || !root || st.busy) return;
    if (stillBlocking(p, st.waivers).length || canaryBlocking(a, st.canaryWaivers).length) return;
    const prod = p.env === "production";
    const waived = Object.entries(st.waivers).filter(([g]) => p.waivable.includes(g));
    const cWaived = Object.entries(st.canaryWaivers).filter(([g]) => a.waivable.includes(g));
    const d = await human.approve({
      title: say("promoteWhat", { v: p.version.slice(0, 10), env: p.env, verdict: a.verdict }),
      command: [...p.commands, ...a.abortCommands].join("\n")
        + (waived.length || cWaived.length ? `\n# ${say("waivedList", { l: [...waived, ...cWaived].map(([g, r]) => `${g} (${r})`).join(", ") })}` : ""),
      scope: say("scope", { ctx: p.context, ns: p.namespace }),
      destructive: prod, reasonRequired: prod, confirmText: prod ? "production" : undefined,
    });
    if (!d.approved) return;
    st.busy = "rollout"; st.lines = []; st.error = null; emit();
    try {
      st.record = await deploy.canaryPromote(root, p.id, st.period, prod ? "production" : null, d.reason || null,
        waived.map(([gate, reason]) => ({ gate, reason })), cWaived.map(([gate, reason]) => ({ gate, reason })));
      human.toast(say(st.record.ok ? "deployedOk" : "deployedFailed", { env: p.env, step: st.record.failedStep ?? "" }));
      if (st.record.ok) { st.analysis = null; st.canaryWaivers = {}; }
    } catch (e) { st.error = msg(e); }
    st.busy = null; emit();
    void loadRecent();
  }

  /** Aborts the canary: it is deleted and nothing else — the stable workload never changed. */
  async function abortCanary(): Promise<void> {
    const p = st.plan, a = st.analysis, root = world.root();
    if (!p || !a || !root || st.busy) return;
    const d = await human.approve({
      title: say("abortWhat", { v: p.version.slice(0, 10), env: p.env }),
      command: a.abortCommands.join("\n"),
      scope: say("scope", { ctx: p.context, ns: p.namespace }),
    });
    if (!d.approved) return;
    st.busy = "canary"; st.error = null; emit();
    try {
      const gone = await deploy.canaryAbort(root, world.target(p.env), p.version, d.reason || null);
      human.toast(say(gone.length ? "canaryAborted" : "canaryWasGone", { l: gone.join(", ") }));
      st.analysis = null; st.canaryWaivers = {};
    } catch (e) { st.error = msg(e); }
    st.busy = null; emit();
  }

  return {
    state: (): DeployState => st,
    subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
    open, plan, waive, unwaive, rollout, loadRecent,
    setStrategy, setShare, setPeriod, planCanary, startCanary, refreshCanary, promoteCanary, abortCanary,
    waiveCanary, unwaiveCanary,
    toggle: (id: string) => { st.open = st.open === id ? null : id; emit(); },
    recent: (): DeployRecord[] => st.recent,
  };
}

export type Deploy = ReturnType<typeof makeDeploy>;
