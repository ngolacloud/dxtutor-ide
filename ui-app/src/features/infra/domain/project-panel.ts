/* ═════════ feature `infra` — domínio: o painel do projecto aberto (I2, I3) ═════════
   Local e Ambientes. Cada pasta lembra o contexto e o namespace de staging e de production (antes eram um só para a
   app: abrir outro projecto apontava para o cluster do anterior); o namespace sugere-se dos manifestos; cada ambiente
   mostra os workloads que o projecto declara, com o que o cluster diz deles. PURO. */

import type { EnvDep, EnvState } from "./types";
import { workloads, type InfraOverview, type InfraEnvironment } from "./overview";

/** Os ambientes que o deploy guiado conhece (`tutor_platform::deploy`). */
export const ENV_NAMES = ["staging", "production"] as const;
export type EnvName = (typeof ENV_NAMES)[number];
export const isEnvName = (v: string): v is EnvName => (ENV_NAMES as readonly string[]).includes(v);

export interface Target { ctx: string; ns: string }
export type Targets = Record<EnvName, Target>;
/** O que se guarda: por pasta, os alvos de cada ambiente. */
export type TargetMemory = Record<string, Partial<Record<EnvName, Partial<Target>>>>;

const clean = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Os alvos de uma pasta (vazios se nunca se escolheram). */
export function targetsOf(mem: TargetMemory | null | undefined, root: string): Targets {
  const m = (mem && typeof mem === "object" ? mem[root] : undefined) ?? {};
  const one = (e: EnvName): Target => ({ ctx: clean(m[e]?.ctx), ns: clean(m[e]?.ns) });
  return { staging: one("staging"), production: one("production") };
}

/** A memória com os alvos de `root` trocados (uma pasta sem nada escolhido sai). */
export function remember(mem: TargetMemory | null | undefined, root: string, t: Targets): TargetMemory {
  const out: TargetMemory = { ...(mem && typeof mem === "object" ? mem : {}) };
  const keep: Partial<Record<EnvName, Target>> = {};
  for (const e of ENV_NAMES) if (t[e].ctx || t[e].ns) keep[e] = { ctx: t[e].ctx, ns: t[e].ns };
  if (Object.keys(keep).length) out[root] = keep;
  else delete out[root];
  return out;
}

/** Uma etiqueta DNS (o que o Kubernetes aceita num namespace): minúsculas, dígitos e hífenes, ≤ 63. */
export function dnsLabel(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63).replace(/-+$/, "");
}

/** O namespace a sugerir: o mais usado nos manifestos que o deploy aplica (depois nos outros), senão o nome da pasta. */
export function suggestNamespace(o: InfraOverview | null, root: string): string {
  const count = (deploy: boolean): string | null => {
    const n: Record<string, number> = {};
    for (const m of o?.manifests ?? []) if (m.deploy === deploy) for (const r of m.resources) if (r.namespace) n[r.namespace] = (n[r.namespace] ?? 0) + 1;
    const best = Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    return best ? best[0] : null;
  };
  const name = root.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
  return count(true) ?? count(false) ?? (dnsLabel(name) || "default");
}

/** O que o `.dxtutor/deploy.json` diz de um ambiente (null = nada declarado). */
export const declared = (o: InfraOverview | null, env: string): InfraEnvironment | null => o?.environments.find((e) => e.name === env) ?? null;

export interface WorkloadRow {
  name: string;
  /** está nos manifestos do projecto */
  declared: boolean;
  /** o que o cluster diz (null = não está lá) */
  live: EnvDep | null;
}

/** Os workloads de um ambiente: os que o projecto declara, pela ordem dos manifestos, e depois os que só o cluster tem. */
export function workloadRows(o: InfraOverview | null, st: EnvState | null): WorkloadRow[] {
  const deps = st?.deps ?? [], names = o ? workloads(o) : [];
  const rows: WorkloadRow[] = names.map((name) => ({ name, declared: true, live: deps.find((d) => d.n === name) ?? null }));
  for (const d of deps) if (!names.includes(d.n)) rows.push({ name: d.n, declared: false, live: d });
  return rows;
}

export type Health = "unset" | "unknown" | "empty" | "ok" | "partial" | "bad";

/** A saúde de um ambiente para o ponto do cartão. */
export function healthOf(t: Target, read: { st: EnvState | null; error: string; done: boolean }): Health {
  if (!t.ctx || !t.ns) return "unset";
  if (read.error || !read.done) return "unknown";
  const deps = read.st?.deps ?? [];
  if (!deps.length) return "empty";
  if (deps.some((d) => d.status === "crash")) return "bad";
  return deps.every((d) => d.ready >= d.rep) ? "ok" : "partial";
}

/* ───── Entrega e operação (I3) ───── */

/** Um incidente local, como o painel o mostra (a lista do Platform). */
export interface IncidentInfo { id: number; key: string; title: string; severity: string; status: string }
/** Um deploy registado, nos campos que o painel mostra (o registo do deploy guiado). */
export interface DeployInfo { env: string; version: string; ok: boolean; at: number; actor: string; failedStep: string | null }

export interface Delivery {
  /** o último deploy de cada ambiente (null = nenhum registado) */
  lastDeploy: Record<EnvName, DeployInfo | null>;
  /** os incidentes ainda abertos (por resolver), os mais graves e mais recentes primeiro */
  openIncidents: IncidentInfo[];
}

/** SEV-1 (o mais grave) a SEV-4, como o Platform os grava */
const sevRank = (s: string): number => { const m = /^sev-?([1-4])$/i.exec(s.trim()); return m ? +m[1] : 9; };

/** O que a «Entrega e operação» mostra: o último deploy de cada ambiente e os incidentes por resolver. */
export function delivery(deploys: DeployInfo[], incidents: IncidentInfo[] | null): Delivery {
  const last = (env: EnvName): DeployInfo | null => deploys.filter((d) => d.env === env).sort((a, b) => b.at - a.at)[0] ?? null;
  const open = (incidents ?? []).filter((i) => i.status !== "resolved")
    .sort((a, b) => sevRank(a.severity) - sevRank(b.severity) || b.id - a.id);
  return { lastDeploy: { staging: last("staging"), production: last("production") }, openIncidents: open };
}

/** «há 5 min», «há 3 h», «há 2 d» — a idade de um momento, para uma linha curta. */
export function ago(at: number, now: number): { n: number; unit: "s" | "min" | "h" | "d" } {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return { n: s, unit: "s" };
  if (s < 3600) return { n: Math.floor(s / 60), unit: "min" };
  if (s < 86400) return { n: Math.floor(s / 3600), unit: "h" };
  return { n: Math.floor(s / 86400), unit: "d" };
}
