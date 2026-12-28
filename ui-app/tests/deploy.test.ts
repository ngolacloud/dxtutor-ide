import { describe, expect, it, vi } from "vitest";
import { gateTone, preflightGates, secretGates, stepGates, stepTone, stillBlocking } from "../src/features/deploy/domain/rules";
import { makeDeploy } from "../src/features/deploy/application/deploy-service";
import type { ApprovalRequest, DeployPort } from "../src/features/deploy/application/ports";
import type { CanaryAnalysis, CanaryPlan, DeployPlan, DeployRecord, Gate, GreenPlan, GreenState } from "../src/features/deploy/domain/types";
import { tauriDeploy } from "../src/features/deploy/infrastructure/tauri";
import { renderDeploy } from "../src/features/deploy/ui/view";
import { envStage, lifecycleOf } from "../src/features/scm/domain/lifecycle";

/* r23 F4c2 (docs/v2/AUDIT-r23.md §4.4, D01–D04): o deploy guiado — o plano do backend (todas as verificações, o que
 * bloqueia, o que admite excepção), excepções com motivo, a aprovação com os comandos exactos (produção: motivo e
 * «production» escrito), o rollout com as linhas e o registo; e o registo no ciclo de vida do commit (F3).
 * O canary (NOTAS-r23 ponto 4): o passo «Estratégia» a sério — o plano diz o que pode ser canary e com que fatia
 * (por número de pods), começá-lo não toca no workload estável, a análise diz o que os pods e as métricas dizem, e
 * promover/abortar são dois passos aprovados.
 * O blue-green (ADR-0015): a versão nova nasce sem tráfego; mandar o tráfego, voltar atrás, concluir e deitar fora são
 * passos aprovados, cada um só quando o estado do cluster o permite. Nenhum comando se escreve aqui: vêm todos do backend. */

const g = (id: string, status: Gate["status"], summary = ""): Gate => ({ id, status, summary, detail: "", hint: status === "not_installed" ? `install ${id}` : null });
const PLAN = (env: string): DeployPlan => {
  const gates = [g("version", "ok", "abc"), g("sbom", "not_installed"), g("signature", "not_connected"), g("vulns", "not_installed"), g("secrets", "ok", "1 Secret present"), g("secret-check", "not_connected"), g("drift", "skipped"), g("admission", "ok"), g("slo", "not_connected"), g("window", "skipped"), g("migrations", "skipped")];
  const prod = env === "production";
  if (prod) gates.push(g("staging", "ok"), g("approver", "ok", "approved by bruno"));
  const waivable = prod ? ["sbom", "signature", "vulns", "secret-check", "slo"] : [];
  return {
    id: `plan-${env}`, env, context: prod ? "prod" : "kind-dev", namespace: "shop", version: "0123456789abcdef", subject: "feat: SHOP-7 web", issue: "SHOP-7",
    identity: { git: "ana", cluster: "kind-admin", vault: null }, manifests: ["deploy/k8s/app.yaml"], deployments: ["web"], images: ["shop/web:1.0"], secretsFromVault: ["shop-env"],
    gates, strategy: "rolling", blockers: waivable, waivable, commands: ["kubectl --context kind-dev -n shop apply -f -   # deploy/k8s/app.yaml without the Secrets (shop-env)"], approver: prod ? "bruno" : null, notes: "",
    secretCheck: { secrets: ["shop-env"], commands: ["kubectl --context kind-dev -n shop create -f -   # job/dx-secret-check-1", "kubectl --context kind-dev -n shop delete job dx-secret-check-1 --ignore-not-found"] },
  };
};
const REC = (env: string, ok: boolean): DeployRecord => ({ id: 1, env, context: "kind-dev", namespace: "shop", version: "0123456789abcdef", issue: "SHOP-7", actor: "ana", approver: null, at: 1, ok, failedStep: ok ? null : "rollout", waivers: "[]", gates: "{}", reason: null });

/* o que o backend diria de um canary de 1 pod em 4 (a fatia pedida foi 25%) */
const CPLAN = (planId: string, share: number, period: string): CanaryPlan => ({
  planId, env: planId.endsWith("production") ? "production" : "staging", context: "kind-dev", namespace: "shop", version: "0123456789abcdef",
  askedShare: share, analysisPeriod: period,
  workloads: [{ deployment: "web", canary: "web-dxt-canary", stableReplicas: 3, canaryReplicas: 1, share: 0.25, service: "web", doc: "apiVersion: apps/v1\n" }],
  refusals: [{ deployment: "api", code: "no-service", why: "no Service selects its pods" }],
  notCanaried: ["ConfigMap/web-env"],
  commands: ["kubectl --context kind-dev -n shop apply -f -   # web-dxt-canary (1 of 4 pods)", "kubectl --context kind-dev -n shop rollout status deployment/web-dxt-canary --timeout=120s"],
  blocked: null,
});
const ANA = (verdict: string, blockers: string[], waivable: string[]): CanaryAnalysis => ({
  env: "staging", namespace: "shop", version: "0123456789abcdef", analysisPeriod: "15m",
  found: [{ canary: "web-dxt-canary", deployment: "web", version: "0123456789abcdef", desired: 1, ready: 1, restarts: 0, podStates: ["Running"] }],
  points: [{ id: "pods", status: "ok", summary: "1/1 ready, 0 restarts", detail: "" }, { id: "errors", status: blockers.includes("errors") ? "failed" : "not_connected", summary: "the canary's own error rate", detail: "" }],
  verdict, blockers, waivable,
  abortCommands: ["kubectl --context kind-dev -n shop delete deploy -l dxtutor.io/canary=v-0123456789"], notes: "",
});

