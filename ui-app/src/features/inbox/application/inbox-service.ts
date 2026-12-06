/* ═════════ feature `inbox` — caso de uso: a caixa «Precisa de ti» (fase 6) ═════════
   Junta, sempre que um dono muda (e de tempos a tempos, para os silêncios dos agentes), o que espera pela pessoa;
   lembra o que ela já viu e o que tirou da caixa; e, com a janela SEM foco e a preferência ligada, pede uma
   notificação do sistema pelo que chegou de novo — juntando o que chega quase ao mesmo tempo numa só. O que já
   estava à espera quando a app abriu não notifica. Abrir um item é pedir ao dono (a conversa, o terminal do agente,
   o cartão das worktrees, o painel de integração). Sem DOM, sem window. */

import { arrivals, blocking, buildInbox, notification, type InboxItem } from "../domain/inbox";
import type { ActionsPort, CopyPort, FocusPort, NotifierPort, SettingsPort, SourcesPort } from "./ports";

export interface InboxDeps {
  sources: SourcesPort;
  actions: ActionsPort;
  focus: FocusPort;
  notifier: NotifierPort;
  settings: SettingsPort;
  copy: CopyPort;
  now(): number;
  later(ms: number, f: () => void): void;
}

/** O que chega dentro deste tempo vai na mesma notificação. */
export const COALESCE_MS = 1500;

export function makeInbox(d: InboxDeps) {
  const seen = new Map<string, number>();
  const dismissed = new Set<string>();
  const firstAt = new Map<string, number>();
  let known: Set<string> | null = null;
  let current: InboxItem[] = [];
  let pending: InboxItem[] = [];
  let flushing = false;
  const listeners = new Set<() => void>();
  const changed = (): void => listeners.forEach((f) => f());

  function compute(): InboxItem[] {
    const codev = d.sources.codev();
    // a conversa à vista é vista: o turno dela não volta a aparecer quando se troca para outra
    for (const c of codev) if (c.selected && c.ended !== null) seen.set(`codev:${c.id}`, Math.max(seen.get(`codev:${c.id}`) ?? 0, c.ended));
    return buildInbox({ codev, agents: d.sources.agents(), worktrees: d.sources.worktrees(), stops: d.sources.stops(), now: d.now(), seen }).filter((i) => !dismissed.has(i.id));
  }

  function flush(): void {
    flushing = false;
    const ids = new Set(current.map((i) => i.id));
    // só o que ainda espera, e só se a pessoa continua noutra janela
    const still = pending.filter((i) => ids.has(i.id));
    pending = [];
    if (!still.length || d.focus.focused() || !d.settings.notifyOn()) return;
    const n = notification(still, d.copy.reason, d.copy.many);
    if (n) void d.notifier.notify(n.title, n.body).catch(() => false);
  }

  function refresh(): void {
    const items = compute();
    const now = d.now();
    const ids = new Set(items.map((i) => i.id));
    for (const id of [...firstAt.keys()]) if (!ids.has(id)) firstAt.delete(id);
    for (const i of items) if (!firstAt.has(i.id)) firstAt.set(i.id, now);
    const fresh = known ? arrivals(known, items) : [];
    known = ids;
    const same = items.length === current.length && items.every((x, k) => x.id === current[k].id);
    current = items;
    if (fresh.length && d.settings.notifyOn() && !d.focus.focused()) {
      pending.push(...fresh);
      if (!flushing) {
        flushing = true;
        d.later(COALESCE_MS, flush);
      }
    }
    if (!same) changed();
  }

  const find = (id: string): InboxItem | undefined => current.find((i) => i.id === id);
  const rest = (target: string): string => target.slice(target.indexOf(":") + 1);

  function open(id: string): void {
    const i = find(id);
    if (!i) return;
    const what = rest(i.target);
    if (i.target.startsWith("codev:")) {
      seen.set(i.target, d.now());
      d.actions.showCodev(Number(what));
    } else if (i.target.startsWith("agent:")) {
      seen.set(i.target, d.now());
      d.actions.openAgent(what);
    } else if (i.target.startsWith("worktree:")) d.actions.showWorktrees();
    else if (i.target.startsWith("autonomy:")) d.actions.openIntegration(what);
    refresh();
  }

  function dismiss(id: string): void {
    const i = find(id);
    if (!i || !i.dismissable) return;
    if (i.target.startsWith("codev:") || i.target.startsWith("agent:")) seen.set(i.target, d.now());
    else if (i.target.startsWith("autonomy:")) d.actions.clearStop(rest(i.target));
    else dismissed.add(i.id);
    refresh();
  }

  return {
    refresh,
    open,
    dismiss,
    /** Tira da caixa o que só se queria saber (turnos acabados, falhados, silêncios). */
    clearRead(): void {
      for (const i of [...current]) if (i.dismissable && !blocking(i.kind)) dismiss(i.id);
    },
    retry(id: string): void {
      const i = find(id);
      if (i?.kind === "worktree") d.actions.retryWorktree(rest(i.target));
    },
    cancel(id: string): void {
      const i = find(id);
      if (i?.kind === "worktree") d.actions.cancelWorktree(rest(i.target));
    },
    items: (): InboxItem[] => current,
    count: (): number => current.length,
    /** Quando apareceu na caixa (ms). */
    firstAt: (id: string): number => firstAt.get(id) ?? d.now(),
    notifyOn: (): boolean => d.settings.notifyOn(),
    setNotify(on: boolean): void {
      d.settings.setNotify(on);
      changed();
    },
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
}

export type Inbox = ReturnType<typeof makeInbox>;
