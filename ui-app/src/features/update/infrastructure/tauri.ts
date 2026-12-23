/* ═════════ feature `update` — adaptador Tauri ═════════
   `app_update_check`, `app_update_install` e o evento `update://progress` (src-tauri/src/commands/update.rs), e a
   auditoria pelo cliente partilhado. Sem `window` (os clientes tipados é que o tocam). */
import { invoke, isDesktop, listen, type Invoker } from "../../../platform/tauri/core";
import { auditClient } from "../../../platform/tauri/audit";
import { parseProgress, parseStatus } from "../domain/update";
import type { AuditPort, UpdateBackendPort } from "../application/ports";

export const desktop = (): boolean => isDesktop();

export const tauriUpdate = (
  inv: Invoker = invoke,
  isDesk: () => boolean = desktop,
  on: typeof listen = listen,
): UpdateBackendPort => ({
  check: async () => (isDesk() ? parseStatus(await inv<unknown>("app_update_check")) : null),
  install: () => inv<void>("app_update_install"),
  onProgress(f) {
    if (!isDesk()) return;
    void on("update://progress", (raw) => {
      const p = parseProgress(raw);
      if (p) f(p);
    });
  },
});

export const tauriAudit = (inv: Invoker = invoke): AuditPort => {
  const c = auditClient(inv);
  return { record: (root, e) => c.record(root, { feature: "update", ...e }) };
};
