// Infra I4: o Co-Dev no painel do projecto aberto — o contexto de cada «✦» (projecto, ambiente, workload, RUN), o que
// falta e se pode propor, o caso de uso (perguntas seguem logo, propostas ficam no compositor; sem Co-Dev nada) e a
// vista (os «✦» só onde há algo para perguntar e só com o Co-Dev carregado).
import { describe, expect, it, vi } from "vitest";
import { parseOverview, type InfraOverview } from "../src/features/infra/domain/overview";
import { envNeedsLook, envText, overviewText, proposalPath, proposals, runText, workloadText } from "../src/features/infra/domain/codev";
import { makeInfraAssist, type InfraAsk } from "../src/features/infra/application/codev-assist";
import { INFRA_CODEV_MESSAGES, type InfraCodevKey } from "../src/features/infra-codev-messages";
import { makeProjectPanel, type ProjectPanelPorts, type ProjectPanelState } from "../src/features/infra/application/project-panel";
import { projectPanelHtml, runBlockHtml } from "../src/features/infra/ui/project-view";
import { INFRA_PROJECT_MESSAGES, type InfraProjectKey } from "../src/features/infra/ui/project-messages";
import { append, emptyBuffer, excerpt } from "../src/features/runner/domain/log";
import type { EnvState } from "../src/features/infra/domain/types";
import type { TargetMemory } from "../src/features/infra/domain/project-panel";

const overview = (over: Partial<Record<string, unknown>> = {}): InfraOverview => parseOverview({
  tools: [{ name: "kubectl", path: "/usr/bin/kubectl" }, { name: "helm", path: null }],
  devcontainer: null,
  compose: [{ path: "compose.yaml", services: ["api", "db"], ports: [8080] }],
  manifests: [{ dir: "deploy/k8s", kind: "kubernetes", files: ["deploy/k8s/app.yaml"], deploy: true, resources: [
    { apiVersion: "apps/v1", kind: "Deployment", name: "api", namespace: "shop" },
    { apiVersion: "apps/v1", kind: "Deployment", name: "worker", namespace: "shop" },
  ] }],
  deployManifests: "deploy/k8s",
  iac: ["infra/prod"],
  environments: [],
  runbooks: [], slos: [], metrics: null,
  missing: ["devcontainer", "environments", "runbooks", "slo", "metrics"], problems: [],
  ...over,
})!;
const live = (deps: Partial<EnvState["deps"][number]>[]): EnvState => ({ ingress: false, deps: deps.map((d) => ({ n: "x", rep: 1, ready: 1, status: "ok", err: null, restarts: 0, ...d })) });
const tp = (k: InfraProjectKey, p?: Record<string, string | number>): string => INFRA_PROJECT_MESSAGES.en[k].replace(/\{(\w+)\}/g, (_a, n: string) => String(p?.[n] ?? n));
const tc = (k: InfraCodevKey, p?: Record<string, string | number>): string => INFRA_CODEV_MESSAGES.en[k].replace(/\{(\w+)\}/g, (_a, n: string) => String(p?.[n] ?? n));
const target = { ctx: "prod", ns: "shop" };
const sick = live([{ n: "api", status: "crash", err: "CrashLoopBackOff", restarts: 7, ready: 0 }, { n: "extra" }]);

