import { describe, expect, it } from "vitest";
import { bootApp } from "./harness";
import { bisectBlocked, culpritNote, revSuggestions, STOPPED, type BisectCommit, type BisectPlan, type BisectRunner, type BisectState } from "../src/features/scm/domain/bisect";
import { makeBisect, type BisectPort } from "../src/features/scm/application/bisect";
import { renderBisect } from "../src/features/scm/ui/bisect-view";
import { BISECT_MESSAGES, type BisectKey } from "../src/features/scm/ui/bisect-messages";
import type { RefsSnapshot } from "../src/features/scm/domain/refs";

/* ADR-0018 G4 — the commit that broke a test: what blocks the search, the use case with fake ports (approval, audit,
 * one commit per step, stop), the view, and the command in the palette. */

const c = (n: number): BisectCommit => ({ sha: String(n).repeat(40), short: String(n).repeat(7), subject: `change ${n}`, author: "Ana", time: 1 });
const RUNNERS: BisectRunner[] = [{ id: "cargo:.", dir: ".", command: "cargo test", available: false, reason: "cargo is not installed" }, { id: "vitest:web", dir: "web", command: "vitest run", available: true, reason: "" }];
const REFS = { tags: [{ name: "v1" }, { name: "v2" }], branches: [{ name: "main" }, { name: "v2" }] } as unknown as RefsSnapshot;
const PLAN: BisectPlan = { good: c(1), bad: c(9), commits: 8, runs: 5, commands: [], display: "git worktree add …\ngit bisect start 9 1" };
const st = (o: Partial<BisectState>): BisectState => ({ phase: "search", next: c(5), left: 4, tried: [], outcome: null, ...o });
const FOUND = st({ phase: "done", next: null, tried: [{ commit: c(9), phase: "checkBad", verdict: "bad", note: "adds: 5 != 6", durationMs: 1200 }, { commit: c(5), phase: "search", verdict: "bad", note: "adds: 4 != 5", durationMs: 900 }], outcome: { kind: "found", commits: [c(5)] } });
const t = (k: BisectKey, p?: Record<string, string | number>): string => BISECT_MESSAGES.en[k].replace(/\{(\w+)\}/g, (a, n: string) => String(p?.[n] ?? a));

function fake(o: { steps?: Array<BisectState | Error>; approve?: boolean; auditFails?: boolean; onStep?: (n: number) => void } = {}) {
  const calls: string[] = [], audited: Array<{ outcome?: string; approved: boolean; command: string }> = [], asked: string[] = [], shown: string[] = [];
  const steps = [...(o.steps ?? [st({}), FOUND])];
  let n = 0;
  const git: BisectPort = {
    runners: async () => RUNNERS, refs: async () => REFS, show: async (_r, sha) => `diff of ${sha}`,
    plan: async (_r, r) => { calls.push(`plan:${r.good}..${r.bad}:${r.runner}:${r.test}`); return PLAN; },
    start: async (_r, _q, expected) => { calls.push(`start:${expected === PLAN.display}`); return st({ phase: "checkBad", next: c(9), left: 8 }); },
    step: async () => { calls.push("step"); o.onStep?.(++n); const x = steps.shift(); if (!x || x instanceof Error) throw x ?? new Error("no more"); return x; },
    stop: async () => { calls.push("stop"); return true; },
  };
  const x = makeBisect({
    git, root: () => "/w", openTab: () => { calls.push("tab"); },
    human: { approve: async (r) => { shown.push(r.command); return { approved: o.approve ?? true, reason: "", decidedAt: 1 }; }, toast: () => undefined },
    audit: { record: async (_r, e) => { if (o.auditFails) throw new Error("disk full"); audited.push(e); } } as Parameters<typeof makeBisect>[0]["audit"],
    codev: { available: () => true, ask: (r) => { asked.push(r.text + "\n" + (r.context ?? []).map((k) => k.text).join()); } },
    say: (k, p) => (k in BISECT_MESSAGES.en ? t(k as BisectKey, p) : `${k}:${p?.e ?? ""}`),
  });
  return { x, calls, audited, asked, shown };
}

describe("domain", () => {
  it("says what is missing, and offers the tags (newest first) and the branches once", () => {
    const r = { good: "v1", bad: "HEAD", runner: "vitest:web", test: "" };
    expect(bisectBlocked(r, RUNNERS)).toBeNull();
    expect(bisectBlocked({ ...r, runner: "cargo:." }, RUNNERS)).toBe("bisectNoRunner");
    expect(bisectBlocked({ ...r, good: " " }, RUNNERS)).toBe("bisectNeedGood");
    expect(bisectBlocked({ ...r, bad: "" }, RUNNERS)).toBe("bisectNeedBad");
    expect(revSuggestions(REFS)).toEqual(["v2", "v1", "main"]);
    expect(revSuggestions(null)).toEqual([]);
  });
  it("takes the failure from the culprit itself, else from a commit that fails", () => {
    expect(culpritNote(FOUND)).toBe("adds: 4 != 5");
    expect(culpritNote({ ...FOUND, tried: FOUND.tried.slice(0, 1) })).toBe("adds: 5 != 6");
  });
});