/* o que o backend diria do lado green de «web» (3 pods, um Service) */
const K = "kubectl --context kind-dev -n shop";
const GPLAN = (planId: string, blocked: string | null = null): GreenPlan => ({
  planId, env: planId.endsWith("production") ? "production" : "staging", context: "kind-dev", namespace: "shop", version: "0123456789abcdef",
  workloads: blocked ? [] : [{ deployment: "web", green: "web-dxt-green", replicas: 3, switch: { key: "app", blue: "web", green: "web-dxt-green", services: ["web"] }, doc: "apiVersion: apps/v1\n" }],
  refusals: blocked ? [{ deployment: "web", code: "shared-volume", why: "web mounts a persistent volume" }] : [], notIncluded: ["Service/web"],
  commands: [`${K} apply -f -   # web-dxt-green`, `${K} rollout status deploy/web-dxt-green --timeout=180s`], blocked,
});
const GSTATE = (phase: string, o: { ready?: boolean; version?: string } = {}): GreenState => ({
  env: "staging", namespace: "shop", phase, ready: o.ready ?? true,
  found: phase === "none" ? [] : [{ green: "web-dxt-green", deployment: "web", version: o.version ?? "0123456789ab", desired: 3, ready: o.ready === false ? 2 : 3, restarts: 0, podStates: [], services: ["web"], traffic: phase === "live" ? "green" : "blue" }],
  points: phase === "none" ? [] : [{ id: "pods", status: o.ready === false ? "failed" : "ok", summary: "web-dxt-green: 3/3 ready", detail: "" }],
  switchCommands: phase === "waiting" ? [`${K} patch svc web TO-GREEN`] : [], backCommands: phase === "live" ? [`${K} patch svc web TO-BLUE`] : [],
  finishCommands: phase === "live" ? [`${K} apply -f -   # all but the switched Service(s)`] : [], discardCommands: [`${K} delete deploy web-dxt-green --wait=true`],
});

describe("domínio", () => {
  it("o que ainda bloqueia com as excepções, e o tom de cada verificação e de cada passo", () => {
    const p = PLAN("production");
    expect(stillBlocking(p, {})).toEqual(["sbom", "signature", "vulns", "secret-check", "slo"]);
    expect(stillBlocking(p, { sbom: "no scanner yet", slo: "x" })).toEqual(["signature", "vulns", "secret-check", "slo"]);
    expect(gateTone(p, p.gates[1], {})).toBe("blocked");
    expect(gateTone(p, p.gates[1], { sbom: "no scanner yet" })).toBe("waived");
    expect(gateTone(PLAN("staging"), PLAN("staging").gates[1], {})).toBe("warn");
    expect(gateTone(p, p.gates[6], {})).toBe("skip");
    expect(secretGates(p).map((x) => x.id)).toEqual(["secrets", "secret-check"]);
    expect(preflightGates(p).map((x) => x.id)).not.toContain("version");
    expect([stepTone(p, "target", {}), stepTone(p, "secrets", {}), stepTone(PLAN("staging"), "preflight", {}), stepTone(null, "target", {})]).toEqual(["ok", "blocked", "warn", "todo"]);
  });

  it("o ciclo de vida do commit: o último deploy de cada ambiente; sem fonte, «não ligado»", () => {
    expect(envStage(undefined).state).toBe("pending");
    expect(envStage(null).state).toBe("not-connected");
    expect(envStage([]).state).toBe("none");
    const s = envStage([{ ...REC("production", false), at: 3 }, { ...REC("staging", true), at: 1 }, { ...REC("staging", false), at: 0 }]);
    expect(s).toMatchObject({ state: "failed", text: "staging ✓ · production ✗" });
    expect(s.detail).toContain("failed at rollout");
    expect(lifecycleOf({ message: "x", tests: [], runs: null, prs: null, ghMissing: "not-installed" }).at(-1)?.state).toBe("not-connected");
    expect(lifecycleOf({ message: "x", tests: [], runs: null, prs: null, ghMissing: "not-installed", deploys: [REC("staging", true)] }).at(-1)).toMatchObject({ state: "ok", text: "staging ✓" });
  });
});

