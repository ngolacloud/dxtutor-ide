// Infra I2 e I3: o painel do projecto aberto — os alvos por pasta, o namespace sugerido, os workloads de cada ambiente, o
// caso de uso (só lê; uma resposta de outra pasta nunca pinta a de agora) e a vista (sem −/+, «Delete», socket nem Studio);
// a «Entrega e operação» (I3): o último deploy de cada ambiente, IaC, runbooks, SLO, incidentes abertos, a fila.
import { describe, expect, it, vi } from "vitest";
import { parseOverview, type InfraOverview } from "../src/features/infra/domain/overview";
import { ago, delivery, dnsLabel, healthOf, remember, suggestNamespace, targetsOf, workloadRows, type DeployInfo, type IncidentInfo, type TargetMemory } from "../src/features/infra/domain/project-panel";
import { makeProjectPanel, type ProjectPanelPorts } from "../src/features/infra/application/project-panel";
import { projectPanelHtml, runBlockHtml } from "../src/features/infra/ui/project-view";
import { INFRA_PROJECT_MESSAGES, type InfraProjectKey } from "../src/features/infra/ui/project-messages";
import type { EnvState } from "../src/features/infra/domain/types";

const overview = (over: Partial<Record<string, unknown>> = {}): InfraOverview => parseOverview({
  tools: [{ name: "kubectl", path: "/usr/bin/kubectl" }, { name: "docker", path: "/usr/bin/docker" }, { name: "helm", path: null }],
  devcontainer: ".devcontainer/devcontainer.json",
  compose: [{ path: "compose.yaml", services: ["api", "db"], ports: [8080] }],
  manifests: [
    { dir: "deploy/k8s", kind: "kubernetes", files: ["deploy/k8s/app.yaml"], deploy: true, resources: [
      { apiVersion: "apps/v1", kind: "Deployment", name: "api", namespace: "shop" },
      { apiVersion: "apps/v1", kind: "Deployment", name: "worker", namespace: "shop" },
      { apiVersion: "v1", kind: "Service", name: "api", namespace: "other" },
    ] },
  ],
  deployManifests: "deploy/k8s",
  iac: [],
  environments: [{ name: "production", iac: "infra/prod", iacFound: true, vaultPath: "apps/shop/production" }],
  runbooks: [], slos: [], metrics: null, missing: [], problems: [],
  ...over,
})!;

const live = (deps: Partial<EnvState["deps"][number]>[]): EnvState => ({ ingress: false, deps: deps.map((d) => ({ n: "x", rep: 1, ready: 1, status: "ok", err: null, restarts: 0, ...d })) });
const t = (k: InfraProjectKey, p?: Record<string, string | number>): string => INFRA_PROJECT_MESSAGES.en[k].replace(/\{(\w+)\}/g, (_a, n: string) => String(p?.[n] ?? n));

