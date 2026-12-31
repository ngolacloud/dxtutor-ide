// O painel da issue: cada critério com a resposta e a prova do Co-Dev (nunca pela posição), o que falta para começar
// na língua da interface, e as secções que ficam como a pessoa as deixou quando o painel se volta a pintar.
import { describe, expect, it } from "vitest";
import { answeredCriteria, gwtSteps } from "../src/features/project/domain/criteria";
import { missingText } from "../src/features/project/ui/issue-view";
import { makeProjectView, renderProject } from "../src/features/project/ui/view";
import { parseProject } from "../src/features/project/domain/types";
import type { ProjectService, ProjectState } from "../src/features/project/application/project-service";

const NOW = Date.UTC(2026, 11, 22, 12);
const A = "Dado que o sistema está funcional, Quando o teste corre, Então o ping completa";
const row = (index: number, criterion: string, met = true) => ({ index, criterion, met, evidence: `prova ${index}` });
const issue = (over: Record<string, unknown> = {}) => ({
  key: "P-1", title: "Ping", kind: "task", priority: "medium", points: null, assignee: "", pair: "", epic: "", cos: "standard", blocked: null, rank: 0, state: "review", sprint: null, ready: true,
  description: "", branch: null, acceptance: [{ text: A, done: true }, { text: "prints ok", done: false }], dodDone: [], links: [], changeSets: 0, created: NOW, updated: NOW, since: NOW, ...over,
});
const project = (over: Record<string, unknown> = {}) =>
  parseProject({ root: "/p", keyPrefix: "P", method: "kanban", iterDays: 14, wip: {}, dor: [], dod: [], issues: [issue(over), issue({ key: "P-2" })], sprints: [], releases: [], retro: [], inbox: [] })!;

describe("the criteria with Co-Dev's answers", () => {
  it("an answer belongs to the criterion with the same text; one edited since has none", () => {
    const { criteria, orphans } = answeredCriteria({ acceptance: [{ text: "prints ok", done: false }, { text: `${A} `, done: true }, { text: "new", done: false }], criteriaReport: { criteria: [row(1, A), row(2, "prints ok", false), row(3, "gone")], summary: "" } });
    expect(criteria.map((c) => c.answer?.index ?? null)).toEqual([2, 1, null]);
    expect(orphans.map((o) => o.index)).toEqual([3]);
  });

  it("splits Given / When / Then in both languages and leaves the rest alone", () => {
    expect(gwtSteps(A)).toEqual([["Dado que", "o sistema está funcional"], ["Quando", "o teste corre"], ["Então", "o ping completa"]]);
    expect(gwtSteps("Given 4 packets, when 1 is lost, then loss is 25%")?.map((x) => x[0])).toEqual(["Given", "when", "then"]);
    expect(gwtSteps("123 is one token")).toBeNull();
  });

  it("says what is missing in the interface's language, and shows the store's sentence for an unknown code", () => {
    expect(missingText({ code: "scope", what: "", text: "file scope" })).toBe("The files Co-Dev may change");
    expect(missingText({ code: "dep", what: "P-7", text: "dependency P-7 Done" })).toBe("P-7 must be done first");
    expect(missingText({ code: "toString", what: "", text: "something new" })).toBe("something new");
  });
});

describe("the stable id (ADR-0022 W1)", () => {
  const bar = (over: Record<string, unknown>): string => {
    const st = { status: "ready", project: project(over), error: null, view: "board", selected: "P-1", detail: null, reports: null, filters: { q: "", quick: [], me: "" }, swim: "epic", prompt: null, drift: null, sprintPlan: null } as unknown as ProjectState;
    const host = document.createElement("div");
    host.innerHTML = renderProject(st, NOW);
    return host.querySelector(".pj-issue .pj-key")!.textContent!;
  };
  it("shows beside the key while the issue is in activity, and only then", () => {
    const uid = "k7f3q9x2ma";
    for (const state of ["progress", "review", "accept"]) expect(bar({ uid, state })).toBe(`P-1 · ${uid}`);
    for (const state of ["todo", "done"]) expect(bar({ uid, state })).toBe("P-1");
    expect(bar({ state: "progress" })).toBe("P-1"); // a store of before the ids
  });
});

