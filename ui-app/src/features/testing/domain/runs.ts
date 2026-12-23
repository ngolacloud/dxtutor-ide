/* ═══════════ feature `testing` — domain: as corridas dos runners reais (A6, docs/v2/UI-AUDIT.md item 3) ═══════════
   Regras PURAS sobre o que o backend correu de facto (`test_run`, `test_history`): como cada
   runner endereça UM teste (para «correr este teste» correr exactamente esse), os resultados
   por suite, o que os cartões do histórico mostram (tendência, instáveis, mais lentos), o
   contexto de uma falha para o Co-Dev, e como os resultados acendem a lista descoberta.
   PURO: sem DOM, sem `window`, sem Tauri. */

import { rustMatch, testKey } from "./results";
import type { AskContext, Bench, CaseResult, CaseStat, Runner, RunRow, RunnerKind, TestItem, TestRunReport, TestState } from "./types";

const reEscape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The name a runner needs to run exactly this test (`Scope::Case`), or null when it can't. */
export function caseFilter(kind: RunnerKind, c: CaseResult): string | null {
  if (!c.name) return null;
  switch (kind) {
    case "cargo":
      // doc tests ("src/lib.rs - add (line 3)") can't be selected by name
      return / - .*\(line \d+\)$/.test(c.name) ? null : c.name;
    case "go":
      return c.name;
    case "pytest": {
      // node id: <file>::[Class::]name; JUnit gives classname = dotted module[.Class]
      const segs = c.suite ? c.suite.split(".") : [];
      const ci = segs.findIndex((s) => /^[A-Z]/.test(s));
      const mod = ci >= 0 ? segs.slice(0, ci) : segs;
      const cls = ci >= 0 ? segs.slice(ci) : [];
      const file = c.file || (mod.length ? mod.join("/") + ".py" : "");
      if (!file) return null;
      return [file.replace(/\\/g, "/"), ...cls, c.name].join("::");
    }
    case "unittest":
      return c.suite ? `${c.suite.replace(/^__main__\./, "")}.${c.name}` : null;
    case "maven":
      return c.suite ? `${c.suite.split(".").pop()}#${c.name}` : null;
    case "gradle":
      return c.suite ? `${c.suite}.${c.name}` : null;
    case "vitest":
    case "jest":
      return `^${reEscape(c.name)}$`;
    case "playwright":
      // a linha escolhe o teste em todos os browsers do projecto
      return c.file && c.line ? `${c.file}:${c.line}` : null;
    default:
      return null;
  }
}

/** Os runners dos testes do código: um teste de ponta a ponta ou de carga não corre a cada gravação. */
export const isUnit = (kind: RunnerKind): boolean => kind !== "k6" && kind !== "playwright";

