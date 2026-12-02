/* ═════════ feature `infra` — caso de uso: o painel do projecto aberto (I2) ═════════
   Lê o que a pasta declara (`infra_overview`), os contextos do kubeconfig (só se o `kubectl` está no PATH) e o estado
   de cada ambiente que tem contexto e namespace — a primeira vez que o painel se mostra com esta pasta, ao mudar um alvo
   e no «Refresh»; nunca sozinho e nunca a escrever no cluster (abrir uma pasta sem abrir o Infra não lê nada). Os alvos guardam-se por pasta e passam ao estado dos ambientes (o deploy guiado e a
   observabilidade lêem-nos de lá). Uma resposta de uma pasta anterior nunca pinta a de agora. */

import type { EnvState } from "../domain/types";
import { hasTool, type InfraOverview } from "../domain/overview";
import { ENV_NAMES, remember, suggestNamespace, targetsOf, type EnvName, type IncidentInfo, type Target, type TargetMemory, type Targets } from "../domain/project-panel";
import type { EnvTarget } from "./ports";

export interface KubeContexts { list: string[]; current: string | null }

export interface ProjectPanelPorts {
  overview: { read(root: string): Promise<InfraOverview | null> };
  /** os contextos do kubeconfig (`kubectl config get-contexts -o name`); null = não há como (browser) */
  contexts: () => (() => Promise<KubeContexts>) | null;
  /** o estado de um ambiente no cluster (`kubectl get`, só leitura); null = não há como */
  cluster: () => { read(t: EnvTarget): Promise<EnvState | null> } | null;
  memory: { get(): TargetMemory; set(v: TargetMemory): void };
  /** os incidentes locais do projecto (`incident_list`, só leitura; I3) */
  incidents: { list(root: string): Promise<IncidentInfo[]> };
  /** passa os alvos e o estado lido ao estado dos ambientes (ENVX), que o deploy e a observabilidade lêem */
  publish(t: Targets, st: Partial<Record<EnvName, EnvState | null>>): void;
}

export interface EnvRead { loading: boolean; done: boolean; st: EnvState | null; error: string }

export interface ProjectPanelState {
  root: string | null;
  loading: boolean;
  overview: InfraOverview | null;
  error: string;
  contexts: { loading: boolean; list: string[]; current: string | null; error: string } | null;
  targets: Targets;
  suggestedNs: string;
  envs: Record<EnvName, EnvRead>;
  /** os incidentes (null = ainda não lidos) */
  incidents: { list: IncidentInfo[]; error: string } | null;
}

const blankRead = (): EnvRead => ({ loading: false, done: false, st: null, error: "" });
const blankTargets = (): Targets => ({ staging: { ctx: "", ns: "" }, production: { ctx: "", ns: "" } });
const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function makeProjectPanel(p: ProjectPanelPorts) {
  let s: ProjectPanelState = { root: null, loading: false, overview: null, error: "", contexts: null, targets: blankTargets(), suggestedNs: "", envs: { staging: blankRead(), production: blankRead() }, incidents: null };
  let gen = 0, requested = false;
  const subs = new Set<() => void>();
  const emit = (): void => { for (const f of subs) f(); };
  const publish = (): void => p.publish(s.targets, Object.fromEntries(ENV_NAMES.map((e) => [e, s.envs[e].st])));

  async function readEnv(env: EnvName, g: number): Promise<void> {
    const t: Target = s.targets[env], c = p.cluster();
    if (!t.ctx || !t.ns || !c) { s.envs[env] = blankRead(); return; }
    s.envs[env] = { ...s.envs[env], loading: true, error: "" };
    emit();
    let r: EnvRead;
    try { r = { loading: false, done: true, st: await c.read({ env, ctx: t.ctx, ns: t.ns }), error: "" }; }
    catch (e) { r = { loading: false, done: true, st: null, error: msg(e) }; }
    if (g !== gen || s.targets[env].ctx !== t.ctx || s.targets[env].ns !== t.ns) return;
    s.envs[env] = r;
    publish();
    emit();
  }

  async function readContexts(g: number): Promise<void> {
    const f = p.contexts();
    if (!f || !s.overview || !hasTool(s.overview, "kubectl")) { s.contexts = null; return; }
    s.contexts = { loading: true, list: s.contexts?.list ?? [], current: s.contexts?.current ?? null, error: "" };
    emit();
    try {
      const r = await f();
      if (g === gen) s.contexts = { loading: false, list: r.list, current: r.current, error: "" };
    } catch (e) {
      if (g === gen) s.contexts = { loading: false, list: [], current: null, error: msg(e) };
    }
    if (g === gen) emit();
  }

  async function readIncidents(g: number, root: string): Promise<void> {
    let r: { list: IncidentInfo[]; error: string };
    try { r = { list: await p.incidents.list(root), error: "" }; } catch (e) { r = { list: [], error: msg(e) }; }
    if (g !== gen) return;
    s.incidents = r;
    emit();
  }

  async function load(g: number, root: string): Promise<void> {
    s.loading = true; s.error = "";
    emit();
    let o: InfraOverview | null = null, err = "";
    try { o = await p.overview.read(root); if (!o) err = "unreadable"; } catch (e) { err = msg(e); }
    if (g !== gen) return;
    s.loading = false; s.overview = o; s.error = err; s.suggestedNs = suggestNamespace(o, root);
    emit();
    await Promise.all([readContexts(g), readIncidents(g, root), ...ENV_NAMES.map((e) => readEnv(e, g))]);
  }

  return {
    state: (): ProjectPanelState => s,
    subscribe(f: () => void): () => void { subs.add(f); return () => subs.delete(f); },
    /** a pasta aberta mudou (null = nenhuma): os alvos dela passam já ao ENVX; o resto lê-se quando o painel se mostra */
    open(root: string | null): void {
      ++gen; requested = false;
      s = { root, loading: false, overview: null, error: "", contexts: null, targets: root ? targetsOf(p.memory.get(), root) : blankTargets(), suggestedNs: "", envs: { staging: blankRead(), production: blankRead() }, incidents: null };
      publish();
      emit();
    },
    /** o painel mostrou-se: lê a pasta se ainda não a leu */
    ensure(): Promise<void> {
      if (!s.root || requested) return Promise.resolve();
      requested = true;
      return load(gen, s.root);
    },
    /** lê outra vez o que o projecto declara, os contextos e os ambientes */
    refresh(): Promise<void> {
      if (!s.root) return Promise.resolve();
      requested = true;
      return load(++gen, s.root);
    },
    /** escolhe o contexto ou o namespace de um ambiente desta pasta; com contexto e sem namespace, usa a sugestão */
    setTarget(env: EnvName, field: keyof Target, value: string): Promise<void> {
      if (!s.root) return Promise.resolve();
      const t = { ...s.targets[env], [field]: value.trim() };
      if (field === "ctx" && t.ctx && !t.ns) t.ns = s.suggestedNs;
      s.targets = { ...s.targets, [env]: t };
      s.envs[env] = blankRead();
      p.memory.set(remember(p.memory.get(), s.root, s.targets));
      publish();
      emit();
      return readEnv(env, gen);
    },
    /** lê outra vez só um ambiente */
    refreshEnv(env: EnvName): Promise<void> { return readEnv(env, gen); },
  };
}

export type ProjectPanel = ReturnType<typeof makeProjectPanel>;
