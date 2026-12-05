/* ═════════ feature `quota` — caso de uso: manter as quotas frescas ═════════
   Lê o `quota_status` quando lhe pedem (arranque, fim de cada volta do Co-Dev, de minuto a minuto), uma leitura de
   cada vez — um pedido que chega com outra em curso repete-se UMA vez no fim, para não perder a resposta mais nova.
   Uma leitura que falha mantém o que já se sabia. */
import type { QuotaSnapshot } from "../domain/quota";
import type { QuotaDeps } from "./ports";

export interface QuotaService {
  refresh(): Promise<void>;
  snapshots(): QuotaSnapshot[];
  now(): number;
  onChange(f: () => void): () => void;
}

export function makeQuota(deps: QuotaDeps): QuotaService {
  let snaps: QuotaSnapshot[] = [];
  let busy: Promise<void> | null = null;
  let again = false;
  const subs = new Set<() => void>();
  const notify = (): void => subs.forEach((f) => f());

  const once = async (): Promise<void> => {
    try {
      const r = await deps.source.read();
      if (r) snaps = r;
    } catch {
      /* fica o que se sabia */
    }
    notify();
  };

  const refresh = (): Promise<void> => {
    if (busy) {
      again = true;
      return busy;
    }
    busy = (async () => {
      do {
        again = false;
        await once();
      } while (again);
      busy = null;
    })();
    return busy;
  };

  return {
    refresh,
    snapshots: () => snaps,
    now: deps.now,
    onChange(f) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}
