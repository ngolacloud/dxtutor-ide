/* ═════════ feature `worktrees` — caso de uso: as worktrees a serem criadas (fase 5b) ═════════
   Quem cria uma worktree (o Co-Dev ou os agentes externos) diz `begin` antes do pedido; os passos chegam do
   backend (`event`) e o cartão mostra-os enquanto se trabalha noutras coisas. Se a criação falha, `fail` mostra o erro
   e espera pela pessoa: «Tentar outra vez» (true) ou «Cancelar» (false) — quem a criou volta a planear e só corre o
   que a pessoa aprovou. Uma criação acabada sai sozinha pouco depois — salvo se parte do setup falhou: fica até a
   pessoa a fechar (`dismiss`). Sem DOM, sem window. */

import { applyProgress, creationId, failed, finished, setupFailures, started, type Creation, type Owner, type ProgressEvent } from "../domain/progress";

export interface CreationsDeps {
  /** espera `ms` e chama `f` (o cartão de uma criação acabada sai sozinho) */
  later(ms: number, f: () => void): void;
}

/** Quanto tempo fica à vista uma criação acabada. */
export const DONE_MS = 1500;

export function makeCreations(d: CreationsDeps) {
  const all = new Map<string, Creation>();
  const waiting = new Map<string, (again: boolean) => void>();
  const listeners = new Set<() => void>();
  const changed = (): void => listeners.forEach((f) => f());

  function begin(owner: Owner, key: string, title: string, project?: string | null): void {
    const id = creationId(owner, key, project);
    all.set(id, started(owner, key, title, project ?? null, all.get(id)));
    changed();
  }

  /** Um passo dito pelo backend: só conta para uma criação que alguém começou e que ainda corre. */
  function event(e: ProgressEvent): void {
    const id = creationId(e.owner, e.key, e.project);
    const c = all.get(id);
    if (!c || c.status !== "running") return;
    all.set(id, applyProgress(c, e));
    changed();
  }

  /** A criação falhou: mostra o erro e espera pela pessoa. */
  function fail(owner: Owner, key: string, error: string, project?: string | null): Promise<boolean> {
    const id = creationId(owner, key, project);
    const c = all.get(id) ?? started(owner, key, key, project ?? null);
    all.set(id, failed(c, error));
    changed();
    waiting.get(id)?.(false);
    return new Promise((resolve) => waiting.set(id, resolve));
  }

  /** A resposta da pessoa a uma criação falhada; a criação sai do cartão (uma tentativa nova volta a `begin`). */
  function answer(id: string, again: boolean): void {
    const f = waiting.get(id);
    if (!f) return;
    waiting.delete(id);
    all.delete(id);
    changed();
    f(again);
  }

  function finish(owner: Owner, key: string, project?: string | null): void {
    const id = creationId(owner, key, project);
    const c = all.get(id);
    if (!c) return;
    const done = finished(c);
    all.set(id, done);
    changed();
    if (setupFailures(done).length) return;
    d.later(DONE_MS, () => {
      if (all.get(id) === done) {
        all.delete(id);
        changed();
      }
    });
  }

  return {
    begin,
    event,
    fail,
    finish,
    retry: (id: string): void => answer(id, true),
    cancel: (id: string): void => answer(id, false),
    /** fecha uma criação acabada (a que ficou por o setup ter falhado em parte) */
    dismiss(id: string): void {
      if (all.get(id)?.status !== "done") return;
      all.delete(id);
      changed();
    },
    list: (): Creation[] => [...all.values()],
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
}

export type Creations = ReturnType<typeof makeCreations>;
