/* ═══════════ feature `scm` — domain: the commit that broke a test (ADR-0018 G4) ═══════════
   The shapes of `git_bisect_*` (tutor_eval::gitwork::bisect) and what the screen derives from them. PURE. */

import type { RefsSnapshot } from "./refs";

export interface BisectRequest { good: string; bad: string; runner: string; test: string }
export interface BisectCommit { sha: string; short: string; subject: string; author: string; time: number }
export interface BisectPlan { good: BisectCommit; bad: BisectCommit; commits: number; runs: number; commands: string[]; display: string }
export type BisectPhase = "checkBad" | "checkGood" | "search" | "done";
export type BisectVerdict = "good" | "bad" | "skip";
export type BisectOutcomeKind = "found" | "candidates" | "badPasses" | "badDidNotRun" | "goodFails";
export interface BisectTried { commit: BisectCommit; phase: BisectPhase; verdict: BisectVerdict; note: string; durationMs: number }
export interface BisectState { phase: BisectPhase; next: BisectCommit | null; left: number; tried: BisectTried[]; outcome: { kind: BisectOutcomeKind; commits: BisectCommit[] } | null }
export interface BisectRunner { id: string; dir: string; command: string; available: boolean; reason: string }

/** The error of a step whose search was stopped while its tests ran. */
export const STOPPED = "STOPPED";

/** What is missing before the search can be planned (a message key), or null. */
export function bisectBlocked(r: BisectRequest, runners: BisectRunner[]): "bisectNoRunner" | "bisectNeedGood" | "bisectNeedBad" | null {
  if (!runners.some((x) => x.id === r.runner && x.available)) return "bisectNoRunner";
  if (!r.good.trim()) return "bisectNeedGood";
  return r.bad.trim() ? null : "bisectNeedBad";
}

/** Names to offer for the two ends: the tags (the newest last in git's list, first here), then the branches. */
export function revSuggestions(refs: RefsSnapshot | null, max = 60): string[] {
  if (!refs) return [];
  return [...new Set([...refs.tags.map((t) => t.name).reverse(), ...refs.branches.map((b) => b.name)])].slice(0, max);
}

/** The good end was not confirmed: its test did not run there, so it stays the person's word. */
export const goodUnconfirmed = (s: BisectState): boolean => s.tried.some((x) => x.phase === "checkGood" && x.verdict === "skip");

/** What the Co-Dev is told about the culprit: the failure as the first bad commit showed it. */
export function culpritNote(s: BisectState): string {
  const sha = s.outcome?.kind === "found" ? s.outcome.commits[0]?.sha : undefined;
  const own = s.tried.find((x) => x.commit.sha === sha && x.verdict === "bad");
  return own?.note ?? s.tried.find((x) => x.verdict === "bad")?.note ?? "";
}

export const seconds = (ms: number): string => (ms < 10_000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000)));
