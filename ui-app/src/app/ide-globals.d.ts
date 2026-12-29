/* ═════════ os tipos dos comandos, dos menus e da barra de actividade ═════════
   Nasceram no topo do app.ts (ADR-0004, U4j5). Já não há aqui nomes livres: o que se lê vem por import (U7p27 do
   ADR-0011). O `claude` do window é o do anfitrião de demonstração, que o põe lá. */
import type { Sampler } from "./store/agent";
export interface AppAct { ic: string; pane?: string; title: string; run?: () => void; menu?: (btn: HTMLElement) => void; spacer?: number; sep?: number; acc?: number; badge?: string; accBadge?: number }
export interface AppMenuItem { l?: string; k?: string; act?: () => unknown; sub?: AppMenuItem[]; sep?: boolean | number; on?: boolean | number; check?: boolean }
export type AppCmd = [string, string, () => unknown];
export interface AppMenu { t: string; items: AppMenuItem[] }
declare global {
  interface Window { claude?: { use: (k: string) => Promise<Sampler | null> } }
}
