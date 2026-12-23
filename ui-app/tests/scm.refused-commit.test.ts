import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bootApp } from "./harness";

/* A commit git refuses (a hook, the secret scan) leaves the Source Control pane as it was before the click: the pane
 * marks the files as committed and empties the message at once, before git answers. The real desktop port
 * (`installGit`) over a fake backend that refuses. */

let w: any; // eslint-disable-line @typescript-eslint/no-explicit-any -- the app's globals
let SCM: typeof import("../src/features/scm");
let STAGED: Set<string>;
let FS: Record<string, { content: string; orig: string | null }>;
let queue: Promise<unknown>;
let toasts: string[];
let refuse: boolean;
const A = "dxtutor/src/a.rs", B = "dxtutor/src/new.rs";

beforeEach(async () => {
  w = await bootApp();
  SCM = await import("../src/features/scm");
  FS = (await import("../src/app/store/workspace")).workspaceStore.files as typeof FS;
  ({ STAGED } = await import("../src/app/store/git"));
  const { installGit } = await import("../src/platform/desktop/git");
  queue = Promise.resolve();
  toasts = [];
  refuse = true;
  Object.keys(FS).forEach((k) => delete FS[k]);
  FS[A] = { content: "new\n", orig: "old\n" };
  FS[B] = { content: "b\n", orig: null };
  STAGED.clear();
  const R = w.DXR = { root: "/proj", git: true, prefix: "", errors: [], disk: {}, info: {} } as Record<string, unknown>;
  w.REPO = true;
  const ctx = {
    R,
    gitc: {
      commitChanges: async () => { if (refuse) throw new Error("husky - pre-commit hook exited with code 1"); return "[main 1a2b3c4] ok"; },
      graph: async () => ({ head: "main", commits: [], branches: [], tags: [] }),
    },
    enqueue: (f: () => unknown) => (queue = queue.then(f).catch((e: Error) => { toasts.push(e.message); })),
    isReal: () => true, relOf: (p: string) => p.replace(/^dxtutor\//, ""), say: () => undefined,
    flushSave: () => undefined, reloadDisk: async () => undefined, envFor: () => ({}), termLine: () => undefined,
    // what the backend answers: the two files still differ from HEAD
    markChanged: async () => { FS[A].orig = "old\n"; FS[B].orig = null; },
  };
  installGit(ctx as unknown as Parameters<typeof installGit>[0]);
});
afterEach(async () => {
  const { desktopPorts } = await import("../src/app/desktop");
  delete desktopPorts.scm; delete w.DXR; delete w.REPO;
  vi.restoreAllMocks();
});

it("a refused commit gives back the message, the changes and what was staged", async () => {
  STAGED.add(A);
  SCM.setCommitMsg("fix: a");
  expect(SCM.commit()).toBeTruthy();
  await queue;
  expect(toasts[0]).toContain("pre-commit hook");
  expect(SCM.commitMsg()).toBe("fix: a");
  expect(SCM.changes().sort()).toEqual([A, B]);
  expect([...STAGED]).toEqual([A]);
});

it("a message written meanwhile stays, and one that never was in the box does not go there", async () => {
  SCM.setCommitMsg("fix: a");
  SCM.commit();
  SCM.setCommitMsg("typed while git ran");
  await queue;
  expect(SCM.commitMsg()).toBe("typed while git ran");
  SCM.setCommitMsg("");
  SCM.commitGit("feat: from an agent");
  await queue;
  expect(SCM.commitMsg()).toBe("");
  expect(SCM.changes()).toContain(A);
});

it("a commit that goes through leaves the pane clean", async () => {
  refuse = false;
  SCM.setCommitMsg("fix: a");
  SCM.commit();
  await queue;
  expect([SCM.commitMsg(), SCM.changes(), STAGED.size]).toEqual(["", [], 0]);
});
