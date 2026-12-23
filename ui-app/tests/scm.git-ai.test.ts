import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, store } from "./harness";
import { abortCommand, conflictBlocks, continueCommand, draftUsage, messageRows, readFailure, sideNames, type CommitDraft } from "../src/features/scm/domain/git-ai";
import { makeGitAi } from "../src/features/scm/application/git-ai";
import { makeMerge3 } from "../src/features/scm/application/merge3";
import type { MergeStateData } from "../src/features/scm/application/extras-ports";
import { renderMerge3 } from "../src/features/scm/ui/merge3-view";

/* UI phase 7a — AI in the git actions: the commit message drafted by the cheap model from the diff the backend reads,
 * «Fix with AI» on a refused commit (a repair request, never a bypass), and a paused rebase/cherry-pick/revert in the
 * Merge tab with «Resolve all with AI». Pure domain, the use cases with fake ports, and the real module chain with a
 * fake IPC. */

const DRAFT: CommitDraft = { message: "fix(lexer): keep the line of each token\n\nThe column was reset on newlines.", provider: "claude", model: "claude-haiku-5-5", files: 2, cut: false, staged: true, inputTokens: 1900, outputTokens: 40, costUsd: 0.0011 };
const BLOCKED = 'git commit: SECRET_SCAN_BLOCKED:{"tool":"built-in","files":1,"findings":[{"file":"src/db.rs","line":4,"rule":"url-credentials","preview":"postgres://u:****@h"}]}';

describe("domain", () => {
  it("reads back what a refused commit said", () => {
    const s = readFailure(BLOCKED, ["src/db.rs"]);
    expect(s.kind).toBe("secret");
    expect(s.text).toBe("src/db.rs:4 (url-credentials) — postgres://u:****@h");
    expect(s.text).not.toContain("SECRET_SCAN_BLOCKED");
    expect(readFailure("husky - pre-commit hook exited with code 1\nlint failed", []).kind).toBe("hook");
    expect(readFailure("fatal: unable to auto-detect email address", []).kind).toBe("other");
    expect(readFailure("x".repeat(5000), []).text.length).toBeLessThan(4100);
  });

  it("says what a draft used; sizes the box", () => {
    expect(draftUsage(DRAFT)).toBe("claude-haiku-5-5 · 1.9k tokens · $0.0011");
    expect(draftUsage({ ...DRAFT, inputTokens: 100, outputTokens: 20, costUsd: null })).toBe("claude-haiku-5-5 · 120 tokens");
    expect([messageRows(""), messageRows("a\nb\nc"), messageRows("x\n".repeat(20))]).toEqual([2, 3, 8]);
  });

  it("names the sides and the commands of each paused operation", () => {
    expect(sideNames("rebase").ours).toContain("rebased onto");
    expect(sideNames("rebase").theirs).toContain("replayed");
    expect(sideNames("merge").ours).toBe("ours (HEAD)");
    expect([continueCommand("merge"), continueCommand(""), continueCommand("rebase"), continueCommand("cherry-pick")]).toEqual(["git commit --no-edit", "git commit --no-edit", "git rebase --continue", "git cherry-pick --continue"]);
    expect([abortCommand("revert"), abortCommand("")]).toEqual(["git revert --abort", "git merge --abort"]);
    const [b] = conflictBlocks("rebase", [{ path: "a.rs", stages: { base: "b", ours: null, theirs: "t".repeat(10_000) } }], 200);
    expect(b!.path).toBe("a.rs");
    expect(b!.text).toContain("--- ours (the branch being rebased onto)\n(absent)");
    expect(b!.text.length).toBeLessThan(220);
  });
});

function gitAiFake(o: { draft?: () => Promise<CommitDraft>; model?: { provider: string; model: string } | null } = {}) {
  let message = "", calls: Array<[string, string[], string, string | null]> = [];
  const toasts: string[] = [], asked: Array<{ intent: string; text: string; context: Array<{ label: string; text: string }>; send: boolean }> = [];
  const x = makeGitAi({
    ai: { commitMessage: async (r, p, prov, m) => { calls.push([r, p, prov, m]); return (o.draft ?? (async () => DRAFT))(); } },
    root: () => "/w", paths: () => ["src/lib.rs"],
    model: () => (o.model === undefined ? { provider: "claude", model: "claude-opus-5-5" } : o.model),
    setMessage: (m) => { message = m; },
    codev: { available: () => true, ask: (r) => asked.push(r) },
    toast: (t) => toasts.push(t),
    say: (k, p) => (p ? `${k} ${JSON.stringify(p)}` : k),
  });
  return { x, toasts, asked, calls: () => calls, message: () => message };
}

