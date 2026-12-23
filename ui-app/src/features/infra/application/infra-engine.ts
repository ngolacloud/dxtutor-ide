/* ═══════════ feature `infra` — motor (casos de uso) (ADR-0002, Fase 3) ═══════════
   Os dois motores da Infra — runtime de contentores / dev-container / Kubernetes, e
   environments / drift / secrets — com as dependências do mundo injectadas por porta
   (`ports.ts`). PURO de `window`/DOM: lê o estado e escreve a UI através dos
   adaptadores que o resíduo (`features/infra.ts`) compõe sobre o legacy-bridge.

   A hidratação de ENVS/ENVX de LS é PREGUIÇOSA (guard-once em closure) pela razão de
   sempre: a feature avalia ANTES de app.ts/v5/v6, logo `LS.get`/`ROOT` ansioso
   quebraria o chunk — só se toca no mundo DENTRO das funções, no 1º uso real.

   Byte-fiel ao resíduo original: o golden de caracterização + o golden do pane
   provam a identidade da saída (geradores, drift, secrets, terminal simulado). */

import { esc } from "../../../core";
import { RTN } from "../domain/constants";
import {
  projectContext as domProjectContext, devcontainerJson as domDevcontainerJson,
  appEnv as domAppEnv, k8sInfra as domK8sInfra, k8sDocs as domK8sDocs,
} from "../domain/kubernetes";
import {
  designApps as domDesignApps,
  localSecrets as domLocalSecrets, deriveSecrets as domDeriveSecrets, secretCheck as domSecretCheck,
} from "../domain/secrets";
import {
  envDeps as domEnvDeps, envStateOf as domEnvStateOf, envHealthOf as domEnvHealthOf,
  driftReport as domDriftReport, commitsBetween as domCommitsBetween,
} from "../domain/environments";
import type { Catalog, Design, DesignNode, EnvDep, EnvState, K8sDoc, SecretSets } from "../domain/types";
import type { InfraDeps, InfraEngine, DeployResult, EnvTarget } from "./ports";