describe("the panel across repaints", () => {
  it("shows each criterion once with its proof, and keeps the sections the person opened — per issue", () => {
    let paint = (): void => undefined;
    const st = { status: "ready", project: project({ criteriaReport: { criteria: [row(1, A), row(2, "prints ok", false)], summary: "" } }), error: null, view: "board", selected: "P-1", detail: null, reports: null, filters: { q: "", quick: [], me: "" }, swim: "epic", prompt: null, drift: null, sprintPlan: null } as unknown as ProjectState;
    const host = document.createElement("div");
    document.body.append(host);
    makeProjectView({ state: () => st, onChange: (f: () => void) => (paint = f), open: async () => undefined } as unknown as ProjectService, () => NOW).mount(host);
    const sec = (id: string) => host.querySelector<HTMLDetailsElement>(`details[data-sec="${id}"]`)!;
    expect(host.querySelectorAll(".pj-crit")).toHaveLength(2);
    expect(host.querySelector(".pj-issue")!.textContent!.split("o ping completa")).toHaveLength(2);
    // a met criterion folds its proof; one that is not met shows it
    expect([sec("proof-0").open, sec("proof-1").open]).toEqual([false, true]);
    expect([sec("props").open, sec("review").open]).toEqual([false, true]);
    sec("props").open = true;
    sec("review").open = false;
    paint();
    expect([sec("props").open, sec("review").open]).toEqual([true, false]);
    paint();
    expect([sec("props").open, sec("review").open]).toEqual([true, false]);
    st.selected = "P-2";
    paint();
    expect([sec("props").open, sec("review").open]).toEqual([false, true]);
    host.remove();
  });
});

describe("a card whose tests are running", () => {
  it("says so only while they run", () => {
    const card = (testing: string[]): string => {
      const host = document.createElement("div");
      host.innerHTML = renderProject({ status: "ready", project: project(), error: null, view: "board", selected: null, detail: null, reports: null, filters: { q: "", quick: [], me: "" }, swim: "epic", prompt: null, drift: null, sprintPlan: null, testing } as unknown as ProjectState, NOW);
      return host.querySelector(".pj-card")!.textContent!;
    };
    expect(card(["P-1"])).toMatch(/running tests|a testar/);
    expect(card(["P-2"])).not.toMatch(/running tests|a testar/);
  });
});

describe("the card and the panel say the same", () => {
  const html = (over: Record<string, unknown> = {}) => {
    const p = { ...project({ dodDone: [true, false], ...over }), dod: ["Tests pass", "Reviewed"] };
    const host = document.createElement("div");
    host.innerHTML = renderProject({ status: "ready", project: p, error: null, view: "board", selected: "P-1", detail: null, reports: null, filters: { q: "", quick: [], me: "" }, swim: "epic", prompt: null, drift: null, sprintPlan: null } as unknown as ProjectState, NOW);
    return host;
  };

  it("counts the criteria and the Definition of Done apart, with the same numbers in both places", () => {
    const h = html({ acceptance: [{ text: A, done: true }, { text: "prints ok", done: true }] });
    expect([...h.querySelectorAll('.pj-card[data-on="P-1"] .pj-meta')].map((e) => e.textContent)).toEqual(["✓ 2/2", "DoD 1/2"]);
    expect(h.querySelector(".pj-block h3 .pj-fold-s")!.textContent).toBe("2 of 2");
    expect(h.querySelector('[data-sec="dod"] .pj-fold-s')!.textContent).toBe("1 of 2");
  });

  it("the back button names the column it goes to, on screen, in its tooltip and to a screen reader", () => {
    const b = html().querySelector('[data-action="pj-move"][data-on="progress"]')!;
    expect(b.textContent).toBe("← In Progress");
    expect([b.getAttribute("title"), b.getAttribute("aria-label")]).toEqual(["Back to In Progress", "Back to In Progress"]);
  });
});
