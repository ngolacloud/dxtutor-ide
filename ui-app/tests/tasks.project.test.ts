import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import { taskList } from "../src/features/project/domain/task-list";
import { parseProject } from "../src/features/project/domain/types";
import { makeTaskFeed } from "../src/features/project/application/task-feed";

/* ADR-0014 P4b1: the Tasks pane lists the issues of the folder's Project. */

const issue = (key: string, state: string, over: Record<string, unknown> = {}) => ({
  key, title: `Issue ${key}`, kind: "story", priority: "medium", points: 2, assignee: "", pair: "", epic: "", cos: "standard", blocked: null, rank: Number(key.split("-")[1]),
  state, sprint: null, ready: true, description: "", branch: null, acceptance: [], links: [], changeSets: 0, created: 1, updated: 1, since: 1, ...over,
});
const raw = (issues: unknown[], method = "scrum") => ({ root: "/proj", keyPrefix: "PRJ", method, iterDays: 14, wip: {}, dor: [], dod: [], issues, sprints: [], releases: [], retro: [], inbox: [] });

describe("taskList", () => {
  it("groups every issue by state, with the names of the method, and counts points and what waits", () => {
    const l = taskList(parseProject(raw([issue("PRJ-3", "done", { points: 5 }), issue("PRJ-2", "accept", { points: null }), issue("PRJ-1", "todo", { blocked: "waits" }), issue("PRJ-4", "todo", { rank: 0, sprint: "S9" })])))!;
    expect(l.groups.map((g) => [g.state, g.label, g.rows.map((r) => r.key)])).toEqual([["todo", "To Do", ["PRJ-4", "PRJ-1"]], ["accept", "Testing", ["PRJ-2"]], ["done", "Done", ["PRJ-3"]]]);
    expect(l.points).toEqual({ done: 5, total: 9 });
    expect(l.waiting).toEqual(["PRJ-2"]);
    expect(l.groups[0].rows[1].blocked).toBe(true);
  });
  it("is null without a Project or without issues", () => {
    expect(taskList(null)).toBeNull();
    expect(taskList(parseProject(raw([])))).toBeNull();
  });
});