describe("domínio", () => {
  it("o que falta e se pode propor (a fonte de métricas não: precisa de um URL), e onde fica", () => {
    expect(proposals(overview())).toEqual(["devcontainer", "environments", "runbooks", "slo"]);
    expect(proposals(null)).toEqual([]);
    expect(proposalPath("manifests", overview({ deployManifests: "k8s/base" }))).toBe("k8s/base");
    expect(proposalPath("manifests", null)).toBe("deploy/k8s");
    expect(proposalPath("environments", null)).toBe(".dxtutor/deploy.json");
  });

  it("o resumo do projecto diz o que ele declara, os alvos e o que falta", () => {
    const s = overviewText(overview(), { staging: { ctx: "", ns: "" }, production: target });
    expect(s).toMatch(/tools on the PATH: kubectl; missing: helm/);
    expect(s).toMatch(/compose compose\.yaml: services api, db; ports 8080/);
    expect(s).toMatch(/manifests deploy\/k8s \(kubernetes, applied by the guided deploy\): Deployment\/api ns=shop, Deployment\/worker ns=shop/);
    expect(s).toMatch(/environments: - \(no \.dxtutor\/deploy\.json\)/);
    expect(s).toMatch(/staging target: not chosen/);
    expect(s).toMatch(/production target: context prod, namespace shop/);
    expect(s).toMatch(/missing: devcontainer, environments, runbooks, slo, metrics/);
  });

  it("um ambiente e um workload: o que o cluster disse, os declarados que lá não estão e os que só o cluster tem", () => {
    const read = { st: sick, error: "", done: true };
    const e = envText("production", target, read, overview());
    expect(e.split("\n")).toEqual([
      "environment production: context prod, namespace shop",
      "api: 0/1 ready, status crash, 7 restarts, CrashLoopBackOff",
      "worker: not deployed",
      "extra: 1/1 ready, status ok (not in the project's manifests)",
    ]);
    expect(envText("production", target, { st: null, error: "connection refused", done: true }, overview())).toMatch(/did not answer: connection refused/);
    expect(workloadText("production", target, sick, overview(), "api")).toMatch(/api: 0\/1 ready, status crash/);
    expect(workloadText("production", target, sick, overview(), "gone")).toBeNull();
    expect(envNeedsLook(read)).toBe(true);
    expect(envNeedsLook({ st: live([{ n: "api" }]), error: "", done: true })).toBe(false);
    expect(envNeedsLook({ st: live([{ n: "api", rep: 3, ready: 2 }]), error: "", done: true })).toBe(true);
    expect(envNeedsLook({ st: null, error: "x", done: true })).toBe(true);
  });

  it("o RUN e o excerto do Run log: os erros e avisos com o serviço, depois o fim, sem repetir", () => {
    const b = emptyBuffer();
    append(b, "starting");
    append(b, "error: database refused", { service: "api" });
    append(b, "warning: slow start", { service: "db" });
    for (let i = 0; i < 3; i++) append(b, `tick ${i}`);
    const x = excerpt(b, { tail: 3 });
    expect(x).toBe("problems:\napi | error: database refused\ndb | warning: slow start\n\nlast lines:\ntick 0\ntick 1\ntick 2");
    expect(excerpt(emptyBuffer())).toBe("");
    expect(excerpt(b, { max: 10 })).toHaveLength(11);
    expect(runText({ label: "make dev", command: "make dev", cwd: ".", status: "exited", code: 2, errors: 1, warnings: 1 }, x)).toMatch(/^RUN make dev: `make dev` in \.\nstatus exited \(exit 2\) · 1 errors · 1 warnings\n\nproblems:/);
  });
});

async function panelState(over: Partial<ProjectPanelPorts> = {}): Promise<ProjectPanelState> {
  let mem: TargetMemory = { "/w/shop": { production: target } };
  const panel = makeProjectPanel({
    overview: { read: async () => overview() },
    contexts: () => async () => ({ list: ["prod"], current: "prod" }),
    cluster: () => ({ read: async () => sick }),
    incidents: { list: async () => [] },
    memory: { get: () => mem, set: (v) => { mem = v; } },
    publish: () => undefined,
    ...over,
  });
  panel.open("/w/shop");
  await panel.ensure();
  return panel.state();
}

function assist(available = true) {
  const asks: InfraAsk[] = [];
  const a = makeInfraAssist({ codev: { available: () => available, ask: (r) => { asks.push(r); } }, copy: tc, name: (r) => r.split("/").pop()! });
  return { a, asks };
}

