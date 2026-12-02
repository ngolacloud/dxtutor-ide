/* ═════════ feature `infra` — adaptador Tauri do painel do projecto (I1) ═════════
   `infra_overview(root)`: o que a pasta aberta declara (só leitura; `tutor_platform::infra`). */

import { invoke, type Invoker } from "../../../platform/tauri/core";
import { parseOverview, type InfraOverview } from "../domain/overview";
import type { IncidentInfo } from "../domain/project-panel";

export const tauriInfraOverview = (inv: Invoker = invoke) => ({
  /** null = a resposta não tem a forma esperada */
  read: async (root: string): Promise<InfraOverview | null> => parseOverview(await inv<unknown>("infra_overview", { root })),
});

/** `incident_list(root)`: os incidentes locais do projecto (os do Platform; só leitura). */
export const tauriIncidents = (inv: Invoker = invoke) => ({
  list: async (root: string): Promise<IncidentInfo[]> => {
    const v = await inv<unknown>("incident_list", { root });
    if (!Array.isArray(v)) return [];
    return v.flatMap((x) => {
      const o = x as Record<string, unknown>;
      return o && typeof o.id === "number" && typeof o.key === "string"
        ? [{ id: o.id, key: o.key, title: String(o.title ?? ""), severity: String(o.severity ?? ""), status: String(o.status ?? "") }]
        : [];
    });
  },
});