describe("domínio", () => {
  it("os alvos são por pasta: lembrar uma não mexe na outra, e uma pasta sem nada sai", () => {
    let m: TargetMemory = {};
    m = remember(m, "/a", { staging: { ctx: "kind-a", ns: "a" }, production: { ctx: "", ns: "" } });
    m = remember(m, "/b", { staging: { ctx: "", ns: "" }, production: { ctx: "prod", ns: "b" } });
    expect(targetsOf(m, "/a")).toEqual({ staging: { ctx: "kind-a", ns: "a" }, production: { ctx: "", ns: "" } });
    expect(targetsOf(m, "/b").production).toEqual({ ctx: "prod", ns: "b" });
    expect(targetsOf(m, "/c")).toEqual({ staging: { ctx: "", ns: "" }, production: { ctx: "", ns: "" } });
    m = remember(m, "/a", { staging: { ctx: "", ns: "" }, production: { ctx: "", ns: "" } });
    expect(Object.keys(m)).toEqual(["/b"]);
    expect(targetsOf(null, "/a").staging.ctx).toBe("");
  });

  it("o namespace sugere-se dos manifestos do deploy (o mais usado), senão do nome da pasta", () => {
    expect(suggestNamespace(overview(), "/w/shop")).toBe("shop");
    expect(suggestNamespace(overview({ manifests: [] }), "/home/me/My_Shop.v2/")).toBe("my-shop-v2");
    expect(suggestNamespace(null, "/")).toBe("default");
    expect(dnsLabel("--A__b--")).toBe("a-b");
    expect(dnsLabel("x".repeat(70)).length).toBe(63);
  });

  it("os workloads: os declarados pela ordem dos manifestos, com o que o cluster diz; os que só o cluster tem no fim", () => {
    const rows = workloadRows(overview(), live([{ n: "worker", ready: 0, rep: 2 }, { n: "legacy" }]));
    expect(rows.map((r) => [r.name, r.declared, r.live ? `${r.live.ready}/${r.live.rep}` : null])).toEqual([["api", true, null], ["worker", true, "0/2"], ["legacy", false, "1/1"]]);
  });

  it("a saúde de um ambiente", () => {
    const tg = { ctx: "c", ns: "n" }, done = (st: EnvState | null, error = "") => ({ st, error, done: true });
    expect(healthOf({ ctx: "", ns: "n" }, done(null))).toBe("unset");
    expect(healthOf(tg, { st: null, error: "", done: false })).toBe("unknown");
    expect(healthOf(tg, done(null, "refused"))).toBe("unknown");
    expect(healthOf(tg, done(null))).toBe("empty");
    expect(healthOf(tg, done(live([{}])))).toBe("ok");
    expect(healthOf(tg, done(live([{ ready: 0 }])))).toBe("partial");
    expect(healthOf(tg, done(live([{ status: "crash", err: "CrashLoopBackOff" }])))).toBe("bad");
  });

  it("a entrega: o último deploy de cada ambiente; os incidentes por resolver, SEV-1 primeiro e os mais recentes antes", () => {
    const dep = (env: string, at: number, ok = true): DeployInfo => ({ env, version: `v${at}`, ok, at, actor: "ana", failedStep: ok ? null : "rollout" });
    const inc = (id: number, severity: string, status = "investigating"): IncidentInfo => ({ id, key: `INC-${id}`, title: `t${id}`, severity, status });
    const d = delivery([dep("staging", 1), dep("staging", 3, false), dep("staging", 2), dep("local", 9)], [inc(1, "SEV-3"), inc(2, "SEV-1", "resolved"), inc(3, "SEV-1", "mitigated"), inc(4, "SEV-3"), inc(5, "SEV-2")]);
    expect(d.lastDeploy.staging).toMatchObject({ version: "v3", ok: false });
    expect(d.lastDeploy.production).toBeNull();
    expect(d.openIncidents.map((i) => i.key)).toEqual(["INC-3", "INC-5", "INC-4", "INC-1"]);
    expect(delivery([], null).openIncidents).toEqual([]);
    expect(ago(0, 59_000)).toEqual({ n: 59, unit: "s" });
    expect(ago(0, 5 * 60_000)).toEqual({ n: 5, unit: "min" });
    expect(ago(0, 3 * 3_600_000)).toEqual({ n: 3, unit: "h" });
    expect(ago(1000, 0)).toEqual({ n: 0, unit: "s" });
  });
});

function ports(o: Partial<ProjectPanelPorts> & { mem?: TargetMemory } = {}) {
  let mem: TargetMemory = o.mem ?? {};
  const read = vi.fn(async (_t: { env: string; ctx: string; ns: string }): Promise<EnvState | null> => live([{ n: "api" }]));
  const contexts = vi.fn(async () => ({ list: ["kind-dev", "prod"], current: "kind-dev" }));
  const published: unknown[] = [];
  const p: ProjectPanelPorts = {
    overview: { read: async () => overview() },
    contexts: () => contexts,
    cluster: () => ({ read }),
    incidents: { list: async () => [] },
    memory: { get: () => mem, set: (v) => { mem = v; } },
    publish: (tg, st) => { published.push({ tg: JSON.parse(JSON.stringify(tg)), st }); },
    ...o,
  };
  return { p, read, contexts, published, mem: () => mem };
}