describe("the search", () => {
  it("plans, asks, audits, tests commit by commit and gives the answer", async () => {
    const f = fake();
    await f.x.open();
    expect(f.x.state().request.runner).toBe("vitest:web"); // the first that can run
    f.x.set("good", " v1 "); f.x.set("test", "adds");
    expect(await f.x.run()).toBe(true);
    expect(f.calls).toEqual(["tab", "plan:v1..HEAD:vitest:web:adds", "start:true", "step", "step"]);
    expect(f.shown).toEqual([PLAN.display]);
    expect(f.audited.map((a) => a.outcome)).toEqual(["sent", "ok"]);
    expect(f.audited[1].command).toContain(`# found ${c(5).sha}`);
    expect(f.x.state().busy).toBeNull();
    await f.x.explain(c(5).sha);
    expect(f.asked[0]).toContain("adds: 4 != 5");
    expect(f.asked[0]).toContain(`diff of ${c(5).sha}`);
  });

  it("runs nothing when refused, or when the audit cannot record it", async () => {
    for (const o of [{ approve: false }, { auditFails: true }]) {
      const f = fake(o);
      await f.x.open(); f.x.set("good", "v1");
      expect(await f.x.run()).toBe(false);
      expect(f.calls.some((k) => k.startsWith("start"))).toBe(false);
      expect(f.x.state().busy).toBeNull();
    }
  });

  it("does not plan without a good end", async () => {
    const f = fake();
    await f.x.open();
    expect(await f.x.run()).toBe(false);
    expect(f.calls).toEqual(["tab"]);
    expect(f.x.state().error).toBe(BISECT_MESSAGES.en.bisectNeedGood);
  });

  it("stops during a test, and says so", async () => {
    const f: ReturnType<typeof fake> = fake({ steps: [new Error(STOPPED)], onStep: () => f.x.stop() });
    await f.x.open(); f.x.set("good", "v1");
    expect(await f.x.run()).toBe(false);
    expect(f.calls.filter((k) => k === "step")).toHaveLength(1);
    expect(f.calls).toContain("stop");
    expect(f.x.state()).toMatchObject({ busy: null, error: BISECT_MESSAGES.en.bisectStopped });
    expect(f.audited[f.audited.length - 1].command).toContain("# stopped");
  });

  it("a failing step ends the search, removes the worktree and shows git's words", async () => {
    const f = fake({ steps: [new Error("disk is full")] });
    await f.x.open(); f.x.set("good", "v1");
    expect(await f.x.run()).toBe(false);
    expect(f.calls[f.calls.length - 1]).toBe("stop");
    expect(f.x.state().error).toBe("disk is full");
    expect(f.audited[f.audited.length - 1].outcome).toBe("failed");
  });
});

describe("the tab", () => {
  const view = async (o: Partial<ReturnType<ReturnType<typeof makeBisect>["state"]>>) => { const f = fake(); await f.x.open(); return renderBisect(t, { ...f.x.state(), ...o }, true); };
  it("shows the runner that cannot run with its reason", async () => {
    expect(await view({})).toContain("cargo is not installed");
    expect(await view({ runners: [] })).toContain(BISECT_MESSAGES.en.bisectNoRunner);
  });
  it("shows the commit under test with «Stop», then the answer", async () => {
    const live = await view({ busy: "run", search: st({}) });
    expect(live).toContain("Testing 5555555"); expect(live).toContain("gx-bs-stop");
    const end = await view({ search: FOUND });
    expect(end).toContain("bs-found"); expect(end).toContain(`data-on="${c(5).sha}"`); expect(end).not.toContain("gx-bs-stop");
  });
  it("never blames a commit when an end is wrong", async () => {
    for (const kind of ["badPasses", "badDidNotRun", "goodFails"] as const) expect(await view({ search: st({ phase: "done", next: null, outcome: { kind, commits: [] } }) })).not.toContain("bs-found");
  });
  it("escapes what comes from the repository", async () => {
    const x = { ...c(5), subject: "<img src=x>" };
    expect(await view({ search: { ...FOUND, outcome: { kind: "found", commits: [x] } } })).not.toContain("<img");
  });
});

it("the palette has the command", async () => {
  await bootApp();
  const { CMD } = await import("../src/app/store/commands");
  expect(CMD.some((k) => k[0] === "Git: Find the Commit That Broke a Test (bisect)…")).toBe(true);
});
