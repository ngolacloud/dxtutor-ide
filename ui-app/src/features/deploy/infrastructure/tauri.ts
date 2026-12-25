/* ═════════ feature `deploy` — adaptador Tauri (r23 F4c2) ═════════
   `deploy_plan`/`deploy_rollout`/`deploy_secret_check`, os 5 `deploy_canary_*` (commands/deploy.rs), os 7 `deploy_green_*` (commands/deploy_green.rs), `deploy_records` (board.rs) e o
   evento `deploy://output`.
   Não toca em `window`. */
import { invoke, isDesktop, listen, type Invoker } from "../../../platform/tauri/core";
import type { DeployPort } from "../application/ports";
import type { CanaryAnalysis, CanaryPlan, DeployPlan, DeployRecord, GreenPlan, GreenState } from "../domain/types";

type Listen = (event: string, f: (payload: unknown) => void) => unknown;

export const tauriDeploy = (inv: Invoker = invoke, on: Listen = (e, f) => (isDesktop() ? listen(e, f) : null)): DeployPort => ({
  plan: (root, target) => inv<DeployPlan>("deploy_plan", { root, target }),
  rollout: (root, planId, confirm, reason, waivers) => inv<DeployRecord>("deploy_rollout", { root, planId, confirm, reason, waivers }),
  secretCheck: (root, planId, reason) => inv<DeployPlan>("deploy_secret_check", { root, planId, reason }),
  records: (root, shas) => inv<DeployRecord[]>("deploy_records", { root, shas }),
  canaryPlan: (planId, share, period) => inv<CanaryPlan>("deploy_canary_plan", { planId, share, period }),
  canaryStart: (root, planId, share, period, reason, waivers) => inv<CanaryPlan>("deploy_canary_start", { root, planId, share, period, reason, waivers }),
  canaryStatus: (root, target, version, period, deployments) => inv<CanaryAnalysis>("deploy_canary_status", { root, target, version, period, deployments }),
  canaryPromote: (root, planId, period, confirm, reason, waivers, canaryWaivers) => inv<DeployRecord>("deploy_canary_promote", { root, planId, period, confirm, reason, waivers, canaryWaivers }),
  canaryAbort: (root, target, version, reason) => inv<string[]>("deploy_canary_abort", { root, target, version, reason }),
  greenPlan: (planId) => inv<GreenPlan>("deploy_green_plan", { planId }),
  greenStart: (root, planId, reason, waivers) => inv<GreenPlan>("deploy_green_start", { root, planId, reason, waivers }),
  greenStatus: (root, target, period, deployments) => inv<GreenState>("deploy_green_status", { root, target, period, deployments }),
  greenSwitch: (root, planId, confirm, reason, waivers) => inv<void>("deploy_green_switch", { root, planId, confirm, reason, waivers }),
  greenBack: (root, target, reason) => inv<string[]>("deploy_green_back", { root, target, reason }),
  greenFinish: (root, planId, confirm, reason, waivers) => inv<DeployRecord>("deploy_green_finish", { root, planId, confirm, reason, waivers }),
  greenDiscard: (root, target, reason) => inv<string[]>("deploy_green_discard", { root, target, reason }),
  onOutput: (f) => {
    void on("deploy://output", (p) => {
      const e = p as { planId?: string; line?: string };
      if (e && typeof e.planId === "string" && typeof e.line === "string") f(e.planId, e.line);
    });
  },
});