function fakes(opts: { approve?: boolean; analysis?: CanaryAnalysis; gate?: Gate; phase?: string; greenBlocked?: string; ready?: boolean; greenVersion?: string; greenFails?: string; checked?: Gate; checkFails?: string } = {}) {
  let phase = opts.phase ?? "none";
  const calls: string[] = [];
  const confirms: ApprovalRequest[] = [];
  const toasts: string[] = [];
  const texts: Array<string | null> = [];
  let out: ((id: string, line: string) => void) | null = null;
  const port: DeployPort = {
    plan: async (root, target) => {
      calls.push(`plan ${root} ${JSON.stringify(target)}`);
      const p = PLAN(target.env);
      // uma verificação a mais, como o backend a daria (a credencial curta do Vault)
      return opts.gate
        ? { ...p, gates: [...p.gates, opts.gate], blockers: opts.gate.status === "failed" ? [...p.blockers, opts.gate.id] : p.blockers }
        : p;
    },
    rollout: async (root, planId, confirm, reason, waivers) => {
      calls.push(`rollout ${root} ${planId} ${confirm} ${reason} ${JSON.stringify(waivers)}`);
      out?.(planId, "$ kubectl apply -f -");
      out?.("other-plan", "not mine");
      out?.(planId, "deployment.apps/web configured");
      return REC(planId.endsWith("production") ? "production" : "staging", true);
    },
    secretCheck: async (root, planId, reason) => {
      calls.push(`secretCheck ${root} ${planId} ${reason}`);
      out?.(planId, "job.batch/dx-secret-check-1 created");
      if (opts.checkFails) throw new Error(opts.checkFails);
      const p = PLAN(planId.replace("plan-", "")), got = opts.checked!;
      const less = (l: string[]) => l.filter((g) => g !== "secret-check");
      return { ...p, gates: p.gates.map((g) => (g.id === "secret-check" ? got : g)), waivable: less(p.waivable), blockers: got.status === "failed" ? [...less(p.blockers), "secret-check"] : less(p.blockers) };
    },
    records: async () => [REC("staging", true)],
    onOutput: (f) => { out = f; },
    canaryPlan: async (planId, share, period) => { calls.push(`canaryPlan ${planId} ${share} ${period}`); return CPLAN(planId, share, period); },
    canaryStart: async (root, planId, share, period, reason, waivers) => {
      calls.push(`canaryStart ${root} ${planId} ${share} ${period} ${reason} ${JSON.stringify(waivers)}`);
      out?.(planId, "deployment.apps/web-dxt-canary created");
      return CPLAN(planId, share, period);
    },
    canaryStatus: async (root, target, version, period, deployments) => { calls.push(`canaryStatus ${root} ${target.env} ${version} ${period} ${deployments.join(",")}`); return opts.analysis ?? ANA("healthy", [], []); },
    canaryPromote: async (root, planId, period, confirm, reason, waivers, canaryWaivers) => {
      calls.push(`canaryPromote ${root} ${planId} ${period} ${confirm} ${reason} ${JSON.stringify(waivers)} ${JSON.stringify(canaryWaivers)}`);
      return REC(planId.endsWith("production") ? "production" : "staging", true);
    },
    canaryAbort: async (root, target, version, reason) => { calls.push(`canaryAbort ${root} ${target.env} ${version} ${reason}`); return ["web-dxt-canary"]; },
    greenPlan: async (planId) => { calls.push(`greenPlan ${planId}`); return GPLAN(planId, opts.greenBlocked ?? null); },
    greenStart: async (root, planId, reason, waivers) => { calls.push(`greenStart ${root} ${planId} ${reason} ${JSON.stringify(waivers)}`); out?.(planId, "deployment.apps/web-dxt-green created"); phase = "waiting"; return GPLAN(planId); },
    greenStatus: async (root, target, period, deployments) => { calls.push(`greenStatus ${root} ${target.env} ${period} ${deployments.join(",")}`); return GSTATE(phase, { ready: opts.ready, version: opts.greenVersion }); },
    greenSwitch: async (root, planId, confirm, reason, waivers) => { calls.push(`greenSwitch ${root} ${planId} ${confirm} ${reason} ${JSON.stringify(waivers)}`); if (opts.greenFails) throw new Error(opts.greenFails); phase = "live"; },
    greenBack: async (root, target, reason) => { calls.push(`greenBack ${root} ${target.env} ${reason}`); out?.("", "service/web patched"); phase = "waiting"; return ["web"]; },
    greenFinish: async (root, planId, confirm, reason, waivers) => { calls.push(`greenFinish ${root} ${planId} ${confirm} ${reason} ${JSON.stringify(waivers)}`); phase = "none"; return REC("staging", true); },
    greenDiscard: async (root, target, reason) => { calls.push(`greenDiscard ${root} ${target.env} ${reason}`); phase = "none"; return ["web-dxt-green"]; },
  };
  let tabs = 0;
  const d = makeDeploy({
    deploy: port,
    world: { root: () => "/proj", target: (env) => ({ env, context: env === "production" ? "prod" : "kind-dev", namespace: "shop", stagingContext: env === "production" ? "kind-dev" : null, stagingNamespace: env === "production" ? "shop" : null }), openTab: () => { tabs++; } },
    human: { approve: async (r) => { confirms.push(r); return { approved: opts.approve ?? true, reason: "release 1.4 for SHOP-7", decidedAt: 1 }; }, text: async () => texts.shift() ?? null, toast: (m) => toasts.push(m) },
    say: (k, p) => (p ? `${k} ${JSON.stringify(p)}` : k),
  });
  return { d, calls, confirms, toasts, texts, tabs: () => tabs };
}

