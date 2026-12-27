import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";

/* The «create repository» card tells what happens: the command while it runs, git's answer and no button when it is done,
 * the reason and another try when it fails. The real desktop port (`installGit`) over a fake backend. */

let w: any; // eslint-disable-line @typescript-eslint/no-explicit-any -- the app's globals
let card: typeof import("../src/platform/desktop/repo-card");
let R: Record<string, unknown>;
let queue: Promise<unknown>;
let inits: string[];
let answer: { ok: (said: string) => void; no: (e: Error) => void };
const ACTION = '[data-action="desktop:gitInit"]';
const msgs = () => document.getElementById("ag-msgs")!;
const text = () => msgs().textContent ?? "";
const press = () => msgs().querySelector<HTMLElement>(ACTION)!.click();
const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

beforeEach(async () => {
  w = await bootApp();
  card = await import("../src/platform/desktop/repo-card");
  await import("../src/platform/desktop/workspace"); // registers the card's action
  const { installGit } = await import("../src/platform/desktop/git");
  queue = Promise.resolve(); inits = [];
  R = w.DXR = { root: "/proj", name: "proj", git: false, prefix: "", errors: [], disk: {}, info: {} };
  installGit({
    R,
    gitc: {
      init: (root: string) => { inits.push(root); return new Promise<string>((ok, no) => { answer = { ok, no }; }); },
      graph: async () => ({ head: "main", commits: [], branches: [], tags: [] }),
    },
    enqueue: (f: () => unknown) => (queue = queue.then(f).catch(() => undefined)),
    isReal: () => true, relOf: (p: string) => p, say: () => undefined, flushSave: () => undefined,
    reloadDisk: async () => undefined, envFor: () => ({}), termLine: () => undefined, markChanged: async () => undefined,
  } as unknown as Parameters<typeof installGit>[0]);
  msgs().innerHTML = "";
  card.offerRepo("proj");
});
afterEach(async () => {
  const { desktopPorts } = await import("../src/app/desktop");
  delete desktopPorts.scm; delete w.DXR; vi.restoreAllMocks();
});

describe("the create repository card", () => {
  it("shows the command while it runs, then git's answer, and the button is gone", async () => {
    press();
    expect(text()).toContain("Creating the repository of proj");
    expect(text()).toContain("$ git init -b main");
    expect(msgs().querySelector(ACTION)).toBeNull();
    await tick();
    (R.gitInit as () => void)(); // a second request while it runs does nothing
    answer.ok("Initialized empty Git repository in /proj/.git/");
    await queue;
    expect(inits).toEqual(["/proj"]);
    expect(text()).toContain("proj is now a git repository, on branch main");
    expect(text()).toContain("Initialized empty Git repository in /proj/.git/");
    expect(msgs().querySelector(ACTION)).toBeNull();
    expect(R.git).toBe(true);
    const { gitStore } = await import("../src/app/store/git");
    expect(gitStore.branch).toBe("main");
    (R.gitInit as () => void)(); // and it is not made again
    await queue;
    expect(inits).toHaveLength(1);
  });

  it("a failure says why, as text, and can be tried again", async () => {
    press(); await tick();
    answer.no(new Error("cannot mkdir .git: <b>Permission denied</b>"));
    await queue;
    expect(text()).toContain("was not created");
    expect(text()).toContain("<b>Permission denied</b>");
    expect(R.git).toBe(false);
    press(); await tick();
    answer.ok("Initialized"); await queue;
    expect(inits).toHaveLength(2);
    expect(msgs().querySelector(ACTION)).toBeNull();
  });

  it("the offer of a folder that was closed goes away: it would act on the one open now", () => {
    card.offerRepo("other");
    expect(msgs().querySelectorAll(ACTION)).toHaveLength(1);
    expect(text()).toContain("other has no git repository yet");
    expect(text()).not.toContain("proj has no git");
    card.withdrawRepo();
    expect(msgs().querySelector(ACTION)).toBeNull();
  });

  it("another folder opened meanwhile does not become the repository", async () => {
    press(); await tick();
    Object.assign(R, { root: "/other", name: "other" });
    card.offerRepo("other");
    answer.ok("Initialized"); await queue;
    expect(R.git).toBe(false);
    expect(text()).toContain("proj is now a git repository");
    expect(msgs().querySelectorAll(ACTION)).toHaveLength(1);
  });
});
