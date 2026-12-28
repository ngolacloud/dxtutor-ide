import { describe, expect, it, vi } from "vitest";
import { issueRequirementIds, parseSpecView, requirementId, specIds } from "../src/features/project/domain/spec";
import { parseProject } from "../src/features/project/domain/types";
import { viewsFor } from "../src/features/project/domain/board";
import { makeProjectService } from "../src/features/project/application/project-service";
import type { ProjectDeps } from "../src/features/project/application/ports";
import { renderProject } from "../src/features/project/ui/view";
import { PROJECT_SPEC_MESSAGES } from "../src/features/project/ui/spec-messages";

/* E2b: the specification in the Project — the «Spec» view over `project_spec` and the issue ↔ requirement
   link (`update_issue` with `requirements`). The rules (ids, problems, which issues implement an item) are
   Rust's (tutor-board `spec::view`, `issue_requirements`, `requirement_ids`); here the shape the UI reads, the
   use case and the markup. */

const NOW = Date.UTC(2026, 11, 5, 12);

const item = (id: string, over: Record<string, unknown> = {}) => ({ id, title: `Title of ${id}`, file: "docs/spec/requirements.md", line: 3, fields: {}, criteria: [], code: [], refs: [], ...over });

const SPEC = {
  exists: true,
  title: "Shop",
  context: { mercado: "Angola" },
  requirements: [
    item("RF-1", { fields: { prioridade: "Must", estado: "Implementado" }, criteria: ["Dado … Quando … Então …"], code: ["src/cart/**"] }),
    item("RF-2", { line: 12, fields: { confiança: "inferida" } }),
  ],
  rules: [item("RN-1", { file: "docs/spec/business-rules.md" })],
  quality: [],
  constraints: [],
  adrs: [{ id: "ADR-1", number: 1, title: "SQLite", file: "docs/adr/0001-sqlite.md", status: "accepted", statusText: "Aceite", sections: [], refs: [] }],
  unreadable: [],
  problems: [
    { code: "INFERRED", severity: "gap", file: "docs/spec/requirements.md", line: 12, id: "RF-2", message: "inferred, a person confirms it" },
    { code: "NO_CRITERIA", severity: "error", file: "docs/spec/requirements.md", line: 12, id: "RF-2", message: "no criteria" },
  ],
  confirmed: 2,
  inferred: 1,
  inferredIds: ["RF-2"],
  issues: { "RF-1": [{ key: "SH-1", title: "Cart total", state: "accept", linked: true }], "RN-1": [{ key: "SH-1", title: "Cart total", state: "accept", linked: false }] },
};

const project = (issue: Record<string, unknown> = {}) => ({
  root: "/shop",
  keyPrefix: "SH",
  method: "kanban",
  iterDays: 14,
  wip: {},
  dor: [],
  dod: [],
  checks: [],
  issues: [
    { key: "SH-1", title: "Cart total", kind: "story", priority: "high", points: 5, state: "accept", rank: 0, ready: true, description: "Follows RN-1.", acceptance: [{ text: "Given a cart When I add Then it counts (RF-9)", done: true }], dodDone: [], links: [], scope: [], deps: [], missing: [], requirements: ["RF-1"], ...issue },
  ],
  sprints: [],
  releases: [],
  retro: [],
  inbox: [],
});