describe("o serviço", () => {
  it("staging: o plano para o cluster do ambiente; deploy aprovado com os comandos; as linhas do rollout; o registo", async () => {
    const f = fakes();
    f.d.open("staging");
    expect(f.tabs()).toBe(1);
    await vi.waitFor(() => expect(f.d.state().plan?.env).toBe("staging"));
    expect(f.calls[0]).toContain('"context":"kind-dev"');
    await f.d.rollout();
    expect(f.confirms[0]).toMatchObject({ destructive: false, reasonRequired: false, confirmText: undefined, scope: 'scope {"ctx":"kind-dev","ns":"shop"}' });
    expect(f.confirms[0].command).toContain("without the Secrets (shop-env)");
    expect(f.calls.at(-1)).toBe("rollout /proj plan-staging null release 1.4 for SHOP-7 []");
    expect(f.d.state().lines).toEqual(["$ kubectl apply -f -", "deployment.apps/web configured"]);
    expect(f.d.state().record?.ok).toBe(true);
    await vi.waitFor(() => expect(f.d.recent()).toHaveLength(1));
  });

  it("produção: bloqueada até cada verificação sem dados ter uma excepção com motivo; depois motivo e «production» escrito", async () => {
    const f = fakes();
    await f.d.plan("production");
    await f.d.rollout();
    expect(f.confirms).toHaveLength(0);
    f.texts.push("x");
    await f.d.waive("sbom");
    expect(f.toasts.at(-1)).toBe("waiveNeedsReason");
    await f.d.waive("version");
    for (const gate of ["sbom", "signature", "vulns", "secret-check", "slo"]) { f.texts.push(`no ${gate} source yet`); await f.d.waive(gate); }
    f.d.unwaive("slo");
    await f.d.rollout();
    expect(f.confirms).toHaveLength(0);
    f.texts.push("no SLO source yet");
    await f.d.waive("slo");
    await f.d.rollout();
    expect(f.confirms[0]).toMatchObject({ destructive: true, reasonRequired: true, confirmText: "production" });
    expect(f.confirms[0].command).toContain("waivedList");
    expect(f.confirms[0].command).toContain("sbom (no sbom source yet)");
    expect(f.calls.at(-1)).toContain("rollout /proj plan-production production release 1.4 for SHOP-7");
    expect(f.calls.at(-1)).toContain('{"gate":"slo","reason":"no SLO source yet"}');
  });

  it("recusado no diálogo: nada corre", async () => {
    const f = fakes({ approve: false });
    await f.d.plan("staging");
    await f.d.rollout();
    expect(f.calls.some((c) => c.startsWith("rollout"))).toBe(false);
  });
});

describe("os segredos verificados no cluster (ADR-0015 O6b)", () => {
  const draw = (f: ReturnType<typeof fakes>) => {
    const host = document.createElement("div");
    host.innerHTML = renderDeploy(((k: string) => k) as never, f.d.state(), true);
    return { host, button: host.querySelector('[data-action="deploy:secret-check"]') };
  };

  it("planear não a corre; aprovada com os comandos do backend, a resposta decide e tira a excepção que já não serve", async () => {
    const f = fakes({ checked: g("secret-check", "ok", "1 Secret(s)") });
    await f.d.plan("production");
    expect(f.calls.some((c) => c.startsWith("secretCheck"))).toBe(false);
    expect(draw(f).button?.textContent).toBe("checkSecrets");
    for (const gate of ["sbom", "secret-check"]) { f.texts.push("reason here"); await f.d.waive(gate); }
    await f.d.checkSecrets();
    expect(f.confirms[0]).toMatchObject({ reasonRequired: true, scope: 'scope {"ctx":"prod","ns":"shop"}' });
    expect(f.confirms[0].command.split("\n")).toEqual(PLAN("production").secretCheck!.commands);
    expect(f.calls.at(-1)).toBe("secretCheck /proj plan-production release 1.4 for SHOP-7");
    expect(f.d.state().waivers).toEqual({ sbom: "reason here" });
    expect(f.d.state().plan?.blockers).not.toContain("secret-check");
    // as linhas dela ficam no passo dos segredos, não no do rollout
    expect(f.d.state().lines).toEqual([]);
    expect(draw(f).host.querySelector(".dp-out")?.textContent).toBe("job.batch/dx-secret-check-1 created");
  });

  it("um segredo mau bloqueia também em staging, sem excepção; recusada não corre; um erro diz-se", async () => {
    const bad = fakes({ checked: g("secret-check", "failed", "shop-env/DB_URL: empty") });
    await bad.d.plan("staging");
    await bad.d.checkSecrets();
    expect(bad.confirms[0].reasonRequired).toBe(false);
    await bad.d.rollout();
    expect(bad.calls.some((c) => c.startsWith("rollout"))).toBe(false);
    expect(draw(bad).host.querySelector('[data-on="secret-check"].g-blocked')).not.toBeNull();
    expect(draw(bad).host.querySelector('[data-action="deploy:waive"][data-on="secret-check"]')).toBeNull();

    const no = fakes({ approve: false });
    await no.d.plan("staging");
    await no.d.checkSecrets();
    expect(no.calls.some((c) => c.startsWith("secretCheck"))).toBe(false);

    const err = fakes({ checkFails: "not checked: the audit log could not record it" });
    await err.d.plan("staging");
    await err.d.checkSecrets();
    expect(err.d.state()).toMatchObject({ busy: null, error: "not checked: the audit log could not record it" });
  });

  it("sem nada a verificar não há botão nem pedido", async () => {
    const f = fakes();
    await f.d.plan("staging");
    f.d.state().plan!.secretCheck = null;
    expect(draw(f).button).toBeNull();
    await f.d.checkSecrets();
    expect(f.confirms).toHaveLength(0);
  });
});