/** O comando que abre um rasto do Playwright, com o programa do próprio projecto; null se o caminho não é seguro numa shell. */
export function traceCommand(r: Pick<Runner, "id" | "command">, path: string): string | null {
  const config = r.id.replace(/^playwright:/, ""), shown = r.command.split(" --config ")[1] ?? "";
  if (!shown || !config.endsWith(shown)) return null;
  const bin = `${config.slice(0, config.length - shown.length)}node_modules/.bin/playwright`;
  return /["`$\\!%\n]/.test(bin + path) ? null : `"${bin}" show-trace "${path}"`;
}

/** A percentagem coberta, por defeito: 100% só quando nada ficou por correr. */
export const coveredPct = (c: { covered: number; total: number }): number => (c.total ? Math.floor((c.covered / c.total) * 100) : 0);

/** «12-15, 20» — as linhas por correr, até `max` intervalos. */
export const missedText = (m: Array<[number, number]>, max = 6): string =>
  m.slice(0, max).map(([a, b]) => (a === b ? String(a) : `${a}-${b}`)).join(", ") + (m.length > max ? "…" : "");

/** «1.04 µs» — três algarismos significativos na unidade que os lê melhor. */
export function fmtNs(ns: number): string {
  const [v, u] = ns < 1e3 ? [ns, "ns"] : ns < 1e6 ? [ns / 1e3, "µs"] : ns < 1e9 ? [ns / 1e6, "ms"] : [ns / 1e9, "s"];
  return `${v >= 100 ? Math.round(v) : Number(v.toPrecision(3))} ${u}`;
}

/** Quanto mudou (em %) contra a corrida anterior: o que a ferramenta comparou, senão a corrida anterior desta sessão. */
export function benchChange(b: Bench, prev: Bench[] | null): number | null {
  if (b.change !== null) return b.change;
  const p = prev?.find((x) => x.name === b.name && x.suite === b.suite);
  return p && p.ns > 0 ? (b.ns / p.ns - 1) * 100 : null;
}

/** Abaixo disto a diferença é ruído: não se pinta. */
export const BENCH_NOISE = 5;

/** The results by suite, failures first (then the suite name). */
export function groupBySuite(results: CaseResult[]): Array<{ suite: string; cases: CaseResult[]; failed: number }> {
  const m = new Map<string, CaseResult[]>();
  for (const r of results) {
    const k = r.suite || "—";
    const a = m.get(k);
    if (a) a.push(r);
    else m.set(k, [r]);
  }
  return [...m.entries()]
    .map(([suite, cases]) => ({ suite, cases, failed: cases.filter((c) => c.status === "failed").length }))
    .sort((a, b) => (b.failed > 0 ? 1 : 0) - (a.failed > 0 ? 1 : 0) || a.suite.localeCompare(b.suite));
}

export const counts = (rs: CaseResult[]): { passed: number; failed: number; skipped: number } => ({
  passed: rs.filter((r) => r.status === "passed").length,
  failed: rs.filter((r) => r.status === "failed").length,
  skipped: rs.filter((r) => r.status === "skipped").length,
});

export function fmtMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "";
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

/** Pass rate (0–100) of each run that ran tests, oldest first (the history card's trend). */
export function passRateTrend(runs: RunRow[], n = 12): number[] {
  return runs
    .filter((r) => r.passed + r.failed > 0)
    .slice(0, n)
    .reverse()
    .map((r) => Math.round((r.passed / (r.passed + r.failed)) * 100));
}

export const flakyCases = (cases: CaseStat[]): CaseStat[] => cases.filter((c) => c.flaky).sort((a, b) => b.flips - a.flips);

export const slowestCases = (cases: CaseStat[], n = 5): CaseStat[] =>
  cases.filter((c) => typeof c.avgMs === "number" && (c.avgMs as number) > 0).sort((a, b) => (b.avgMs as number) - (a.avgMs as number)).slice(0, n);

/** A short tail of text (outputs can be long; Co-Dev and the pane need the end). */
export const tail = (s: string, n: number): string => (s.length > n ? "…" + s.slice(-n) : s);

/** The failing test as context for Co-Dev: where it is, the command, the message and its output. */
export function failureContext(rep: Pick<TestRunReport, "command" | "kind">, c: CaseResult): AskContext {
  const text = [
    `runner: ${rep.kind} · comando: ${rep.command}`,
    `teste: ${c.suite ? c.suite + " › " : ""}${c.name}`,
    c.file ? `ficheiro: ${c.file}` : "",
    c.message ? `mensagem: ${c.message}` : "",
    c.artifacts?.length ? `ficheiros do teste: ${c.artifacts.map((a) => a.path).join(", ")}` : "",
    c.output ? `saída:\n${tail(c.output, 4000)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return { kind: "test", label: c.name, text, ...(c.file ? { path: c.file } : {}) };
}

/** A flaky test as context: its recent results (p/f/s, newest first) and the last failure. */
export function flakyContext(s: CaseStat): AskContext {
  const text = [
    `teste: ${s.suite ? s.suite + " › " : ""}${s.name}`,
    `resultados recentes (mais recente primeiro; p=passou, f=falhou, s=ignorado): ${s.recent}`,
    `mudanças de resultado: ${s.flips}`,
    s.avgMs !== null && s.avgMs !== undefined ? `duração média: ${fmtMs(s.avgMs)}` : "",
    s.lastMessage ? `última falha: ${s.lastMessage}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return { kind: "test", label: s.name, text };
}

/** Os resultados de um runner acendem a lista descoberta (`list_tests`): cargo ↔ Rust (pelo
 *  caminho do teste), go ↔ Go e pytest/unittest ↔ Python (pelo nome). Só os que correram. */
export function statesFromReport(items: TestItem[], rep: Pick<TestRunReport, "kind" | "results">): Record<string, TestState> {
  const lang = rep.kind === "cargo" ? "rust" : rep.kind === "go" ? "go" : rep.kind === "pytest" || rep.kind === "unittest" ? "python" : "";
  const out: Record<string, TestState> = {};
  if (!lang) return out;
  for (const t of items) {
    if (t.lang !== lang) continue;
    const c = rep.results.find((r) => (lang === "rust" ? rustMatch(r.name, t.path) : r.name === t.path || r.name === t.name));
    if (c) out[testKey(t)] = { status: c.status === "passed" ? "passed" : c.status === "skipped" ? "ignored" : "failed", ...(c.output || c.message ? { output: c.output || c.message || "" } : {}) };
  }
  return out;
}