describe("makeTaskFeed", () => {
  const setup = () => {
    let root: string | null = "/a", now = 0;
    const pending: Array<{ root: string; ok: (v: unknown) => void; no: (e: unknown) => void }> = [];
    const changed = vi.fn(), failed = vi.fn();
    const feed = makeTaskFeed({ available: () => true, root: () => root, now: () => now, changed, failed, peek: (r) => new Promise((ok, no) => pending.push({ root: r, ok, no })) });
    return { feed, pending, changed, failed, to: (r: string | null) => (root = r), tick: (ms: number) => (now += ms) };
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it("reads once for many draws, says only what changed, and reads again when it is old", async () => {
    const s = setup();
    expect(s.feed.current()).toBeNull();
    s.feed.current();
    expect(s.pending).toHaveLength(1);
    s.pending[0].ok(raw([issue("PRJ-1", "todo")]));
    await flush();
    expect(s.changed).toHaveBeenCalledTimes(1);
    expect(s.feed.current()!.groups[0].rows[0].key).toBe("PRJ-1");
    expect(s.pending).toHaveLength(1); // fresh: the draw that follows `changed` reads nothing
    s.tick(3000);
    s.feed.current();
    s.pending[1].ok(raw([issue("PRJ-1", "todo")]));
    await flush();
    expect(s.changed).toHaveBeenCalledTimes(1); // the same list: nobody redraws
  });

  it("drops the answer of a folder that is no longer open, and never shows its issues in another", async () => {
    const s = setup();
    s.feed.current();
    s.to("/b");
    expect(s.feed.current()).toBeNull();
    s.pending[0].ok(raw([issue("PRJ-1", "todo")]));
    await flush();
    expect(s.feed.current()).toBeNull();
    s.pending[1].ok(null);
    await flush();
    expect(s.pending.map((p) => p.root)).toEqual(["/a", "/b"]);
    expect(s.feed.current()).toBeNull();
    expect(s.changed).not.toHaveBeenCalled(); // a folder without a Project: the pane stays as it was
  });

  it("keeps what it read when a read fails, and says why", async () => {
    const s = setup();
    void s.feed.refresh();
    s.pending[0].ok(raw([issue("PRJ-1", "todo")]));
    await flush();
    void s.feed.refresh();
    s.pending[1].no(new Error("locked"));
    await flush();
    expect(s.failed).toHaveBeenCalledTimes(1);
    expect(s.feed.current()!.groups).toHaveLength(1);
  });
});

describe("the pane on the real chain, with a fake backend", () => {
  let w: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  let calls: Array<[string, Record<string, unknown>]>;
  let project: unknown;
  let several = false;
  let old: unknown;
  let moves: () => unknown; // the answer of `board_move_to_project`
  const pane = () => document.getElementById("pane-tasks")!;
  const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 5)); };
  const open = async () => {
    w.DXR = { root: "/proj" };
    document.dispatchEvent(new window.CustomEvent("dx:workspace", { detail: { root: "/proj" } }));
    await settle();
    (await import("../src/features/shell")).goPane("tasks");
    await settle();
  };
  beforeEach(async () => {
    w = await bootApp();
    calls = []; project = null; old = null; several = false; moves = () => { throw { code: "db", message: "locked" }; };
    if (!document.getElementById("pane-tasks")) document.querySelector(".side")!.insertAdjacentHTML("beforeend", '<div class="pane" id="pane-tasks"></div>');
    w.__TAURI__ = { core: { invoke: async (cmd: string, a: Record<string, unknown>) => {
      calls.push([cmd, a]);
      if (cmd === "project_peek" || cmd === "project_load") return project;
      if (cmd === "project_apply") {
        const op = a.op as { op: string; title: string; kind: string };
        const have = ((project as { issues: unknown[] } | null)?.issues ?? []);
        if (op.op === "create_issue") project = raw([...have, issue(`PRJ-${have.length + 1}`, "todo", { title: op.title, kind: op.kind })]);
        return project;
      }
      if (cmd === "board_load") return old;
      if (cmd === "board_move_to_project") return moves();
      if (cmd === "workspace_projects") return { projects: several ? [{ name: "api", path: "api" }, { name: "web", path: "web" }] : [], notes: [] };
      return null;
    } }, event: { listen: async () => () => {} } };
  });
  afterEach(() => { delete w.__TAURI__; delete w.DXR; });

  it("shows the Project's issues instead of «no tasks», and a click opens the issue in the Project", async () => {
    project = raw([issue("PRJ-1", "todo", { title: "<b>Pagar</b>" }), issue("PRJ-2", "accept"), issue("PRJ-3", "done")]);
    await open();
    expect(pane().textContent).toContain("<b>Pagar</b>"); // escaped
    expect(pane().textContent).not.toContain("No tasks yet");
    expect(pane().textContent).not.toContain("Old board");
    expect(pane().querySelector(".tk-wait")!.textContent).toContain("1 waiting for your validation");
    expect([...pane().querySelectorAll(".tk-row .kc-id")].map((e) => e.textContent)).toEqual(["PRJ-1", "PRJ-2"]); // Done starts folded
    (pane().querySelector('.tk-row[data-on="PRJ-1"]') as HTMLElement).click();
    await settle();
    const { projectService } = await import("../src/features/project/index");
    expect(projectService.state().selected).toBe("PRJ-1");
    expect(w.cur).toBe("project");
  });

  it("opening the pane never creates a Project nor copies its issues to the old board", async () => {
    project = raw([issue("PRJ-1", "todo")]);
    await open();
    document.body.click();
    await new Promise((r) => setTimeout(r, 500));
    const cmds = calls.map((c) => c[0]);
    expect(cmds).toContain("project_peek");
    expect(cmds).not.toContain("project_load");
    expect(cmds).not.toContain("project_apply");
    expect(cmds).not.toContain("board_save");
  });

  it("the issues of the old board that did not move stay below, named as such; without a Project the pane is the old one", async () => {
    old = { problem: "", seq: 8, sprints: [], stories: [{ id: "DX-7", sprint: 0, role: "", want: "Login", soThat: "", acceptance: [], points: 3, stage: "todo", kind: "feature", prompt: "", note: "", branch: null, meta: { agent: "be" } }] };
    await open();
    expect(pane().textContent).toContain("Login");
    expect(pane().textContent).not.toContain("Old board");
    project = raw([issue("PRJ-1", "todo")]);
    const { services } = await import("../src/app/services");
    services.project!.refresh();
    await settle();
    const text = pane().textContent!;
    expect(text.indexOf("Issue PRJ-1")).toBeLessThan(text.indexOf("Old board"));
    expect(text.indexOf("Old board")).toBeLessThan(text.indexOf("Login"));
  });

  it("«New issue» of the pane creates it in the Project and lists it; the old board saves nothing (P4b2)", async () => {
    await open();
    (pane().querySelector('[data-action="tasks:newIssue"]') as HTMLElement).click();
    const inp = document.getElementById("pal-in") as HTMLInputElement;
    inp.value = "fix: o total sem IVA";
    const pal = await import("../src/features/palette");
    pal.palDraw();
    pal.palRun(0);
    await new Promise((r) => setTimeout(r, 500));
    expect(calls.filter((c) => c[0] === "project_apply").map((c) => c[1].op)).toEqual([{ op: "create_issue", title: "o total sem IVA", kind: "bug" }]);
    expect(pane().querySelector('.tk-row[data-on="PRJ-1"]')!.textContent).toContain("o total sem IVA");
    expect(calls.map((c) => c[0])).not.toContain("board_save");
  });

  const board = (...titles: string[]) => ({ problem: "", seq: 8, sprints: [], stories: titles.map((want, n) => ({ id: `DX-${n + 7}`, sprint: 0, role: "", want, soThat: "", acceptance: [], points: 3, stage: "todo", kind: "feature", prompt: "", note: "", branch: null, meta: { agent: "be" } })) });

  it("the old board moves to the Project when the folder opens, once, and says so (P4b3)", async () => {
    old = board("Login", "Pagar");
    moves = () => { project = raw([issue("PRJ-1", "todo", { title: "Login" }), issue("PRJ-2", "todo", { title: "Pagar" })]); old = null; return { created: [["DX-7", "PRJ-1"]], present: [["DX-8", "PRJ-2"]] }; };
    await open();
    expect(calls.filter((c) => c[0] === "board_move_to_project").map((c) => c[1])).toEqual([{ root: "/proj", project: "/proj", lang: "en" }]);
    expect(pane().querySelector('.tk-row[data-on="PRJ-1"]')).toBeTruthy();
    expect(pane().textContent).not.toContain("Old board");
    expect(document.body.textContent).toContain("The 2 issues of this folder's old board are now in the Project. 1 were already there");
    await open();
    document.body.click();
    await new Promise((r) => setTimeout(r, 500));
    expect(calls.filter((c) => c[0] === "board_move_to_project")).toHaveLength(1);
    expect(calls.map((c) => c[0])).not.toContain("board_save");
  });

  it("when the move fails the old board stays, says why, and is still saved (P4b3)", async () => {
    old = board("Login");
    await open();
    const { BL } = await import("../src/features/board");
    expect(BL.issues.map((i) => i.title)).toEqual(["Login"]);
    expect(document.body.textContent).toContain("nothing changed: locked");
    BL.issues[0].pts = 5;
    document.body.click();
    await new Promise((r) => setTimeout(r, 500));
    expect(calls.filter((c) => c[0] === "board_save")).toHaveLength(1);
  });

  it("the move goes to the current project of a workspace with several (H2, P4b3)", async () => {
    several = true;
    old = board("Login");
    moves = () => ({ created: [["DX-7", "PRJ-1"]], present: [] });
    await open();
    expect(calls.find((c) => c[0] === "board_move_to_project")![1].project).toBe("/proj/api");
  });

  it("the board button opens the Project, or the old board while it still has issues (P4b2)", async () => {
    const { openBoard } = await import("../src/features/board");
    w.codevAgentAvailable = () => false; // with the agent it is always the Project
    await open();
    openBoard();
    expect(w.cur).toBe("project");
    old = { problem: "", seq: 8, sprints: [], stories: [{ id: "DX-7", sprint: 0, role: "", want: "Login", soThat: "", acceptance: [], points: 3, stage: "todo", kind: "feature", prompt: "", note: "", branch: null, meta: { agent: "be" } }] };
    await open();
    openBoard();
    expect(w.cur).toBe("board");
  });

  it("the new texts are in Portuguese with the Portuguese interface", async () => {
    w.LOCALE = "ptAO";
    old = { problem: "", seq: 8, sprints: [], stories: [{ id: "DX-7", sprint: 0, role: "", want: "Login", soThat: "", acceptance: [], points: 3, stage: "todo", kind: "feature", prompt: "", note: "", branch: null, meta: { agent: "be" } }] };
    project = raw([issue("PRJ-1", "todo", { blocked: "x" })]);
    await open();
    expect(pane().textContent).toContain("Quadro antigo");
    expect(pane().querySelector('.tk-row[data-on="PRJ-1"] [title="Bloqueada"]')).not.toBeNull();
  });
});