describe("o adaptador Tauri", () => {
  it("os comandos e os argumentos; as linhas do rollout pelo evento", async () => {
    const seen: Array<[string, unknown]> = [];
    let listener: ((p: unknown) => void) | null = null;
    const port = tauriDeploy(async (cmd: string, args?: unknown) => { seen.push([cmd, args]); return null as never; }, (_e, f) => { listener = f; });
    await port.plan("/p", { env: "staging", context: "c", namespace: "n" });
    await port.rollout("/p", "id1", "production", "why", [{ gate: "slo", reason: "r" }]);
    await port.records("/p", ["abcdef1"]);
    await port.secretCheck("/p", "id1", "why");
    await port.canaryPlan("id1", 25, "15m");
    await port.canaryStart("/p", "id1", 25, "15m", "why", [{ gate: "slo", reason: "r" }]);
    await port.canaryStatus("/p", { env: "staging", context: "c", namespace: "n" }, "abc", "15m", ["web"]);
    await port.canaryPromote("/p", "id1", "15m", null, "why", [], [{ gate: "errors", reason: "r" }]);
    await port.canaryAbort("/p", { env: "staging", context: "c", namespace: "n" }, "abc", "why");
    await port.greenPlan("id1");
    await port.greenStart("/p", "id1", "why", []);
    await port.greenStatus("/p", { env: "staging", context: "c", namespace: "n" }, "15m", ["web"]);
    await port.greenSwitch("/p", "id1", "production", "why", []);
    await port.greenBack("/p", { env: "staging", context: "c", namespace: "n" }, null);
    await port.greenFinish("/p", "id1", null, "why", []);
    await port.greenDiscard("/p", { env: "staging", context: "c", namespace: "n" }, null);
    expect(seen).toEqual([
      ["deploy_plan", { root: "/p", target: { env: "staging", context: "c", namespace: "n" } }],
      ["deploy_rollout", { root: "/p", planId: "id1", confirm: "production", reason: "why", waivers: [{ gate: "slo", reason: "r" }] }],
      ["deploy_records", { root: "/p", shas: ["abcdef1"] }],
      ["deploy_secret_check", { root: "/p", planId: "id1", reason: "why" }],
      ["deploy_canary_plan", { planId: "id1", share: 25, period: "15m" }],
      ["deploy_canary_start", { root: "/p", planId: "id1", share: 25, period: "15m", reason: "why", waivers: [{ gate: "slo", reason: "r" }] }],
      ["deploy_canary_status", { root: "/p", target: { env: "staging", context: "c", namespace: "n" }, version: "abc", period: "15m", deployments: ["web"] }],
      ["deploy_canary_promote", { root: "/p", planId: "id1", period: "15m", confirm: null, reason: "why", waivers: [], canaryWaivers: [{ gate: "errors", reason: "r" }] }],
      ["deploy_canary_abort", { root: "/p", target: { env: "staging", context: "c", namespace: "n" }, version: "abc", reason: "why" }],
      ["deploy_green_plan", { planId: "id1" }],
      ["deploy_green_start", { root: "/p", planId: "id1", reason: "why", waivers: [] }],
      ["deploy_green_status", { root: "/p", target: { env: "staging", context: "c", namespace: "n" }, period: "15m", deployments: ["web"] }],
      ["deploy_green_switch", { root: "/p", planId: "id1", confirm: "production", reason: "why", waivers: [] }],
      ["deploy_green_back", { root: "/p", target: { env: "staging", context: "c", namespace: "n" }, reason: null }],
      ["deploy_green_finish", { root: "/p", planId: "id1", confirm: null, reason: "why", waivers: [] }],
      ["deploy_green_discard", { root: "/p", target: { env: "staging", context: "c", namespace: "n" }, reason: null }],
    ]);
    const got: string[] = [];
    port.onOutput((id, l) => got.push(`${id}:${l}`));
    listener!({ planId: "id1", line: "ok" });
    expect(got).toEqual(["id1:ok"]);
  });
});