describe("caso de uso", () => {
  it("perguntar segue logo (explain) com o contexto certo; nunca pede para mudar o cluster", async () => {
    const s = await panelState();
    const { a, asks } = assist();
    expect(a.askProject(s)).toBe(true);
    expect(a.askEnv(s, "production")).toBe(true);
    expect(a.askWorkload(s, "production", "api")).toBe(true);
    expect(a.askRun({ label: "make dev", command: "make dev", cwd: ".", status: "exited", code: 2, errors: 3, warnings: 0 }, "problems:\nboom")).toBe(true);
    expect(asks.map((r) => [r.intent, r.send])).toEqual([["explain", true], ["explain", true], ["explain", true], ["explain", true]]);
    expect(asks[0].context[0]).toMatchObject({ kind: "problem", label: "infra · shop" });
    expect(asks[1].text).toBe(tc("askEnv", { env: "production", target: "prod/shop" }));
    expect(asks[1].context.map((c) => c.label)).toEqual(["production · prod/shop", "infra · shop"]);
    expect(asks[2].context[0].text).toMatch(/api: 0\/1 ready, status crash/);
    expect(asks[3].context[0].text).toMatch(/exit 2[\s\S]*boom/);
    for (const r of asks) expect(r.text).toMatch(/never change the cluster|Change nothing|propose the fix/);
  });

  it("propor o que falta fica no compositor (change, sem enviar), com o caminho que vai escrever", async () => {
    const s = await panelState();
    const { a, asks } = assist();
    expect(a.propose(s, "slo")).toBe(true);
    expect(a.propose(s, "manifests")).toBe(true);
    expect(asks[0]).toMatchObject({ intent: "change", send: false, text: tc("slo", { path: ".dxtutor/slo.json" }) });
    expect(asks[0].context[0].path).toBe(".dxtutor/slo.json");
    expect(asks[1].text).toMatch(/in deploy\/k8s \(the folder the guided deploy applies\)[\s\S]*No Secret with values/);
  });

  it("sem Co-Dev, sem alvo, sem projecto lido ou com um workload que já não está: nada se pede", async () => {
    const s = await panelState();
    const off = assist(false);
    expect([off.a.askProject(s), off.a.askEnv(s, "production"), off.a.propose(s, "slo"), off.a.askRun({ label: "x", command: "x", cwd: ".", status: "exited", code: 1, errors: 0, warnings: 0 }, "")]).toEqual([false, false, false, false]);
    expect(off.asks).toEqual([]);
    const { a, asks } = assist();
    expect(a.askEnv(s, "staging")).toBe(false); // sem alvo
    expect(a.askWorkload(s, "production", "gone")).toBe(false);
    expect(a.askRun(null, "")).toBe(false);
    const unread = await panelState({ overview: { read: async () => null } });
    expect(a.askProject(unread)).toBe(false);
    expect(asks).toEqual([]);
  });
});

/* os ícones vêm do `svg` do núcleo, que na app nasce no arranque */
(window as unknown as { svg: (n: string) => string }).svg = (n) => `<svg data-ic="${n}"></svg>`;

