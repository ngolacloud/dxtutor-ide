/* ═════════ feature `scm` — domain: a pull request opened from the Source Control (UI phase 7b) ═════════
   The shapes the backend gives (`git_pr_plan`, `git_pr_create`, `git_ai_pr_message`) and what the form decides from
   them: the title it starts with, whether «Create» can go, and how a base is named. The rules themselves (which bases,
   the refusals, the exact commands, the push, the secret scan) are the backend's. PURE. */

/** A base the pull request can go into: the remote's default, a branch with an open pull request (a stack), or another
 *  remote branch the current one was built on. */
export interface PrBase { branch: string; kind: "default" | "stack" | "branch"; pr: number | null; ahead: number }
export interface PrCommit { hash: string; short: string; subject: string }
export interface OpenPr { number: number; url: string; title: string; head: string; base: string; draft: boolean }
export interface PrGh { installed: boolean; version: string; signedIn: boolean; notes: string }

export interface PrPlan {
  branch: string; head: string; remote: string; base: string; bases: PrBase[];
  commits: PrCommit[]; total: number; files: string[]; uncommitted: number;
  existing: OpenPr | null; gh: PrGh; commands: string[]; display: string;
}

export interface PrOpened { number: number; url: string; base: string; branch: string; head: string; masked: number; allowed: string | null }

export interface PrDraft {
  title: string; body: string; provider: string; model: string; commits: number; cut: boolean; template: boolean;
  inputTokens: number; outputTokens: number; costUsd: number | null;
}

/** The title the form starts with: the subject of a single commit; with several, nothing (the person or ✦ writes it). */
export function defaultTitle(p: PrPlan): string {
  return p.total === 1 && p.commits[0] ? p.commits[0].subject.trim() : "";
}

/** Why «Create pull request» cannot go now (a message key), or null when it can. */
export type Blocked = "prNoPlan" | "prExisting" | "prGhMissing" | "prGhSignedOut" | "prNoTitle" | "prBusy";
export function blocked(p: PrPlan | null, title: string, busy: boolean): Blocked | null {
  if (busy) return "prBusy";
  if (!p) return "prNoPlan";
  if (p.existing) return "prExisting";
  if (!p.gh.installed) return "prGhMissing";
  if (!p.gh.signedIn) return "prGhSignedOut";
  if (!title.trim()) return "prNoTitle";
  return null;
}

/** The base the plan chose, as one of its options (the stack it would sit on, if any). */
export const chosenBase = (p: PrPlan): PrBase | undefined => p.bases.find((b) => b.branch === p.base);

/** What a file line (`M\tpath`, `R100\told\tnew`) says: its status letter and the path shown. */
export function fileRow(line: string): { status: string; path: string } {
  const parts = line.split("\t");
  return { status: (parts[0] || "?").charAt(0), path: parts[parts.length - 1] || line };
}