describe("a vista", () => {
  it("os oito passos; «não instalado» com a dica e nunca verde; excepções; os comandos; o registo", async () => {
    const f = fakes();
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    const host = document.createElement("div");
    const draw = (): void => { host.innerHTML = renderDeploy(t as never, f.d.state(), true); };
    await f.d.plan("production");
    draw();
    expect([...host.querySelectorAll(".dp-step h3")].map((h) => h.textContent)).toEqual(["target", "identity", "secrets", "preflight", "strategy", "approve", "rollout", "record", "history"]);
    const sbom = host.querySelector('.dp-gate[data-on="sbom"]')!;
    expect(sbom.classList.contains("g-blocked")).toBe(true);
    expect(sbom.querySelector(".dp-st")?.textContent).toBe("stNotInstalled");
    expect(host.textContent).toContain("install sbom");
    expect(host.querySelector('[data-action="deploy:waive"][data-on="sbom"]')).not.toBeNull();
    expect(host.querySelector('[data-action="deploy:rollout"]')?.hasAttribute("disabled")).toBe(true);
    expect(host.textContent).toContain("fromVault:shop-env");
    expect(host.querySelector(".dp-cmds")?.textContent).toContain("without the Secrets");
    for (const gate of ["sbom", "signature", "vulns", "secret-check", "slo"]) { f.texts.push("reason here"); await f.d.waive(gate); }
    draw();
    expect(host.querySelector('[data-action="deploy:rollout"]')?.hasAttribute("disabled")).toBe(false);
    expect(host.querySelector(".dp-verdict.ok")?.textContent).toBe("ready");
    await f.d.rollout();
    draw();
    expect(host.querySelector(".dp-out")?.textContent).toContain("deployment.apps/web configured");
    expect(host.querySelector(".dp-rec.ok")).not.toBeNull();
    expect(renderDeploy(t as never, f.d.state(), false)).toContain("needDesktop");
  });

  /* NOTAS-r23 ponto 4: a credencial curta do Vault é parte da IDENTIDADE do deploy — mostra-se no passo 2,
   * nunca nas Verificações, e não a ter bloqueia sem excepção possível (o backend decide; aqui só se vê). */
  it("a credencial curta do Vault está na Identidade, e não a ter bloqueia sem excepção", async () => {
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    const ok = g("credentials", "ok", "Vault issues kubernetes/creds/shop-deployer (1 h, service account shop/deployer)");
    const f = fakes({ gate: ok });
    await f.d.plan("staging");
    const plan = f.d.state().plan!;
    expect(stepGates(plan, "identity").map((x) => x.id)).toEqual(["credentials"]);
    expect(preflightGates(plan).map((x) => x.id)).not.toContain("credentials");
    const host = document.createElement("div");
    host.innerHTML = renderDeploy(t as never, f.d.state(), true);
    const row = host.querySelector('.dp-gate[data-on="credentials"]')!;
    expect(row.closest(".dp-step")?.querySelector("h3")?.textContent).toBe("identity");
    expect(row.textContent).toContain("service account shop/deployer");

    const bad = fakes({ gate: g("credentials", "failed", "Vault did not issue kubernetes/creds/shop-deployer") });
    await bad.d.plan("staging");
    const p2 = bad.d.state().plan!;
    expect(stillBlocking(p2, { credentials: "o Vault está em baixo" })).toContain("credentials");
    host.innerHTML = renderDeploy(t as never, bad.d.state(), true);
    const row2 = host.querySelector('.dp-gate[data-on="credentials"]')!;
    expect(row2.classList.contains("g-blocked")).toBe(true);
    expect(host.querySelector('[data-action="deploy:waive"][data-on="credentials"]')).toBeNull();
    expect(host.querySelector('[data-action="deploy:rollout"]')?.hasAttribute("disabled")).toBe(true);
  });
});

