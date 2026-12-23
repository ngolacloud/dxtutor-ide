/* ADR-0020 L1 — o Co-Dev conduz a sessão do F5: cada pedido da ferramenta `debugger` corre pelas MESMAS funções dos
   botões do pane (breakpoints no gutter, continuar, passos, frames, a consola, parar), por isso o editor pinta a linha,
   o pane mostra a paragem e a pessoa vê cada passo e pode tomar conta. Responde com o estado da sessão depois da acção
   (`agentState`), ou com o motivo por que não a fez. Deps injectadas; sem DOM e sem window. */

import { bpKey, bpLine, bpPath } from "../domain/breakpoints";
import { testArgs, testErrors, testPicks } from "../domain/console";
import { agentLabel, agentState, pickTarget, pickTestByName, type AgentRequest, type AgentState } from "../domain/agent";
import { beginRun, followLine, launchedBy, launchedOf, plainValue, readValue, sameLaunch, settleRun, type AgentRuns } from "../domain/agent-runs";
import { isPanicStop, panicText } from "../domain/exception";
import { relOf, type Session } from "../domain/session";
import type { BpMeta } from "../domain/dap";
import type { DebugPort, DebugTarget } from "./ports";

export interface AgentDriverDeps {
  session(): Session | null;
  setSession(s: Session | null): void;
  breakpoints(): Set<string>;
  meta: Map<string, BpMeta>;
  hydrate(): void;
  dbg: DebugPort;
  workspace: { root(): string | null; fsRoot(): string; content(k: string): string | null | undefined };
  goPane(): void;
  refresh(): void;
  /** the last message the engine showed in the pane (a build error, «the program ended…») */
  message(): string;
  /** the program's output so far */
  output(): string;
  /** one operation at a time (`false`: another is running — the person's) */
  busy(): boolean;
  /** how the last program ended (`null`: it did not, or without a code) */
  exitCode(): number | null;
  /** the resource anomalies measured in this session, in words */
  anomalies?(): string[];
  wait(ms: number): Promise<void>;
  guarded(f: () => Promise<void>): Promise<void>;
  launch(program: string, args: string[], cwd: string, panic: boolean, test?: string): Promise<void>;
  frameVars(s: Session): Array<{ name: string; value: string; type?: string }>;
  /** an expression in the console, as the person types it there (with the answer): `value` or `error` */
  evaluate(expr: string): Promise<{ value: string } | { error: string }>;
  toggleBp(path: string, line: number): void;
  editBreakpoint(key: string, m: BpMeta): Promise<void>;
  removeBreakpoint(key: string): Promise<void>;
  cont(): Promise<void>;
  step(kind: "over" | "into" | "out"): Promise<void>;
  selectFrame(level: number): Promise<void>;
  stop(): Promise<void>;
}

export interface AgentAnswer { state: AgentState; error?: string }

