/* ═════════ dxtutor IDE — configuração persistida (ADR-0004, U4f) ═════════
   Guarda e restaura no `localStorage` (`dx2.cfg`) o modo de autonomia, o provedor activo,
   o limiar, o tema, o encaminhamento por papel e o estado (ligado/modelo) de cada
   provedor. Era o `save`/`loadCfg` do app.ts. Os valores com dono passam pelos stores
   (emitem os seus eventos no bus); os catálogos que ainda são do monólito (`MODES`,
   `THEMES`, `ROUTE`) lêem-se pela fachada `G`. */

import { agentStore } from "./agent";
import { layoutStore } from "./layout";
import { LS } from "./storage";
import { services } from "../services";

interface SavedConfig {
  MODE?: string;
  ACTIVE?: string;
  THRESH?: number;
  THEME?: string;
  ROUTE?: Record<string, string>;
  prov?: Record<string, { on?: boolean; model?: string; ep?: string }>;
}
/* os modos e o routing são do features/codev.ts, que avalia depois deste store: pelo registo, no acto (ADR-0004, U7j) */
const codev = () => services.codev!;

/* o endereço de origem de cada fornecedor, lido antes da primeira mudança: só se grava o que a pessoa mudou, para uma
   versão nova poder mudar os outros. O do gateway é o da política e nunca se grava. */
const originalEp: Record<string, string> = {};
const original = (k: string): string => (originalEp[k] ??= agentStore.providers[k].ep ?? "");
const ownEp = (k: string): { ep?: string } => {
  const ep = agentStore.providers[k].ep;
  return k !== "gateway" && ep && ep !== original(k) ? { ep } : {};
};

/* sem esquema o pedido falha: o Ollama fala http, os outros https */
const withScheme = (k: string, v: string): string =>
  !v || /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `${k === "ollama" ? "http" : "https"}://${v}`;

/** Repõe um endereço guardado fora daqui (o do Ollama vive no providers.json); vazio é o de origem. Não grava. */
export function restoreEndpoint(k: string, saved: string): void {
  const fallback = original(k);
  agentStore.providers[k].ep = saved.trim() || fallback;
  agentStore.providerChanged(k);
}

/** Muda e grava o endereço do servidor de um fornecedor; vazio volta ao de origem. Devolve o que ficou. */
export function setEndpoint(k: string, value: string): string {
  const fallback = original(k);
  const ep = withScheme(k, value.trim().replace(/\/+$/, "")) || fallback;
  agentStore.providers[k].ep = ep;
  save();
  agentStore.providerChanged(k);
  return ep;
}

export function save(): void {
  const PROV = agentStore.providers;
  LS.set("cfg", {
    MODE: agentStore.mode,
    ACTIVE: agentStore.provider,
    THRESH: agentStore.threshold,
    THEME: layoutStore.theme,
    ROUTE: codev().ROUTE,
    prov: Object.fromEntries(Object.entries(PROV).map(([k, p]) => [k, { on: p.on, model: p.model, ...ownEp(k) }])),
  });
}

export function loadCfg(): void {
  const c = LS.get<SavedConfig | null>("cfg", null);
  if (!c) return;
  const PROV = agentStore.providers;
  if (c.MODE && codev().MODES[c.MODE]) agentStore.mode = c.MODE;
  if (c.ACTIVE && PROV[c.ACTIVE]) agentStore.provider = c.ACTIVE;
  if (c.THRESH) agentStore.threshold = c.THRESH;
  if (c.THEME && services.theme!.THEMES[c.THEME]) layoutStore.theme = c.THEME;
  Object.keys(codev().ROUTE).forEach((r) => {
    if (c.ROUTE && PROV[c.ROUTE[r]]) codev().ROUTE[r] = c.ROUTE[r];
  });
  Object.keys(PROV).forEach((k) => {
    original(k);
    const saved = c.prov && c.prov[k];
    if (saved) {
      PROV[k].on = !!saved.on;
      if (saved.model) PROV[k].model = saved.model;
      if (saved.ep && k !== "gateway") PROV[k].ep = saved.ep;
    }
  });
}

Object.assign(window, { save });
