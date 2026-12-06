/* ═════════ feature `scm` — application: AI in the git actions (UI phase 7a) ═════════
   - «✦» by the commit message: the backend drafts it with the cheap model of the Co-Dev's provider, from the diff it
     reads itself; the draft goes into the box (nothing is committed) and the toast says what it used.
   - A commit that failed (the secret scan refused, a hook, git itself) stays under the box until the next commit
     goes through or the person dismisses it; «✦ Fix with AI» puts a repair request in the Co-Dev composer — it is
     never sent alone, and it never asks to skip the check.
   No DOM, no window: ports only. */

import { readFailure, draftUsage, type CommitDraft, type CommitFailure } from "../domain/git-ai";

export interface GitAiPort {
  commitMessage(root: string, paths: string[], provider: string, model: string | null): Promise<CommitDraft>;
}

export type Say = (key: string, params?: Record<string, string | number>) => string;

export interface GitAiDeps {
  ai: GitAiPort;
  root(): string | null;
  /** the project paths the Source Control would commit when nothing is staged */
  paths(): string[];
  /** the Co-Dev's provider and model (null: none set) */
  model(): { provider: string; model: string } | null;
  setMessage(m: string): void;
  codev: { available(): boolean; ask(r: { intent: "fix"; text: string; context: Array<{ kind: "terminal"; label: string; text: string }>; send: boolean }): void };
  toast(m: string): void;
  say: Say;
}

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function makeGitAi(deps: GitAiDeps) {
  const { ai, root, paths, model, setMessage, codev, toast, say } = deps;
  let busy = false;
  let failure: CommitFailure | null = null;
  const subs = new Set<() => void>();
  const emit = (): void => subs.forEach((f) => f());

  /** Drafts the commit message into the box. */
  async function draft(): Promise<boolean> {
    const r = root();
    if (!r || busy) return false;
    const m = model();
    if (!m || !m.provider) { toast(say("aiNoModel")); return false; }
    busy = true; emit();
    try {
      const d = await ai.commitMessage(r, paths(), m.provider, m.model || null);
      setMessage(d.message);
      toast(say(d.cut ? "aiDraftedCut" : "aiDrafted", { usage: draftUsage(d), n: d.files }));
      return true;
    } catch (e) {
      const text = msg(e);
      toast(text.startsWith("NOTHING_TO_COMMIT") ? say("aiNothing") : say("aiFailed", { e: text }));
      return false;
    } finally {
      busy = false; emit();
    }
  }

  return {
    draft,
    busy: (): boolean => busy,
    failure: (): CommitFailure | null => failure,
    subscribe(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; },
    /** the desktop commit failed with `text` (the error, or what it carried) */
    commitFailed(text: string, files: string[]): void { failure = readFailure(text, files); emit(); },
    /** a commit went through: the last failure is gone */
    committed(): void { if (failure) { failure = null; emit(); } },
    dismiss(): void { if (failure) { failure = null; emit(); } },
    /** the repair request in the composer, for the person to read and send */
    fixWithAi(): void {
      const f = failure;
      if (!f || !codev.available()) return;
      const files = f.files.length ? f.files.join(", ") : "—";
      codev.ask({
        intent: "fix",
        text: say(f.kind === "secret" ? "aiFixSecret" : f.kind === "hook" ? "aiFixHook" : "aiFixOther", { files }),
        context: [{ kind: "terminal", label: say(f.kind === "secret" ? "aiLabelSecret" : "aiLabelCommit"), text: f.text }],
        send: false,
      });
    },
  };
}

export type GitAi = ReturnType<typeof makeGitAi>;
