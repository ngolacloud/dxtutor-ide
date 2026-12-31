import { describe, expect, it, vi } from "vitest";
import { currentStep, parseProcess, PROCESS_STEPS } from "../src/features/project/domain/process";
import { parseProject } from "../src/features/project/domain/types";
import { makeProjectService } from "../src/features/project/application/project-service";
import type { ProjectDeps } from "../src/features/project/application/ports";
import { renderProject } from "../src/features/project/ui/view";
import { itemText } from "../src/features/project/ui/process-view";
import { PROJECT_PROCESS_MESSAGES } from "../src/features/project/ui/process-messages";

/* The issue's process (requirements → architecture → implementation → tests → documentation → review) in the
   Project's issue panel. The states are Rust's (`tutor_board::project::process`, `cargo test -p tutor-board
   process::`, `cargo test -p dxtutor-ide --lib the_process_of_an_issue`); here the shape the UI reads, the use case
   and the markup. */

const NOW = Date.UTC(2026, 11, 7, 12);

const PROCESS = {
  key: "SH-1",
  steps: [
    { id: "requirements", state: "done", items: [{ code: "REQ_OK", ok: true, subject: "RF-1", args: ["Pay by card", "2", "must"] }] },
    { id: "architecture", state: "todo", items: [{ code: "ARCH_NOT_RECORDED", ok: null, subject: "", args: [] }] },
    {
      id: "implementation",
      state: "doing",
      items: [
        { code: "BRANCH", ok: null, subject: "feature/sh-1-pay", args: [] },
        { code: "CHANGES", ok: true, subject: "", args: ["3", "2"] },
      ],
    },
    {
      id: "tests",
      state: "attention",
      items: [
        { code: "TDD_MISSING", ok: false, subject: "", args: [] },
        { code: "RUN", ok: false, subject: "abcdef1", args: ["4", "1", "true", "cargo test"] },
        { code: "CHECK", ok: false, subject: "tests", args: ["cargo test", "true"] },
      ],
    },
    { id: "documentation", state: "attention", items: [{ code: "FOLLOW", ok: false, subject: "RF-1", args: ["CODE_NOT_RECORDED", "RF-1 covers none of src/x.rs"] }] },
    {
      id: "review",
      state: "attention",
      items: [
        { code: "REVIEW", ok: null, subject: "reviewed", args: [String(NOW), "feature/sh-1-pay", "claude"] },
        { code: "VERDICT", ok: true, subject: "met", args: ["2", "2"] },
        { code: "FUNCTIONAL_MISSING", ok: null, subject: "", args: [] },
        { code: "GATE", ok: true, subject: "checks", args: ["ok", ""] },
        { code: "GATE", ok: false, subject: "functional", args: ["not_recorded", ""] },
      ],
    },
  ],
};

const project = () => ({
  root: "/shop",
  keyPrefix: "SH",
  method: "kanban",
  iterDays: 14,
  wip: {},
  dor: [],
  dod: [],
  checks: [],
  issues: [{ key: "SH-1", title: "Pay", kind: "story", priority: "high", points: 3, state: "progress", rank: 0, ready: true, description: "", acceptance: [], dodDone: [], links: [], scope: [], deps: [], missing: [], requirements: ["RF-1"] }],
  sprints: [],
  releases: [],
  retro: [],
  inbox: [],
});

