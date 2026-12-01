/* ═════════ feature `runner` — domínio: o resumo do RUN para fora (R4) ═════════
   O cartão do Services e o `#st-run` da barra de estado lêem o mesmo resumo: a última corrida desta pasta e o que o
   «Run log» contou dela. PURO. */

import type { LogBuffer } from "./log";
import type { RunConfig } from "./plan";

export type SummaryStatus = "starting" | "running" | "up" | "exited" | "stopped";

export interface RunSummary {
  label: string;
  status: SummaryStatus;
  code: number | null;
  command: string;
  cwd: string;
  dev: boolean;
  live: boolean;
  errors: number;
  warnings: number;
  services: { name: string; errors: number; warnings: number }[];
  ports: number[];
}

export function summarize(c: RunConfig, log: { status: string; code: number | null; dev: boolean; buffer: LogBuffer }): RunSummary {
  const status: SummaryStatus = log.status === "idle" ? "starting" : (log.status as SummaryStatus);
  const names = [...c.services];
  for (const s of log.buffer.services) if (!names.includes(s)) names.push(s);
  return {
    label: c.label,
    status,
    code: log.code,
    command: c.command,
    cwd: c.cwd,
    dev: log.dev,
    live: status === "starting" || status === "running" || status === "up",
    errors: log.buffer.counts.error,
    warnings: log.buffer.counts.warn,
    services: names.map((name) => ({ name, errors: log.buffer.byService[name]?.error ?? 0, warnings: log.buffer.byService[name]?.warn ?? 0 })),
    ports: c.ports,
  };
}

/** O `#st-run`: «▶ Run» parado, «● nome» a correr, «✖ nome (código)» quando acabou mal (Ctrl+C — 130 — não é falha). */
export function statusItem(s: RunSummary | null): { kind: "idle" | "live" | "failed"; label: string; code: number | null } {
  if (s?.live) return { kind: "live", label: s.label, code: null };
  if (s && s.status === "exited" && s.code !== null && s.code !== 0 && s.code !== 130) return { kind: "failed", label: s.label, code: s.code };
  return { kind: "idle", label: "", code: null };
}