export function makeInfraEngine(deps: InfraDeps): InfraEngine {
  const { state, catalog, workspace, scm, persist, terminal, nav, notifier, view, envCluster, copy } = deps;
  const cat = (): Catalog => ({ tech: catalog.tech(), kind: catalog.kind(), isApp: catalog.isApp, slug: catalog.slug });

  /* ───── hidratação preguiçosa (guard-once) ───── */
  let envsHyd = false, envxHyd = false;
  function hydrateEnvs(): void { if (envsHyd) return; envsHyd = true; Object.assign(state.envs(), persist.get("env5", {})); state.setPDc(workspace.root() + ".devcontainer/devcontainer.json"); }
  /* ADR-0006, R5c1: a chave passa a `envx7` — a `envx6` guardava estado inventado (versões
     «deployadas» em staging/production, segredos torcidos, promoções simuladas). O estado de cada
     ambiente lê-se do cluster e não se guarda. A0.5 (docs/v2/UI-AUDIT.md): os valores dos segredos
     (`sec`) também nunca são gravados — ficam em memória durante a sessão; a `envx6` antiga (que os
     tinha em texto simples) é esvaziada na primeira hidratação. */
  function hydrateEnvx(): void {
    if (envxHyd) return; envxHyd = true;
    if (Object.keys(persist.get<Record<string, unknown>>("envx6", {}) || {}).length) persist.set("envx6", {});
    const saved = { ...(persist.get<Record<string, unknown>>("envx7", {}) || {}) };
    /* O1 do ADR-0015: o `hist` (promoções) já não existe; um `envx7` antigo deixa-o aqui e o próximo save não o leva */
    delete saved.st; delete saved.sec; delete saved.hist;
    Object.assign(state.envx(), saved);
  }
  const saveEnv = (): void => persist.set("env5", state.envs());
  const saveEnvx = (): void => { const { st: _st, sec: _secrets, ...keep } = state.envx(); persist.set("envx7", keep); };
  const cli = (): string => state.envs().rt;

  /* ═══════════ motor runtime / dev-container / Kubernetes ═══════════ */
  function needRt(): boolean {
    hydrateEnvs();
    if (state.envs().rtOn) return true;
    nav.goPane("infra"); notifier.toast(copy("socketFirst")); return false;
  }
  /* ADR-0006, R5a: fora da app desktop não há runtime de contentores nem cluster a que ligar —
     as versões de base deixam de fingir a ligação (eram um interruptor com «(simulated)» no log).
     No desktop, a porta `desktopPorts.infra` liga-os a sério (docker/podman info, kubectl). Uma
     ligação «presa» de uma sessão antiga (LS) ainda se pode desligar. */
  function rtConnect(): void {
    hydrateEnvs(); const e = state.envs();
    if (e.rtOn) { e.rtOn = false; saveEnv(); state.setStack(null); state.setDevc(null); view.drawStack(); notifier.log("infra", "container runtime disconnected"); view.redraw(); return; }
    notifier.toast(`Ligar o ${RTN[e.rt]} precisa da app desktop (o socket real em ${e.sock[e.rt]})`);
  }
  function k8sConnect(): void {
    hydrateEnvs(); const e = state.envs();
    if (e.k8sOn) { e.k8sOn = false; saveEnv(); state.setK8s(null); notifier.log("infra", "cluster disconnected"); view.redraw(); return; }
    notifier.toast(copy("k8sNeedsDesktop"));
  }
  const projectContext = (): Array<[string, string]> => domProjectContext(workspace.files());
  function devcontainerJson(): string {
    const ctx = projectContext().map((x) => x[0]);
    const ports = (workspace.composeServices() || []).filter((s) => s.port).map((s) => +(s.port as number | string));
    return domDevcontainerJson(ctx, ports, state.envs().sock[state.envs().rt]);
  }
  /* ADR-0006, R5b: o dev-container a sério (o `devcontainer_session_up` do backend) só existe na app
     desktop — a porta faz isso. A versão de base escreve o `.devcontainer/devcontainer.json` (o
     gerador é real: o ficheiro serve a qualquer ferramenta Dev Containers) e diz que arrancar o
     contentor precisa da app desktop — já não finge um «devcontainer up» nem um contentor ligado. */
  function dcAttach(): void {
    if (!needRt()) return;
    if (!workspace.files()[state.pDc()]) { workspace.writeFile(state.pDc(), devcontainerJson()); notifier.log("infra", ".devcontainer/devcontainer.json escrito a partir do projecto"); }
    notifier.toast("devcontainer.json pronto — arrancar o dev container precisa da app desktop");
    view.redraw();
  }
  function dcDetach(): void { state.setDevc(null); view.redraw(); }
  const appEnv = (n: DesignNode, D: Design): string[] => domAppEnv(n, D, cat());
  const k8sInfra = (D: Design): string => domK8sInfra(D, cat());
  const k8sDocs = (): K8sDoc[] => domK8sDocs(workspace.files());

  function dxDeploy(): DeployResult {
    if (!needRt()) return { ok: false };
    const e = state.envs();
    if (!e.k8sOn) { nav.goPane("infra"); notifier.toast(copy("clusterFirst")); return { ok: false }; }
    terminal.setPanelTab("terminal", true);
    const docs = k8sDocs();
    terminal.echoCmd(`dx deploy --context ${e.ctx}`);
    if (!docs.length) { terminal.echo(`<span class="er">error: the path "deploy/k8s" does not exist</span>\n<span class="dim">Generate the backlog from the Studio and validate the platform issue — the manifests arrive with the merge into develop.</span>`); terminal.newInput(true); return { ok: false }; }
    const depsD = docs.filter((d) => d.k === "Deployment"), built = depsD.filter((d) => /registry\.example\.com/.test(d.img || "")), miss = built.filter((d) => !Object.keys(workspace.files()).some((p) => p.endsWith("/" + d.n + "/Dockerfile")));
    if (miss.length) { terminal.echo(miss.map((d) => `<span class="er">unable to prepare context: no Dockerfile for ${d.n}</span>`).join("\n")); terminal.newInput(true); return { ok: false }; }
    /* o deploy a sério (compose build, carregar as imagens no cluster local, kubectl apply,
       rollout status) só existe na app desktop com a pasta aberta — a porta desktop faz isso; aqui
       já não se finge um cluster (ADR-0006, R5a) */
    terminal.echo(`<span class="dim">${copy("deployReady", { n: depsD.length, target: `${esc(e.ctx)}/${esc(e.ns)}` })}</span>\n<span class="er">${copy("deployNeedsDesktop")}</span>`);
    terminal.newInput(true); return { ok: false };
  }
  /* ADR-0006, R5b: escalar e apagar no cluster a sério é a porta desktop (o `kubectl` real); a versão
     de base já não ecoa um «scaled»/«deleted» inventado nem mexe no estado do cluster. */
  function k8sScale(_n: string, _d: number): void { notifier.toast("Escalar no cluster precisa da app desktop (o kubectl real)"); }
  function k8sDown(): void { notifier.toast("Apagar do cluster precisa da app desktop (o kubectl real)"); }
  function runTaskQuiet(c: string, out: string): void {
    if (terminal.getVar("--panel-h") !== "0px") terminal.setPanelTab("terminal", true); terminal.echoCmd(c); terminal.echo(`<span class="dim">${esc(out)}</span>`); terminal.newInput(true);
  }
  /** Os logs de um workload: abrem o tab de observabilidade do ambiente local. (A versão
   *  antiga, que escrevia três linhas no terminal, era sobreposta pelo v6 ao carregar e
   *  nunca corria — saiu ao dobrar a decoração aqui; ADR-0004, U4g2.) */
  function ctlLogs(n: string): void {
    openObserve("local", n);
  }

  /* ═══════════ motor environments / drift / secrets ═══════════ */
  const designApps = (): DesignNode[] => domDesignApps(catalog.design(), catalog.isApp);
  const localSecrets = () => domLocalSecrets(catalog.design(), cat());
  function initSecrets(): void {
    hydrateEnvx(); const x = state.envx(); if (x.sec) return;
    x.sec = domDeriveSecrets(localSecrets()); saveEnvx();
  }
  const secretCheck = (to: string) => domSecretCheck(localSecrets(), state.envx().sec![to as keyof SecretSets]);
  function envDeps(env: string): EnvDep[] {
    return env === "local" ? domEnvDeps(state.k8s()) : (envState(env)?.deps ?? []);
  }
  function envState(env: string): EnvState | null {
    hydrateEnvx();
    return domEnvStateOf(env, state.k8s(), state.envx().st);
  }
  const envHealth = (env: string): string => domEnvHealthOf(envState(env));
  const commitsBetween = (from: string | null | undefined, to: string | undefined) => domCommitsBetween(from, to, scm.commits());
  const driftReport = (env: string) => domDriftReport(envState(env), k8sDocs(), catalog.design(), cat(), scm.refs().develop);

  /* ═══════════ ambientes no cluster real (ADR-0006, R5c1) ═══════════
     Cada ambiente é um contexto do kubeconfig + um namespace. O local é o do pane Infra; staging e
     production escolhem-se em Environments. O estado lê-se do cluster pela porta desktop
     (`envCluster`); promover aplica os manifestos com os segredos do ambiente. No browser não há
     cluster: os ambientes ficam sem estado e promover diz que precisa da app desktop. */
  const target = (env: string): EnvTarget => {
    const e = state.envs(), x = state.envx();
    return env === "local" ? { env, ctx: e.ctx, ns: e.ns } : { env, ctx: x.ctx[env] || "", ns: x.ns[env] || "" };
  };
  const reading: Record<string, Promise<void> | undefined> = {};
  function refreshEnv(env: string): Promise<void> {
    const c = envCluster(), x = state.envx();
    if (env === "local" || !c || !state.envs().k8sOn) return Promise.resolve();
    const t = target(env);
    if (!t.ctx || !t.ns) { x.st[env] = null; return Promise.resolve(); }
    return reading[env] ??= c.read(t).then(
      (st) => { x.st[env] = st; },
      (e) => { x.st[env] = null; notifier.log("environments", copy("readFail", { env, target: `${t.ctx}/${t.ns}`, error: String(e) })); },
    ).finally(() => { reading[env] = undefined; view.rerender("envs"); view.redraw(); });
  }
  function refreshEnvs(): Promise<void> {
    hydrateEnvx();
    return Promise.all(["staging", "production"].map(refreshEnv)).then(() => undefined);
  }
  function setEnvTarget(env: string, field: "ctx" | "ns", v: string): void {
    hydrateEnvx(); const x = state.envx();
    x[field][env] = v.trim(); x.st[env] = null; saveEnvx();
    void refreshEnv(env);
    view.rerender("envs"); view.redraw();
  }
  /** Aplica o manifesto de `env` (com os seus segredos) e relê o ambiente. */
  /* r23 F4c2: promover e voltar a fazer deploy em staging/production é o deploy guiado (features/deploy): as verificações,
     a aprovação, o rollout e o registo no backend; os segredos vêm do Vault (nunca da UI). Aqui ficam só os avisos de
     antes: o local primeiro, o cluster escolhido, a production bloqueada por um staging a falhar (com os logs). */
  function wizard(env: string): void {
    const w = deps.deployWizard();
    if (!w) { notifier.toast("Promover para um cluster precisa da app desktop (o kubectl real)"); return; }
    w.open(env);
  }

  function promote(to: string): void {
    const from = to === "staging" ? "local" : "staging", src = envState(from);
    if (!src) { notifier.toast(copy("deployFirst", { env: envName(from) })); openEnvs(); return; }
    const t = target(to);
    if (!t.ctx || !t.ns) { notifier.toast(copy("chooseTarget", { env: envName(to) })); openEnvs(); return; }
    if (to === "production" && envHealth("staging") === "bad") {
      const bad = src.deps.filter((d) => d.status === "crash");
      nav.dlg({ title: "Production is blocked", body: `<p>Staging has failing workloads. Fix staging before promoting:</p>${bad.map((d) => `<div class="fixl"><b>✖ ${esc(d.n)}</b><span class="notr">${esc(d.err)}</span></div>`).join("")}<p style="margin-top:10px">The logs show why: <b>Observe → ${esc(bad[0].n)} (staging)</b>.</p>`, ok: "Open the logs", onOk: () => { openObserve("staging", bad[0].n); } });
      return;
    }
    wizard(to);
  }
  function redeployEnv(env: string): void { wizard(env); }
  /** O nome de um ambiente na língua da interface. */
  function envName(env: string): string { return copy(env === "staging" ? "envStaging" : env === "production" ? "envProduction" : "envLocal"); }
  function openEnvs(): void { initSecrets(); nav.openTab({ id: "envs", title: copy("envsTitle"), kind: "envs" }); void refreshEnvs(); }
  function openObserve(env: string, n: string): void {
    nav.openTab({ id: "obs:" + env + ":" + n, title: n + " · " + envName(env), kind: "observe", env, name: n });
  }

  return {
    hydrateEnvs, saveEnv, cli, needRt, rtConnect, k8sConnect, projectContext, devcontainerJson,
    dcAttach, dcDetach, appEnv, k8sInfra, k8sDocs, dxDeploy, k8sScale, k8sDown, runTaskQuiet, ctlLogs,
    hydrateEnvx, saveEnvx, designApps, localSecrets, initSecrets, envDeps, envState, envHealth,
    secretCheck, commitsBetween, promote, redeployEnv, refreshEnvs, setEnvTarget, openEnvs, driftReport, openObserve,
  };
}
