/* ═════════ feature `scm` — domain: AI in the git actions (UI phase 7a) ═════════
   The commit message the backend drafts (`git_ai_commit_message`), a commit that failed — the secret scan, a hook,
   anything else — read back for «Fix with AI», and the conflicted files of a paused merge/rebase/cherry-pick/revert
   put together for «Resolve all with AI». The requests to Co-Dev only carry what failed: they never ask it to skip
   the check (no `--no-verify`, no allowlisting the secret, no disabling the hook) — the repair is in the code.
   PURE: no DOM, no window, no Tauri. */

/** `git_ai::Draft` (serde camelCase). */
export interface CommitDraft {
  message: string;
  provider: string;
  model: string;
  files: number;
  cut: boolean;
  staged: boolean;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

export type FailureKind = "secret" | "hook" | "other";

export interface CommitFailure {
  kind: FailureKind;
  /** what failed, readable (the scan's findings with masked previews, or the hook's output), cut */
  text: string;
  /** the files the commit carried (project paths) */
  files: string[];
}

const BLOCKED = "SECRET_SCAN_BLOCKED:";
/** The most failure text a request carries. */
export const FAILURE_MAX = 4000;

interface Finding { file?: string; line?: number; rule?: string; preview?: string }

/** The scan's findings, one per line (`file:line (rule) — preview`; previews are masked by the backend). */
function scanLines(text: string): string[] | null {
  const i = text.indexOf(BLOCKED);
  if (i < 0) return null;
  const json = text.slice(i + BLOCKED.length);
  try {
    const r = JSON.parse(json.slice(0, json.lastIndexOf("}") + 1)) as { findings?: Finding[] };
    if (!Array.isArray(r.findings)) return null;
    return r.findings.map((f) => `${f.file ?? "?"}${f.line ? `:${f.line}` : ""} (${f.rule ?? "secret"})${f.preview ? ` — ${f.preview}` : ""}`);
  } catch {
    return null;
  }
}

const cut = (s: string, max: number): string => (s.length <= max ? s : `${s.slice(0, max)}\n… (cut)`);

/** What a failed commit's error says, as a [`CommitFailure`]. */
export function readFailure(text: string, files: string[]): CommitFailure {
  const lines = scanLines(text);
  if (lines) return { kind: "secret", text: cut(lines.join("\n"), FAILURE_MAX), files };
  const hook = /\b(pre-commit|commit-msg|prepare-commit-msg|hook)\b/i.test(text);
  return { kind: hook ? "hook" : "other", text: cut(text.trim(), FAILURE_MAX), files };
}

/** «Haiku 5.5 · 930 tokens · $0.0004»: what the draft used. */
export function draftUsage(d: Pick<CommitDraft, "model" | "inputTokens" | "outputTokens" | "costUsd">): string {
  const tokens = d.inputTokens + d.outputTokens;
  const t = tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : String(tokens);
  const cost = d.costUsd == null ? "" : ` · $${d.costUsd < 0.01 ? d.costUsd.toFixed(4) : d.costUsd.toFixed(2)}`;
  return `${d.model} · ${t} tokens${cost}`;
}

/** The rows a commit message box needs (2–8). */
export const messageRows = (m: string): number => Math.max(2, Math.min(8, m.split("\n").length));

export type PausedKind = "merge" | "rebase" | "cherry-pick" | "revert";

/** The names of the two sides in each paused operation: in a rebase «ours» is the new base, «theirs» the commit
 *  being replayed — the reverse of what the words suggest. */
export function sideNames(kind: string): { ours: string; theirs: string } {
  switch (kind) {
    case "rebase": return { ours: "ours (the branch being rebased onto)", theirs: "theirs (the commit being replayed)" };
    case "cherry-pick": return { ours: "ours (HEAD)", theirs: "theirs (the commit being picked)" };
    case "revert": return { ours: "ours (HEAD)", theirs: "theirs (the commit being reverted, inverted)" };
    default: return { ours: "ours (HEAD)", theirs: "theirs (the merged branch)" };
  }
}

/** The command that goes on with (or leaves) a paused operation, as shown in the approval dialog. */
export const continueCommand = (kind: string): string => (kind === "merge" || !kind ? "git commit --no-edit" : `git ${kind} --continue`);
export const abortCommand = (kind: string): string => `git ${kind || "merge"} --abort`;

export interface Stages { base: string | null; ours: string | null; theirs: string | null }

/** Each conflicted file as one context block (base, ours, theirs), at most `perFile` characters each. */
export function conflictBlocks(kind: string, files: Array<{ path: string; stages: Stages }>, perFile = 6000): Array<{ path: string; text: string }> {
  const n = sideNames(kind);
  const part = (k: string, v: string | null): string => `--- ${k}\n${v ?? "(absent)"}`;
  return files.map(({ path, stages }) => ({
    path,
    text: cut([part("base", stages.base), part(n.ours, stages.ours), part(n.theirs, stages.theirs)].join("\n"), perFile),
  }));
}
