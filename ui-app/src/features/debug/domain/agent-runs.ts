/* ADR-0020 L2 — o ciclo inteiro do Co-Dev no F5: corrigir, relançar e confirmar.
   O que uma corrida provou (os valores que o Co-Dev leu, como ela acabou) fica guardado, e a corrida seguinte do MESMO
   programa responde com o antes ao lado do agora. Um breakpoint que o Co-Dev pôs segue a linha dele quando a correcção
   a desloca. PURO: sem DOM, sem window, sem Tauri. */

import type { AgentRequest, TargetLike } from "./agent";
import type { Session } from "./session";

/** Um valor lido pelo Co-Dev: em que função, que expressão, quanto dava. */
export interface Evidence { func: string; expression: string; value: string }

/** O que se lançou, como o pedido o nomeou. */
export interface Launched { test: string | null; target: string | null; args: string[] }

export interface AgentRuns {
  what: Launched;
  /** 1 na primeira corrida deste programa, 2 depois da primeira correcção… */
  n: number;
  evals: Evidence[];
  before: Evidence[];
  outcome: string | null;
  outcomeBefore: string | null;
}

export const launchedOf = (r: AgentRequest): Launched => ({ test: r.test?.trim() || null, target: r.target?.trim() || null, args: r.args ?? [] });

/** O nome inteiro `full` acaba no nome curto `end`? (`mod::teste`, `ficheiro.py::teste`, `modulo.Classe.teste`) */
export const endsIn = (full: string, end: string): boolean => full.endsWith("::" + end) || full.endsWith("." + end);

/** O mesmo programa: o mesmo alvo com os mesmos argumentos, ou o mesmo teste (pelo nome inteiro ou pelo fim dele). */
export function sameLaunch(a: Launched, b: Launched): boolean {
  if (a.test || b.test) return !!a.test && !!b.test && (a.test === b.test || endsIn(a.test, b.test) || endsIn(b.test, a.test));
  return a.target === b.target && a.args.length === b.args.length && a.args.every((x, i) => x === b.args[i]);
}

/** L3: como a pessoa lançou a sessão que entrega, para o Co-Dev a poder relançar: o teste (do «Debug
 *  Test…»), o alvo (pelo programa) ou o caminho dentro da pasta. `null`: não se relança — um processo a que se anexou
 *  (não tem pasta de arranque), uma gravação, um programa de fora da pasta. */
export function launchedBy(s: Session, targets: TargetLike[], root: string): Launched | null {
  if (s.replay || !s.cwd) return null;
  const args = s.args ?? [];
  if (s.test) return { test: s.test, target: null, args: [] };
  const known = targets.find((t) => t.program === s.program), base = root.replace(/\/$/, "") + "/";
  const target = known ? known.id : s.program.startsWith(base) ? s.program.slice(base.length) : null;
  return target ? { test: null, target, args } : null;
}

/** O valor sem o número que o lldb dá a cada resultado (`$0 = `, `$7 = `): muda sem o valor mudar. */
export const plainValue = (v: string): string => v.replace(/\$\d+ = /, "").trim();

const same = (a: Evidence, b: Evidence): boolean => a.func === b.func && a.expression === b.expression;
const put = (list: Evidence[], e: Evidence): Evidence[] => [...list.filter((x) => !same(x, e)), e].slice(-30);

/** Começa uma corrida: do mesmo programa, o que a anterior provou passa a ser o «antes». */
export function beginRun(prev: AgentRuns | null, what: Launched): AgentRuns {
  if (!prev || !sameLaunch(prev.what, what)) return { what, n: 1, evals: [], before: [], outcome: null, outcomeBefore: null };
  return { what, n: prev.n + 1, evals: [], before: prev.evals.reduce(put, prev.before), outcome: null, outcomeBefore: prev.outcome ?? prev.outcomeBefore };
}

/** Guarda um valor lido; devolve também o que dava antes, na mesma função. */
export function readValue(runs: AgentRuns, e: Evidence): { runs: AgentRuns; before?: string } {
  const old = runs.before.find((x) => same(x, e));
  return { runs: { ...runs, evals: put(runs.evals, e) }, ...(old ? { before: old.value } : {}) };
}

/** Como a corrida acabou: fica o primeiro (um panic, e não o código de saída que vem a seguir). */
export const settleRun = (runs: AgentRuns, outcome: string): AgentRuns => (runs.outcome ? runs : { ...runs, outcome });

/** Para onde foi a linha de um breakpoint: a mesma, outra (o texto existe uma só vez no ficheiro) ou `null` (perdida). */
export function followLine(text: string, line: number, content: string): number | null {
  const t = text.trim(), lines = content.split("\n");
  if (!t || lines[line - 1]?.trim() === t) return line;
  const at = lines.flatMap((l, i) => (l.trim() === t ? [i + 1] : []));
  return at.length === 1 ? at[0]! : null;
}
