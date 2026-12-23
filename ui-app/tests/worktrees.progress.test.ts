// Worktrees em fundo (fase 5b): o evento de cada passo, as criações (em curso, falhada à espera da pessoa, acabada), a
// lista do setup para a aprovação, os pontos de partida, o cartão e a cadeia real (o registo em `services`, as acções
// com dono, «Tentar outra vez»/«Cancelar» pelo despachante partilhado, o escolhedor pela paleta e o `git_refs`).
import { afterEach, expect, test, vi } from "vitest";
import { applyProgress, creationId, parseProgress, setupFailures, started, summary } from "../src/features/worktrees/domain/progress";
import { baseRefs, fromOf } from "../src/features/worktrees/domain/bases";
import { planList } from "../src/features/worktrees/domain/plan-list";
import { DONE_MS, makeCreations } from "../src/features/worktrees/application/creations";
import { renderCreations } from "../src/features/worktrees/ui/progress-view";
import { translator } from "../src/app/i18n";
import { WORKTREES_MESSAGES } from "../src/features/worktrees/ui/messages";
import { bootApp } from "./harness";

const t = translator(WORKTREES_MESSAGES);
const ev = (o: Record<string, unknown> = {}) => ({ owner: "codev", root: "/p", key: "DX-1", project: null, step: 1, total: 2, line: "git -C /p worktree add -b f -- /wt abc", state: "running", error: null, ...o });

test("the backend's step, narrowed; anything else is dropped", () => {
  expect(parseProgress(ev())).toEqual({ owner: "codev", root: "/p", key: "DX-1", project: null, step: 1, total: 2, line: "git -C /p worktree add -b f -- /wt abc", state: "running", error: null });
  expect(parseProgress(ev({ project: "apps/web", state: "failed", error: "boom" }))).toMatchObject({ project: "apps/web", error: "boom" });
  for (const bad of [null, 1, ev({ owner: "x" }), ev({ state: "weird" }), ev({ step: 0 }), ev({ step: 3 }), ev({ key: "" }), ev({ line: 2 })]) expect(parseProgress(bad)).toBeNull();
});

test("a creation gathers its steps; the summary counts the ended ones and names the running one", () => {
  let c = started("codev", "DX-1", "DX-1 · f", null);
  expect(c.id).toBe(creationId("codev", "DX-1", null));
  c = applyProgress(c, parseProgress(ev({ state: "done" }))!);
  c = applyProgress(c, parseProgress(ev({ step: 2, line: "cp -p -- a b", state: "running" }))!);
  expect(summary(c)).toEqual({ done: 1, total: 2, current: { line: "cp -p -- a b", state: "running", error: null } });
  c = applyProgress(c, parseProgress(ev({ step: 2, line: "cp -p -- a b", state: "failed", error: "EACCES" }))!);
  expect(setupFailures(c)).toEqual([{ line: "cp -p -- a b", state: "failed", error: "EACCES" }]);
  expect(started("codev", "DX-1", "x", null, c).attempt).toBe(2);
});

test("creations: steps only for one begun; a failure waits for the person; done ones go away unless the setup failed", async () => {
  const timers: (() => void)[] = [];
  const cs = makeCreations({ later: (_ms, f) => void timers.push(f) });
  let changes = 0;
  cs.onChange(() => changes++);
  cs.event(parseProgress(ev())!); // nobody began it: ignored
  expect(cs.list()).toEqual([]);
  cs.begin("codev", "DX-1", "DX-1 · f");
  cs.event(parseProgress(ev())!);
  cs.event(parseProgress(ev({ owner: "agent" }))!); // another owner's: ignored
  expect(cs.list()[0].steps).toHaveLength(1);
  const answer = cs.fail("codev", "DX-1", "cannot lock ref");
  expect(cs.list()[0]).toMatchObject({ status: "failed", error: "cannot lock ref" });
  cs.event(parseProgress(ev({ state: "done" }))!); // a failed one takes no more steps
  expect(cs.list()[0].steps[0].state).toBe("running");
  cs.retry(cs.list()[0].id);
  expect(await answer).toBe(true);
  expect(cs.list()).toEqual([]);
  cs.begin("codev", "DX-1", "DX-1 · f");
  const no = cs.fail("codev", "DX-1", "x");
  cs.cancel(creationId("codev", "DX-1"));
  expect(await no).toBe(false);
  // done: away after a moment
  cs.begin("agent", "claude-code-1", "Claude Code · agent/claude-code-1");
  cs.finish("agent", "claude-code-1");
  expect(cs.list()[0].status).toBe("done");
  expect(timers).toHaveLength(1);
  timers.shift()!();
  expect(cs.list()).toEqual([]);
  // done with part of the setup failed: stays until dismissed
  cs.begin("codev", "DX-2", "DX-2 · f", "apps/web");
  cs.event(parseProgress(ev({ key: "DX-2", project: "apps/web", state: "done" }))!);
  cs.event(parseProgress(ev({ key: "DX-2", project: "apps/web", step: 2, line: "ln -s -- a b", state: "failed", error: "EEXIST" }))!);
  cs.finish("codev", "DX-2", "apps/web");
  expect(timers).toHaveLength(0);
  cs.dismiss(creationId("codev", "DX-2", "apps/web"));
  expect(cs.list()).toEqual([]);
  expect(changes).toBeGreaterThan(8);
  expect(DONE_MS).toBeGreaterThan(0);
});

