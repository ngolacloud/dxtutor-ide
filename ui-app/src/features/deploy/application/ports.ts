/* ═══════════ feature `deploy` — application ports (r23 F4c2) ═══════════ */
import type { CanaryAnalysis, CanaryPlan, DeployPlan, DeployRecord, GreenPlan, GreenState, TargetArg } from "../domain/types";

export interface DeployPort {
  plan(root: string, target: TargetArg): Promise<DeployPlan>;
  /** production: `confirm` = "production" and a reason — checked in Rust */
  rollout(root: string, planId: string, confirm: string | null, reason: string | null, waivers: Array<{ gate: string; reason: string }>): Promise<DeployRecord>;
  /** runs the plan's `secret-check` in the cluster; the plan comes back with its answer. Production: a reason, checked in Rust */
  secretCheck(root: string, planId: string, reason: string | null): Promise<DeployPlan>;
  records(root: string, shas: string[] | null): Promise<DeployRecord[]>;
  onOutput(f: (planId: string, line: string) => void): void;
  /* the canary (NOTAS-r23 point 4) */
  canaryPlan(planId: string, share: number, period: string): Promise<CanaryPlan>;
  canaryStart(root: string, planId: string, share: number, period: string, reason: string | null, waivers: Array<{ gate: string; reason: string }>): Promise<CanaryPlan>;
  canaryStatus(root: string, target: TargetArg, version: string, period: string, deployments: string[]): Promise<CanaryAnalysis>;
  canaryPromote(root: string, planId: string, period: string, confirm: string | null, reason: string | null, waivers: Array<{ gate: string; reason: string }>, canaryWaivers: Array<{ gate: string; reason: string }>): Promise<DeployRecord>;
  canaryAbort(root: string, target: TargetArg, version: string, reason: string | null): Promise<string[]>;
  /* the blue-green (ADR-0015) */
  greenPlan(planId: string): Promise<GreenPlan>;
  greenStart(root: string, planId: string, reason: string | null, waivers: Array<{ gate: string; reason: string }>): Promise<GreenPlan>;
  greenStatus(root: string, target: TargetArg, period: string, deployments: string[]): Promise<GreenState>;
  greenSwitch(root: string, planId: string, confirm: string | null, reason: string | null, waivers: Array<{ gate: string; reason: string }>): Promise<void>;
  /** the Services that went back; no plan behind it: going back never waits for a gate */
  greenBack(root: string, target: TargetArg, reason: string | null): Promise<string[]>;
  greenFinish(root: string, planId: string, confirm: string | null, reason: string | null, waivers: Array<{ gate: string; reason: string }>): Promise<DeployRecord>;
  greenDiscard(root: string, target: TargetArg, reason: string | null): Promise<string[]>;
}

export interface ApprovalRequest { title: string; command: string; scope?: string; destructive?: boolean; reasonRequired?: boolean; confirmText?: string }
export interface ApprovalDecision { approved: boolean; reason: string; decidedAt: number }
export interface HumanPort {
  approve(r: ApprovalRequest): Promise<ApprovalDecision>;
  text(placeholder: string, initial?: string): Promise<string | null>;
  toast(message: string): void;
}

export interface WorldPort {
  root(): string | null;
  /** the environment's cluster (Environments), staging's for production, and the Vault the IDE points at */
  target(env: string): TargetArg;
  openTab(): void;
}
