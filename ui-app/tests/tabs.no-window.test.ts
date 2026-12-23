import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, tabs, store } from "./harness";

/* ADR-0011, U7p21: o `openTab`, o `openPath`, o `tabOf` e o `show` saíram do window. Quem os procurava lá por nome, por
   uma fachada na própria linha ou como opcional ficaria sem efeito, sem o `tsc` acusar: aqui carrega-se em cada um. */
let w: any;
let KEY: string;
const press = (action: string, on = "") => {
  document.body.insertAdjacentHTML("beforeend", '<button id="probe"></button>');
  const b = document.getElementById("probe")!;
  b.dataset.action = action;
  b.dataset.on = on;
  b.click();
  b.remove();
};
const bar = () => [...document.querySelectorAll<HTMLElement>("#breadcrumbs .ed-acts button")].map((b) => b.dataset.action);

beforeEach(async () => {
  w = await bootApp();
  KEY = Object.keys(store().workspaceStore.files)[0];
});
afterEach(() => { delete w.DXR; vi.restoreAllMocks(); });

describe("os separadores fora do window", () => {
  it("nenhum dos quatro nomes lá está", () => {
    expect(["openTab", "openPath", "tabOf", "show"].filter((n) => w[n] !== undefined)).toEqual([]);
  });

  it("o `show` exportado é o composto: a barra de acções aparece por import, pelo registo e pelo core", async () => {
    const T = await import("../src/features/tabs");
    const core = await import("../src/core");
    expect(T.show).toBe(tabs().show);
    T.openPath(KEY);
    expect(bar()).toEqual(expect.arrayContaining(["tabs:explainCmd", "tabs:reviewCmd", "tabs:startDebug", "tabs:dxRun", "tabs:hoodCmd"]));
    const n = bar().length;
    T.show(KEY);
    expect(bar()).toHaveLength(n);
    core.show(KEY);
    expect(bar()).toHaveLength(n);
  });

  it("as acções que o procuravam por nome: diff, problemas e equipa", async () => {
    const open = vi.spyOn(tabs(), "openPath").mockImplementation(() => {});
    const show = vi.spyOn(tabs(), "show").mockImplementation(() => {});
    press("diff:open", KEY);
    press("diagnostics:open", JSON.stringify([KEY, 3]));
    press("team:openHarness");
    expect(open.mock.calls).toEqual([[KEY], [KEY, 3], [store().workspaceStore.root + ".dxtutor/harness.toml"]]);
    store().editorStore.currentTabId = KEY;
    press("team:talk", "be");
    expect(show).toHaveBeenLastCalledWith(KEY);
  });

  it("as tarefas: tomar e devolver uma issue volta a desenhar o separador", async () => {
    const { BL } = await import("../src/features/board");
    const it0 = { id: "T-1", title: "x", type: "feature", pts: 1, stage: "dev" } as any;
    BL.issues.push(it0);
    const show = vi.spyOn(tabs(), "show").mockImplementation(() => {});
    press("tasks:takeIt", "T-1");
    expect(it0.owner).toBe("you");
    press("tasks:giveBack", "T-1");
    expect(it0.owner).toBeUndefined();
    expect(show).toHaveBeenCalledTimes(2);
  });

  it("o quadro aberto redesenha-se quando o workspace muda", async () => {
    const { bus } = await import("../src/app/bus");
    const { editorStore } = await import("../src/app/store/editor");
    editorStore.tabs.push({ id: "board", title: "Board", kind: "board" } as any);
    editorStore.currentTabId = "board";
    const show = vi.spyOn(tabs(), "show").mockImplementation(() => {});
    bus.emit("workspace:changed", { fromEditor: false } as any);
    expect(show).toHaveBeenCalledWith("board");
  });

  it("as pontes que os tinham como opcionais: lsp, runner, project, arch, jump e o grafo", async () => {
    const open = vi.spyOn(tabs(), "openPath").mockImplementation(() => {});
    const openTab = vi.spyOn(tabs(), "openTab").mockImplementation(() => {});
    const show = vi.spyOn(tabs(), "show").mockImplementation(() => {});
    const rel = KEY.slice(store().workspaceStore.root.length);
    const [lsp, runner, project, arch, jump, scm] = [
      await import("../src/features/lsp/infrastructure/legacy-bridge"), await import("../src/features/runner/infrastructure/legacy-bridge"),
      await import("../src/features/project/infrastructure/legacy-bridge"), await import("../src/features/arch/infrastructure/legacy-bridge"),
      await import("../src/features/jump/infrastructure/legacy-bridge"), await import("../src/features/scm/infrastructure/legacy-bridge"),
    ];
    w.DXR = { root: "/tmp/p" };
    lsp.editor.open(KEY, 2, 0);
    expect(runner.openLogLink(rel, 4, null)).toBe(true);
    project.openAt(rel, 5);
    await project.openProjectFile(rel);
    scm.openRel(rel, 6);
    expect(open.mock.calls).toEqual([[KEY, 2], [KEY, 4], [KEY, 5], [KEY], [KEY, 6]]);
    const t = { id: "x", title: "X", kind: "x" };
    project.openTab(t);
    arch.openTab(t);
    expect(openTab.mock.calls).toEqual([[t], [t]]);
    jump.showTab("x");
    expect(show).toHaveBeenLastCalledWith("x");
  });
});