describe("caso de uso", () => {
  it("abrir uma pasta só passa os alvos dela; mostrar o painel lê o projecto, os contextos e os ambientes com alvo", async () => {
    const f = ports({ mem: { "/w/shop": { production: { ctx: "prod", ns: "shop" } } } });
    const over = vi.fn(async () => overview());
    f.p.overview = { read: over };
    const panel = makeProjectPanel(f.p);
    panel.open("/w/shop");
    expect(f.published.at(-1)).toMatchObject({ tg: { production: { ctx: "prod", ns: "shop" } } });
    expect(over).not.toHaveBeenCalled();
    expect(f.read).not.toHaveBeenCalled();
    await panel.ensure(); await panel.ensure();
    expect(over).toHaveBeenCalledTimes(1);
    const s = panel.state();
    expect(s.overview?.compose[0].path).toBe("compose.yaml");
    expect(s.contexts).toEqual({ loading: false, list: ["kind-dev", "prod"], current: "kind-dev", error: "" });
    expect(f.read).toHaveBeenCalledTimes(1);
    expect(f.read).toHaveBeenCalledWith({ env: "production", ctx: "prod", ns: "shop" });
    expect(s.envs.production.st?.deps[0].n).toBe("api");
    expect(s.envs.staging.done).toBe(false);
    expect(f.published.at(-1)).toMatchObject({ tg: { production: { ctx: "prod", ns: "shop" }, staging: { ctx: "", ns: "" } } });
  });

  it("mostrar o painel lê também os incidentes da pasta; uma falha fica como erro deles e o resto continua", async () => {
    const list = vi.fn(async (_r: string) => [{ id: 1, key: "INC-1", title: "api down", severity: "SEV-1", status: "investigating" }]);
    const f = ports({ incidents: { list } });
    const panel = makeProjectPanel(f.p);
    panel.open("/w/shop");
    expect(panel.state().incidents).toBeNull();
    await panel.ensure();
    expect(list).toHaveBeenCalledWith("/w/shop");
    expect(panel.state().incidents).toEqual({ list: [expect.objectContaining({ key: "INC-1" })], error: "" });
    const g = makeProjectPanel(ports({ incidents: { list: async () => { throw new Error("no project db"); } } }).p);
    g.open("/w/shop"); await g.ensure();
    expect(g.state().incidents).toEqual({ list: [], error: "no project db" });
    expect(g.state().overview?.compose).toHaveLength(1);
  });

  it("sem kubectl no PATH não pergunta os contextos", async () => {
    const f = ports({ overview: { read: async () => overview({ tools: [{ name: "kubectl", path: null }] }) } });
    const panel = makeProjectPanel(f.p);
    panel.open("/w/shop"); await panel.ensure();
    expect(f.contexts).not.toHaveBeenCalled();
    expect(panel.state().contexts).toBeNull();
  });

  it("escolher o contexto usa o namespace sugerido, guarda-o por pasta, passa-o ao ENVX e lê esse ambiente", async () => {
    const f = ports();
    const panel = makeProjectPanel(f.p);
    panel.open("/w/shop"); await panel.ensure();
    expect(f.read).not.toHaveBeenCalled();
    await panel.setTarget("staging", "ctx", " kind-dev ");
    expect(panel.state().targets.staging).toEqual({ ctx: "kind-dev", ns: "shop" });
    expect(f.mem()).toEqual({ "/w/shop": { staging: { ctx: "kind-dev", ns: "shop" } } });
    expect(f.read).toHaveBeenCalledWith({ env: "staging", ctx: "kind-dev", ns: "shop" });
    expect(f.published.at(-1)).toMatchObject({ tg: { staging: { ctx: "kind-dev", ns: "shop" } } });
    await panel.setTarget("staging", "ns", "shop-staging");
    expect(f.read).toHaveBeenLastCalledWith({ env: "staging", ctx: "kind-dev", ns: "shop-staging" });
  });

  it("um cluster que não responde fica como erro desse ambiente; os contextos que falham dizem-se", async () => {
    const f = ports({ mem: { "/w": { staging: { ctx: "kind-dev", ns: "n" } } } });
    f.read.mockRejectedValueOnce(new Error("connection refused"));
    f.contexts.mockRejectedValueOnce(new Error("no kubeconfig"));
    const panel = makeProjectPanel(f.p);
    panel.open("/w"); await panel.ensure();
    expect(panel.state().envs.staging).toMatchObject({ done: true, error: "connection refused", st: null });
    expect(panel.state().contexts?.error).toBe("no kubeconfig");
  });

  it("uma resposta da pasta anterior nunca pinta a de agora", async () => {
    let release!: (o: InfraOverview) => void;
    const f = ports({ overview: { read: (root) => (root === "/old" ? new Promise<InfraOverview>((r) => { release = r; }) : Promise.resolve(overview({ compose: [] }))) } });
    const panel = makeProjectPanel(f.p);
    panel.open("/old"); const old = panel.ensure();
    panel.open("/new"); await panel.ensure();
    release(overview());
    await old;
    expect(panel.state().root).toBe("/new");
    expect(panel.state().overview?.compose).toEqual([]);
  });

  it("fechar a pasta limpa os alvos e não lê nada", async () => {
    const f = ports({ mem: { "/w": { staging: { ctx: "c", ns: "n" } } } });
    const panel = makeProjectPanel(f.p);
    panel.open("/w"); await panel.ensure();
    f.read.mockClear();
    panel.open(null); await panel.ensure();
    expect(f.read).not.toHaveBeenCalled();
    expect(panel.state().targets.staging).toEqual({ ctx: "", ns: "" });
    expect(f.published.at(-1)).toMatchObject({ tg: { staging: { ctx: "", ns: "" } } });
  });
});

