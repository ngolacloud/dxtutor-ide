import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, workspaceApi, gitState, store } from "./harness";

/* ADR-0011, U7p22: o `writeFile`, o `refresh`, o `extOf` e o `short` saíram do window. Os leitores que o `tsc` não via (uma
   fachada, um opcional), cada um com o seu gesto. */
let w: any;
let services: typeof import("../src/app/services").services;
beforeEach(async () => { w = await bootApp(); ({ services } = await import("../src/app/services")); });
afterEach(() => { vi.restoreAllMocks(); });

describe("o workspace fora do window", () => {
  it("nenhum dos quatro nomes lá está", () => {
    expect(["writeFile", "refresh", "extOf", "short"].filter((n) => w[n] !== undefined)).toEqual([]);
  });

  it("o `writeFile` do core e o da ponte do lsp escrevem, e redesenham pelo registo", async () => {
    const core = await import("../src/core");
    const lsp = await import("../src/features/lsp/infrastructure/legacy-bridge");
    const refresh = vi.spyOn(workspaceApi(), "refresh");
    core.writeFile(store().workspaceStore.root + "a.md", "um");
    lsp.editor.writeFile!(store().workspaceStore.root + "b.md", "dois");
    expect([store().workspaceStore.files[store().workspaceStore.root + "a.md"].content, store().workspaceStore.files[store().workspaceStore.root + "b.md"].content]).toEqual(["um", "dois"]);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("a revisão de uma issue mostra o ficheiro sem a raiz", async () => {
    const { VIEW } = await import("../src/app/store/registry");
    const { BL } = await import("../src/features/board");
    const f = store().workspaceStore.root + "src/novo.rs";
    gitState().GIT.trees["feature/x"] = { ...gitState().GIT.trees.develop, [f]: "fn a() {}" };
    BL.issues.push({ id: "T-9", title: "x", type: "feature", pts: 1, stage: "func", branch: "feature/x" } as any);
    const host = document.createElement("div");
    VIEW.review({ id: "r", title: "r", kind: "review", issue: "T-9" } as any, host);
    expect([...host.querySelectorAll(".diff-h b")].map((b) => b.textContent)).toContain("src/novo.rs");
  });
});

describe("o harness, que lia o `short` e o `log` do window", () => {
  it("código reservado à pessoa bloqueia a edição e regista-o, sem rebentar", async () => {
    const { doTool } = await import("../src/features/codev");
    const { HARN } = await import("../src/features/team");
    HARN.human.push("code");
    const log = vi.spyOn(services.shell!, "log");
    const p = Object.keys(store().workspaceStore.files)[0], before = store().workspaceStore.files[p].content;
    const host = document.createElement("div");
    document.body.append(host);
    await expect(doTool({ t: "edit", p, find: before, rep: "x" } as any, host)).resolves.toBe(false);
    expect(store().workspaceStore.files[p].content).toBe(before);
    expect(log).toHaveBeenCalledWith("harness", expect.stringContaining("human-only"));
  });
});
