/* ADR-0020 L1 — o Co-Dev conduz a sessão do F5 (a ferramenta `debugger`).
   O Rust verifica o pedido (`live_debug_tool::request`) e diz ao modelo o estado; aqui fica o que é da UI e puro: que
   alvo ou que teste o pedido nomeia, a linha que o pane mostra («Co-Dev: step over») e o estado da sessão que volta ao
   Rust (caminhos relativos à pasta, sem o DOM). PURO: sem DOM, sem window, sem Tauri. */

import { endsIn } from "./agent-runs";
import type { TestPick } from "./console";
import type { Frame, Session } from "./session";

/** Um pedido da ferramenta, como o Rust o envia (já verificado). */
export interface AgentRequest {
  session?: string | null;
  request: string;
  action: "start" | "break" | "clear" | "continue" | "step" | "frame" | "eval" | "state" | "stop";
  target?: string | null;
  test?: string | null;
  args?: string[];
  file?: string;
  line?: number;
  condition?: string | null;
  kind?: "over" | "into" | "out";
  level?: number;
  expression?: string;
}

/** Um alvo do `debug_targets`, só o que a escolha precisa. */
export interface TargetLike { id: string; label: string; program: string }

/** O estado que volta ao Rust (`live_debug_tool::describe` lê-o). */
export interface AgentState {
  status: "stopped" | "running" | "starting" | "ended" | "none";
  program?: string;
  engine?: string;
  message?: string;
  stop?: { file: string; line: number; func: string; reason: string };
  frame?: number;
  stack?: Array<{ func: string; file: string; line: number }>;
  locals?: Array<{ name: string; value: string; type?: string }>;
  value?: string;
  /** L2: what the same expression gave in the run before, in the same function */
  valueBefore?: string;
  panic?: string;
  /** o que o programa gastou fora do normal nesta sessão (domain/usage.ts), uma frase por anomalia */
  anomalies?: string[];
  exitCode?: number;
  /** L2: which run of the same program this is (from the 2nd), and how the one before ended */
  run?: number;
  outcomeBefore?: string;
  /** L2, after a relaunch: the values of the run before, to read again; the breakpoints that followed their line, and
   *  the ones whose line is gone */
  recheck?: Array<{ func: string; expression: string; value: string }>;
  moved?: string[];
  lost?: string[];
  /** L3: the person launched this session and handed it over: how to launch it again (neither: it cannot be) */
  handed?: { test?: string; target?: string };
  breakpoints?: string[];
  targets?: Array<{ id: string; label: string }>;
  output?: string;
}

/** O teste que o nome diz: o nome inteiro, ou o único que acaba em `::<nome>` (como o `dapprobe::pick_test`). */
export function pickTestByName(picks: TestPick[], name: string): { pick: TestPick } | { error: string } {
  const n = name.trim();
  /* two Go packages may have a test with the same name: `package::Test` tells them apart */
  const full = (p: TestPick): string => `${p.binary.target}::${p.name}`;
  const exact = picks.filter((p) => p.name === n || full(p) === n);
  const found = exact.length ? exact : picks.filter((p) => endsIn(p.name, n));
  if (found.length === 1) return { pick: found[0]! };
  const some = (list: TestPick[]): string => list.slice(0, 12).map((p) => p.name).join(", ");
  if (!found.length) return { error: picks.length ? `no test is called ${n}; the tests: ${some(picks)}` : "this project has no tests" };
  return { error: `several tests end in ${n}: ${exact.length ? found.slice(0, 12).map(full).join(", ") : some(found)} — give the full name` };
}

/** O alvo que o pedido nomeia: pelo id, senão nenhum (é um caminho); sem nome, o único que há. */
export function pickTarget<T extends TargetLike>(ts: T[], target: string | null | undefined): { target: T } | { path: string } | { error: string } {
  const t = (target ?? "").trim();
  if (t) {
    const hit = ts.find((x) => x.id === t) ?? ts.find((x) => x.label === t);
    return hit ? { target: hit } : { path: t.replace(/^\.\//, "") };
  }
  if (ts.length === 1) return { target: ts[0]! };
  if (!ts.length) return { error: "nothing to debug was found in this folder: give `target` (an executable's path) or `test`" };
  return { error: "several programs can be debugged: give `target` (one of the ids below) or `test`" };
}

/** O que o pane diz que o Co-Dev fez (técnico, sem tradução: o nome da acção e onde). */
export function agentLabel(r: AgentRequest): string {
  switch (r.action) {
    case "start": return r.test ? `start ${r.test}` : r.target ? `start ${r.target}` : "start";
    case "break": return `break ${r.file}:${r.line}${r.condition ? ` if ${r.condition}` : ""}`;
    case "clear": return `clear ${r.file}:${r.line}`;
    case "step": return `step ${r.kind ?? "over"}`;
    case "frame": return `frame #${r.level ?? 0}`;
    case "eval": return `eval ${r.expression ?? ""}`;
    default: return r.action;
  }
}

const relTo = (file: string, root: string): string => {
  const r = root.replace(/\/$/, "");
  return r && file.startsWith(r + "/") ? file.slice(r.length + 1) : file;
};

/** O estado da sessão para o Rust: a paragem, a pilha e os locais do frame seleccionado, com caminhos relativos. */
export function agentState(s: Session | null, x: {
  root: string;
  vars: Array<{ name: string; value: string; type?: string }>;
  breakpoints: string[];
  output: string;
  message: string;
  ended: boolean;
  panic?: string;
  value?: string;
  targets?: TargetLike[];
}): AgentState {
  const frame = (f: Frame): { func: string; file: string; line: number } => ({ func: f.func, file: relTo(f.file, x.root), line: f.line });
  const base: AgentState = {
    status: s ? s.status : x.ended ? "ended" : "none",
    ...(x.message ? { message: x.message } : {}),
    ...(x.breakpoints.length ? { breakpoints: x.breakpoints } : {}),
    ...(x.output.trim() ? { output: x.output } : {}),
    ...(x.value != null ? { value: x.value } : {}),
    ...(x.targets?.length ? { targets: x.targets.map((t) => ({ id: t.id, label: t.label })) } : {}),
  };
  if (!s) return base;
  const out: AgentState = { ...base, program: relTo(s.program, x.root), engine: s.engine === "dap" ? `dap (${s.adapter ?? "lldb-dap"})` : "gdb" };
  if (s.status !== "stopped" || !s.stop) return out;
  return {
    ...out,
    stop: { file: relTo(s.stop.file, x.root), line: s.stop.line, func: s.stop.func, reason: s.stop.reason ?? "" },
    frame: s.frame ?? 0,
    stack: s.stack.map(frame),
    locals: x.vars.map((v) => ({ name: v.name, value: v.value, ...(v.type ? { type: v.type } : {}) })),
    ...(x.panic ? { panic: x.panic } : {}),
  };
}
