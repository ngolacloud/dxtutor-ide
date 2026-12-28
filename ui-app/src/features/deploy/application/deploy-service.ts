/* ═══════════ feature `deploy` — application: the guided deploy (r23 F4c2, docs/v2/AUDIT-r23.md §4.4 — D01–D04) ═══════════
   Target → Identity → Secrets → Preflight → Strategy → Approve → Rollout → Record. The plan comes from the backend
   (every check, what blocks, what can be waived); a waiver needs a reason; the deploy is the shared approval dialog
   with the exact commands (production: a reason and «production» typed); the backend checks the plan again, audits,
   rolls out (lines arrive as they come) and records it. No DOM, no window.
   The canary (NOTAS-r23 point 4) is the Strategy step made real: the backend says what can be canaried and
   with what share, starting it touches no stable workload, the analysis says what its pods and the
   project's metrics are doing, and promote/abort are two more approved, audited steps.
   The blue-green (ADR-0015): the whole new version beside the one that serves, without traffic; the switch, the way
   back, the finish and the discard are each approved with the backend's own commands. */
import { canaryBlocking, greenCan, stillBlocking, STRATEGIES, type Strategy } from "../domain/rules";
import type { CanaryAnalysis, CanaryPlan, DeployPlan, DeployRecord, GreenPlan, GreenState } from "../domain/types";
import type { DeployPort, HumanPort, WorldPort } from "./ports";

export type Say = (key: string, params?: Record<string, string | number>) => string;

export interface DeployState {
  env: string | null;
  plan: DeployPlan | null;
  busy: "plan" | "secrets" | "rollout" | "canary" | "green" | null;
  error: string | null;
  waivers: Record<string, string>;
  lines: string[];
  /** what the secret-check ran (ADR-0015 O6b), shown in its own step */
  checkLines: string[];
  record: DeployRecord | null;
  /** the project's recent deploys (Environments' history, the wizard's Record) */
  recent: DeployRecord[];
  open: string | null;
  /* ── the canary (NOTAS-r23 point 4) ── */
  strategy: Strategy;
  /** the share asked for; each workload gets the share its pod counts allow */
  share: number;
  period: string;
  /** what a canary of this plan would be — null until the strategy is the canary */
  canary: CanaryPlan | null;
  /** it is running: what its pods and the project's metrics say */
  analysis: CanaryAnalysis | null;
  canaryWaivers: Record<string, string>;
  /* ── the blue-green (ADR-0015) ── */
  /** what the green side of this plan would be — null until the strategy is blue-green */
  green: GreenPlan | null;
  /** the green side as the cluster has it, and the commands of each next step */
  greenState: GreenState | null;
}

const msg = (e: unknown): string => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e));

