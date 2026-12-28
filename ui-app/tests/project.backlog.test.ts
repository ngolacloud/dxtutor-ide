import { describe, expect, it, vi } from "vitest";
import { makeProjectService } from "../src/features/project/application/project-service";
import type { ProjectDeps } from "../src/features/project/application/ports";

/* `/project` with the issues the draft says are already built (toolset 18): the use case asks the human with the
   exact action and the list of built issues, and passes the choice to the store. The store checks the evidence
   again and moves them to Done (Rust: `tutor_board::project::backlog`, `board::project_create_from_backlog`). */

const project = { root: "/shop", keyPrefix: "SH", method: "scrum", iterDays: 14, wip: {}, dor: [], dod: [], issues: [], sprints: [], releases: [], retro: [], inbox: [] };

function deps(approved = true) {
  const asked: Array<Record<string, unknown>> = [];
  const sent: unknown[][] = [];
  const d: ProjectDeps = {
    gateway: {
      available: () => true,
      load: vi.fn(async () => project),
      apply: vi.fn(async () => project),
      issue: vi.fn(async () => ({ activity: [], changeSets: [] })),
      reports: vi.fn(async () => ({})),
      createFromBacklog: vi.fn(async (...a: unknown[]) => {
        sent.push(a);
        return { project, created: [["B1", "SH-1"], ["B4", "SH-2"]], existing: [], sprints: ["S1"], ready: [], done: a[6] ? ["SH-2"] : [], notReady: [] };
      }),
    },
    workspace: { root: () => "/shop", me: () => "Ana" },
    git: { available: () => true, branch: vi.fn(async () => undefined), log: vi.fn(async () => []) },
    codev: { available: () => true, workWith: vi.fn() },
    dialog: { prompt: async () => null, confirm: async () => true },
    notify: { toast: vi.fn() },
    human: {
      approve: vi.fn(async (req) => {
        asked.push(req);
        return { approved };
      }),
    },
  };
  return { d, asked, sent };
}

const request = { hash: "abc", plan: { sprints: [] }, ready: false, issues: 2, sprints: 1, built: ["B4 Login — files: src/auth/login.rs; tests: tests/login.rs"] };

describe("creating the Project with what is already built", () => {
  it("lists the built issues in the approval and sends the choice to the store", async () => {
    const { d, asked, sent } = deps();
    const c = await makeProjectService(d).createFromBacklog({ ...request, done: true });
    expect(asked[0].command).toBe("project_create_from_backlog .dxtutor/backlog.json · 2 issues · 1 sprints · done 1");
    expect(asked[0].list).toEqual(expect.objectContaining({ items: request.built }));
    expect((asked[0].list as { heading: string }).heading).toMatch(/Done/);
    expect(sent[0][6]).toBe(true);
    expect(c!.done).toEqual(["SH-2"]);
  });

  it("without the choice, they are created as work to do (the dialog says so)", async () => {
    const { d, asked, sent } = deps();
    await makeProjectService(d).createFromBacklog({ ...request, done: false });
    expect(asked[0].command).not.toContain("done");
    expect(asked[0].list).toEqual(expect.objectContaining({ items: request.built }));
    expect(sent[0][6]).toBe(false);
  });

  it("nothing built: no list; refused: the store is not called", async () => {
    const { d, asked, sent } = deps(false);
    expect(await makeProjectService(d).createFromBacklog({ ...request, built: [], done: true })).toBeNull();
    expect(asked[0].list).toBeUndefined();
    expect(asked[0].command).not.toContain("done");
    expect(sent).toEqual([]);
  });
});