describe("vista", () => {
  const extras = { run: null, runAvailable: true, devc: null, engine: { name: "docker", on: false }, deploys: [], now: 0, codev: true };
  const view = async (codev: boolean) => {
    const div = document.createElement("div");
    div.innerHTML = projectPanelHtml(tp, await panelState(), { ...extras, codev });
    return div;
  };

  it("com o Co-Dev: o ✦ do ambiente aceso, o do workload que caiu, propor o que falta e a secção Co-Dev", async () => {
    const d = await view(true);
    const env = d.querySelector('[data-action="infra:ask-env"]')!;
    expect(env.getAttribute("data-on")).toBe("production");
    expect(env.classList.contains("hot")).toBe(true);
    expect([...d.querySelectorAll('[data-action="infra:ask-workload"]')].map((e) => e.getAttribute("data-on"))).toEqual(["production|api"]);
    // o ✦ do workload vive dentro da linha que abre os logs
    expect(d.querySelector('[data-action="infra:ask-workload"]')!.closest('[data-action="infra:observe"]')).not.toBeNull();
    expect([...d.querySelectorAll('[data-action="infra:propose"]')].map((e) => e.getAttribute("data-on"))).toEqual(["devcontainer", "environments", "runbooks", "slo"]);
    expect(d.textContent).toMatch(/SLOs.*No \.dxtutor\/slo\.json.*Propose/);
    expect(d.querySelector('[data-action="infra:ask-project"]')).not.toBeNull();
    expect(d.textContent).toMatch(/It never changes a cluster/);
  });

  it("sem o Co-Dev não há nenhum ✦; o RUN só o tem quando correu mal", async () => {
    const d = await view(false);
    expect(d.querySelector('[data-action^="infra:ask-"], [data-action="infra:propose"]')).toBeNull();
    const run = (code: number | null, errors: number, live: boolean) => runBlockHtml(tp, { run: { label: "make dev", status: live ? "up" : "exited", code, live, errors, warnings: 0, ports: [] }, runAvailable: true, codev: true });
    expect(run(2, 0, false)).toMatch(/data-action="infra:ask-run"/);
    expect(run(null, 4, true)).toMatch(/data-action="infra:ask-run"/);
    expect(run(0, 0, false)).not.toMatch(/infra:ask-run/);
    expect(run(130, 0, false)).not.toMatch(/infra:ask-run/); // parado à mão
  });
});

describe("na cadeia real (app desktop com IPC falso)", () => {
  it("o ✦ de um workload pergunta ao Co-Dev e não abre os logs; propor deixa o pedido no compositor", async () => {
    const { bootApp, store } = await import("./harness");
    const w = (await bootApp()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    w.__TAURI__ = { core: { invoke: async (cmd: string) => {
      if (cmd === "infra_overview") return JSON.parse(JSON.stringify(overview()));
      if (cmd === "incident_list") return [];
      return null;
    } } };
    const { codevAsk } = await import("../src/app/codev-ask");
    const prev = { ask: codevAsk.ask, available: codevAsk.available };
    const asks: InfraAsk[] = [];
    codevAsk.ask = async (r) => { asks.push(r as InfraAsk); };
    codevAsk.available = () => true;
    try {
      const INF = await import("../src/features/infra");
      const { desktopPorts } = await import("../src/app/desktop");
      const prevInfra = desktopPorts.infra;
      desktopPorts.infra = { ...(prevInfra ?? {}), contexts: async () => ({ list: ["prod"], current: "prod" }), cluster: { read: async () => sick } } as typeof desktopPorts.infra;
      try {
        if (!document.getElementById("pane-infra")) document.querySelector(".side")!.insertAdjacentHTML("beforeend", '<div class="pane" id="pane-infra"></div>');
        store().LS.set("infra-targets", { "/w/shop": { production: target } });
        w.DXR = { root: "/w/shop" };
        document.dispatchEvent(new window.CustomEvent("dx:workspace", { detail: { root: "/w/shop" } }));
        const btn = () => document.querySelector('#pane-infra [data-action="infra:ask-workload"]') as HTMLElement | null;
        await vi.waitFor(() => { INF.renderInfraPane(); expect(btn()).not.toBeNull(); });
        btn()!.click();
        expect(asks).toHaveLength(1);
        expect(asks[0]).toMatchObject({ intent: "explain", send: true });
        expect(asks[0].context[0].label).toBe("api · production");
        expect(String(store().editorStore.currentTabId)).not.toMatch(/^obs:/); // a linha (que abre os logs e as métricas) não recebeu o clique
        /* o mesmo clique na linha abre-os: a verificação de cima vale */
        (document.querySelector('#pane-infra [data-action="infra:observe"][data-on="production|api"]') as HTMLElement).click();
        expect(store().editorStore.currentTabId).toBe("obs:production:api");
        (document.querySelector('#pane-infra [data-action="infra:propose"][data-on="slo"]') as HTMLElement).click();
        expect(asks[1]).toMatchObject({ intent: "change", send: false });
      } finally { desktopPorts.infra = prevInfra; }
    } finally { codevAsk.ask = prev.ask; codevAsk.available = prev.available; delete w.__TAURI__; delete w.DXR; }
  });
});