function deps(process?: (root: string, key: string) => Promise<unknown>) {
  const d: ProjectDeps = {
    gateway: {
      available: () => true,
      load: vi.fn(async () => project()),
      apply: vi.fn(async () => project()),
      issue: vi.fn(async () => ({ activity: [], changeSets: [] })),
      reports: vi.fn(async () => ({})),
      ...(process ? { process: vi.fn(process) } : {}),
    },
    workspace: { root: () => "/shop", me: () => "Ana" },
    git: { available: () => true, branch: vi.fn(async () => undefined), log: vi.fn(async () => []) },
    codev: { available: () => true, workWith: vi.fn() },
    dialog: { prompt: async () => null, confirm: async () => true },
    notify: { toast: vi.fn() },
    now: () => NOW,
    openAt: vi.fn(),
  };
  return d;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("the process as the UI reads it", () => {
  it("keeps the six steps in order and never reads an unknown state as done", () => {
    const p = parseProcess(PROCESS)!;
    expect(p.steps.map((s) => s.id)).toEqual([...PROCESS_STEPS]);
    expect(currentStep(p)).toBe("architecture");
    const odd = parseProcess({ key: "SH-1", steps: [{ id: "requirements", state: "finished", items: [{ code: "X", ok: "yes" }] }, { id: "deploy", state: "done", items: [] }] })!;
    expect(odd.steps).toEqual([{ id: "requirements", state: "todo", items: [{ code: "X", ok: null, subject: "", args: [] }] }]);
    expect(parseProcess({ steps: [] })).toBeNull();
    expect(currentStep(parseProcess({ key: "a", steps: [{ id: "review", state: "done", items: [] }] })!)).toBeNull();
  });

  it("every code of the Rust module has a sentence, in both languages", () => {
    const codes = [
      "NO_REQUIREMENT", "NO_SPEC", "REQ_OK", "REQ_INFERRED", "REQ_NO_CRITERIA", "REQ_MISSING", "ADR", "NO_ARCH_RULES",
      "ARCH_RULES_OK", "ARCH_BROKEN", "ARCH_NOT_RECORDED", "BRANCH", "CHANGES", "COMMITS", "NOT_RECORDED", "NOT_STARTED",
      "TEST_FILES", "TDD_RED", "TDD_MISSING", "TDD_NOT_ACCEPTED", "RUN", "NO_TESTS", "DOCS_CHANGED", "SPEC_FOLLOWS",
      "NOTHING_TO_DOCUMENT", "REVIEW_RUNNING", "NO_REVIEW", "NO_BRANCH", "REVIEW", "VERDICT", "SECURITY_HIGH", "DEFECT_HIGH",
      "FUNCTIONAL", "FUNCTIONAL_MISSING",
    ];
    for (const c of codes) expect(PROJECT_PROCESS_MESSAGES.en, c).toHaveProperty(c);
    expect(Object.keys(PROJECT_PROCESS_MESSAGES.ptAO).sort()).toEqual(Object.keys(PROJECT_PROCESS_MESSAGES.en).sort());
  });

  it("turns the items into sentences, and an unknown code into what came", () => {
    const p = parseProject(project())!;
    const fmt = () => "07 Dec";
    const s = parseProcess(PROCESS)!;
    const text = (step: number, k: number) => itemText(s.steps[step].items[k], p, fmt);
    expect(text(0, 0)).toBe("RF-1 — Pay by card · 2 criteria");
    expect(text(2, 1)).toBe("Co-Dev changed 3 files (2 of production code)");
    expect(text(3, 1)).toBe("Tests on abcdef1: 4 passed, 1 failed (with uncommitted changes)");
    expect(text(3, 2)).toBe("Check «tests» did not end (timed out)");
    expect(text(4, 0)).toBe("RF-1: its «Code:» does not record the production code that changed");
    expect(text(5, 0)).toBe("Last review: reviewed · 07 Dec");
    expect(text(5, 4)).toBe("Gate · functional approval: not recorded");
    expect(itemText({ code: "NEW_THING", ok: true, subject: "x", args: ["1"] }, p, fmt)).toBe("NEW_THING x 1");
    expect(itemText({ code: "NOT_RECORDED", ok: null, subject: "", args: ["done"] }, p, fmt)).toContain("«Done»");
  });
});

describe("the use case and the panel", () => {
  it("reads the process with the issue, draws it, and reads it again on demand", async () => {
    const d = deps(async () => PROCESS);
    const s = makeProjectService(d);
    await s.open();
    s.select("SH-1");
    await flush();
    await flush();
    expect(d.gateway.process).toHaveBeenCalledWith("/shop", "SH-1");
    const html = renderProject(s.state(), NOW);
    expect(html).toContain(">Process<");
    expect(html).toContain('data-action="pj-process-reload"');
    expect(html).toContain("Next: Architecture");
    expect(html).toContain('class="pj-proc-chip s-attention"');
    expect(html).toContain("The method asks for test-first and no test failed before the code.");
    s.reloadProcess();
    await flush();
    expect(d.gateway.process).toHaveBeenCalledTimes(2);
    // another issue (or none) forgets it
    s.select(null);
    expect(s.state().process).toBeNull();
  });

  it("an answer for an issue that is no longer selected never paints", async () => {
    let release: (v: unknown) => void = () => undefined;
    const d = deps(() => new Promise((r) => (release = r)));
    const s = makeProjectService(d);
    await s.open();
    s.select("SH-1");
    await flush();
    s.select(null);
    release(PROCESS);
    await flush();
    expect(s.state().process).toBeNull();
  });

  it("a failed read says so; without the backend the section is not there", async () => {
    const d = deps(async () => {
      throw { message: "the issue SH-1 does not exist" };
    });
    const s = makeProjectService(d);
    await s.open();
    s.select("SH-1");
    await flush();
    await flush();
    expect(renderProject(s.state(), NOW)).toContain("Could not read the process: the issue SH-1 does not exist");

    const none = makeProjectService(deps());
    await none.open();
    none.select("SH-1");
    await flush();
    expect(renderProject(none.state(), NOW)).not.toContain(">Process<");
  });
});
