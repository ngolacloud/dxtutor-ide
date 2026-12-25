/* ═══════════ feature `deploy` — domain: the shapes of `tutor_platform::deploy` (r23 F4c2, D01–D04) ═══════════
   serde camelCase. No secret value is in any of them (the Secrets are names). PURE. */
export type GateStatus = "ok" | "failed" | "not_installed" | "not_connected" | "skipped" | "warning";
export interface Gate { id: string; status: GateStatus; summary: string; detail: string; hint: string | null }
export interface Identity { git: string; cluster: string | null; vault: string | null }
export interface DeployPlan {
  id: string; env: string; context: string; namespace: string; version: string; subject: string; issue: string | null;
  identity: Identity; manifests: string[]; deployments: string[]; images: string[];
  /** the Secret objects NOT applied: the cluster reads them from Vault */
  secretsFromVault: string[];
  gates: Gate[]; strategy: string; blockers: string[]; waivable: string[]; commands: string[]; approver: string | null; notes: string;
  /** the `secret-check` a person may run (ADR-0015 O6b): its Secrets and its exact commands; null when there is nothing to check */
  secretCheck?: { secrets: string[]; commands: string[] } | null;
}
export interface DeployRecord {
  id: number; env: string; context: string; namespace: string; version: string; issue: string | null; actor: string; approver: string | null;
  at: number; ok: boolean; failedStep: string | null; waivers: string; gates: string; reason: string | null;
}
/* ── the canary (NOTAS-r23 point 4): by replicas, the only split plain Kubernetes offers ── */
export interface CanaryWorkload {
  deployment: string; canary: string; stableReplicas: number; canaryReplicas: number;
  /** the share of the pods it really gets, not the one that was asked for */
  share: number;
  /** the Service that already fronts the workload and will send the canary its share */
  service: string;
  /** the canary manifest, as it will be applied */
  doc: string;
}
export interface CanaryRefusal { deployment: string; code: "no-stable" | "no-service" | "share-too-big" | "other-namespace" | "name-taken" | "bad-manifest" | string; why: string }
export interface CanaryPlan {
  planId: string; env: string; context: string; namespace: string; version: string;
  askedShare: number; analysisPeriod: string;
  workloads: CanaryWorkload[]; refusals: CanaryRefusal[];
  /** what the manifests hold besides Deployments: it only goes out on promote */
  notCanaried: string[]; commands: string[]; blocked: string | null;
}
export interface CanaryFound { canary: string; deployment: string; version: string; desired: number; ready: number; restarts: number; podStates: string[] }
export interface CanaryPoint { id: "pods" | "errors" | string; status: GateStatus; summary: string; detail: string }
export interface CanaryAnalysis {
  env: string; namespace: string; version: string; analysisPeriod: string;
  found: CanaryFound[]; points: CanaryPoint[];
  verdict: "healthy" | "degraded" | "unknown" | "none" | string;
  blockers: string[]; waivable: string[];
  /** the exact command an abort would run (from the backend, never written here) */
  abortCommands: string[]; notes: string;
}

/* ── the blue-green (ADR-0015): the whole new version beside the one that serves, then the traffic moves at once ── */
/** How a workload's traffic moves: one label of the Services' selector, with its two values. */
export interface GreenSwitch { key: string; blue: string; green: string; services: string[] }
export interface GreenWorkload { deployment: string; green: string; replicas: number; switch: GreenSwitch; doc: string }
export interface GreenPlan {
  planId: string; env: string; context: string; namespace: string; version: string;
  workloads: GreenWorkload[]; refusals: CanaryRefusal[];
  /** what the manifests hold besides these Deployments: it only goes out on finish */
  notIncluded: string[]; commands: string[]; blocked: string | null;
}
export interface GreenFound { green: string; deployment: string; version: string; desired: number; ready: number; restarts: number; podStates: string[]; services: string[]; traffic: "blue" | "green" | "mixed" | string }
export interface GreenState {
  env: string; namespace: string; found: GreenFound[];
  /** waiting: the traffic is on the version that was serving; live: on the new one */
  phase: "none" | "waiting" | "live" | "mixed" | string;
  ready: boolean; points: CanaryPoint[];
  /** the exact commands of each next step (from the backend, never written here) */
  switchCommands: string[]; backCommands: string[]; finishCommands: string[]; discardCommands: string[];
}

/** Where a deploy goes, as the backend takes it. */
export interface TargetArg {
  env: string; context: string; namespace: string; kubeconfig?: string | null;
  stagingContext?: string | null; stagingNamespace?: string | null;
  vaultAddr?: string | null; vaultNamespace?: string | null; kvMount?: string | null;
}
