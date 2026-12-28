import { afterEach, describe, expect, it, vi } from "vitest";
import { makeProjectService } from "../src/features/project/application/project-service";
import type { ProjectDeps } from "../src/features/project/application/ports";
import { viewsFor } from "../src/features/project/domain/board";
import { parseSprintNow, parseTeam, spanStart } from "../src/features/project/domain/team";
import { drawSprint, sprintLabel } from "../src/features/project/ui/sprint-status";
import { renderProject } from "../src/features/project/ui/view";

/* ADR-0018 G5a — the running sprint in the status bar, the Daily and «Team & pairs». Who did what is computed and tested
 * in Rust (`tutor_board::project::team`); here, the period, how the UI reads the answer and what it shows. */

const NOW = new Date(2026, 11, 23, 9, 30).getTime(); // a Wednesday
const DAY = 86_400_000;
const at = (y: number, m: number, d: number): number => new Date(y, m, d).getTime();

const item = (key: string, over: Record<string, unknown> = {}) => ({ key, title: `Issue ${key}`, state: "progress", from: null, commits: 0, entered: NOW - 3 * DAY, blocked: null, with: "", ...over });
const person = (name: string, over: Record<string, unknown> = {}) => ({ name, done: [], moved: [], now: [], next: [], points: 0, donePoints: 0, ...over });
const TEAM = {
  since: at(2026, 11, 22), pairDays: 28,
  people: [
    person("Ana", { done: [item("P-1", { state: "done", from: "accept" })], moved: [item("P-2", { state: "review", from: "progress", commits: 2 })], now: [item("P-2", { state: "review", with: "Rui", blocked: "waiting for the bank" })], points: 8, donePoints: 3 }),
    person("Rui", { now: [item("P-2", { state: "review", with: "Ana", blocked: "waiting for the bank" })], next: [item("P-3", { state: "todo" })] }),
    person("", { next: [item("P-9", { state: "todo", title: "<img src=x>" })] }),
  ],
  pairs: [{ a: "Ana", b: "Rui", keys: ["P-2"], active: true }], apart: [["Ana", "Eva"]],
};
const raw = (method = "scrum") => ({ root: "/proj", keyPrefix: "P", method, iterDays: 10, wip: {}, dor: [], dod: [], issues: [], sprints: [], releases: [], retro: [], inbox: [] });

