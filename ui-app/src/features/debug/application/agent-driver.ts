/* ADR-0020 L1 — o Co-Dev conduz a sessão do F5: cada pedido da ferramenta `debugger` corre pelas MESMAS funções dos
   botões do pane (breakpoints no gutter, continuar, passos, frames, a consola, parar), por isso o editor pinta a linha,
   o pane mostra a paragem e a pessoa vê cada passo e pode tomar conta. Responde com o estado da sessão depois da acção
   (`agentState`), ou com o motivo por que não a fez. Deps injectadas; sem DOM e sem window. */

import { bpKey, bpPath } from "../domain/breakpoints";
import { testArgs, testPicks } from "../domain/console";
import { agentLabel, agentState, pickTarget, pickTestByName, type AgentRequest, type AgentState } from "../domain/agent";
import { panicText } from "../domain/exception";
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
  guarded(f: () => Promise<void>): Promise<void>;
  launch(program: string, args: string[], cwd: string, panic: boolean): Promise<void>;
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

export function makeAgentDriver(d: AgentDriverDeps): { act(r: AgentRequest): Promise<AgentAnswer> } {
  const errOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

  /** what the pane says the Co-Dev did last (the session carries it until the next action) */
  function note(r: AgentRequest): void {
    const s = d.session();
    if (s) { d.setSession({ ...s, agent: agentLabel(r) }); d.refresh(); }
  }

  const keyOf = (file: string, line: number): string => bpKey(d.workspace.fsRoot() + file, line);

  async function start(r: AgentRequest): Promise<{ error?: string; targets?: DebugTarget[] }> {
    const s0 = d.session();
    if (s0) return { error: `a debugging session is open (${s0.program.split("/").pop()}, ${s0.status}): use it, or \`stop\` it first` };
    const root = d.workspace.root();
    if (!root) return { error: "no folder is open in the IDE" };
    if (!(await d.dbg.available())) return { error: "no debugger is installed (lldb-dap or gdb): the Run and Debug pane says what to install" };
    d.goPane();
    let error: string | undefined, targets: DebugTarget[] | undefined;
    await d.guarded(async () => {
      try {
        if (r.test) {
          if (!d.dbg.testTargets) { error = "debugging a test needs lldb-dap"; return; }
          const pick = pickTestByName(testPicks(await d.dbg.testTargets(root)), r.test);
          if ("error" in pick) { error = pick.error; return; }
          await d.launch(pick.pick.binary.executable, testArgs(pick.pick.name), pick.pick.binary.cwd || root, true);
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
          await d.launch(program, r.args ?? [], cwd, true);
        }
      } catch (e) { error = errOf(e); throw e; }
    });
    return { error, targets };
  }

  async function act(r: AgentRequest): Promise<AgentAnswer> {
    d.hydrate();
    const before = !!d.session();
    let error: string | undefined, value: string | undefined, targets: DebugTarget[] | undefined;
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
        error = res.error; targets = res.targets;
        if (!error) note(r);
        break;
      }
      case "break": case "clear": {
        const file = r.file ?? "", line = r.line ?? 0, key = keyOf(file, line);
        if (d.workspace.content(d.workspace.fsRoot() + file) == null) { error = `${file} is not a file of the open folder`; break; }
        note(r);
        const has = d.breakpoints().has(key) || d.meta.has(key);
        if (r.action === "clear") { if (has) await d.removeBreakpoint(key); else error = `there is no breakpoint at ${file}:${line}`; break; }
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
        if (!stopped()) break;
        note(r);
        const v = await d.evaluate(r.expression ?? "");
        if ("error" in v) error = v.error; else value = v.value;
        break;
      }
      case "stop": {
        if (!d.session()) { error = "no debugging session"; break; }
        await d.stop();
        break;
      }
    }
    const s = d.session(), root = d.workspace.root() ?? "", fsRoot = d.workspace.fsRoot();
    const bps = [...d.breakpoints()].map((k) => {
      const m = d.meta.get(k);
      return `${relOf(bpPath(k), fsRoot)}:${k.slice(k.lastIndexOf(":") + 1)}${m?.condition ? ` if ${m.condition}` : ""}`;
    });
    const state = agentState(s, {
      root, vars: s ? d.frameVars(s) : [], breakpoints: bps, output: d.output(), message: d.message(),
      ended: before && !s && r.action !== "stop", ...(s?.panic ? { panic: panicText(s.panic) } : {}),
      ...(value != null ? { value } : {}), ...(targets ? { targets } : {}),
    });
    return error ? { state, error } : { state };
  }

  return { act };
}
