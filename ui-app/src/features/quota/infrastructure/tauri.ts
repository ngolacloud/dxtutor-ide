/* ═════════ feature `quota` — adaptador Tauri ═════════
   `quota_status` (src-tauri/src/commands/llm_policy.rs). Sem `window` (o cliente tipado é que o toca). */
import { invoke, isDesktop, type Invoker } from "../../../platform/tauri/core";
import { parseSnapshots } from "../domain/quota";
import type { QuotaSourcePort } from "../application/ports";

export const desktop = (): boolean => isDesktop();

export const tauriQuota = (inv: Invoker = invoke, isDesk: () => boolean = desktop): QuotaSourcePort => ({
  read: async () => (isDesk() ? parseSnapshots(await inv<unknown>("quota_status")) : null),
});
