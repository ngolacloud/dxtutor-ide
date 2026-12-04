/* Sessões — o caso de uso da barra lateral: junta o que os donos dizem numa árvore (`domain/tree.ts`) e guarda o
   que é só da vista — que projectos e checkouts estão abertos, o filtro «só o que está activo», e quando cada item
   foi visto (o que acabou depois disso aparece por ler). Não decide nada sobre as sessões: abrir uma conversa é do
   Co-Dev, abrir um agente é dos agentes. Sem DOM. */

import { buildTree, type Group, type Item } from "../domain/tree";
import type { AgentsPort, CodevWorkPort, WorkspacePort } from "./ports";

export interface SessionsDeps {
  codev?: CodevWorkPort;
  agents?: AgentsPort;
  workspace: WorkspacePort;
  now(): number;
}

export interface SessionsView {
  groups: Group[];
  /** o projecto (caminho) está aberto */
  groupOpen(path: string): boolean;
  /** o checkout (`<projecto>|<id>`) está aberto */
  checkoutOpen(key: string): boolean;
  activeOnly: boolean;
  canStartAgent: boolean;
}

const busy = (i: Item): boolean => i.status === "working" || i.status === "waiting" || i.status === "quiet" || i.status === "queued";

export function makeSessions(deps: SessionsDeps) {
  const seen = new Map<string, number>();
  const groupOverride = new Map<string, boolean>();
  const closedCheckouts = new Set<string>();
  let activeOnly = false;
  const listeners = new Set<() => void>();
  const changed = (): void => listeners.forEach((f) => f());

  deps.codev?.onChange(changed);
  deps.agents?.onChange(changed);
  deps.workspace.onChange(() => {
    groupOverride.clear();
    changed();
  });

  function view(): SessionsView {
    const now = deps.now();
    const codev = deps.codev?.slots() ?? [];
    // a conversa à vista vê-se: nunca fica por ler
    for (const c of codev) if (c.selected) seen.set(`codev:${c.id}`, now);
    let groups = buildTree({
      root: deps.workspace.root(),
      branch: deps.workspace.branch(),
      projects: deps.workspace.projects(),
      current: deps.workspace.current(),
      codev,
      queued: deps.codev?.queued() ?? [],
      codevWorktrees: deps.codev?.worktrees() ?? [],
      agents: deps.agents?.runs() ?? [],
      agentWorktrees: deps.agents?.leftovers() ?? [],
      now,
      seen,
    });
    if (activeOnly)
      groups = groups
        .map((g) => ({ ...g, checkouts: g.checkouts.map((c) => ({ ...c, items: c.items.filter((i) => busy(i) || i.unread) })).filter((c) => c.items.length || c.kind === "primary") }))
        .filter((g) => g.current || g.checkouts.some((c) => c.items.length));
    return {
      groups,
      groupOpen: (path) => groupOverride.get(path) ?? (groups.find((g) => g.path === path)?.current || (groups.find((g) => g.path === path)?.active ?? 0) > 0),
      checkoutOpen: (key) => !closedCheckouts.has(key),
      activeOnly,
      canStartAgent: !!deps.agents && !!deps.workspace.root(),
    };
  }

  /** Abre a conversa ou o agente de um item; deixa de estar por ler. */
  function open(item: Pick<Item, "id" | "kind" | "target">): void {
    seen.set(item.id, deps.now());
    if (item.kind === "codev") deps.codev?.show(Number(item.target));
    else if (item.kind === "agent") deps.agents?.open(item.target);
    changed();
  }

  /** O clique num projecto: um que não é o actual passa a sê-lo (e abre-se); o actual abre ou fecha. */
  function project(path: string): void {
    const v = view();
    const g = v.groups.find((x) => x.path === path);
    if (g && !g.current) {
      groupOverride.set(path, true);
      deps.workspace.select(path);
    } else groupOverride.set(path, !v.groupOpen(path));
    changed();
  }

  function checkout(key: string): void {
    if (closedCheckouts.has(key)) closedCheckouts.delete(key);
    else closedCheckouts.add(key);
    changed();
  }

  return {
    view,
    open,
    project,
    checkout,
    toggleActiveOnly(): void {
      activeOnly = !activeOnly;
      changed();
    },
    startAgent: (): Promise<void> => deps.agents?.start() ?? Promise.resolve(),
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
}

export type Sessions = ReturnType<typeof makeSessions>;