function service(team: (since: number) => Promise<unknown>, method = "scrum") {
  const seen: number[] = [];
  const d: ProjectDeps = {
    gateway: { available: () => true, load: async () => raw(method), apply: async () => raw(method), issue: async () => ({ activity: [], changeSets: [] }), reports: async () => ({}), team: (_r, since) => { seen.push(since); return team(since); } },
    workspace: { root: () => "/proj", me: () => "Ana" },
    git: { available: () => false, branch: async () => undefined, log: async () => [] },
    codev: { available: () => false, workWith: vi.fn() },
    dialog: { prompt: () => null, confirm: () => true },
    notify: { toast: () => undefined },
    now: () => NOW,
  };
  return { s: makeProjectService(d), seen };
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const html = (s: ReturnType<typeof makeProjectService>): HTMLElement => { const d = document.createElement("div"); d.innerHTML = renderProject(s.state(), NOW); return d; };

describe("the period of a Daily", () => {
  it("begins with the last working day, across a weekend", () => {
    expect(spanStart("day", NOW)).toBe(at(2026, 11, 22));
    expect(spanStart("day", new Date(2026, 11, 21, 8).getTime())).toBe(at(2026, 11, 18)); // Monday → Friday
    expect(spanStart("day", new Date(2026, 11, 20, 8).getTime())).toBe(at(2026, 11, 18)); // Sunday → Friday
    expect(spanStart("week", NOW)).toBe(at(2026, 11, 16));
  });
});

describe("the answer of the store", () => {
  it("is narrowed; anything else is nothing", () => {
    expect(parseTeam(TEAM)?.people[0].moved[0]).toMatchObject({ key: "P-2", from: "progress", state: "review", commits: 2 });
    expect(parseTeam(null)).toBeNull();
    expect(parseTeam({ people: "x" })).toBeNull();
    expect(parseTeam({ people: [], apart: [["a"], ["a", "b"], 3] })?.apart).toEqual([["a", "b"]]);
    expect(parseSprintNow(null)).toBeNull();
  });
});

describe("the views", () => {
  it("belong to the methods with a daily; continuous flow keeps its own", () => {
    for (const m of ["scrum", "xp", "scrumxp"] as const) expect(viewsFor(m)).toEqual(expect.arrayContaining(["daily", "team"]));
    expect(viewsFor("kanban")).not.toContain("daily");
  });

  it("the Daily shows each person, and a blocked issue of a pair once at the top", async () => {
    const { s, seen } = service(async () => TEAM);
    await s.open(); s.setView("daily"); await settle();
    const d = html(s);
    const days = [...d.querySelectorAll(".pj-tm-day")].map((x) => x.textContent ?? "");
    expect(days).toHaveLength(3);
    expect(days[0]).toContain("P-1"); expect(days[0]).toContain("In Progress → In Review · 2 commit(s)");
    expect(days[1]).toContain("with Ana"); expect(days[1]).toContain("P-3");
    expect(days[2]).toContain("Up for grabs"); expect(d.querySelector("img")).toBeNull();
    expect(d.querySelectorAll(".pj-tm-stuck .pj-row")).toHaveLength(1);
    expect(seen).toEqual([at(2026, 11, 22)]);
    await s.loadTeam("week");
    expect(seen[1]).toBe(at(2026, 11, 16));
    expect(html(s).querySelector('.pj-chip.on')?.getAttribute("data-on")).toBe("week");
  });

  it("«Team & pairs» shows who has what, who pairs, and who has not yet", async () => {
    const { s } = service(async () => TEAM);
    await s.open(); s.setView("team"); await settle();
    const d = html(s);
    expect(d.querySelector(".pj-tm-table")?.textContent).toContain("3 / 8");
    expect(d.querySelector(".pj-tm-pair")?.textContent).toContain("Ana + Rui");
    expect(d.textContent).toContain("Ana + Eva");
    expect(d.querySelectorAll('.pj-tm-key[data-on="P-2"]').length).toBeGreaterThan(1);
  });

  it("follow the board: an operation reads them again", async () => {
    const { s, seen } = service(async () => TEAM);
    await s.open(); s.setView("team"); await settle();
    await s.apply({ op: "comment", key: "P-2", text: "x" });
    expect(seen).toHaveLength(2);
  });

  it("say what failed, and what is missing when nobody has work", async () => {
    const bad = service(async () => { throw { code: "db", message: "disk is full" }; });
    await bad.s.open(); bad.s.setView("daily"); await settle();
    expect(html(bad.s).textContent).toContain("disk is full");
    expect(html(bad.s).querySelector('[data-action="pj-team-reload"]')).not.toBeNull();
    const none = service(async () => ({ ...TEAM, people: [], pairs: [], apart: [] }));
    await none.s.open(); none.s.setView("daily"); await settle();
    expect(html(none.s).textContent).toContain("Give the issues an owner");
  });

  it("an older answer never replaces a newer one", async () => {
    const waits: Array<(v: unknown) => void> = [];
    const { s } = service(() => new Promise((r) => waits.push(r)));
    await s.open(); s.setView("daily");
    void s.loadTeam("week");
    waits[1]({ ...TEAM, people: [person("New", { points: 1 })] }); await settle();
    waits[0](TEAM); await settle();
    expect(s.state().team?.data?.people.map((p) => p.name)).toEqual(["New"]);
  });
});

describe("the status bar", () => {
  afterEach(() => { document.body.innerHTML = ""; });
  const S = { id: "s", name: "Sprint 3", goal: "Pay", daysLeft: 4, points: 21, donePoints: 8, issues: 6, doneIssues: 2 };
  it("shows the sprint, its lateness, and issues when nothing is estimated", () => {
    expect(sprintLabel(S)).toBe("Sprint 3 · 4 d · 8/21 pts");
    expect(sprintLabel({ ...S, points: 0, donePoints: 0 })).toBe("Sprint 3 · 4 d · 2/6 issues");
    document.body.innerHTML = '<button id="st-tests"></button>';
    drawSprint({ ...S, daysLeft: 0 });
    const el = document.getElementById("st-sprint")!;
    expect(el.classList.contains("late")).toBe(true);
    expect(el.dataset.action).toBe("pj-sprint-open");
    drawSprint(S);
    expect(document.querySelectorAll("#st-sprint")).toHaveLength(1);
    expect(el.classList.contains("late")).toBe(false);
    drawSprint(null);
    expect(document.getElementById("st-sprint")).toBeNull();
  });
});