describe("the specification as the UI reads it", () => {
  it("parses the view", () => {
    const s = parseSpecView(SPEC)!;
    expect(s.requirements.map((i) => i.id)).toEqual(["RF-1", "RF-2"]);
    expect(s.adrs[0]).toEqual({ id: "ADR-1", title: "SQLite", file: "docs/adr/0001-sqlite.md", status: "Aceite" });
    expect(s.problems[1].severity).toBe("error");
    expect(s.issues["RF-1"][0]).toEqual({ key: "SH-1", title: "Cart total", state: "accept", linked: true });
    expect(specIds(s)).toEqual(["RF-1", "RF-2", "RN-1"]);
    expect(parseSpecView({})).toBeNull();
    expect(parseSpecView({ exists: false })!.requirements).toEqual([]);
  });

  it("an issue's requirements: linked first, then the ids its text names (as `spec::ids_in` reads them)", () => {
    const i = parseProject(project())!.issues[0];
    expect(i.requirements).toEqual(["RF-1"]);
    expect(issueRequirementIds(i)).toEqual([
      { id: "RF-1", linked: true },
      { id: "RN-1", linked: false },
      { id: "RF-9", linked: false },
    ]);
    // a word that only contains an id, lower case or an ADR is not one
    expect(issueRequirementIds({ ...i, requirements: [], description: "XRF-2 rf-3 ADR-1 RNF-4", acceptance: [] }).map((x) => x.id)).toEqual(["RNF-4"]);
    expect(requirementId(" rf-3 ")).toBe("RF-3");
    expect(requirementId("ADR-1")).toBeNull();
    expect(requirementId("RF-")).toBeNull();
  });

  it("the Spec view is in every method", () => {
    for (const m of ["kanban", "scrum", "xp", "scrumxp"] as const) expect(viewsFor(m)).toContain("spec");
  });

  it("every text has both languages", () => {
    expect(Object.keys(PROJECT_SPEC_MESSAGES.ptAO).sort()).toEqual(Object.keys(PROJECT_SPEC_MESSAGES.en).sort());
  });
});