describe("the use case", () => {
  it("drafts into the box with the Co-Dev's provider, and says what it used", async () => {
    const f = gitAiFake();
    expect(await f.x.draft()).toBe(true);
    expect(f.calls()).toEqual([["/w", ["src/lib.rs"], "claude", "claude-opus-5-5"]]);
    expect(f.message()).toBe(DRAFT.message);
    expect(f.toasts[0]).toContain("aiDrafted");
    expect(f.toasts[0]).toContain("claude-haiku-5-5");
    expect(f.x.busy()).toBe(false);
  });

  it("nothing to commit, no provider, or a backend error: the box stays as it was", async () => {
    const none = gitAiFake({ draft: async () => { throw new Error("NOTHING_TO_COMMIT: nothing is staged and no file was named"); } });
    expect(await none.x.draft()).toBe(false);
    expect(none.toasts).toEqual(["aiNothing"]);
    const noModel = gitAiFake({ model: null });
    expect(await noModel.x.draft()).toBe(false);
    expect(noModel.calls()).toEqual([]);
    expect(noModel.toasts).toEqual(["aiNoModel"]);
    const bad = gitAiFake({ draft: async () => { throw new Error("the gateway needs a route"); } });
    await bad.x.draft();
    expect(bad.toasts[0]).toContain("the gateway needs a route");
    expect(bad.message()).toBe("");
  });

  it("a refused commit stays until the next one goes through; «Fix with AI» only writes the request", () => {
    const f = gitAiFake();
    let n = 0;
    f.x.subscribe(() => n++);
    f.x.commitFailed(BLOCKED, ["src/db.rs"]);
    expect(f.x.failure()?.kind).toBe("secret");
    f.x.fixWithAi();
    expect(f.asked).toHaveLength(1);
    expect(f.asked[0]).toMatchObject({ intent: "fix", send: false });
    expect(f.asked[0]!.text).toContain("aiFixSecret");
    expect(f.asked[0]!.text).toContain("src/db.rs");
    expect(f.asked[0]!.context[0]).toMatchObject({ label: "aiLabelSecret", text: "src/db.rs:4 (url-credentials) — postgres://u:****@h" });
    f.x.committed();
    expect(f.x.failure()).toBeNull();
    expect(n).toBe(2);
    f.x.fixWithAi(); // nothing to fix any more
    expect(f.asked).toHaveLength(1);
  });

  it("the requests never ask to skip the check (en and ptAO)", async () => {
    const { GIT_MESSAGES } = await import("../src/features/scm/ui/git-messages");
    for (const lang of [GIT_MESSAGES.en, GIT_MESSAGES.ptAO]) {
      for (const k of ["aiFixSecret", "aiFixHook", "aiFixOther"] as const) expect(lang[k]).toMatch(/--no-verify/);
      expect(lang.aiFixSecret).toMatch(/Vault/);
    }
  });
});

describe("a paused rebase in the Merge tab", () => {
  function fake(kind: string) {
    let state: MergeStateData = { merging: true, kind, message: "feat: add the parser", conflicts: ["a.rs", "b.rs"], output: "" };
    const ops: string[] = [], approvals: Array<{ title: string; command: string }> = [], audited: Array<{ action: string }> = [], asked: Array<{ text: string; context: Array<{ label: string; text: string }> }> = [];
    const stages: string[] = [];
    const m = makeMerge3({
      git: {
        merge: async (_r, op) => { ops.push(op.op); if (op.op === "commit" || op.op === "abort") state = { merging: false, kind: "", message: "", conflicts: [], output: "" }; else if (op.op === "resolve") state = { ...state, conflicts: state.conflicts.filter((c) => c !== op.path) }; return state; },
        stages: async (_r, path) => { stages.push(path); return { path, base: `base of ${path}`, ours: `ours of ${path}`, theirs: `theirs of ${path}`, working: "x" }; },
      },
      root: () => "/w", changed: async () => undefined, openTab: () => undefined,
      check: async () => ({ cmd: null, ok: true, summary: "" }),
      human: { approve: async (r) => { approvals.push(r); return { approved: true, reason: "", decidedAt: 1 }; }, toast: () => undefined },
      audit: { record: async (_r, e) => { audited.push(e); } },
      codev: { available: () => true, ask: (r) => asked.push(r) },
      say: (k, p) => (p ? `${k} ${JSON.stringify(p)}` : k),
    });
    return { m, ops, approvals, audited, asked, stages, resolveAll: async () => { for (const f of [...state.conflicts]) { m.setDraft(f, "done"); await m.resolve(f); } } };
  }

  it("«Resolve all with AI» puts every conflicted file in one request, with the sides named as git means them", async () => {
    const f = fake("rebase");
    await f.m.status();
    await f.m.askAll();
    expect(f.stages.sort()).toEqual(["a.rs", "b.rs"]);
    expect(f.asked).toHaveLength(1);
    expect(f.asked[0]!.text).toContain("mergeAskAllText");
    expect(f.asked[0]!.text).toContain('"n":2');
    expect(f.asked[0]!.context.map((c) => c.label)).toEqual(["a.rs (rebase)", "b.rs (rebase)"]);
    expect(f.asked[0]!.context[0]!.text).toContain("--- theirs (the commit being replayed)\ntheirs of a.rs");
  });

  it("continue is `git rebase --continue` and abort `git rebase --abort`, approved and audited", async () => {
    const f = fake("rebase");
    await f.m.status();
    await f.resolveAll();
    expect(await f.m.complete()).toBe(true);
    expect(f.approvals[0]!.command).toBe("git rebase --continue");
    expect(f.audited.map((a) => a.action)).toContain("git.rebase.continue");
    const g = fake("cherry-pick");
    await g.m.status();
    await g.m.abort();
    expect(g.approvals[0]!.command).toBe("git cherry-pick --abort");
    expect(g.audited.map((a) => a.action)).toContain("git.cherry-pick.abort");
    const merge = fake("merge");
    await merge.m.status();
    await merge.resolveAll();
    await merge.m.complete();
    expect(merge.approvals[0]!.command).toBe("git commit --no-edit");
  });

  it("the tab says what is paused and names the sides", async () => {
    const f = fake("rebase");
    await f.m.status();
    await f.m.select("a.rs");
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    const html = renderMerge3(t as never, f.m.state(), true, () => 0);
    expect(html).toContain("mergeKind-rebase");
    expect(html).toContain("mergeContinue:rebase");
    expect(html).toContain("mergeAbortKind:rebase");
    expect(html).toContain("mergeOursRebase");
    expect(html).toContain("mergeTheirsRebase");
    expect(html).toContain('data-action="gx-merge-ask-all"');
    const plain = fake("merge");
    await plain.m.status();
    const h2 = renderMerge3(t as never, plain.m.state(), false, () => 0);
    expect(h2).toContain("mergeComplete");
    expect(h2).not.toContain("mergeKind-");
    expect(h2).not.toContain("gx-merge-ask-all");
  });
});