test("the approval list: what the worktree gets, where the branch starts and what is left out — nothing to say, nothing", () => {
  expect(planList({})).toBeNull();
  expect(planList({ setup: [{ kind: "exclude", path: "node_modules" }] })).toBeNull(); // the exclude line is part of a link
  expect(planList({ from: "v1.0" })).toEqual({ heading: { key: "planHeading" }, items: [{ key: "planNone" }], note: [{ key: "planFrom", params: { from: "v1.0" } }] });
  expect(planList({ from: "feature/base", setup: [{ kind: "link", path: "node_modules" }, { kind: "exclude", path: "node_modules" }, { kind: "copy", path: ".env" }], skipped: [{ kind: "copy", path: "big", reason: "too_big" }] })).toEqual({
    heading: { key: "planHeading" },
    items: [{ key: "planLink", params: { path: "node_modules" } }, { key: "planCopy", params: { path: ".env" } }],
    note: [{ key: "planFrom", params: { from: "feature/base" } }, { key: "planSkipped", params: { path: "big", why: "skipTooBig" } }],
  });
});

test("the starting points: the current branch first, then the others, remotes without HEAD, tags", () => {
  const b = baseRefs({
    head: "main",
    branches: [{ name: "main", current: true }, { name: "feature/x" }],
    remoteBranches: [{ remote: "origin", name: "HEAD" }, { remote: "origin", name: "main" }],
    tags: [{ name: "v1.0" }],
  });
  expect(b).toEqual([
    { ref: "main", kind: "head" },
    { ref: "feature/x", kind: "branch" },
    { ref: "origin/main", kind: "remote" },
    { ref: "v1.0", kind: "tag" },
  ]);
  expect(baseRefs({})).toEqual([]);
  expect(b.map(fromOf)).toEqual([null, "feature/x", "origin/main", "v1.0"]);
  expect(fromOf(undefined)).toBeNull();
});

test("the card: each step with its state, the error, and the person's choices on a failure (escaped)", () => {
  let c = started("codev", "DX-1", "DX-1 · <f>", null);
  c = applyProgress(c, parseProgress(ev({ line: "git <add>", state: "failed", error: "fatal: <locked>" }))!);
  document.body.innerHTML = renderCreations([{ ...c, status: "failed", error: "fatal: <locked>" }], t);
  expect(document.querySelector(".wt-pc-h b")?.textContent).toBe("DX-1 · <f> was not created");
  expect(document.querySelector(".wt-pc-steps code")?.textContent).toBe("git <add>");
  expect(document.querySelectorAll(".wt-pc-e")).toHaveLength(1); // the step's error is not said twice
  expect(document.querySelector("[data-action='worktrees:retry']")?.getAttribute("data-on")).toBe(c.id);
  expect(document.querySelector("[data-action='worktrees:cancel']")).not.toBeNull();
  document.body.innerHTML = renderCreations([started("agent", "a-1", "A", null)], t);
  expect(document.body.textContent).toContain(t("waiting"));
  expect(document.querySelector("[data-action]")).toBeNull();
});

let W: (Window & { __TAURI__?: unknown; DXR?: unknown }) | null = null;
afterEach(() => {
  if (W) {
    delete W.__TAURI__;
    delete W.DXR;
  }
  W = null;
});

test("in the app chain: services.worktrees, the card through the shared dispatcher, and the starting point from the palette", async () => {
  W = (await bootApp()) as unknown as Window & { __TAURI__?: unknown; DXR?: unknown };
  const M = await import("../src/features/worktrees/index");
  const { services } = await import("../src/app/services");
  const { hasAction } = await import("../src/app/actions");
  expect(["worktrees:retry", "worktrees:cancel", "worktrees:dismiss"].every(hasAction)).toBe(true);
  const s = services.worktrees!;
  s.begin("codev", "DX-1", "DX-1 · feature/dx-1");
  M.creations.event(parseProgress(ev({ total: 1 }))!);
  const answer = s.fail("codev", "DX-1", "cannot lock ref");
  const retry = document.querySelector("#wt-progress [data-action='worktrees:retry']") as HTMLElement;
  expect(retry).not.toBeNull();
  retry.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(await answer).toBe(true);
  expect(document.getElementById("wt-progress")?.children.length).toBe(0);

  // the list for the approval, in the interface's words
  expect(s.approvalList({ from: "main", setup: [{ kind: "copy", path: ".env" }], skipped: [{ kind: "link", path: "x", reason: "not_ignored" }] })).toEqual({
    heading: t("planHeading"),
    items: [".env — a copy"],
    note: "The new branch starts at main.\nNot done: x — git does not ignore it (it comes with the checkout)",
  });

  // the starting point: git_refs, then the palette (one ref only: the current branch, nothing asked)
  let refs: Record<string, unknown> = { head: "main", branches: [{ name: "main" }, { name: "feature/base" }] };
  W.__TAURI__ = { core: { invoke: async (cmd: string) => (cmd === "git_refs" ? refs : null) } };
  /* U7p19: a paleta é a real (saiu do window): lê-se a lista que ela desenhou e corre-se o item escolhido */
  const Pal = await import("../src/features/palette");
  const chosen = s.chooseFrom("/p");
  await vi.waitFor(() => expect(Pal.PITEMS.length).toBe(2));
  expect(Pal.PITEMS.map((i) => i.l)).toEqual(["From main (the current branch)", "From feature/base"]);
  Pal.palRun(1);
  expect(await chosen).toEqual({ from: "feature/base" });
  refs = { head: "main", branches: [{ name: "main" }] };
  expect(await s.chooseFrom("/p")).toEqual({ from: null });
});
