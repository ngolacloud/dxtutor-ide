/* ═══════════ Sessões — domínio: a árvore projecto → checkout → conversa/agente ═══════════
   A barra lateral «Sessions» mostra, da pasta aberta, cada projecto do workspace (H2), em cada um os checkouts
   onde se trabalha — a pasta principal (no ramo em uso) e as worktrees dos Co-Devs (fase 3 do Multi Co-Dev) e dos
   agentes externos — e, em cada checkout, as conversas do Co-Dev e os agentes que lá trabalham, com o estado e há
   quanto tempo. Aqui só se arruma o que os donos dizem (`services.codevWork`, `services.agents`, os projectos):
   quem é de que projecto e de que checkout, a ordem, o estado, o que ainda não se viu. PURO: sem DOM nem window. */

import { age, statusOf, type AgentRun, type AgentWorktree } from "../../agents/domain/agents";

/** O estado de uma conversa do Co-Dev. `idle`: aberta, sem nenhum turno ainda. */
export type CodevState = "idle" | "working" | "waiting" | "done" | "failed";

/** Uma conversa do Co-Dev aberta (uma sessão da faixa «Co-Devs»). */
export interface CodevInput {
  id: number;
  session: string | null;
  issue: string | null;
  /** o projecto do workspace (vazio ou `.`: o da raiz) */
  project: string;
  /** o pedido do último turno (o título, sem issue) */
  request: string;
  model: string;
  started: number | null;
  ended: number | null;
  state: CodevState;
  /** a que está à vista no painel do Co-Dev */
  selected: boolean;
  /** o nome da worktree em que trabalha (`null`: a pasta principal) */
  worktree: string | null;
  /** o que espera pela pessoa (fase 6, a caixa «Precisa de ti»): uma decisão, hunks por rever, ou nada */
  asks?: "decision" | "review" | null;
}

/** Uma issue à espera de que outra sessão feche. */
export interface QueuedInput {
  key: string;
  label: string;
  blockers: string[];
}

/** Uma worktree do Co-Dev (`codev_worktrees`). */
export interface CodevWorktreeInput {
  key: string;
  branch: string | null;
  path: string;
  project: string;
  /** alterações por commitar */
  dirty: number;
  /** o git ainda a lista, mas a pasta já não existe */
  gone: boolean;
}

export interface TreeInput {
  /** a pasta aberta (absoluta); `null`: nenhuma */
  root: string | null;
  /** o ramo da pasta principal (`""`: sem git) */
  branch: string;
  projects: Array<{ name: string; path: string }>;
  /** o projecto actual (`.`: a raiz) */
  current: string;
  codev: CodevInput[];
  queued: QueuedInput[];
  codevWorktrees: CodevWorktreeInput[];
  agents: AgentRun[];
  agentWorktrees: AgentWorktree[];
  now: number;
  /** quando cada item foi visto pela última vez (o id do item → ms) */
  seen: ReadonlyMap<string, number>;
}

export type ItemStatus = "idle" | "working" | "waiting" | "quiet" | "queued" | "done" | "failed";

export interface Item {
  /** `codev:<id>`, `agent:<id>` ou `queued:<rótulo>` */
  id: string;
  kind: "codev" | "agent" | "queued";
  title: string;
  /** o modelo, o agente, ou com quem choca */
  detail: string;
  /** «4m» desde que começou; vazio quando não se sabe */
  age: string;
  status: ItemStatus;
  selected: boolean;
  /** acabou depois da última vez que se viu */
  unread: boolean;
  /** o que o clique faz: a conversa (`id` da sessão da faixa) ou o terminal do agente */
  target: string;
}

export interface Checkout {
  /** `primary`, `codev:<nome>` ou `agent:<nome>` */
  id: string;
  kind: "primary" | "codev" | "agent";
  /** o ramo («main», «feature/dx-2-…», «agent/claude-code-1») */
  branch: string;
  path: string;
  items: Item[];
  /** uma worktree sem nada a trabalhar nela (guardada, ou deixada por um crash) */
  leftover: boolean;
  dirty: number;
  gone: boolean;
}

export interface Group {
  /** `.` para a raiz */
  path: string;
  name: string;
  current: boolean;
  checkouts: Checkout[];
  /** quantos itens trabalham ou esperam pela pessoa (o resumo de um projecto fechado) */
  active: number;
}

