/* ADR-0020 L2 — os passos de depuração de um turno, ao lado do que o turno mudou.
   Cada chamada da ferramenta `debugger` (tool_start + tool_result) dá uma linha: o que o Co-Dev fez na sessão do F5 e o
   que ela respondeu (a paragem, o valor, como acabou). O texto da resposta é o do `live_debug_tool::describe`. PURO. */

export interface DebugStep {
  id: string;
  /** `start tests::evicts`, `eval c.cap`… (técnico, sem tradução) */
  action: string;
  /** a primeira coisa que a resposta disse; vazio enquanto não chega */
  outcome: string;
  /** o que a corrida anterior tinha dado (só depois de relançar) */
  before?: string;
  error: boolean;
}

export const DEBUG_TOOL = "debugger";
const MAX = 200;
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const cut = (s: string): string => (s.length > MAX ? s.slice(0, MAX) + "…" : s);

function actionOf(i: Record<string, unknown>): string {
  const a = str(i.action);
  switch (a) {
    case "start": return [a, str(i.test) || str(i.target)].filter(Boolean).join(" ");
    case "break": return `${a} ${str(i.file)}:${str(i.line)}${str(i.condition) ? ` if ${str(i.condition)}` : ""}`;
    case "clear": return `${a} ${str(i.file)}:${str(i.line)}`;
    case "step": return `${a} ${str(i.kind) || "over"}`;
    case "frame": return `${a} #${str(i.level)}`;
    case "eval": return `${a} ${str(i.expression)}`;
    default: return a;
  }
}

/** Uma chamada nova (o `state` só lê: não é um passo). */
export function debugCall(steps: DebugStep[], id: string, input: Record<string, unknown>): DebugStep[] {
  if (str(input.action) === "state" || !str(input.action)) return steps;
  return [...steps, { id, action: cut(actionOf(input)), outcome: "", error: false }];
}

/** A resposta de uma chamada: o valor num `eval`, senão a primeira linha; e o que a corrida anterior deu. */
export function debugResult(steps: DebugStep[], id: string, content: string, isError: boolean): DebugStep[] {
  const lines = content.split("\n");
  const after = (p: string): string | undefined => lines.find((l) => l.startsWith(p))?.slice(p.length).trim();
  return steps.map((s) => {
    if (s.id !== id) return s;
    const quiet = /^(break|clear|frame) /.test(s.action);
    const value = s.action.startsWith("eval ") && !isError ? after("= ") : undefined;
    const panic = after("Panic: ");
    const outcome = isError ? lines[0] ?? "" : quiet ? "" : value ?? (panic ? `Panic: ${panic}` : lines[0] ?? "");
    const before = isError ? undefined : after("The run before gave: ") ?? after("The run before ended with: ");
    return { ...s, outcome: cut(outcome), error: isError, ...(before ? { before: cut(before) } : {}) };
  });
}
