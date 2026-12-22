import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bootApp, gitState, tabs, store } from "./harness";

/* ADR-0011, U7p25: o estado do git (`GIT`, `STAGED`, `COMMITS`, `BRANCH`, `AUTHOR`), os ambientes (`ENVS`), o `hoodCmd` e o
   `boot7` saíram do window. Cada leitor que o `tsc` não via (uma fachada, um opcional, um `callGlobal`) com o seu gesto. */
let w: any;
beforeEach(async () => { w = await bootApp(); });
afterEach(() => { localStorage.clear(); });

describe("o estado do git e dos ambientes fora do window", () => {
  it("nenhum dos oito nomes lá está", () => {
    expect(["GIT", "STAGED", "COMMITS", "BRANCH", "AUTHOR", "ENVS", "hoodCmd", "boot7"].filter((n) => w[n] !== undefined)).toEqual([]);
  });

  it("um checkout muda o ramo para todos os que o lêem", async () => {
    const { checkout } = await import("../src/features/scm");
    const board = await import("../src/features/board/infrastructure/legacy-bridge");
    const sessions = await import("../src/features/sessions/infrastructure/legacy-bridge");
    checkout("feature/estado", true);
    expect([gitState().gitStore.branch, board.branch(), sessions.currentBranch()]).toEqual(["feature/estado", "feature/estado", "feature/estado"]);
    gitState().gitStore.branch = "no git";
    expect(sessions.currentBranch()).toBe("");
  });

  it("um checkpoint guarda e repõe o ramo, o modelo e o stage", async () => {
    const { checkpoint, restoreCkpt } = await import("../src/features/checkpoint");
    const { checkout } = await import("../src/features/scm");
    const { GIT, STAGED, gitStore } = gitState();
    const id = checkpoint("antes");
    checkout("feature/fora", true);
    STAGED.add(store().workspaceStore.root + "x.rs");
    restoreCkpt(id);
    expect([gitStore.branch, "feature/fora" in GIT.refs, STAGED.size]).toEqual(["develop", false, 0]);
  });

  it("o cluster do painel Infra é o do depurador, do Ops e do deploy", async () => {
    const { ENVS } = await import("../src/features/infra");
    const debug = await import("../src/features/debug/infrastructure/legacy-bridge");
    const ops = await import("../src/features/ops/infrastructure/legacy-bridge");
    const deploy = await import("../src/features/deploy/infrastructure/legacy-bridge");
    expect([debug.kubeTarget(), ops.kubeTarget()]).toEqual([null, null]);
    Object.assign(ENVS, { k8sOn: true, ctx: "kind-dev", ns: "shop", kube: " /k " });
    const target = { kubeconfig: "/k", context: "kind-dev", namespace: "shop" };
    expect([debug.kubeTarget(), ops.kubeTarget(), deploy.kubeconfig()]).toEqual([target, target, "/k"]);
  });

  it("o «Under the hood» abre pelo botão do editor e pelas boas-vindas", async () => {
    const { editorStore } = await import("../src/app/store");
    const welcome = await import("../src/features/welcome/infrastructure/legacy-bridge");
    const file = Object.keys(store().workspaceStore.files).find((k) => k.endsWith(".rs"))!;
    tabs().openPath(file);
    document.querySelector<HTMLElement>('#breadcrumbs [data-action="tabs:hoodCmd"]')!.click();
    const hood = editorStore.currentTabId;
    expect(tabs().tabOf(hood)!.kind).toBe("hood");
    tabs().openPath(file);
    welcome.hood();
    expect(editorStore.currentTabId).toBe(hood);
  });
});
