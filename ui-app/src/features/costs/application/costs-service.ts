/* ═════════ feature `costs` — caso de uso: ler o período pedido ═════════
   A resposta de um pedido antigo (outro período, outra pasta) nunca substitui a do último. */
import { DAY, type AgentCosts, type Period } from "../domain/costs";

export interface CostsDeps {
  read(root: string, since: number): Promise<AgentCosts>;
  root(): string | null;
  now(): number;
}
export interface CostsState {
  period: Period;
  loading: boolean;
  error: string | null;
  folder: boolean;
  data: AgentCosts | null;
}

export function makeCosts(deps: CostsDeps, changed: () => void) {
  const s: CostsState = { period: 30, loading: false, error: null, folder: true, data: null };
  let asked = 0;
  async function refresh(): Promise<void> {
    const root = deps.root();
    const mine = ++asked;
    s.folder = !!root;
    s.error = null;
    s.loading = !!root;
    if (!root) s.data = null;
    changed();
    if (!root) return;
    try {
      const data = await deps.read(root, deps.now() - s.period * DAY);
      if (mine !== asked) return;
      s.data = data;
    } catch (e) {
      if (mine !== asked) return;
      s.data = null;
      s.error = e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e);
    }
    s.loading = false;
    changed();
  }
  return {
    state: (): Readonly<CostsState> => s,
    refresh,
    setPeriod: (p: Period): Promise<void> => { s.period = p; return refresh(); },
  };
}