describe("o canary (NOTAS-r23 ponto 4)", () => {
  it("escolher o canary planeia-o; começá-lo é aprovado com os comandos do backend e não toca no estável", async () => {
    const f = fakes();
    await f.d.plan("staging");
    expect(f.d.state().canary).toBeNull();
    await f.d.setStrategy("canary");
    expect(f.calls.at(-1)).toBe("canaryPlan plan-staging 25 15m");
    expect(f.d.state().canary?.workloads[0]).toMatchObject({ canary: "web-dxt-canary", share: 0.25 });
    await f.d.setShare("10");
    expect(f.calls.at(-1)).toBe("canaryPlan plan-staging 10 15m");
    await f.d.setPeriod("1h");
    expect(f.calls.at(-1)).toBe("canaryPlan plan-staging 10 1h");
    await f.d.startCanary();
    // o diálogo partilhado leva os comandos EXACTOS do plano, e começar um canary não é destrutivo
    expect([f.confirms.at(-1)!.destructive, f.confirms.at(-1)!.reasonRequired, f.confirms.at(-1)!.confirmText]).toEqual([undefined, undefined, undefined]);
    expect(f.confirms.at(-1)!.command).toContain("web-dxt-canary (1 of 4 pods)");
    expect(f.calls).toContain("canaryStart /proj plan-staging 10 1h release 1.4 for SHOP-7 []");
    expect(f.d.state().lines).toEqual(["deployment.apps/web-dxt-canary created"]);
    // e logo a análise do que está a correr
    expect(f.calls.at(-1)).toBe("canaryStatus /proj staging 0123456789abcdef 1h web");
    expect(f.d.state().analysis?.verdict).toBe("healthy");
  });

  it("em produção o canary vê-se com o plano bloqueado e começa com as excepções dadas, à vista no diálogo", async () => {
    const f = fakes();
    await f.d.plan("production");
    await f.d.setStrategy("canary");
    expect(f.d.state()).toMatchObject({ error: null, canary: { env: "production" } });
    await f.d.startCanary();
    expect(f.calls.some((c) => c.startsWith("canaryStart"))).toBe(false);
    for (const gate of ["sbom", "signature", "vulns", "secret-check", "slo"]) { f.texts.push(`no ${gate} source yet`); await f.d.waive(gate); }
    await f.d.startCanary();
    expect(f.confirms.at(-1)!.command).toContain("waivedList");
    expect(f.confirms.at(-1)!.command).toContain("slo (no slo source yet)");
    expect(f.calls.find((c) => c.startsWith("canaryStart"))).toContain('{"gate":"slo","reason":"no slo source yet"}');
  });

  it("promover pede a porta outra vez; um ponto que bloqueia prende-a até ter excepção com motivo", async () => {
    const f = fakes({ analysis: ANA("degraded", ["errors"], ["errors"]) });
    await f.d.plan("staging");
    await f.d.setStrategy("canary");
    await f.d.startCanary();
    await f.d.promoteCanary();
    expect(f.calls.some((c) => c.startsWith("canaryPromote"))).toBe(false);
    f.texts.push("x");
    await f.d.waiveCanary("errors");
    expect(f.toasts.at(-1)).toBe("waiveNeedsReason");
    f.texts.push("no metrics source yet");
    await f.d.waiveCanary("errors");
    await f.d.promoteCanary();
    // o comando aprovado é o do plano MAIS o que a limpeza do canary vai correr, tal como o backend os dá
    expect(f.confirms.at(-1)!.command).toContain("delete deploy -l dxtutor.io/canary=");
    expect(f.calls.at(-1)).toContain('canaryPromote /proj plan-staging 15m null release 1.4 for SHOP-7 [] [{"gate":"errors","reason":"no metrics source yet"}]');
    expect(f.d.state().analysis).toBeNull();
    f.d.unwaiveCanary("errors");
  });

  it("abortar só apaga o canary (o estável nunca mudou) e não precisa do plano do backend", async () => {
    const f = fakes();
    await f.d.plan("staging");
    await f.d.setStrategy("canary");
    await f.d.startCanary();
    await f.d.abortCanary();
    expect(f.confirms.at(-1)!.command).toBe("kubectl --context kind-dev -n shop delete deploy -l dxtutor.io/canary=v-0123456789");
    expect(f.calls.at(-1)).toBe("canaryAbort /proj staging 0123456789abcdef release 1.4 for SHOP-7");
    expect(f.toasts.at(-1)).toBe("canaryAborted {\"l\":\"web-dxt-canary\"}");
    expect(f.d.state().analysis).toBeNull();
  });

  it("a vista: a estratégia é uma escolha, a fatia é a que os pods dão, e o que foi recusado diz-se", async () => {
    const f = fakes({ analysis: ANA("degraded", ["errors"], ["errors"]) });
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    const host = document.createElement("div");
    const draw = (): void => { host.innerHTML = renderDeploy(t as never, f.d.state(), true); };
    await f.d.plan("staging");
    draw();
    // rolling é o que está escolhido; as outras duas estão à mão
    expect(host.querySelector('[data-action="deploy:strategy"][data-on="rolling"] input')?.hasAttribute("checked")).toBe(true);
    expect(host.querySelector('[data-action="deploy:strategy"][data-on="blue-green"]')).not.toBeNull();
    expect(host.querySelector('[data-action="deploy:rollout"]')).not.toBeNull();
    await f.d.setStrategy("canary");
    draw();
    expect(host.textContent).toContain("canaryOf:web-dxt-canary,1 / 4 · 25%,web");
    expect(host.textContent).toContain("canaryRefused:api,no Service selects its pods");
    expect(host.textContent).toContain("canaryNotCanaried:ConfigMap/web-env");
    // o deploy de uma vez dá lugar ao canary, e o comando mostrado é o do backend
    expect(host.querySelector('[data-action="deploy:rollout"]')).toBeNull();
    expect(host.querySelector('[data-action="deploy:canary-start"]')?.hasAttribute("disabled")).toBe(false);
    expect(host.querySelector(".dp-cmds")?.textContent).toContain("rollout status deployment/web-dxt-canary");
    await f.d.startCanary();
    draw();
    // a correr: os pods, o ponto que bloqueia com a sua excepção à mão, e a promoção presa
    expect([...host.querySelectorAll(".dp-verdict")].at(-1)?.textContent).toContain("vDegraded");
    expect(host.textContent).toContain("1/1 ready, 0 restarts");
    expect(host.querySelector('[data-action="deploy:canary-waive"][data-on="errors"]')).not.toBeNull();
    expect(host.querySelector('[data-action="deploy:promote"]')?.hasAttribute("disabled")).toBe(true);
    expect(host.querySelector('[data-action="deploy:abort"]')?.hasAttribute("disabled")).toBe(false);
    expect(host.textContent).toContain("canaryHeld:errors");
    f.texts.push("no metrics source yet");
    await f.d.waiveCanary("errors");
    draw();
    expect(host.querySelector('[data-action="deploy:promote"]')?.hasAttribute("disabled")).toBe(false);
    expect(host.querySelector(".dp-gate.g-waived")).not.toBeNull();
  });
});