const ROOT = ".";
const norm = (p: string): string => (!p || p === "./" ? ROOT : p.replace(/^\.\//, "").replace(/\/+$/, "") || ROOT);
const base = (p: string): string => p.replace(/\/+$/, "").split("/").pop() || p;
const firstLine = (s: string, max = 60): string => {
  const l = (s.split("\n").find((x) => x.trim()) ?? "").trim();
  return l.length > max ? l.slice(0, max - 1) + "…" : l;
};

/** O projecto de uma pasta absoluta: o de caminho mais comprido que a contém (a raiz, senão). */
export function projectOfDir(root: string, dir: string, projects: Array<{ path: string }>): string {
  const r = root.replace(/\/+$/, "");
  let best = ROOT;
  for (const p of projects) {
    const path = norm(p.path);
    if (path === ROOT) continue;
    const abs = `${r}/${path}`;
    if ((dir === abs || dir.startsWith(abs + "/")) && path.length > (best === ROOT ? 0 : best.length)) best = path;
  }
  return best;
}

/** «DX-1 (apps/web)» → `apps/web`; «DX-1» → a raiz. */
export function projectOfLabel(label: string): string {
  const m = /\(([^()]+)\)\s*$/.exec(label);
  return m ? norm(m[1]) : ROOT;
}

const codevStatus = (s: CodevState): ItemStatus => s;
const finished = (s: ItemStatus): boolean => s === "done" || s === "failed";
const busy = (s: ItemStatus): boolean => s === "working" || s === "waiting" || s === "quiet";
/** A ordem dentro de um checkout: o que espera pela pessoa, o que trabalha, o resto; o mais recente à frente. */
const RANK: Record<ItemStatus, number> = { waiting: 0, working: 1, quiet: 2, queued: 3, idle: 4, failed: 5, done: 6 };

function codevItem(c: CodevInput, inp: TreeInput): { item: Item; ended: number | null } {
  const id = `codev:${c.id}`;
  const status = codevStatus(c.state);
  const title = c.issue ? `Co-Dev · ${c.issue}` : firstLine(c.request) || "Co-Dev";
  const seen = inp.seen.get(id) ?? 0;
  return {
    item: {
      id,
      kind: "codev",
      title,
      detail: c.model,
      age: c.started ? age(c.started, inp.now) : "",
      status,
      selected: c.selected,
      unread: finished(status) && !c.selected && c.ended !== null && c.ended > seen,
      target: String(c.id),
    },
    ended: c.ended,
  };
}

function agentItem(r: AgentRun, inp: TreeInput): Item {
  const id = `agent:${r.id}`;
  const status = statusOf(r, inp.now);
  const seen = inp.seen.get(id) ?? 0;
  return {
    id,
    kind: "agent",
    title: r.label,
    detail: r.exitedAt !== null && r.code !== null ? `exit ${r.code}` : r.agent,
    age: age(r.startedAt, inp.now),
    status,
    selected: false,
    unread: finished(status) && r.exitedAt !== null && r.exitedAt > seen,
    target: r.id,
  };
}

const sortItems = (items: Array<{ item: Item; at: number }>): Item[] =>
  items.sort((a, b) => RANK[a.item.status] - RANK[b.item.status] || b.at - a.at).map((x) => x.item);

/** A árvore da pasta aberta. Sem pasta, vazia. */
export function buildTree(inp: TreeInput): Group[] {
  if (!inp.root) return [];
  const root = inp.root;
  const projects = inp.projects.length ? inp.projects.map((p) => ({ name: p.name, path: norm(p.path) })) : [{ name: base(root), path: ROOT }];
  const known = new Set(projects.map((p) => p.path));
  const own = (p: string): string => (known.has(norm(p)) ? norm(p) : projects.some((x) => x.path === ROOT) ? ROOT : projects[0].path);
  const single = projects.length === 1;

  type Bucket = { checkout: Checkout; items: Array<{ item: Item; at: number }> };
  const groups = new Map<string, Map<string, Bucket>>();
  const bucket = (project: string, id: string, make: () => Checkout): Bucket => {
    const g = groups.get(project) ?? new Map<string, Bucket>();
    groups.set(project, g);
    let b = g.get(id);
    if (!b) {
      b = { checkout: make(), items: [] };
      g.set(id, b);
    }
    return b;
  };
  const primary = (project: string): Bucket =>
    bucket(project, "primary", () => ({ id: "primary", kind: "primary", branch: inp.branch, path: root, items: [], leftover: false, dirty: 0, gone: false }));

  const cwts = new Map(inp.codevWorktrees.map((w) => [w.key, w]));

  for (const c of inp.codev) {
    // uma conversa vazia (nunca correu, sem issue) ainda não é uma sessão
    if (c.state === "idle" && !c.issue && !c.session) continue;
    const project = single ? projects[0].path : own(c.project);
    const { item, ended } = codevItem(c, inp);
    const w = c.worktree ? cwts.get(c.worktree) : undefined;
    const b = c.worktree
      ? bucket(project, `codev:${c.worktree}`, () => ({ id: `codev:${c.worktree}`, kind: "codev", branch: w?.branch ?? c.worktree!, path: w?.path ?? "", items: [], leftover: false, dirty: w?.dirty ?? 0, gone: w?.gone ?? false }))
      : primary(project);
    b.items.push({ item, at: c.started ?? ended ?? 0 });
  }
  for (const q of inp.queued) {
    const project = single ? projects[0].path : own(projectOfLabel(q.label));
    const id = `queued:${q.label}`;
    primary(project).items.push({
      item: { id, kind: "queued", title: `Co-Dev · ${q.label}`, detail: q.blockers.join(", "), age: "", status: "queued", selected: false, unread: false, target: q.label },
      at: 0,
    });
  }
  for (const r of inp.agents) {
    // uma worktree de agente é do repositório inteiro: vai para a raiz; na pasta principal, o projecto da pasta onde corre
    const project = single ? projects[0].path : own(r.worktree ? ROOT : projectOfDir(root, r.cwd, projects));
    const item = agentItem(r, inp);
    const b = r.worktree
      ? bucket(project, `agent:${r.worktree.key}`, () => ({ id: `agent:${r.worktree!.key}`, kind: "agent", branch: r.worktree!.branch, path: r.worktree!.path, items: [], leftover: false, dirty: 0, gone: false }))
      : primary(project);
    b.items.push({ item, at: r.startedAt });
  }
  // as worktrees sem ninguém a trabalhar nelas
  for (const w of inp.codevWorktrees) {
    const project = single ? projects[0].path : own(w.project);
    const id = `codev:${w.key}`;
    if (groups.get(project)?.has(id)) continue;
    bucket(project, id, () => ({ id, kind: "codev", branch: w.branch ?? w.key, path: w.path, items: [], leftover: true, dirty: w.dirty, gone: w.gone }));
  }
  for (const w of inp.agentWorktrees) {
    const project = single ? projects[0].path : own(ROOT);
    const id = `agent:${w.key}`;
    if (groups.get(project)?.has(id)) continue;
    bucket(project, id, () => ({ id, kind: "agent", branch: w.branch, path: w.path, items: [], leftover: true, dirty: 0, gone: false }));
  }

  const current = norm(inp.current);
  return projects.map((p) => {
    // a pasta principal aparece sempre no projecto actual (é onde uma conversa nova trabalha)
    if (p.path === current || single) primary(p.path);
    const buckets = [...(groups.get(p.path)?.values() ?? [])];
    const checkouts = buckets
      .map((b) => ({ ...b.checkout, items: sortItems(b.items) }))
      .sort((a, b) => Number(a.kind !== "primary") - Number(b.kind !== "primary") || Number(a.leftover) - Number(b.leftover) || a.branch.localeCompare(b.branch));
    const active = checkouts.reduce((n, c) => n + c.items.filter((i) => busy(i.status)).length, 0);
    return { path: p.path, name: p.name, current: p.path === current, checkouts, active };
  });
}

/** Quantos itens esperam pela pessoa (o contador da barra de actividade). */
export function waitingCount(groups: Group[]): number {
  return groups.reduce((n, g) => n + g.checkouts.reduce((m, c) => m + c.items.filter((i) => i.status === "waiting").length, 0), 0);
}

/** Algum item trabalha (a idade anda: a vista redesenha-se a cada segundo). */
export function anyLive(groups: Group[]): boolean {
  return groups.some((g) => g.checkouts.some((c) => c.items.some((i) => busy(i.status))));
}