/* os ícones vêm do `svg` do núcleo, que na app nasce no arranque */
(window as unknown as { svg: (n: string) => string }).svg = (n) => `<svg data-ic="${n}"></svg>`;

describe("vista", () => {
  const extras = { run: null, runAvailable: true, devc: null, engine: { name: "docker", on: false }, deploys: [] as DeployInfo[], now: 10 * 60_000, codev: false };
  const html = (over: Partial<ProjectPanelPorts> = {}, x = extras) => async () => {
    const panel = makeProjectPanel(ports({ mem: { "/w/shop": { production: { ctx: "prod", ns: "shop" } } }, ...over }).p);
    panel.open("/w/shop"); await panel.ensure();
    const div = document.createElement("div");
    div.innerHTML = projectPanelHtml(t, panel.state(), x);
    return div;
  };

  it("Local e Ambientes: o que o projecto declara, o deploy guiado em cada ambiente — e nada que mude um cluster", async () => {
    const d = await html()();
    const actions = [...d.querySelectorAll("[data-action]")].map((e) => e.getAttribute("data-action"));
    expect(actions).toEqual(expect.arrayContaining(["infra:run", "infra:engine", "dc-attach", "infra:open", "infra:ctx", "infra:ns", "infra:deploy", "infra:observe", "infra:envs", "infra:ops"]));
    expect(d.querySelector('[data-action="infra:ops"]')?.getAttribute("data-on")).toBe("production"); // só o ambiente com alvo
    for (const gone of ["k8s-scale", "k8s-down", "rt-sock", "rt-connect", "kube-conf", "k8s-connect", "dx-run", "dx-deploy", "ssh-add", "ssh-open"]) expect(actions).not.toContain(gone);
    expect(d.querySelectorAll('.ip-env [data-action="infra:deploy"]').length).toBe(2);
    expect(d.textContent).toMatch(/compose\.yaml.*2 services · ports 8080/);
    expect(d.textContent).toMatch(/deploy\/k8s.*deploy.*kubernetes · 3 resources/);
    expect(d.textContent).toMatch(/Not on the PATH: helm/);
    expect(d.textContent).toMatch(/Vault apps\/shop\/production/);
    expect(d.textContent).toMatch(/Choose a context and a namespace to read Staging/);
    const ns = d.querySelector('[data-action="infra:ns"][data-on="staging"]') as HTMLInputElement;
    expect(ns.placeholder).toBe("shop");
    const sel = d.querySelector('[data-action="infra:ctx"][data-on="production"]') as HTMLSelectElement;
    expect(sel.value).toBe("prod");
    expect([...sel.options].map((o) => o.textContent)).toEqual(["—", "kind-dev (current)", "prod"]);
    // produção: o api está lá (abre os logs), o worker não
    expect(d.querySelector('[data-action="infra:observe"]')?.getAttribute("data-on")).toBe("production|api");
    expect(d.textContent).toMatch(/worker.*not deployed/);
    expect(d.textContent).toMatch(/Read only: the panel never changes a cluster/);
  });

  it("sem kubectl, di-lo; um projecto que não se lê, também", async () => {
    const d = await html({ overview: { read: async () => overview({ tools: [] }) } })();
    expect(d.textContent).toMatch(/kubectl is not on the PATH/);
    expect(d.textContent).toMatch(/None of the tools the panel uses is on the PATH/);
    const bad = await html({ overview: { read: async () => null } })();
    expect(bad.textContent).toMatch(/Could not read the project: unreadable/);
  });

  it("Entrega e operação: cada linha leva ao Deploy, ao Ops ou ao Platform; o que falta diz-se", async () => {
    const d = await html({
      overview: { read: async () => overview({
        iac: ["infra/prod"],
        runbooks: [{ path: "runbooks/restart.md", title: "Restart the API", steps: 3, schedule: "weekly" }],
        slos: [{ name: "api", objective: 99.9, period: "30d" }], metrics: "https://prom.example",
      }) },
      incidents: { list: async () => [
        { id: 7, key: "INC-7", title: "slow checkout", severity: "SEV-2", status: "mitigated" },
        { id: 8, key: "INC-8", title: "api down", severity: "SEV-1", status: "investigating" },
        { id: 2, key: "INC-2", title: "old", severity: "SEV-1", status: "resolved" },
      ] },
    }, { ...extras, deploys: [
      { env: "production", version: "abcdef1234567", ok: false, at: 7 * 60_000, actor: "ana", failedStep: "rollout" },
      { env: "staging", version: "1234567890ab", ok: true, at: 0, actor: "rui", failedStep: null },
    ] })();
    const sec = [...d.querySelectorAll(".ip-sec")].at(-1)!;
    expect(sec.querySelector(".ip-h")?.textContent).toBe("Delivery and operation");
    expect(sec.textContent).toMatch(/Staging.*1234567890 · 10 min ago · rui/);
    expect(sec.textContent).toMatch(/Production.*abcdef1234 failed at rollout · 3 min ago/);
    expect([...sec.querySelectorAll('[data-action="infra:deploy"]')].map((e) => e.getAttribute("data-on"))).toEqual(["staging", "production"]);
    expect(sec.querySelector('[data-action="infra:iac"]')?.getAttribute("data-on")).toBe("infra/prod");
    expect(sec.querySelector('[data-action="infra:runbook"]')?.getAttribute("data-on")).toBe("runbooks/restart.md");
    expect(sec.textContent).toMatch(/Restart the API.*weekly.*3 steps/);
    expect(sec.textContent).toMatch(/api.*99\.9% \/ 30d/);
    expect(sec.textContent).toMatch(/Metrics: https:\/\/prom\.example/);
    // os abertos, o SEV-1 primeiro; o resolvido não aparece
    expect([...sec.querySelectorAll('[data-action="infra:incident"]')].map((e) => e.getAttribute("data-on"))).toEqual(["8", "7"]);
    expect([...sec.querySelectorAll('[data-action="infra:platform"]')].map((e) => e.getAttribute("data-on"))).toEqual(["home", "incidents"]);
    expect(sec.querySelector('[data-action="infra:ops-open"]')).not.toBeNull();

    const bare = await html()();
    const s2 = [...bare.querySelectorAll(".ip-sec")].at(-1)!;
    expect(s2.textContent).toMatch(/Staging.*never deployed/);
    for (const m of [/No Terraform\/OpenTofu folders/, /No runbooks\/\*\.md/, /No \.dxtutor\/slo\.json/, /No metrics source/, /No open incidents/]) expect(s2.textContent).toMatch(m);
    const broken = await html({ incidents: { list: async () => { throw new Error("locked"); } } })();
    expect(broken.textContent).toMatch(/Could not read the incidents: locked/);
  });

  it("o bloco do RUN: por correr, a correr (Stop) e saído mal (com os erros, que abrem o Run log)", () => {
    expect(runBlockHtml(t, { run: null, runAvailable: false, codev: false })).toMatch(/Nothing to run was detected/);
    expect(runBlockHtml(t, { run: null, runAvailable: true, codev: false })).toMatch(/data-action="infra:run"/);
    const up = runBlockHtml(t, { run: { label: "compose up", status: "up", code: null, live: true, errors: 0, warnings: 0, ports: [8080] }, runAvailable: true, codev: false });
    expect(up).toMatch(/compose up/); expect(up).toMatch(/up · :8080/); expect(up).toMatch(/data-action="infra:stop"/);
    const bad = runBlockHtml(t, { run: { label: "make dev", status: "exited", code: 2, live: false, errors: 3, warnings: 1, ports: [] }, runAvailable: true, codev: false });
    expect(bad).toMatch(/exited \(2\)/); expect(bad).toMatch(/data-action="infra:log" data-on="error">3 errors/); expect(bad).toMatch(/Run again/);
  });
});