/* the real chain: the pane's box, «✦», and the refused commit's card */
let w: any;
let ipc: Array<[string, Record<string, unknown>]>;
beforeEach(async () => {
  w = await bootApp();
  ipc = [];
  w.DXR = { root: "/proj", git: true, flush: () => undefined, idle: async () => undefined, reloadDisk: async () => undefined, syncGit: async () => undefined };
  w.REPO = true;
  const handlers: Record<string, (a: Record<string, unknown>) => unknown> = {
    git_ai_commit_message: () => DRAFT,
    git_stash: () => ({ stashes: [], output: "" }),
    git_worktree: () => [],
    git_changes: () => [],
    git_undo_list: () => [],
    project_change_sets: () => [],
  };
  w.__TAURI__ = { core: { invoke: async (cmd: string, args: Record<string, unknown>) => { ipc.push([cmd, args]); if (!handlers[cmd]) throw new Error("unexpected command: " + cmd); return handlers[cmd](args); } } };
  if (!document.getElementById("pane-scm")) document.querySelector(".side")!.insertAdjacentHTML("beforeend", '<div class="pane" id="pane-scm"></div>');
});
afterEach(() => { delete w.__TAURI__; delete w.DXR; delete w.REPO; });

describe("wiring", () => {
  it("on the desktop with a repository the message is a box of several lines, and «✦» drafts it", async () => {
    const { services } = await import("../src/app/services");
    const had = services.codevReview;
    services.codevReview = { reviewer: () => ({ provider: "claude", model: "claude-opus-5-5" }), closeSession: () => false };
    try {
      store().RP.scm();
      const pane = document.getElementById("pane-scm")!;
      expect(pane.querySelector("textarea#scm-msg")).not.toBeNull();
      (pane.querySelector('[data-action="gx-ai-message"]') as HTMLButtonElement).click();
      await vi.waitFor(() => expect((document.getElementById("scm-msg") as HTMLTextAreaElement).value).toBe(DRAFT.message));
      const call = ipc.find(([c]) => c === "git_ai_commit_message")!;
      expect(call[1]).toMatchObject({ root: "/proj", provider: "claude", model: "claude-opus-5-5" });
      expect(Array.isArray(call[1].paths)).toBe(true);
    } finally { services.codevReview = had; }
  });

  it("a refused commit shows under the button until it is dismissed", async () => {
    const { gitAi } = await import("../src/features/scm/extras");
    gitAi.commitFailed("husky - pre-commit hook exited with code 1\nclippy: 3 warnings", ["src/lib.rs"]);
    const pane = document.getElementById("pane-scm")!;
    await vi.waitFor(() => expect(pane.querySelector(".scm-fail-hook")).not.toBeNull());
    expect(pane.textContent).toContain("Commit refused by a hook");
    expect(pane.textContent).toContain("clippy: 3 warnings");
    (pane.querySelector('[data-action="gx-ai-dismiss"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(pane.querySelector(".scm-fail")).toBeNull());
  });

  it("in the browser (no repository) the pane keeps its one-line input", async () => {
    delete w.DXR;
    store().RP.scm();
    const pane = document.getElementById("pane-scm")!;
    expect(pane.querySelector("input#scm-msg")).not.toBeNull();
    expect(pane.querySelector('[data-action="gx-ai-message"]')).toBeNull();
  });
});
