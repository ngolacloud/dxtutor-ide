/* ═════════ feature `infra` — domínio: o que o projecto aberto declara (I1) ═════════
   A resposta de `infra_overview(root)` (`tutor_platform::infra`), lida com cuidado: um campo que não tem a forma
   esperada sai em vez de partir o painel. As ferramentas no PATH, o dev container, os Compose, os manifestos
   (Kubernetes, Kustomize, Helm, Delonix), as pastas de IaC, os ambientes do `.dxtutor/deploy.json`, os runbooks, os
   SLO, a fonte de métricas — e o que falta ao projecto (o painel e o Co-Dev oferecem-se para o acrescentar). PURO. */

export type ManifestKind = "kubernetes" | "kustomize" | "helm" | "delonix";
export type Missing = "devcontainer" | "compose" | "manifests" | "environments" | "runbooks" | "slo" | "metrics";

export interface InfraTool { name: string; path: string | null }
export interface ComposeFile { path: string; services: string[]; ports: number[] }
export interface K8sResource { apiVersion: string; kind: string; name: string; namespace: string | null }
export interface ManifestSet { dir: string; kind: ManifestKind; files: string[]; resources: K8sResource[]; deploy: boolean }
export interface InfraEnvironment { name: string; iac: string | null; iacFound: boolean; vaultPath: string | null }
export interface RunbookInfo { path: string; title: string; steps: number; schedule: string | null }
export interface SloInfo { name: string; objective: number; period: string }

export interface InfraOverview {
  tools: InfraTool[];
  devcontainer: string | null;
  compose: ComposeFile[];
  manifests: ManifestSet[];
  deployManifests: string;
  iac: string[];
  environments: InfraEnvironment[];
  runbooks: RunbookInfo[];
  slos: SloInfo[];
  metrics: string | null;
  missing: Missing[];
  problems: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const list = <T>(v: unknown, f: (x: Obj) => T | null): T[] =>
  Array.isArray(v) ? v.flatMap((x) => { const r = isObj(x) ? f(x) : null; return r ? [r] : []; }) : [];

const KINDS: readonly ManifestKind[] = ["kubernetes", "kustomize", "helm", "delonix"];
const MISSING: readonly Missing[] = ["devcontainer", "compose", "manifests", "environments", "runbooks", "slo", "metrics"];
const port = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v < 65536;

export function parseOverview(v: unknown): InfraOverview | null {
  if (!isObj(v) || !Array.isArray(v.tools)) return null;
  return {
    tools: list(v.tools, (t) => (str(t.name) ? { name: t.name as string, path: str(t.path) } : null)),
    devcontainer: str(v.devcontainer),
    compose: list(v.compose, (c) => (str(c.path) ? { path: c.path as string, services: strs(c.services), ports: Array.isArray(c.ports) ? c.ports.filter(port) : [] } : null)),
    manifests: list(v.manifests, (m) => {
      const kind = KINDS.find((k) => k === m.kind);
      if (!str(m.dir) || !kind) return null;
      return {
        dir: m.dir as string, kind, files: strs(m.files), deploy: m.deploy === true,
        resources: list(m.resources, (r) => (str(r.kind) ? { apiVersion: str(r.apiVersion) ?? "", kind: r.kind as string, name: str(r.name) ?? "", namespace: str(r.namespace) } : null)),
      };
    }),
    deployManifests: str(v.deployManifests) ?? "deploy/k8s",
    iac: strs(v.iac),
    environments: list(v.environments, (e) => (str(e.name) ? { name: e.name as string, iac: str(e.iac), iacFound: e.iacFound === true, vaultPath: str(e.vaultPath) } : null)),
    runbooks: list(v.runbooks, (r) => (str(r.path) ? { path: r.path as string, title: str(r.title) ?? (r.path as string), steps: typeof r.steps === "number" ? r.steps : 0, schedule: str(r.schedule) } : null)),
    slos: list(v.slos, (s) => (str(s.name) && typeof s.objective === "number" ? { name: s.name as string, objective: s.objective, period: str(s.period) ?? "30d" } : null)),
    metrics: str(v.metrics),
    missing: strs(v.missing).filter((m): m is Missing => (MISSING as readonly string[]).includes(m)),
    problems: strs(v.problems),
  };
}

/** A ferramenta está no PATH? */
export const hasTool = (o: InfraOverview, name: string): boolean => o.tools.some((t) => t.name === name && !!t.path);

/** Os nomes dos workloads que o projecto declara (Deployments, StatefulSets, DaemonSets e os do Delonix), sem repetidos:
 *  o que a vista de cada ambiente procura no cluster. */
export function workloads(o: InfraOverview): string[] {
  const kinds = new Set(["Deployment", "StatefulSet", "DaemonSet", "Container", "Application", "Stack"]);
  const out: string[] = [];
  for (const m of o.manifests) for (const r of m.resources) if (kinds.has(r.kind) && r.name && !out.includes(r.name)) out.push(r.name);
  return out;
}