function deps(spec: unknown = SPEC) {
  const ops: Array<Record<string, unknown>> = [];
  const toasts: string[] = [];
  let requirements: string[] = ["RF-1"];
  const d: ProjectDeps = {
    gateway: {
      available: () => true,
      load: vi.fn(async () => project({ requirements })),
      apply: vi.fn(async (_r: string, op: Record<string, unknown>) => {
        ops.push(op);
        if (Array.isArray(op.requirements)) requirements = op.requirements as string[];
        return project({ requirements });
      }),
      issue: vi.fn(async () => ({ activity: [], changeSets: [] })),
      reports: vi.fn(async () => ({})),
      spec: vi.fn(async () => spec),
    },
    workspace: { root: () => "/shop", me: () => "Ana" },
    git: { available: () => true, branch: vi.fn(async () => undefined), log: vi.fn(async () => []) },
    codev: { available: () => true, workWith: vi.fn() },
    dialog: { prompt: async () => null, confirm: async () => true },
    notify: { toast: (m) => toasts.push(m) },
    now: () => NOW,
    openAt: vi.fn(),
  };
  return { d, ops, toasts };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("the use case", () => {
  it("reads the specification when the view opens, and again after a change", async () => {
    const t = deps();
    const s = makeProjectService(t.d);
    await s.open();
    expect(t.d.gateway.spec).not.toHaveBeenCalled();
    s.setView("spec");
    await flush();
    expect(t.d.gateway.spec).toHaveBeenCalledWith("/shop");
    expect(s.state().spec?.data?.requirements).toHaveLength(2);
    await s.apply({ op: "settings" });
    await flush();
    expect(t.d.gateway.spec).toHaveBeenCalledTimes(2);
  });

  it("selecting an issue reads it once, for the issue's requirements", async () => {
    const t = deps();
    const s = makeProjectService(t.d);
    await s.open();
    s.select("SH-1");
    await flush();
    s.select("SH-1");
    await flush();
    expect(t.d.gateway.spec).toHaveBeenCalledTimes(1);
  });

  it("links and unlinks a requirement through `update_issue`; an id that is not one is refused here", async () => {
    const t = deps();
    const s = makeProjectService(t.d);
    await s.open();
    expect(await s.linkRequirement("SH-1", " rn-1 ")).toBe(true);
    expect(t.ops.at(-1)).toEqual({ op: "update_issue", key: "SH-1", requirements: ["RF-1", "RN-1"] });
    expect(await s.linkRequirement("SH-1", "RF-1")).toBe(true);
    expect(t.ops).toHaveLength(1);
    expect(await s.linkRequirement("SH-1", "ADR-1")).toBe(false);
    expect(t.toasts.at(-1)).toContain("ADR-1");
    expect(await s.unlinkRequirement("SH-1", "RF-1")).toBe(true);
    expect(t.ops.at(-1)).toEqual({ op: "update_issue", key: "SH-1", requirements: ["RN-1"] });
    expect(s.state().project!.issues[0].requirements).toEqual(["RN-1"]);
  });

  it("a newer read wins (another folder opened meanwhile)", async () => {
    const t = deps();
    let release: (v: unknown) => void = () => {};
    (t.d.gateway.spec as ReturnType<typeof vi.fn>).mockImplementationOnce(() => new Promise((r) => (release = r)));
    const s = makeProjectService(t.d);
    await s.open();
    s.setView("spec");
    await s.open(); // reads again
    await flush();
    release({ ...SPEC, title: "OLD" });
    await flush();
    expect(s.state().spec?.data?.title).toBe("Shop");
  });
});

describe("the markup", () => {
  async function ready(spec: unknown = SPEC) {
    const t = deps(spec);
    const s = makeProjectService(t.d);
    await s.open();
    s.setView("spec");
    await flush();
    return { t, s };
  }

  it("the Spec tab: counts, problems that open the file, one table per kind with the issues", async () => {
    const { s } = await ready();
    const html = renderProject(s.state(), NOW);
    expect(html).toContain('data-action="pj-view" data-on="spec"');
    expect(html).toContain("2 requirements · 1 business rules · 0 quality · 0 constraints · 1 ADRs");
    expect(html).toContain("1 inferred, to confirm");
    expect(html).toContain("Problems (1 errors, 1 gaps)");
    expect(html).toContain('data-action="pj-spec-open" data-on="docs/spec/requirements.md|12"');
    expect(html).toContain('data-action="pj-spec-open" data-on="docs/adr/0001-sqlite.md|1"');
    expect(html).toContain("Functional requirements");
    expect(html).toContain("Business rules");
    expect(html).not.toContain("Constraints</span>");
    expect(html).toMatch(/<span class="pj-req linked" data-action="pj-open" data-on="SH-1"/);
    expect(html).toMatch(/<span class="pj-req" data-action="pj-open" data-on="SH-1"/);
    expect(html).toContain("Must");
    expect(html).toContain("<code>src/cart/**</code>");
    expect(html).toContain('class="pj-tag-inf"');
  });

  it("without a specification it says how to write one", async () => {
    const { s } = await ready({ exists: false, title: "", context: {}, requirements: [], rules: [], quality: [], constraints: [], adrs: [], problems: [], confirmed: 0, inferred: 0, inferredIds: [], issues: {} });
    const html = renderProject(s.state(), NOW);
    expect(html).toContain("No specification yet");
    expect(html).toContain("/spec");
    expect(html).toContain("/reverse");
  });

  it("an error of the store is said, with Reload", async () => {
    const t = deps();
    (t.d.gateway.spec as ReturnType<typeof vi.fn>).mockRejectedValueOnce({ code: "invalid", message: "no folder" });
    const s = makeProjectService(t.d);
    await s.open();
    s.setView("spec");
    await flush();
    const html = renderProject(s.state(), NOW);
    expect(html).toContain("Could not read the specification: no folder");
    expect(html).toContain('data-action="pj-spec-reload"');
  });

  it("the issue panel: linked (removable), named, and an id the specification does not have", async () => {
    const { s } = await ready();
    s.select("SH-1");
    await flush();
    const html = renderProject(s.state(), NOW);
    expect(html).toContain("Requirements</div>");
    expect(html).toMatch(/<span class="pj-req linked" title="Title of RF-1">RF-1<button class="pj-icon" title="Unlink" data-action="pj-req-del" data-on="RF-1">/);
    expect(html).toContain('<span class="pj-req" title="Title of RN-1 · named in the issue&#39;s text">RN-1</span>');
    expect(html).toMatch(/<span class="pj-req bad" title="named in the issue&#39;s text · not in the specification">RF-9<\/span>/);
    expect(html).toContain('list="pj-req-ids"');
    expect(html).toContain('<option value="RF-2">Title of RF-2</option>');
    expect(html).toContain('data-action="pj-req-add"');
  });
});
