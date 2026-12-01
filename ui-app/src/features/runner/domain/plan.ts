/* ═════════ feature `runner` — domínio: o plano do RUN ═════════
   O que o backend (`run_plan`, `tutor_eval::runplan`) detectou na pasta — as maneiras de correr o projecto como
   ele diz que corre (devcontainer, Compose, Delonix, Makefile, package.json, nativo, `.dxtutor/run.json`) — lido
   com cuidado (a UI nunca compõe um comando: só escolhe um do plano) e as regras da escolha. PURO. */

export type RunKind = "custom" | "devcontainer" | "compose" | "delonix" | "make" | "node" | "native";

export interface LogSource { service: string; command: string }
export interface RunConfig {
  id: string;
  kind: RunKind;
  label: string;
  detail: string | null;
  /** relativo à raiz do workspace (`.` = a raiz) */
  cwd: string;
  command: string;
  stop: string | null;
  detached: boolean;
  engine: string | null;
  services: string[];
  logs: LogSource[];
  env: Record<string, string>;
  ports: number[];
  needsDevcontainer: boolean;
  missing: { tool: string; hint: string } | null;
  definedBy: { file: string; excerpt: string } | null;
  fingerprint: string;
}
export interface RunPlan { configs: RunConfig[]; pinned: string | null; recommended: string | null; notes: string[] }

const KINDS: readonly RunKind[] = ["custom", "devcontainer", "compose", "delonix", "make", "node", "native"];
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function config(v: unknown): RunConfig | null {
  if (!isObj(v)) return null;
  const id = str(v.id), command = str(v.command), label = str(v.label), fingerprint = str(v.fingerprint);
  const kind = KINDS.find((k) => k === v.kind);
  if (!id || !command || !label || !fingerprint || !kind) return null;
  const env: Record<string, string> = {};
  if (isObj(v.env)) for (const [k, x] of Object.entries(v.env)) if (typeof x === "string") env[k] = x;
  const missing = isObj(v.missing) && str(v.missing.tool) ? { tool: str(v.missing.tool)!, hint: str(v.missing.hint) ?? "" } : null;
  const definedBy = isObj(v.definedBy) && str(v.definedBy.file) ? { file: str(v.definedBy.file)!, excerpt: str(v.definedBy.excerpt) ?? "" } : null;
  return {
    id, kind, label, command, fingerprint,
    detail: str(v.detail),
    cwd: str(v.cwd) || ".",
    stop: str(v.stop),
    detached: v.detached === true,
    engine: str(v.engine),
    services: strs(v.services),
    logs: Array.isArray(v.logs) ? v.logs.filter(isObj).flatMap((l) => (str(l.service) && str(l.command) ? [{ service: str(l.service)!, command: str(l.command)! }] : [])) : [],
    env,
    ports: Array.isArray(v.ports) ? v.ports.filter((p): p is number => Number.isInteger(p) && (p as number) > 0 && (p as number) < 65536) : [],
    needsDevcontainer: v.needsDevcontainer === true,
    missing,
    definedBy,
  };
}

/** O plano do backend, ou null se a resposta não tem a forma esperada. As configurações estragadas saem. */
export function parsePlan(v: unknown): RunPlan | null {
  if (!isObj(v) || !Array.isArray(v.configs)) return null;
  const configs = v.configs.map(config).filter((c): c is RunConfig => !!c);
  const has = (id: string | null): string | null => (id && configs.some((c) => c.id === id) ? id : null);
  return { configs, pinned: has(str(v.pinned)), recommended: has(str(v.recommended)), notes: strs(v.notes) };
}

/** A escolha: a da pessoa (lembrada para esta pasta) › a fixada pela equipa no `run.json` › a única › perguntar.
 *  Uma escolha lembrada que o plano já não tem não conta. */
export function chooseConfig(plan: RunPlan, remembered: string | null): { config: RunConfig } | { ask: RunConfig[] } | { none: true } {
  const by = (id: string | null): RunConfig | undefined => (id ? plan.configs.find((c) => c.id === id) : undefined);
  const c = by(remembered) ?? by(plan.pinned) ?? (plan.configs.length === 1 ? plan.configs[0] : undefined);
  if (c) return { config: c };
  return plan.configs.length ? { ask: ordered(plan) } : { none: true };
}

/** A lista para escolher: a recomendada primeiro, depois a ordem do backend (personalizada › devcontainer › …). */
export function ordered(plan: RunPlan): RunConfig[] {
  const rec = plan.configs.find((c) => c.id === plan.recommended);
  return rec ? [rec, ...plan.configs.filter((c) => c !== rec)] : [...plan.configs];
}

/** O rótulo do terminal de tarefa (o RUN reutiliza-o e pára-o por ele). */
export const taskLabel = (c: RunConfig): string => `RUN · ${c.label}`;

/** A pasta onde o comando corre, absoluta. Nunca sai da raiz (o backend já recusa um `cwd` com `..`). */
export function absCwd(root: string, cwd: string): string {
  const r = root.replace(/\/+$/, "");
  const rel = cwd === "." ? "" : cwd.replace(/^\.\//, "").replace(/\/+$/, "");
  return !rel || rel.split("/").includes("..") ? r : `${r}/${rel}`;
}

/** As linhas do texto do projecto que decidem o que o comando faz (para o diálogo de aprovação), no máximo `max`. */
export function excerptLines(excerpt: string, max = 40): string[] {
  const lines = excerpt.replace(/\s+$/, "").split("\n");
  return lines.length > max ? [...lines.slice(0, max), `… (${lines.length - max} more)`] : lines;
}

/** Já aprovado? A impressão digital (do backend) muda com o comando, a pasta, o ambiente e o texto que o define. */
export const isTrusted = (trusted: readonly string[], c: RunConfig): boolean => trusted.includes(c.fingerprint);
/** Junta uma impressão digital à lista (as mais recentes primeiro, no máximo 200). */
export const trust = (trusted: readonly string[], c: RunConfig): string[] => [c.fingerprint, ...trusted.filter((f) => f !== c.fingerprint)].slice(0, 200);
