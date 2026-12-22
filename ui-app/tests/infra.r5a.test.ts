import { beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, store, toastSpy } from "./harness";

/* ADR-0006, R5a: fora da app desktop, a Infra não finge ligar o runtime/cluster, correr a stack
 * nem fazer deploy; os erros reais (falta o compose, faltam Dockerfiles, falta deploy/k8s) ficam. */

let w: any;
let INF: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da infra da cadeia do bootApp (U7p2)
let SM: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7e)
const term = (): string => document.getElementById("term")?.textContent || "";

beforeEach(async () => {
  w = await bootApp();
  INF = await import("../src/features/infra");
  SM = await import("../src/features/studio");
  INF.ENVS.rtOn = false; INF.ENVS.k8sOn = false; (await import("../src/features/stack")).setStackState(null); INF.setK8s(null);
});

describe("no browser", () => {
  it("ligar o cluster diz que precisa da app desktop e não liga", () => {
    const toast = toastSpy();
    INF.k8sConnect();
    expect(INF.ENVS.k8sOn).toBe(false);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/needs the desktop app/));
  });

  it("▶ RUN com um docker-compose.yml válido não inventa serviços a correr", async () => {
    INF.ENVS.rtOn = true; // mesmo «ligado» (estado antigo), o browser não arranca contentores
    store().workspaceStore.files[store().workspaceStore.root + "docker-compose.yml"] = { content: "services:\n  web:\n    image: nginx\n", orig: null };
    const r = (await import("../src/features/stack")).dxRun();
    expect(r).toMatchObject({ ok: false });
    expect((await import("../src/features/stack")).stackState()).toBe(null);
    expect(term()).toMatch(/precisa da app desktop/);
    expect(term()).not.toMatch(/services up|simulated/);
  });

  it("▶ RUN sem docker-compose.yml mostra o erro real do compose", async () => {
    INF.ENVS.rtOn = true;
    delete store().workspaceStore.files[store().workspaceStore.root + "docker-compose.yml"];
    (await import("../src/features/stack")).dxRun();
    expect(term()).toMatch(/no configuration file provided/);
  });

  it("deploy: com manifestos, não finge um cluster — diz que precisa da app desktop", () => {
    INF.ENVS.rtOn = true; INF.ENVS.k8sOn = true;
    store().workspaceStore.files[store().workspaceStore.root + "deploy/k8s/all.yaml"] = { content: INF.k8sInfra(store().designStore.current), orig: null };
    for (const n of store().designStore.current.nodes) { const d = store().workspaceStore.root + SM.appDir(n) + "/Dockerfile"; store().workspaceStore.files[d] = { content: "FROM scratch\n", orig: null }; }
    const r = INF.dxDeploy();
    expect(r).toMatchObject({ ok: false });
    expect(INF.k8s()).toBe(null);
    expect(term()).toMatch(/The deploy needs the desktop app/);
    expect(term()).not.toMatch(/deployments ready|simulated/);
  });

  it("o terminal emulado não responde com um cluster/contentor inventado", async () => {
    const TMX = (await import("../src/features/terminal")).XC as Record<string, (a: string[]) => unknown>;
    TMX.kubectl(["get", "pods"]);
    TMX.devcontainer(["up"]);
    expect(term()).toMatch(/does not talk to the cluster/);
    expect(term()).toMatch(/does not start containers/);
    expect(INF.devc() == null).toBe(true);
  });
});
