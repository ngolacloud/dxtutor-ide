/* ═════════ feature `runner` — adaptadores Tauri ═════════
   `run_plan` (o que a pasta diz sobre como corre), a sessão do devcontainer e o registo de auditoria. */

import { invoke, isDesktop, type Invoker } from "../../../platform/tauri/core";
import { devcontainerClient } from "../../../platform/tauri/devcontainer";
import { auditClient } from "../../../platform/tauri/audit";
import type { AuditPort, DevcontainerPort, PlanPort } from "../application/ports";
import { desktopApp } from "./legacy-bridge";

export const tauriPlan = (inv: Invoker = invoke): PlanPort => ({
  available: () => isDesktop() && desktopApp(),
  plan: (root) => inv<unknown>("run_plan", { root }),
});

export const tauriDevcontainer = (inv: Invoker = invoke): DevcontainerPort => {
  const c = devcontainerClient(inv);
  return { up: async (root) => { const r = await c.sessionUp(root); return { ok: r.ok, ran: r.ran, stderr: r.stderr }; } };
};

export const tauriAudit = (inv: Invoker = invoke): AuditPort => {
  const c = auditClient(inv);
  return { record: (root, e) => c.record(root, { feature: "run", ...e }) };
};