describe("o blue-green (ADR-0015)", () => {
  const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
  const seen = (f: ReturnType<typeof fakes>): { text: string; acts: string[]; on: string[] } => {
    const host = document.createElement("div");
    host.innerHTML = renderDeploy(t as never, f.d.state(), true);
    const bs = [...host.querySelectorAll<HTMLButtonElement>('[data-action^="deploy:green-"]')];
    const name = (b: HTMLButtonElement): string => b.dataset.action!.replace("deploy:green-", "");
    return { text: host.textContent ?? "", acts: bs.map(name), on: bs.filter((b) => !b.disabled).map(name) };
  };

  it("o percurso inteiro: preparar sem tráfego, mandar o tráfego, voltar atrás, mandar outra vez e concluir", async () => {
    const f = fakes();
    await f.d.plan("staging");
    await f.d.setStrategy("blue-green");
    expect(f.calls.slice(-2).sort()).toEqual(["greenPlan plan-staging", "greenStatus /proj staging 15m web"]);
    expect(seen(f).text).toContain("web-dxt-green · 3 · web (app)");
    expect(seen(f).text).toContain("greenNotIncluded:Service/web");
    // o deploy de uma vez deu lugar ao blue-green
    expect([seen(f).on, seen(f).text.includes("deploy:rollout")]).toEqual([["start"], false]);
    // nenhum passo fora da vez corre, nem por chamada directa
    for (const step of [f.d.switchGreen, f.d.backGreen, f.d.finishGreen, f.d.discardGreen]) await step();
    expect(f.confirms).toHaveLength(0);

    await f.d.startGreen();
    expect(f.confirms.at(-1)).toMatchObject({ command: GPLAN("plan-staging").commands.join("\n"), destructive: false, confirmText: undefined });
    expect(f.d.state().lines).toEqual(["deployment.apps/web-dxt-green created"]);
    expect(seen(f).on).toEqual(["switch", "discard", "refresh"]);
    expect(seen(f).text).toContain("phWaiting");

    await f.d.switchGreen();
    expect(f.confirms.at(-1)!.command).toBe(`${K} patch svc web TO-GREEN`);
    expect(seen(f).on).toEqual(["finish", "back", "refresh"]);
    // com o tráfego nela, a versão nova não se deita fora
    await f.d.discardGreen();
    expect(f.calls.some((c) => c.startsWith("greenDiscard"))).toBe(false);

    await f.d.backGreen();
    expect(f.confirms.at(-1)!.command).toBe(`${K} patch svc web TO-BLUE`);
    expect(f.d.state().lines).toEqual(["service/web patched"]);
    expect(f.d.state().greenState?.phase).toBe("waiting");

    await f.d.switchGreen();
    await f.d.finishGreen();
    // o diálogo leva tudo o que vai correr, pela ordem: o blue com o tráfego no green, o rollout, e só depois a limpeza
    const cmd = f.confirms.at(-1)!.command;
    expect(cmd.indexOf("all but the switched")).toBeLessThan(cmd.indexOf("without the Secrets"));
    expect(cmd.trimEnd().endsWith("delete deploy web-dxt-green --wait=true")).toBe(true);
    expect(f.d.state().record?.ok).toBe(true);
    expect(f.d.state().greenState?.phase).toBe("none");
  });

  it("produção: motivo e «production» escrito para mandar o tráfego; voltar atrás nunca espera", async () => {
    const f = fakes({ phase: "waiting" });
    await f.d.plan("production");
    await f.d.setStrategy("blue-green");
    await f.d.switchGreen();
    expect(f.confirms).toHaveLength(0);
    for (const gate of ["sbom", "signature", "vulns", "secret-check", "slo"]) { f.texts.push("reason here"); await f.d.waive(gate); }
    await f.d.switchGreen();
    expect(f.confirms.at(-1)).toMatchObject({ destructive: true, reasonRequired: true, confirmText: "production" });
    expect(f.calls.find((c) => c.startsWith("greenSwitch"))).toContain("plan-production production release 1.4 for SHOP-7 [{");
    f.d.unwaive("sbom");
    await f.d.backGreen();
    expect(f.confirms.at(-1)).toMatchObject({ destructive: false, reasonRequired: false, confirmText: undefined });
    expect(f.calls.some((c) => c.startsWith("greenBack /proj production"))).toBe(true);
  });

  it("sem os pods todos prontos, ou com outra versão preparada, o tráfego não muda", async () => {
    const slow = fakes({ phase: "waiting", ready: false });
    await slow.d.plan("staging");
    await slow.d.setStrategy("blue-green");
    expect(seen(slow).on).toEqual(["discard", "refresh"]);
    await slow.d.switchGreen();
    expect(slow.confirms).toHaveLength(0);
    const other = fakes({ phase: "waiting", greenVersion: "ffff00001111" });
    await other.d.plan("staging");
    await other.d.setStrategy("blue-green");
    expect(seen(other).text).toContain("greenOtherVersion:ffff00001111");
    expect(seen(other).on).toEqual(["discard", "refresh"]);
    // deitá-la fora volta a pedir o plano (o nome já está livre)
    await other.d.discardGreen();
    expect(other.toasts.at(-1)).toContain("web-dxt-green");
    expect(seen(other).on).toEqual(["start"]);
  });

  it("um passo que falha diz porquê e volta a ler o cluster; o que não pode ter green diz-se", async () => {
    const f = fakes({ phase: "waiting", greenFails: "the Service web was not changed" });
    await f.d.plan("staging");
    await f.d.setStrategy("blue-green");
    await f.d.switchGreen();
    expect(f.calls.at(-1)).toMatch(/^greenStatus/);
    expect(f.d.state()).toMatchObject({ error: "the Service web was not changed", busy: null });
    const b = fakes({ greenBlocked: "no workload can have a green side" });
    await b.d.plan("staging");
    await b.d.setStrategy("blue-green");
    expect([seen(b).on, seen(b).text.includes("shared-volume"), seen(b).text.includes("greenBlocked:")]).toEqual([[], true, true]);
    await b.d.startGreen();
    expect(b.confirms).toHaveLength(0);
    // voltar ao rolling limpa tudo
    await b.d.setStrategy("rolling");
    expect([b.d.state().green, b.d.state().greenState]).toEqual([null, null]);
  });
});
