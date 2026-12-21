/* ═══════════ feature `deploy` — domain: the wizard's pure rules (r23 F4c2) ═══════════
   The rule that blocks lives in Rust (`tutor_platform::deploy::blockers`, checked again at the rollout);
   this mirrors it only to enable the button and word the state. PURE. */
import type { CanaryAnalysis, CanaryFound, CanaryWorkload, DeployPlan, Gate, GreenFound, GreenState, GreenWorkload } from "./types";

export const STEPS = ["target", "identity", "secrets", "preflight", "strategy", "approve", "rollout", "record"] as const;
export type Step = (typeof STEPS)[number];

/** The checks of the Secrets step; the rest are the Preflight's. */
export const SECRET_GATES = new Set(["secrets", "secret-check"]);
/** The checks a step of its own shows: the version with the Target, the credentials with the Identity. */
export const STEP_GATES: Record<string, Step> = { version: "target", credentials: "identity" };
export const preflightGates = (p: DeployPlan): Gate[] => p.gates.filter((g) => !SECRET_GATES.has(g.id) && !(g.id in STEP_GATES));
export const secretGates = (p: DeployPlan): Gate[] => p.gates.filter((g) => SECRET_GATES.has(g.id));
export const stepGates = (p: DeployPlan, step: Step): Gate[] => p.gates.filter((g) => STEP_GATES[g.id] === step);

/** What still blocks, with the waivers given (the backend decides; this only enables the button). */
export const stillBlocking = (p: DeployPlan, waived: Record<string, string>): string[] =>
  p.blockers.filter((b) => !(p.waivable.includes(b) && (waived[b] ?? "").trim().length >= 3));

/** A gate's state in a step: ok, warn (not verified, not blocking), blocked, waived. */
export function gateTone(p: DeployPlan, g: Gate, waived: Record<string, string>): "ok" | "warn" | "blocked" | "waived" | "skip" {
  if (g.status === "ok") return "ok";
  if (g.status === "skipped") return "skip";
  if (p.blockers.includes(g.id)) return (waived[g.id] ?? "").trim().length >= 3 && p.waivable.includes(g.id) ? "waived" : "blocked";
  return "warn";
}

/** A step's tone: blocked if any of its gates blocks. */
export function stepTone(p: DeployPlan | null, step: Step, waived: Record<string, string>): "ok" | "warn" | "blocked" | "todo" {
  if (!p) return "todo";
  const gates = step === "target" ? p.gates.filter((g) => g.id === "version") : step === "secrets" ? secretGates(p) : step === "preflight" ? preflightGates(p) : [];
  const tones = gates.map((g) => gateTone(p, g, waived));
  return tones.includes("blocked") ? "blocked" : tones.includes("warn") ? "warn" : "ok";
}

export const short = (sha: string): string => sha.slice(0, 10);

/* ── the canary's pure bits (NOTAS-r23 point 4). The rule lives in `deploy::canary::may_promote`, asked
   again in Rust at the promote; this only enables the button and words the state. ── */

/** The shares the backend accepts (percent of the stable pods). */
export const SHARES = [10, 25, 50] as const;
/** How far back the analysis looks. */
export const PERIODS = ["5m", "15m", "1h"] as const;

export const pct = (x: number): string => `${Math.round(x * 100)}%`;

/** «1 of 5 pods (20% of the traffic), behind the Service web» */
export const workloadShare = (w: CanaryWorkload): string =>
  `${w.canaryReplicas} / ${w.stableReplicas + w.canaryReplicas} · ${pct(w.share)}`;

export const foundLine = (f: CanaryFound): string =>
  `${f.canary}: ${f.ready}/${f.desired}${f.restarts ? ` · ${f.restarts} restart(s)` : ""}${f.podStates.length ? ` · ${f.podStates.join(", ")}` : ""}`;

/** What still holds the promote with these waivers (a waiver needs a reason, and must be allowed). */
export const canaryBlocking = (a: CanaryAnalysis | null, waived: Record<string, string>): string[] =>
  !a || !a.found.length ? ["none"] : a.blockers.filter((b) => !(a.waivable.includes(b) && (waived[b] ?? "").trim().length >= 3));

/* ── the blue-green's pure bits (ADR-0015). The rules live in `deploy::green` (`may_switch`, `may_finish`, `discard`),
   asked again in Rust at each step; these only enable the buttons. ── */
export const STRATEGIES = ["rolling", "canary", "blue-green"] as const;
export type Strategy = (typeof STRATEGIES)[number];

/** «web-dxt-green · 3 · web (app)» : the side, its pods, the Services that will move and by which label. */
export const greenWorkloadLine = (w: GreenWorkload): string => `${w.green} · ${w.replicas} · ${w.switch.services.join(", ")} (${w.switch.key})`;
export const greenFoundLine = (f: GreenFound): string =>
  `${f.green}: ${f.ready}/${f.desired}${f.restarts ? ` · ${f.restarts} restart(s)` : ""}${f.podStates.length ? ` · ${f.podStates.join(", ")}` : ""}`;

/** A green side of another version: it is discarded, never switched to. */
export const greenOther = (s: GreenState, version: string): string | null => s.found.find((f) => !version.startsWith(f.version))?.version ?? null;
export const greenCan = (s: GreenState | null, version: string): { start: boolean; switch: boolean; back: boolean; finish: boolean; discard: boolean } => {
  const phase = s?.phase ?? "none", mine = !!s && s.found.length > 0 && s.ready && !greenOther(s, version);
  return { start: phase === "none", switch: mine && (phase === "waiting" || phase === "mixed"), back: phase === "live" || phase === "mixed", finish: mine && phase === "live", discard: phase === "waiting" };
};