describe("na cadeia real (app desktop com IPC falso)", () => {
  it("abrir a pasta não chama o backend; mostrar o Infra lê o projecto e cada acção do painel tem dono", async () => {
    const { bootApp } = await import("./harness");
    const w = (await bootApp()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    const calls: string[] = [];
    w.__TAURI__ = { core: { invoke: async (cmd: string) => {
      calls.push(cmd);
      if (cmd === "infra_overview") return JSON.parse(JSON.stringify({ ...overview(), deployManifests: "deploy/k8s" }));
      if (cmd === "incident_list") return [{ id: 4, key: "INC-4", title: "api down", severity: "SEV-1", status: "investigating", commander: "ana", openedAt: 1 }];
      return null;
    } } };
    try {
      const INF = await import("../src/features/infra");
      const { hasAction } = await import("../src/app/actions");
      if (!document.getElementById("pane-infra")) document.querySelector(".side")!.insertAdjacentHTML("beforeend", '<div class="pane" id="pane-infra"></div>'); // nasce no boot5
      w.DXR = { root: "/w/shop" };
      document.dispatchEvent(new window.CustomEvent("dx:workspace", { detail: { root: "/w/shop" } }));
      expect(calls).not.toContain("infra_overview");
      INF.renderInfraPane();
      expect(document.querySelector("#pane-infra")!.textContent).toMatch(/Reading the project/);
      /* o pane só se redesenha sozinho quando está à vista (o PANE); aqui desenha-se outra vez à mão */
      await vi.waitFor(() => { INF.renderInfraPane(); expect(document.querySelector("#pane-infra")!.textContent).toMatch(/compose\.yaml/); });
      expect(calls.filter((c) => c === "infra_overview")).toHaveLength(1);
      const pane = document.querySelector("#pane-infra")!;
      const owned = [...pane.querySelectorAll("[data-action]")].map((e) => e.getAttribute("data-action")!).filter((a) => a.startsWith("infra:"));
      expect(owned.length).toBeGreaterThan(5);
      for (const a of owned) expect(hasAction(a), a).toBe(true);
      expect(pane.querySelector('[data-action="ssh-add"], [data-action="k8s-scale"], [data-action="rt-sock"]')).toBeNull();
      /* I3: um incidente aberto leva ao Platform; uma pasta de runbook ao Ops */
      const { services } = await import("../src/app/services");
      const prev = services.ops;
      const ops = { open: vi.fn(), runbook: vi.fn(), iac: vi.fn(), platform: vi.fn(), incident: vi.fn() };
      services.ops = ops;
      try {
        await vi.waitFor(() => { INF.renderInfraPane(); expect(document.querySelector('#pane-infra [data-action="infra:incident"]')).not.toBeNull(); });
        (document.querySelector('#pane-infra [data-action="infra:incident"]') as HTMLElement).click();
        expect(ops.incident).toHaveBeenCalledWith(4);
        (document.querySelector('#pane-infra [data-action="infra:platform"][data-on="home"]') as HTMLElement).click();
        expect(ops.platform).toHaveBeenCalledWith("home");
      } finally { services.ops = prev; }
    } finally { delete w.__TAURI__; delete w.DXR; }
  });
});