export function makeDeploy(deps: { deploy: DeployPort; world: WorldPort; human: HumanPort; say: Say }) {
  const { deploy, world, human, say } = deps;
  const st: DeployState = {
    env: null, plan: null, busy: null, error: null, waivers: {}, lines: [], checkLines: [], record: null, recent: [], open: null,
    strategy: "rolling", share: 25, period: "15m", canary: null, analysis: null, canaryWaivers: {},
    green: null, greenState: null,
  };
  const subs = new Set<() => void>();
  const emit = (): void => { subs.forEach((f) => f()); };

  deploy.onOutput((id, line) => {
    // a canary's abort and a blue-green's way back have no plan behind them (the cluster is the truth), so they send an empty id
    const mine = st.plan && (id === st.plan.id || id === "");
    if (mine && st.busy !== null && st.busy !== "plan") { (st.busy === "secrets" ? st.checkLines : st.lines).push(line); emit(); }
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
    Object.assign(st, { env, plan: null, busy: "plan", error: null, waivers: {}, lines: [], checkLines: [], record: null, open: null, canary: null, analysis: null, canaryWaivers: {}, green: null, greenState: null });
    emit();
    try { st.plan = await deploy.plan(root, world.target(env)); }
    catch (e) { st.error = msg(e); }
    st.busy = null; emit();
    if (st.plan && st.strategy === "canary") await planCanary();
    if (st.plan && st.strategy === "blue-green") await planGreen();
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

  /** The secret-check (ADR-0015 O6b): a temporary Job in the cluster, approved with its exact commands. The plan
      comes back with the answer, so what blocks and what can be waived are the backend's. */
  async function checkSecrets(): Promise<void> {
    const p = st.plan, root = world.root();
    if (!p?.secretCheck || !root || st.busy || st.record) return;
    const d = await human.approve({
      title: say("checkSecretsWhat", { env: p.env }), command: p.secretCheck.commands.join("\n"),
      scope: say("scope", { ctx: p.context, ns: p.namespace }), reasonRequired: p.env === "production",
    });
    if (!d.approved) return;
    st.busy = "secrets"; st.checkLines = []; st.error = null; emit();
    try {
      const after = await deploy.secretCheck(root, p.id, d.reason || null);
      st.plan = after;
      // an answer takes the place of the reason to go without one
      st.waivers = Object.fromEntries(Object.entries(st.waivers).filter(([g]) => after.waivable.includes(g)));
    } catch (e) { st.error = msg(e); }
    st.busy = null; emit();
  }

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
    const want = STRATEGIES.find((x) => x === s) ?? "rolling";
    if (st.strategy === want || st.busy) return;
    Object.assign(st, { strategy: want, canary: null, analysis: null, canaryWaivers: {}, green: null, greenState: null });
    emit();
    if (want === "canary") await planCanary();
    if (want === "blue-green") await planGreen();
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
    if (st.strategy === "blue-green") await refreshGreen();
  }

  /** Starts the canary: the shared dialog with the exact commands. The stable workload is not touched. */
  async function startCanary(): Promise<void> {
    const p = st.plan, cp = st.canary, root = world.root();
    if (!p || !cp || !root || st.busy || cp.blocked) return;
    if (stillBlocking(p, st.waivers).length) return;
    const waived = givenWaivers(p);
    const d = await human.approve({
      title: say("canaryApproveWhat", { v: p.version.slice(0, 10), env: p.env }),
      command: cp.commands.join("\n") + waivedNote(waived),
      scope: say("scope", { ctx: p.context, ns: p.namespace }),
    });
    if (!d.approved) return;
    st.busy = "canary"; st.lines = []; st.error = null; emit();
    try {
      st.canary = await deploy.canaryStart(root, p.id, st.share, st.period, d.reason || null, waived);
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

  /* ── the blue-green. What may have a green side, when the traffic moves and what may be deleted are the
     backend's rules, asked again there at each step. ── */

  const givenWaivers = (p: DeployPlan) => Object.entries(st.waivers).filter(([g]) => p.waivable.includes(g)).map(([gate, reason]) => ({ gate, reason }));
  /** The waived checks and their reasons, under the commands of the dialog. */
  const waivedNote = (w: Array<{ gate: string; reason: string }>): string => (w.length ? `\n# ${say("waivedList", { l: w.map((x) => `${x.gate} (${x.reason})`).join(", ") })}` : "");

  /** What the green side would be, and whether the cluster already has one. Reads only. */
  async function planGreen(): Promise<void> {
    const p = st.plan;
    if (!p) return;
    st.error = null;
    const [plan] = await Promise.all([deploy.greenPlan(p.id).catch((e) => { st.error = msg(e); return null; }), refreshGreen()]);
    if (st.plan !== p || st.strategy !== "blue-green") return;
    st.green = plan; emit();
  }

  async function refreshGreen(): Promise<void> {
    const p = st.plan, root = world.root();
    if (!p || !root) return;
    try {
      const s = await deploy.greenStatus(root, world.target(p.env), st.period, p.deployments);
      if (st.plan === p && st.strategy === "blue-green") st.greenState = s;
    } catch (e) { st.error = msg(e); st.greenState = null; }
    emit();
  }

  /** One approved step: the dialog with the backend's commands, the call, and the cluster read again. */
  async function greenStep<R>(o: { title: string; commands: string[]; gated: boolean; busy?: "green" | "rollout"; run: (root: string, p: DeployPlan, confirm: string | null, reason: string | null) => Promise<R>; done: (r: R, p: DeployPlan) => void }): Promise<void> {
    const p = st.plan, root = world.root();
    if (!p || !root || st.busy) return;
    if (o.gated && stillBlocking(p, st.waivers).length) return;
    const prod = o.gated && p.env === "production", waived = o.gated ? givenWaivers(p) : [];
    const d = await human.approve({
      title: say(o.title, { v: p.version.slice(0, 10), env: p.env }),
      command: o.commands.join("\n") + waivedNote(waived),
      scope: say("scope", { ctx: p.context, ns: p.namespace }),
      destructive: prod, reasonRequired: prod, confirmText: prod ? "production" : undefined,
    });
    if (!d.approved) return;
    st.busy = o.busy ?? "green"; st.lines = []; st.error = null; emit();
    let failed: string | null = null;
    try { o.done(await o.run(root, p, prod ? "production" : null, d.reason || null), p); }
    catch (e) { failed = msg(e); }
    st.busy = null; emit();
    // a step that failed half-way is exactly when the cluster has to be read again
    await refreshGreen();
    if (failed) { st.error = failed; emit(); }
  }

  /** Prepares the green side. Nothing that serves is touched. */
  async function startGreen(): Promise<void> {
    const g = st.green;
    if (!g || g.blocked || !greenCan(st.greenState, g.version).start) return;
    await greenStep({
      title: "greenStartWhat", commands: g.commands, gated: true,
      run: (root, p, _c, reason) => deploy.greenStart(root, p.id, reason, givenWaivers(p)),
      done: (r, p) => { st.green = r; human.toast(say("greenPrepared", { env: p.env })); },
    });
  }

  /** Sends all the traffic to the green side (production: typed, with a reason). */
  async function switchGreen(): Promise<void> {
    const s = st.greenState, p = st.plan;
    if (!s || !p || !greenCan(s, p.version).switch) return;
    await greenStep({
      title: "greenSwitchWhat", commands: s.switchCommands, gated: true,
      run: (root, q, c, reason) => deploy.greenSwitch(root, q.id, c, reason, givenWaivers(q)),
      done: (_r, q) => human.toast(say("greenSwitched", { env: q.env })),
    });
  }

  /** Sends the traffic back. No gate and no typed word: it returns to what was serving. */
  async function backGreen(): Promise<void> {
    const s = st.greenState, p = st.plan;
    if (!s || !p || !greenCan(s, p.version).back) return;
    await greenStep({
      title: "greenBackWhat", commands: s.backCommands, gated: false,
      run: (root, q, _c, reason) => deploy.greenBack(root, world.target(q.env), reason),
      done: (r) => human.toast(say("greenWentBack", { l: r.join(", ") || "—" })),
    });
  }

  /** The workload itself goes to the new version with the traffic on green; then green is deleted. */
  async function finishGreen(): Promise<void> {
    const s = st.greenState, p = st.plan;
    if (!s || !p || !greenCan(s, p.version).finish) return;
    await greenStep({
      title: "greenFinishWhat", commands: [...s.finishCommands, ...p.commands, ...s.discardCommands], gated: true, busy: "rollout",
      run: (root, q, c, reason) => deploy.greenFinish(root, q.id, c, reason, givenWaivers(q)),
      done: (r, q) => { st.record = r; human.toast(say(r.ok ? "deployedOk" : "deployedFailed", { env: q.env, step: r.failedStep ?? "" })); },
    });
    void loadRecent();
  }

  async function discardGreen(): Promise<void> {
    const s = st.greenState, p = st.plan;
    if (!s || !p || !greenCan(s, p.version).discard) return;
    await greenStep({
      title: "greenDiscardWhat", commands: s.discardCommands, gated: false,
      run: (root, q, _c, reason) => deploy.greenDiscard(root, world.target(q.env), reason),
      done: (r) => human.toast(say("greenDiscarded", { l: r.join(", ") || "—" })),
    });
    // the plan said «name-taken» while it existed
    if (!st.error && !st.record) await planGreen();
  }

  return {
    state: (): DeployState => st,
    subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
    open, plan, waive, unwaive, checkSecrets, rollout, loadRecent,
    setStrategy, setShare, setPeriod, planCanary, startCanary, refreshCanary, promoteCanary, abortCanary,
    waiveCanary, unwaiveCanary,
    planGreen, refreshGreen, startGreen, switchGreen, backGreen, finishGreen, discardGreen,
    toggle: (id: string) => { st.open = st.open === id ? null : id; emit(); },
    recent: (): DeployRecord[] => st.recent,
  };
}

export type Deploy = ReturnType<typeof makeDeploy>;
