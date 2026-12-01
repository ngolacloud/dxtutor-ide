/* ═════════ feature `infra` — adaptador Tauri do painel do projecto (I1) ═════════
   `infra_overview(root)`: o que a pasta aberta declara (só leitura; `tutor_platform::infra`). */

import { invoke, type Invoker } from "../../../platform/tauri/core";
import { parseOverview, type InfraOverview } from "../domain/overview";

export const tauriInfraOverview = (inv: Invoker = invoke) => ({
  /** null = a resposta não tem a forma esperada */
  read: async (root: string): Promise<InfraOverview | null> => parseOverview(await inv<unknown>("infra_overview", { root })),
});
