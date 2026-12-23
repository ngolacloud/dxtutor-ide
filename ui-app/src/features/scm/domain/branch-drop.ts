/* ═══════════ feature `scm` — domain: a branch dropped on another in the Commit Graph (ADR-0018 G3) ═══════════
   What dropping `from` on `to` can mean. git merges into, and rebases, the branch that is checked out: the gesture
   needs it to be one of the two, and never changes branch by itself. PURE: no DOM, no window. */

export type DropAction = "merge" | "rebase";
/** `other`: the branch that is not checked out; `actions`: the one the gesture suggests first. */
export type BranchDrop = { kind: "choose"; current: string; other: string; actions: [DropAction, DropAction] } | { kind: "refused"; why: "same" | "not-current" };

/** Dropped ON the current branch: merge it in. The current branch dropped on another: put it on top of that one. */
export function branchDrop(from: string, to: string, current: string): BranchDrop {
  if (!from || !to || from === to) return { kind: "refused", why: "same" };
  if (to === current) return { kind: "choose", current, other: from, actions: ["merge", "rebase"] };
  if (from === current) return { kind: "choose", current, other: to, actions: ["rebase", "merge"] };
  return { kind: "refused", why: "not-current" };
}

export const mergeMessage = (src: string, into: string): string => `Merge ${src} into ${into}`;
/** The command `tutor_eval::git::merge_branch` runs (what the human approves). */
export const mergeCommand = (src: string, into: string): string => `git merge --no-ff -m "${mergeMessage(src, into)}" -- ${src}`;