export function makeAgentDriver(d: AgentDriverDeps): { act(r: AgentRequest): Promise<AgentAnswer>; handOver(): Promise<boolean> } {
  const errOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

  /* L2: what the Co-Dev's runs proved, the session it launched, and the text of the lines it put breakpoints on */
  let runs: AgentRuns | null = null;
  let mine: string | null = null;
  /* L3: the person's session they handed to the Co-Dev, and how to launch it again */
  let handed: { id: string; how: { test?: string; target?: string } } | null = null;
  const own = new Map<string, string>();

  const textAt = (key: string): string => (d.workspace.content(bpPath(key)) ?? "").split("\n")[lineOf(key) - 1]?.trim() ?? "";
  const named = (key: string, line = lineOf(key)): string => `${relOf(bpPath(key), d.workspace.fsRoot())}:${line}`;

  /** L2: before a launch, each breakpoint the Co-Dev put goes to where its line is now (a fix above it moves it). The
   *  person's breakpoints stay where they put them. */
  async function followBreakpoints(): Promise<{ moved: string[]; lost: string[] }> {
    const moved: string[] = [], lost: string[] = [];
    const going: Array<{ next: string; to: number; text: string; m: BpMeta | undefined }> = [];
    for (const [key, text] of [...own]) {
      if (!d.breakpoints().has(key)) { own.delete(key); continue; }
      const line = lineOf(key), to = followLine(text, line, d.workspace.content(bpPath(key)) ?? "");
      if (to === line) continue;
      if (to === null) { lost.push(`${named(key)} (it was \`${text.slice(0, 120)}\`)`); continue; }
      going.push({ next: bpKey(bpPath(key), to), to, text, m: d.meta.get(key) });
      moved.push(`${named(key)} → ${to}`);
      own.delete(key);
      await d.removeBreakpoint(key);
    }
    /* all out before any goes in: one may land where another was */
    for (const g of going) {
      if (d.breakpoints().has(g.next)) continue; // the person has one there
      if (g.m) await d.editBreakpoint(g.next, g.m); else d.toggleBp(bpPath(g.next), g.to);
      own.set(g.next, g.text);
    }
    return { moved, lost };
  }

  /** what the pane says the Co-Dev did last (the session carries it until the next action) */
  function note(r: AgentRequest): void {
    const s = d.session();
    const again = r.action === "start" && runs && runs.n > 1 ? ` (run ${runs.n})` : "";
    if (s) { d.setSession({ ...s, agent: agentLabel(r) + again }); d.refresh(); }
  }

  /** L3: the person hands over the session they have stopped: from here on it is the Co-Dev's first run of that
   *  program, so after the fix it may launch it again (the person approves that launch). Their breakpoints stay theirs. */
  async function handOver(): Promise<boolean> {
    const s0 = d.session(), root = d.workspace.root();
    if (!s0 || s0.status !== "stopped" || !root) return false;
    if (s0.id !== mine) {
      const what = launchedBy(s0, d.dbg.targets ? await d.dbg.targets(root).catch(() => []) : [], root);
      if (d.session()?.id !== s0.id) return false; // it ended meanwhile
      runs = what ? beginRun(null, what) : null;
      mine = what ? s0.id : null;
      handed = { id: s0.id, how: what?.test ? { test: what.test } : what?.target ? { target: what.target } : {} };
    }
    d.setSession({ ...d.session()!, agent: "investigate from here" });
    d.refresh();
    return true;
  }

  const lineOf = (key: string): number => +bpLine(key);
  const keyOf = (file: string, line: number): string => bpKey(d.workspace.fsRoot() + file, line);

  /** Launches, inside `guarded`: from here on it is a run of the Co-Dev's. */
  async function run(r: AgentRequest, program: string, args: string[], cwd: string, test?: string): Promise<void> {
    runs = beginRun(runs, launchedOf(r));
    try { await d.launch(program, args, cwd, true, test); } finally { mine = d.session()?.id ?? null; }
  }

  async function start(r: AgentRequest): Promise<{ error?: string; targets?: DebugTarget[]; moved?: string[]; lost?: string[] }> {
    const s0 = d.session();
    /* L2: the same program again, on the session the Co-Dev itself opened: it closes it and launches the fixed code */
    const again = !!s0 && s0.id === mine && !!runs && sameLaunch(runs.what, launchedOf(r));
    if (s0 && !again) return { error: `a debugging session is open (${s0.program.split("/").pop()}, ${s0.status}): use it, or \`stop\` it first` };
    const root = d.workspace.root();
    if (!root) return { error: "no folder is open in the IDE" };
    if (!(await d.dbg.available(root))) return { error: "no debugger is installed (lldb-dap or gdb; debugpy for Python, dlv for Go): the Run and Debug pane says what to install" };
    if (again) await d.stop();
    const followed = await followBreakpoints();
    d.goPane();
    let error: string | undefined, targets: DebugTarget[] | undefined;
    await d.guarded(async () => {
      try {
        if (r.test) {
          if (!d.dbg.testTargets) { error = "debugging a test needs a DAP debugger"; return; }
          const bins = await d.dbg.testTargets(root), picks = testPicks(bins);
          /* again: the same binary first — another crate may have a test with the same name */
          const near = again ? pickTestByName(picks.filter((p) => p.binary.executable === s0.program), r.test) : null;
          const pick = near && "pick" in near ? near : pickTestByName(picks, r.test);
          if ("error" in pick) { error = [pick.error, ...testErrors(bins)].join("\n").slice(0, 2000); return; }
          await run(r, pick.pick.binary.executable, testArgs(pick.pick), pick.pick.binary.cwd || root, pick.pick.name);
        } else {
          const ts = d.dbg.targets ? await d.dbg.targets(root) : [];
          const chosen = pickTarget(ts, r.target);
          if ("error" in chosen) { error = chosen.error; targets = ts; return; }
          let program: string, cwd = root;
          if ("target" in chosen) {
            const t = chosen.target;
            if (t.build && d.dbg.build) {
              const b = await d.dbg.build(root, t.id);
              if (!b.ok) { error = `the build failed (${t.build.join(" ")}):\n${b.out.slice(-2000)}`; return; }
            }
            program = t.program; cwd = t.cwd || root;
          } else program = root.replace(/\/$/, "") + "/" + chosen.path;
          await run(r, program, r.args ?? [], cwd);
        }
      } catch (e) { error = errOf(e); throw e; }
    });
    return { error, targets, ...followed };
  }

  /** The adapter can deliver a panic's message a moment after the stop: the answer waits for it (1 s at most). */
  async function panicArrives(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      const s = d.session();
      if (!s || s.status !== "stopped" || s.panic || !isPanicStop([s.stop?.func ?? "", ...s.stack.map((f) => f.func)])) return;
      await d.wait(100);
    }
  }

  async function act(r: AgentRequest): Promise<AgentAnswer> {
    d.hydrate();
    const before = d.session()?.id ?? null;
    let error: string | undefined, value: string | undefined, valueBefore: string | undefined, targets: DebugTarget[] | undefined;
    let moved: string[] = [], lost: string[] = [], launched = false;
    const stopped = (): Session | null => {
      const s = d.session();
      if (!s) { error = "no debugging session: `start` one"; return null; }
      if (s.status !== "stopped") { error = `the program is ${s.status}: wait for a stop (\`state\`)`; return null; }
      return s;
    };
    if (r.action !== "state" && d.busy()) error = "the debugger is busy (the person, or a previous action, is acting on it): try `state` in a moment";
    else switch (r.action) {
      case "state": {
        if (!d.session()) { const root = d.workspace.root(); targets = root && d.dbg.targets ? await d.dbg.targets(root).catch(() => []) : []; }
        break;
      }
      case "start": {
        const res = await start(r);
        error = res.error; targets = res.targets; moved = res.moved ?? []; lost = res.lost ?? [];
        if (!error) { launched = true; note(r); }
        break;
      }
      case "break": case "clear": {
        const file = r.file ?? "", line = r.line ?? 0, key = keyOf(file, line);
        if (d.workspace.content(d.workspace.fsRoot() + file) == null) { error = `${file} is not a file of the open folder`; break; }
        note(r);
        const has = d.breakpoints().has(key) || d.meta.has(key);
        if (r.action === "clear") { own.delete(key); if (has) await d.removeBreakpoint(key); else error = `there is no breakpoint at ${file}:${line}`; break; }
        if (!has || own.has(key)) own.set(key, textAt(key));
        if (r.condition) await d.editBreakpoint(key, { ...(d.meta.get(key) ?? { enabled: true }), condition: r.condition, enabled: true });
        else if (!d.breakpoints().has(key)) d.toggleBp(bpPath(key), line);
        break;
      }
      case "continue": case "step": {
        if (!stopped()) break;
        note(r);
        if (r.action === "continue") await d.cont(); else await d.step(r.kind ?? "over");
        break;
      }
      case "frame": {
        const s = stopped();
        if (!s) break;
        const level = r.level ?? 0;
        if (level >= s.stack.length) { error = `the stack has ${s.stack.length} frames (0 to ${s.stack.length - 1})`; break; }
        note(r);
        await d.selectFrame(level);
        break;
      }
      case "eval": {
        const s = stopped();
        if (!s) break;
        note(r);
        const v = await d.evaluate(r.expression ?? "");
        if ("error" in v) { error = v.error; break; }
        value = v.value;
        if (runs && s.id === mine) {
          const got = readValue(runs, { func: s.stack[s.frame ?? 0]?.func ?? s.stop?.func ?? "", expression: (r.expression ?? "").trim(), value: plainValue(v.value) });
          runs = got.runs; valueBefore = got.before;
        }
        break;
      }
      case "stop": {
        if (!d.session()) { error = "no debugging session"; break; }
        await d.stop();
        break;
      }
    }
    if (["start", "continue", "step"].includes(r.action)) await panicArrives();
    const s = d.session(), root = d.workspace.root() ?? "", fsRoot = d.workspace.fsRoot();
    const bps = [...d.breakpoints()].map((k) => {
      const m = d.meta.get(k);
      return `${relOf(bpPath(k), fsRoot)}:${k.slice(k.lastIndexOf(":") + 1)}${m?.condition ? ` if ${m.condition}` : ""}`;
    });
    const ended = !s && (launched || (!!before && r.action !== "stop" && r.action !== "start"));
    /* L2: how this run ended, next to how the one before did */
    const outcome = s?.panic ? `${s.panic.language ? "" : "panic: "}${panicText(s.panic)}` : ended ? (d.exitCode() != null ? `exit code ${d.exitCode()}` : "ended") : null;
    const mineNow = !!runs && (s ? s.id === mine : launched || (ended && before === mine));
    if (runs && mineNow && outcome) runs = settleRun(runs, outcome);
    const cycle: Partial<AgentState> = runs && mineNow && runs.n > 1 ? {
      run: runs.n,
      ...(outcome && runs.outcomeBefore ? { outcomeBefore: runs.outcomeBefore } : {}),
      ...(launched && runs.before.length ? { recheck: runs.before } : {}),
    } : {};
    const state: AgentState = { ...agentState(s, {
      root, vars: s ? d.frameVars(s) : [], breakpoints: bps, output: d.output(), message: d.message(),
      ended, ...(s?.panic ? { panic: panicText(s.panic) } : {}),
      ...(value != null ? { value } : {}), ...(targets ? { targets } : {}),
    }), ...cycle, ...(ended && d.exitCode() != null ? { exitCode: d.exitCode()! } : {}), ...(valueBefore != null ? { valueBefore } : {}),
      ...(moved.length ? { moved } : {}), ...(lost.length ? { lost } : {}),
      ...(r.action === "state" && s && handed?.id === s.id ? { handed: handed.how } : {}) };
    const odd = d.session() || ended ? d.anomalies?.() ?? [] : [];
    if (odd.length) state.anomalies = odd;
    return error ? { state, error } : { state };
  }

  return { act, handOver };
}
