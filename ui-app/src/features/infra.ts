/* ═════════ dxtutor IDE — feature: Infra (resíduo strangler + composição) ═════════
   ADR-0002 (Clean Architecture). Feature DONA do seu estado (ENVS/ENVX/K8S/DEVC/OBS,
   window-backed) e do DOM (renderInfraPane base v5 + decoração v6 dobradas,
   renderEnvsView, renderObserveView, drawRemote/infraDraw); COMPÕE os dois motores
   (runtime/contentores/dev-container/K8s + environments/drift/observabilidade) com os
   adaptadores do bridge.

   Estado da extracção:
   - Fase 1 — window.* confinado a features/infra/infrastructure/legacy-bridge.ts.
   - Fase 2 — domínio PURO e tipado em features/infra/domain/ (geradores K8s/devcontainer,
     secrets, drift, observabilidade).
   - Fase 3 — a orquestração (rtConnect/k8sConnect/dcAttach/dxDeploy/k8sScale/k8sDown/
     promote/redeployEnv/initSecrets/envState/driftReport/… + os wrappers dos geradores)
     saiu para features/infra/application/infra-engine.ts, com deps injectadas por porta
     (application/ports.ts). Este ficheiro COMPÕE o motor com os adaptadores do bridge, é
     DONO do DOM e do estado, e RE-PUBLICA a superfície no window.

   Mecânica strangler: avalia ANTES de app.ts/v5.ts/v6.ts (ordem do index.html). O estado
   é window-backed e hidratado PREGUIÇOSAMENTE pelo motor (LS/ROOT só se tocam dentro das
   funções, nunca no eval). Os nomes livres do monólito (SD/TECH/KIND/FS/GIT/goPane/dlg/…)
   resolvem no window ao correr, através do bridge. As decorações de v6 (dxDeploy/drawStudio)
   importam initSecrets/driftReport/DSTY por porta tipada (ADR-0002 passo 6); rtConnect/
   k8sConnect/dxDeploy publicados consultam a porta desktop (`desktopPorts.infra`, U4h4). Este
   resíduo está FORA da subárvore features/infra/ (não governado por A7/A8). ADR-0004, U4i1:
   tipado (era @ts-nocheck) — só anotações, casts e declarações: o JavaScript emitido é o mesmo. */
import { $, $$, hd, svg, esc } from "../core";
import { RP, VIEW } from "../app/store/registry";
import { desktopPorts } from "../app/desktop";
import { openSsh } from "./remote";
import { RTN, KCTX, ENVL, DSTY, defaultEnvs, defaultEnvx } from "./infra/domain/constants";
import { spark, emptyObs, obsTarget as domObsTarget, parseLogLines, pushSample } from "./infra/domain/observability";
import { urlHosts } from "./infra/domain/secrets";
import { makeInfraEngine } from "./infra/application/infra-engine";
import { bindActions, type ActionTable } from "./infra/ui/actions";
import type { ObsData, ObsSample, ObsTarget } from "./infra/domain/types";
import type { ObserveTab, ObsSource } from "./infra/application/ports";
import {
  envs, setEnvsRef, envx, k8s, setK8s, stack, setStack, devc, setDevc, pDc, setPDc,
  design, files, root, tech, kind, isApp, nodeSlug, composeServices,
  gitRefs, gitCommits, lsGet, lsSet,
  goPane, openPath, openTab, dlg, echo, echoCmd, newInput, setPanelTab, getVar,
  drawStack, note, rel, toast, log, rerender, writeFile, setEnvxRef, projectRoot, openRel,
} from "./infra/infrastructure/legacy-bridge";
import { translator } from "../app/i18n";
import { registerActions } from "../app/actions";
import { isDesktop } from "../platform/tauri/core";
import { makeProjectPanel } from "./infra/application/project-panel";
import { ENV_NAMES, isEnvName, remember, type EnvName, type TargetMemory } from "./infra/domain/project-panel";
import { projectPanelHtml, runBlockHtml } from "./infra/ui/project-view";
import { INFRA_PROJECT_MESSAGES } from "./infra/ui/project-messages";
import { tauriIncidents, tauriInfraOverview } from "./infra/infrastructure/tauri";
import { makeInfraAssist } from "./infra/application/codev-assist";
import { INFRA_CODEV_MESSAGES } from "./infra-codev-messages";
import { isProposal } from "./infra/domain/codev";
import { codevAsk } from "../app/codev-ask";
import { INFRA_ENGINE_MESSAGES, type InfraEngineKey } from "./infra/application/messages";
import { INFRA_DESKTOP_ENGINE_MESSAGES, type InfraDesktopKey } from "./infra/application/desktop-messages";

/* o motor recebe uma só porta `copy`: os textos migrados (pares do motor) e os novos (desktop) */
const txen = translator(INFRA_ENGINE_MESSAGES), txde = translator(INFRA_DESKTOP_ENGINE_MESSAGES);
import { INFRA_MESSAGES } from "./infra/ui/messages";
import { INFRA_DESKTOP_MESSAGES } from "./infra/ui/desktop-messages";
import { ENVS_MESSAGES } from "./infra/ui/envs-messages";
import { OBSERVE_MESSAGES } from "./infra/ui/observe-messages";
import { EMULATED_TERMINAL_MESSAGES } from "./emulated-terminal-messages";
/** Os textos deste módulo vêm do catálogo (ADR-0004, U6c). */
const txt = translator(INFRA_MESSAGES);
const txd = translator(INFRA_DESKTOP_MESSAGES);
const te = translator(ENVS_MESSAGES), txo = translator(OBSERVE_MESSAGES);
/** O nome de um ambiente na língua da interface. */
const to = (env: string): string => te(env === "staging" || env === "production" ? env : "local");
const txe = translator(EMULATED_TERMINAL_MESSAGES);

/* ═══════════ estado window-backed (o resíduo é dono) ═══════════
   RTN/KCTX/ENVL são constantes do domínio, publicadas (onclick inline + v5/v6
   resolvem-nas por global). DSTY já não é publicada: v6 importa-a por porta tipada
   (ADR-0002 passo 6). O ENVS importa-se (`services.infra.ENVS` para quem avalia antes; U7p25). ENVS/ENVX hidratam-se preguiçosamente no motor. DEVC/K8S
   continuam window-backed porque bridge.ts/stack.ts os reatribuem; STACK é de stack.ts. */
const ENVS = defaultEnvs(); setEnvsRef(ENVS);
/* o ENVX passa à ponte por referência (o motor lê-o por envx()) — já não vai ao window (ADR-0004, U7p2) */
const ENVX = defaultEnvx(); setEnvxRef(ENVX);
/* o DEVC/K8S/P_DC vivem na ponte (k8s()/devc()/pDc()); o mostrar/esconder dos segredos é deste módulo (U7p2) */
let SHOWSEC = false;
const OBS: Record<string, ObsData> = {}; let OBST = null as ReturnType<typeof setInterval> | null;

/* ═══════════ raiz de composição: adaptadores do bridge (infra) ↔ portas do motor
   (application). O motor fica puro (sem window/DOM); window/DOM ficam deste lado. ENVS/
   ENVX são a MESMA referência que envs()/envx() do bridge devolvem. */
const engine = makeInfraEngine({
  copy: (k, p) => (k in INFRA_DESKTOP_ENGINE_MESSAGES.en ? txde(k as InfraDesktopKey, p) : txen(k as InfraEngineKey, p)),
  state: { envs, envx, k8s, setK8s, stack, setStack, devc, setDevc, pDc, setPDc },
  catalog: { design, tech, kind, isApp, slug: nodeSlug },
  workspace: { files, writeFile, composeServices, root },
  scm: { refs: gitRefs, commits: gitCommits },
  persist: { get: lsGet, set: lsSet },
  terminal: { echo, echoCmd, newInput, setPanelTab, getVar },
  nav: { goPane, openPath, openTab, dlg },
  notifier: { toast, note, log },
  view: { redraw: () => infraDraw(), rerender, drawStack },
  clock: { now: () => Date.now() },
  envCluster: () => desktopPorts.infra?.cluster ?? null,
  deployWizard: () => services.deploy ?? null,
});
const {
  hydrateEnvs, hydrateEnvx, saveEnv, saveEnvx, cli, needRt, rtConnect, k8sConnect,
  projectContext, devcontainerJson, dcAttach, dcDetach, appEnv, k8sInfra, k8sDocs,
  dxDeploy, k8sScale, k8sDown, runTaskQuiet, ctlLogs, designApps, localSecrets,
  initSecrets, envDeps, envState, envHealth, secretCheck, commitsBetween, promote,
  redeployEnv, refreshEnvs, setEnvTarget, openEnvs, driftReport, openObserve,
} = engine;
/* ADR-0002 passo 6: nomes reais consumidos via import ES (porta tipada), substituindo as
   antigas fachadas-alias resolvidas por global — hoje pelo drift do Studio (features/studio.ts,
   ADR-0004 U4g6; era a decoração do v6.ts). */
export { initSecrets, driftReport, DSTY, ENVL };

/* ═══════════ DOM (resíduo dono): remote + redesenho do pane ═══════════ */
function drawRemote() { const b = $('.si.remote'); if (!b) return; let s = b.querySelector('span.rl'); if (!s) { b.insertAdjacentHTML('beforeend', '<span class="rl notr"></span>'); s = b.querySelector('span.rl'); } s!.textContent = devc() ? ' Dev Container: dxtutor' : ''; b.onclick = () => services.shell!.goPane('infra'); b.title = 'Infra: runtime, dev container, Kubernetes'; }
function infraDraw() { if (layoutStore.pane === 'infra') RP.infra(); drawRemote(); }

/** Renderiza o pane «Infra»: base (runtime/dev-container/containers/K8s/remote) e, por
 *  cima, a camada v6 (environments, workloads do ambiente seleccionado). */
function renderInfraPane(): void {
  /* na app desktop, o painel do projecto aberto (I2); o de baixo fica só para o browser (os goldens) */
  if (isDesktop()) { renderProjectPane(); return; }
  hydrateEnvs(); hydrateEnvx();
  const DEVC = devc(), K8S = k8s(), STACK = stackState();
  // ── base v5 ──
  const el = $("#pane-infra"), on = (x: unknown) => `<span class="pdot${x ? "" : " off"}" style="background:var(--green)"></span>`, docs = k8sDocs().length;
  if (!el) return;
  el.innerHTML = hd("Infra", `<button title="RUN the stack" data-action="dx-run">${svg("run")}</button><button title="${txt("deployToKubernetes")}" data-action="dx-deploy">${svg("rocket")}</button>`) + `<div class="sections">
   <div class="scm-grp">${txt("containerRuntime")}${on(ENVS.rtOn)}</div><div class="seg" style="margin:4px 10px">${Object.keys(RTN).map(r => `<button class="${ENVS.rt === r ? "on" : ""}" data-action="rt-set" data-on="${esc(r)}">${RTN[r]}</button>`).join("")}</div>
   <input class="inp notr" value="${esc(ENVS.sock[ENVS.rt])}" title="Socket path" data-action="rt-sock"><button class="btn${ENVS.rtOn ? " ghost" : ""}" data-action="rt-connect">${ENVS.rtOn ? txt("disconnect") : txt("connectSocket")}</button>
   <div class="scm-grp">Dev Container${on(!!DEVC)}</div>${DEVC ? `<div class="scm-row" data-action="open-pdc"><span class="ic">${svg("container")}</span><span class="nm notr">${DEVC.name}</span><span class="pth notr">${DEVC.image}</span></div><button class="btn ghost" data-action="dc-detach">${txt("detach")}</button>` : `<div class="sec-empty">${txt("attachThisProjectTo")}</div><button class="btn" data-action="dc-attach">${txt("attachProjectToA")}</button>`}
   <div class="scm-grp">${txt("containers")}<span class="cnt">${(STACK ? STACK.length : 0) + (DEVC ? 1 : 0)}</span></div>${!ENVS.rtOn ? `<div class="sec-empty">${txt("connectTheSocketTo")}</div>` : (STACK || []).map(s => `<div class="scm-row" data-action="ctl-logs" data-on="${esc(s.name)}" title="Show logs"><span class="pdot" style="background:var(--green)"></span><span class="nm notr">${esc(s.name)}</span><span class="pth notr">${esc(s.url === "internal" ? s.src : s.url)}</span></div>`).join("") + (STACK ? `<button class="btn ghost" data-action="dx-stop">${txt("stopTheStack")}</button>` : `<button class="btn ghost" data-action="dx-run">${txt("runTheStack")}</button>`)}
   <div class="scm-grp">Kubernetes${on(ENVS.k8sOn)}</div><input class="inp notr" value="${esc(ENVS.kube)}" title="KUBECONFIG" data-action="kube-conf"><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:0 10px"><select class="inp notr" style="margin:0;width:100%" title="${txt("contextWord")}" data-action="kube-ctx">${(KCTX.length ? KCTX : [ENVS.ctx]).map(c => `<option${c === ENVS.ctx ? " selected" : ""}>${esc(c)}</option>`).join("")}</select><input class="inp notr" style="margin:0;width:100%" value="${esc(ENVS.ns)}" title="Namespace" data-action="kube-ns"></div>
   <button class="btn${ENVS.k8sOn ? " ghost" : ""}" data-action="k8s-connect">${ENVS.k8sOn ? txt("disconnect") : txt("connectCluster")}</button>
   ${ENVS.k8sOn ? (K8S ? K8S.deps.map(d => `<div class="scm-row" style="cursor:default"><span class="pdot" style="background:${d.ready ? "var(--green)" : "var(--fg-muted)"}"></span><span class="nm notr">${esc(d.n)}</span><span class="pth">${d.ready}/${d.rep}</span><span class="ra" style="display:flex"><button title="Scale down" data-action="k8s-scale" data-on="${esc(d.n)}|-1">−</button><button title="Scale up" data-action="k8s-scale" data-on="${esc(d.n)}|1">+</button></span></div>`).join("") + `<button class="btn" data-action="dx-deploy">${txt("redeploy")}</button><button class="btn ghost" data-action="k8s-down">${txt("deleteFromCluster")}</button>` : `<div class="sec-empty">${docs ? `${docs} resources ready in <code>deploy/k8s</code>.` : txt("noManifests")}</div><button class="btn" data-action="dx-deploy">⎈ Deploy to ${esc(ENVS.ctx)}</button>`) : ""}
   <div class="scm-grp">${txt("remoteHosts")}<span class="cnt">${ENVS.ssh.length}</span></div>${ENVS.ssh.map((h: string, i: number) => `<div class="scm-row" data-action="ssh-open" data-on="${esc(h)}"><span class="ic">${svg("remote")}</span><span class="nm notr">${esc(h)}</span><span class="ra" style="display:flex"><button title="${txt("remove")}" data-action="ssh-del" data-on="${esc(i)}">×</button></span></div>`).join("")}<input class="inp notr" placeholder="user@host" data-action="ssh-add">
   ${(window as unknown as { DXR?: unknown }).DXR ? "" : `<div class="sec-empty">${txd("browserNote")}</div>`}</div>`;
  // ── decoração v6 (environments / observabilidade) ──
  const sec = $("#pane-infra .sections");
  if (!sec) return;
  sec.insertAdjacentHTML("afterbegin", `<div class="scm-grp">Environments</div><div class="env-chips">${Object.entries(ENVL).map(([k, l]) => { const h = envHealth(k); return `<button class="${ENVX.cur === k ? "on" : ""}" data-action="env-chip" data-on="${esc(k)}"><span class="pdot${h === "off" ? " off" : ""}" style="background:${h === "bad" ? "var(--red)" : "var(--green)"}"></span>${l}</button>`; }).join("")}</div><button class="btn ghost" data-action="open-envs">Environments and secrets</button>`);
  $$("#pane-infra .scm-row").forEach(row => {
    const b = row.querySelector('[data-action="k8s-scale"]');
    if (!b) return;
    const n = (b.getAttribute("data-on") || "").split("|")[0];
    row.style.cursor = "pointer"; row.title = "Logs and metrics";
    row.onclick = e => { if ((e.target as Element | null)?.closest("button")) return; openObserve("local", n as string); };
  });
  if (ENVX.cur !== "local") {
    const s = envState(ENVX.cur);
    (sec.querySelector(".env-chips"))?.insertAdjacentHTML("afterend", s ? s.deps.map(d => `<div class="scm-row" data-action="observe" data-on="${ENVX.cur}|${esc(d.n)}" title="Logs and metrics"><span class="pdot" style="background:${d.status === "crash" ? "var(--red)" : "var(--green)"}"></span><span class="nm notr">${esc(d.n)}</span><span class="pth">${d.ready}/${d.rep}${d.status === "crash" ? " · " + esc(String(d.err || "").split(/[\s:(]/)[0]) : ""}</span></div>`).join("") : `<div class="sec-empty">${ENVX.ctx[ENVX.cur] ? `Nothing deployed in ${esc(ENVX.ctx[ENVX.cur])}/${esc(ENVX.ns[ENVX.cur])}.` : `Choose ${ENVL[ENVX.cur]}'s cluster in Environments.`} Promote from ${ENVX.cur === "staging" ? "Local" : "Staging"}.</div><button class="btn" data-action="promote" data-on="${esc(ENVX.cur)}">Promote to ${ENVL[ENVX.cur]}…</button>`);
  }
}

/* ═══════════ o painel do projecto aberto (I2 e I3, só na app desktop) ═══════════
   Local (o RUN, as ferramentas, o dev container, os Compose, os manifestos) e Ambientes (staging e production desta
   pasta: contexto, namespace e o que o cluster diz dos workloads do projecto). Lê, nunca muda um cluster; o deploy é o
   guiado. Os alvos guardam-se por pasta (`infra-targets`) e passam ao ENVX, que o deploy e a observabilidade lêem. */
const txp = translator(INFRA_PROJECT_MESSAGES);
const TARGETS_KEY = "infra-targets";
const project = makeProjectPanel({
  overview: tauriInfraOverview(),
  contexts: () => { const d = desktopPorts.infra; return d?.contexts ? () => d.contexts!() : null; },
  cluster: () => desktopPorts.infra?.cluster ?? null,
  incidents: tauriIncidents(),
  memory: { get: () => lsGet<TargetMemory>(TARGETS_KEY, {}) ?? {}, set: (v) => lsSet(TARGETS_KEY, v) },
  publish: (t, st) => {
    hydrateEnvx();
    for (const e of ENV_NAMES) { ENVX.ctx[e] = t[e].ctx; ENVX.ns[e] = t[e].ns; ENVX.st[e] = st[e] ?? null; }
    saveEnvx();
  },
});
export { project as infraProject };
const runInfo = () => {
  const r = services.runner;
  return { run: r?.summary() ?? null, runAvailable: !!r?.available(), codev: codevAsk.available() };
};
/* I4: os «✦» do painel perguntam ao Co-Dev pelo `codev.ask` partilhado (perguntas seguem logo; propostas ficam no
   compositor e o que ele escrever revê-se no editor) */
const assist = makeInfraAssist({
  codev: { available: () => codevAsk.available(), ask: (r) => { void codevAsk.ask(r); } },
  copy: translator(INFRA_CODEV_MESSAGES),
  name: (root) => root.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || root,
});
/* os deploys recentes (I3) vêm do deploy guiado, que avalia depois: liga-se a ele no primeiro desenho */
let deploysHooked = false;
/** as secções do painel que a pessoa fechou (guardadas entre sessões) */
const foldedSecs = (): string[] => LS.get<string[]>("infra-folded", []);
function renderProjectPane(): void {
  const el = $("#pane-infra");
  if (!el) return;
  const top = el.querySelector(".sections")?.scrollTop ?? 0;
  hydrateEnvs();
  void project.ensure();
  if (!deploysHooked && services.deploy) { deploysHooked = true; services.deploy.subscribe(() => { if (layoutStore.pane === "infra") RP.infra(); }); }
  const d = devc();
  el.innerHTML = hd("Infra", `<button title="${esc(txp("refresh"))}" aria-label="${esc(txp("refresh"))}" data-action="infra:refresh">${svg("refresh")}</button>`)
    + projectPanelHtml(txp, project.state(), {
      ...runInfo(), devc: d ? { name: d.name, image: d.image } : null, engine: { name: ENVS.rt, on: ENVS.rtOn },
      deploys: services.deploy?.recent() ?? [], now: Date.now(), folded: foldedSecs(),
    });
  const body = el.querySelector(".sections");
  if (body) body.scrollTop = top;
}
/** o bloco do RUN muda sozinho (o RUN avisa no máximo 3 vezes por segundo): só ele se redesenha */
function infraRunChanged(): void {
  const el = document.getElementById("ip-run");
  if (el && layoutStore.pane === "infra") el.outerHTML = runBlockHtml(txp, runInfo());
}
project.subscribe(() => { infraDraw(); services.tabs?.rerender("envs"); });
const envOf = (v: string): EnvName | null => (isEnvName(v) ? v : null);
registerActions({
  "infra:refresh": { click: () => { void project.refresh(); } },
  "infra:sec": { click: (c) => { const f = foldedSecs(); LS.set("infra-folded", f.includes(c.on) ? f.filter((k) => k !== c.on) : [...f, c.on]); renderProjectPane(); } },
  "infra:run": { click: () => { void services.runner?.run(); } },
  "infra:stop": { click: () => { void services.runner?.stop(); } },
  "infra:log": { click: (c) => services.runner?.showLog({ level: c.on === "error" || c.on === "warn" ? c.on : null }) },
  "infra:open": { click: (c) => openRel(c.on) },
  "infra:engine": { click: (c) => { if (ENVS.rtOn && ENVS.rt === c.on) return; ENVS.rt = c.on; ENVS.rtOn = false; saveEnv(); void rtConnectPublished(); } },
  "infra:ctx": { change: (c) => { const e = envOf(c.on); if (e) void project.setTarget(e, "ctx", c.value); } },
  "infra:ns": { change: (c) => { const e = envOf(c.on); if (e) void project.setTarget(e, "ns", c.value); } },
  "infra:env-refresh": { click: (c) => { const e = envOf(c.on); if (e) void project.refreshEnv(e); } },
  "infra:observe": { click: (c) => { const i = c.on.indexOf("|"); openObserve(c.on.slice(0, i), c.on.slice(i + 1)); } },
  "infra:deploy": { click: (c) => services.deploy?.open(c.on) },
  "infra:envs": { click: () => openEnvs() },
  /* o Ops (Kubernetes) lê o cluster para onde o pane aponta (ENVS): «Ops ›» aponta-o para este ambiente */
  "infra:ops": { click: (c) => {
    const e = envOf(c.on), tg = e ? project.state().targets[e] : null;
    if (!tg || !tg.ctx || !tg.ns) return;
    ENVS.ctx = tg.ctx; ENVS.ns = tg.ns; ENVS.k8sOn = true; setK8s(null); saveEnv();
    services.ops?.open();
  } },
  /* Entrega e operação (I3): cada linha leva ao Ops (IaC, runbooks, fontes de dados) ou ao Platform (fila, incidentes) */
  "infra:ops-open": { click: () => services.ops?.open() },
  "infra:iac": { click: (c) => services.ops?.iac(c.on) },
  "infra:runbook": { click: (c) => services.ops?.runbook(c.on) },
  "infra:platform": { click: (c) => services.ops?.platform(c.on === "incidents" ? "incidents" : "home") },
  "infra:incident": { click: (c) => { const id = Number(c.on); if (Number.isInteger(id) && id > 0) services.ops?.incident(id); } },
  /* Co-Dev (I4) */
  "infra:ask-project": { click: () => { assist.askProject(project.state()); } },
  "infra:ask-env": { click: (c) => { const e = envOf(c.on); if (e) assist.askEnv(project.state(), e); } },
  /* o «✦» vive dentro da linha do workload (que abre os logs): pára aqui */
  "infra:ask-workload": { click: (c) => { c.stop(); const i = c.on.indexOf("|"), e = envOf(c.on.slice(0, i)); if (e) assist.askWorkload(project.state(), e, c.on.slice(i + 1)); } },
  "infra:ask-run": { click: () => { const r = services.runner; assist.askRun(r?.summary() ?? null, r?.excerpt() ?? ""); } },
  "infra:propose": { click: (c) => { if (isProposal(c.on)) assist.propose(project.state(), c.on); } },
});
/* a pasta aberta mudou: os alvos dela (a primeira vez, os que a app tinha para todas passam a ser desta) e lê tudo */
document.addEventListener("dx:workspace", () => {
  if (!isDesktop()) return;
  const r = projectRoot();
  if (r && lsGet<TargetMemory | null>(TARGETS_KEY, null) === null) {
    hydrateEnvx();
    const one = (e: EnvName) => ({ ctx: ENVX.ctx[e] || "", ns: ENVX.ns[e] || "" });
    lsSet(TARGETS_KEY, remember({}, r, { staging: one("staging"), production: one("production") }));
  }
  project.open(r);
});

/** Corpo de VIEW.envs: a página Ambientes. */
export function renderEnvsView(_t: unknown, host: HTMLElement) {
  initSecrets();
  const L = localSecrets(), mask = (v: string) => v === '' ? `<span class="sec-empty-v">${te('empty')}</span>` : SHOWSEC ? esc(v) : '••••••' + esc(String(v).slice(-4));
  const field = (label: string, value: string) => `<div class="env-f"><span>${label}</span>${value}</div>`;
  /* o cluster de staging/production escolhe-se entre os contextos reais do kubeconfig (ADR-0006, R5c1) */
  const where = (e: EnvName | 'local') => {
    if (e === 'local') return field(te('cluster'), `<code class="notr">${esc(ENVS.ctx)} / ${esc(ENVS.ns)}</code>`);
    const all = [...new Set([...KCTX, ...(project.state().contexts?.list ?? []), ...(ENVX.ctx[e] ? [ENVX.ctx[e]] : [])])];
    return `<label class="env-f"><span>${te('cluster')}</span><select class="inp notr" data-action="env-ctx" data-on="${esc(e)}"><option value=""${ENVX.ctx[e] ? '' : ' selected'}>${te('noCluster')}</option>${all.map(c => `<option${c === ENVX.ctx[e] ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label class="env-f"><span>${te('namespace')}</span><input class="inp notr" value="${esc(ENVX.ns[e] || '')}" data-action="env-ns" data-on="${esc(e)}" spellcheck="false"></label>`;
  };
  const card = (e: EnvName | 'local') => {
    const s = envState(e), h = envHealth(e), here = ENVX.cur === e;
    const ver = s ? `<code class="notr">${esc(s.ver || te('unknown'))}</code>${s.at ? `<small>${rel(s.at)}</small>` : ''}` : `<span class="env-none">${te('notDeployed')}</span>`;
    const acts = e === 'local' ? `<button class="mini pri" data-action="deploy-envs">${te('deploy')}</button>`
      : `<button class="mini pri" data-action="promote" data-on="${esc(e)}">${te('promote', { env: te(e === 'staging' ? 'local' : 'staging') })}</button>${s ? `<button class="mini" data-action="redeploy" data-on="${esc(e)}">${te('redeploy')}</button>` : ''}`;
    return `<div class="pcard env-c${here ? ' on' : ''}"><div class="ph"><span class="pdot ${h === 'off' ? 'off' : h === 'bad' ? 'bad' : 'ok'}"></span>${te(e)}${here ? `<span class="tag acc">${te('selected')}</span>` : `<button class="env-pick" title="${te('selectTip', { env: te(e) })}" data-action="env-select" data-on="${esc(e)}">${te('select')}</button>`}</div>
      ${where(e)}${field(te('version'), ver)}
      ${s ? field(te('workloads'), `<span>${te('ready', { n: s.deps.filter(d => d.status === 'ok' && d.ready >= d.rep).length, total: s.deps.length })}</span>`) + s.deps.filter(d => d.status === 'crash').map(d => `<div class="env-bad notr">✖ ${esc(d.n)} · ${esc(d.err)}</div>`).join('') : ''}
      <div class="env-a">${acts}</div></div>`;
  };
  const rows = Object.entries(L).flatMap(([a, kv]) => Object.keys(kv).map(k => `<tr><td class="notr"><b>${esc(a)}</b><br><code>${esc(k)}</code></td><td class="c notr">${mask(kv[k])}</td><td class="sec-vault">Vault</td><td class="sec-vault">Vault</td></tr>`));
  const deploys = (services.deploy?.recent() ?? []).slice(0, 10).map(r => `<div class="rowline"><span><b>${isEnvName(r.env) ? te(r.env) : esc(r.env)}</b> <span class="${r.ok ? 'env-ok' : 'env-ko'}">${r.ok ? '✓' : '✗'}</span></span><code class="notr">${esc(r.version.slice(0, 10))}</code><span class="sp"></span><span class="u-muted">${esc(r.actor)}${r.approver ? ' · ' + te('approvedBy', { who: esc(r.approver) }) : ''} · ${rel(r.at)}</span></div>`);
  host.innerHTML = `<div class="page env-page"><h1>${te('title')}</h1><div class="sub">${te('sub')}</div>
    <div class="env-grid">${(['local', 'staging', 'production'] as const).map(card).join('')}</div>
    <h2 class="env-h"><span>${te('secrets')}</span>${rows.length ? `<button class="mini" data-action="toggle-sec">${SHOWSEC ? te('hide') : te('show')}</button>` : ''}</h2>
    <div class="sub">${te('secretsSub')}</div>
    ${rows.length ? `<div class="tbl-wrap"><table class="tbl sec-t"><tr><th>${te('secretCol')}</th><th>${te('local')}</th><th>${te('staging')}</th><th>${te('production')}</th></tr>${rows.join('')}</table></div>` : `<div class="env-none">${te('noApps')}</div>`}
    <h2>${te('deploys')}</h2>${deploys.length ? `<div class="tbl-wrap">${deploys.join('')}</div>` : `<div class="env-none">${te('noDeploys')}</div>`}</div>`;
}

/* ── observabilidade (ADR-0006, R5c2): as métricas e os logs REAIS do workload ──
   Na app desktop, a porta `desktopPorts.infra.obs` lê `docker`/`podman stats` + `compose logs`
   (serviço do compose) ou `kubectl top` + `kubectl logs` (Deployment), a cada 3 s enquanto o
   separador está à frente; o núcleo (de onde observar, ler o stats/top, as linhas de log) é puro,
   no domínio. No browser não há de onde os ler, e a vista di-lo (eram séries semeadas e logs
   sintéticos, com a etiqueta «simulated»). */
const OBS_MS = 3000;
const obsTargetOf = (env: string, n: string): ObsTarget | null => domObsTarget(env, n, (stack() || []).map(x => x.name), ENVS, ENVX);
async function pollObs(o: ObsData, t: ObsTarget, src: ObsSource): Promise<void> {
  const msg = (e: unknown) => String((e as Error)?.message || e);
  const [smp, lg] = await Promise.all([
    src.sample(t).catch((e): ObsSample => ({ error: msg(e) })),
    src.logs(t).then((x) => ({ x, e: "" }), (e) => ({ x: "", e: msg(e) })),
  ]);
  pushSample(o, smp);
  if (lg.e) o.logErr = lg.e; else { o.logs = parseLogLines(lg.x, o.clearedAt); o.logErr = ""; }
  o.polled = true;
}
let obsBusy = false;

/** Corpo de VIEW.observe. */
export function renderObserveView(t: ObserveTab, host: HTMLElement) {
  const env = t.env as string, src = desktopPorts.infra?.obs, target = obsTargetOf(env, t.name);
  const dep = (envState(env)?.deps || []).find(d => d.n === t.name), k = env + ':' + t.name;
  const bar = (live: boolean) => `<div class="gl-bar"><b class="notr">${esc(t.name)}</b><span class="tag">${to(env)}</span>${dep && dep.status === 'crash' ? `<span class="tag bad">${esc(String(dep.err || '').split(/[\s:(]/)[0])}</span>` : ''}${live ? `<span class="tag live">${te('live')}</span>` : ''}<span class="sp"></span>${live ? `<button class="mini" data-action="obs-follow" data-on="${esc(k)}">${te('follow')}</button><button class="mini" data-action="obs-clear" data-on="${esc(k)}">${txt("clear")}</button>` : ''}</div>`;
  clearInterval(OBST!);
  const label = to(env), nothing = (title: string, how: string) => { host.innerHTML = `<div class="obs">${bar(false)}<div class="obs-none"><b>${title}</b><p>${how}</p></div></div>`; };
  if (!src) return nothing(txo("desktopTitle"), txo("desktopHow"));
  if (!target) return nothing(txo("whereTitle", { name: `<span class="notr">${esc(t.name)}</span>`, env: label }), txo(env === "local" ? "whereLocal" : "whereEnv", { env: label }));
  const o = OBS[k] ||= emptyObs(env, t.name), last = (a: number[]) => a.length ? a[a.length - 1] : null;
  const chart = (l: string, u: string, a: number[], c: string) => { const v = last(a); return `<div class="obs-c"><div class="obs-h"><span>${l}</span><b>${v == null ? '—' : v.toFixed(u === '%' ? 1 : 0) + ' ' + u}</b></div>${a.length > 1 ? spark(a, c) : `<div class="sub notr">${esc(o.sampleErr || txo(o.polled ? "collecting" : "reading"))}</div>`}</div>`; };
  host.innerHTML = `<div class="obs">${bar(true)}
   <div class="obs-m">${chart(txo('cpu'), '%', o.cpu, 'var(--accent)')}${chart(te('memory'), 'MiB', o.mem, 'var(--blue)')}</div>
   <div class="obs-lh"><b>${txo("logs")}</b><code class="notr" title="${txo("source")}: ${esc(src.command(target))}">${esc(src.command(target))}</code></div>
   <div class="obs-l" id="obs-l">${o.logErr ? `<div class="ll ERROR"><span class="notr">${esc(o.logErr)}</span></div>` : ''}${o.logs.map(x => `<div class="ll ${x.lv}"><span class="ts">${x.ts}</span><span class="lv">${x.lv}</span><span class="notr">${esc(x.m)}</span></div>`).join('')}${!o.logs.length && !o.logErr ? `<div class="ll"><span class="notr">${txd(o.polled ? "noLogLines" : "readingLogs")}</span></div>` : ''}</div></div>`;
  const lg = $('#obs-l'); if (lg) lg.scrollTop = lg.scrollHeight;
  const still = () => { const tt = services.tabs!.tabOf(editorStore.currentTabId) as unknown as (ObserveTab & { kind?: string }) | null; return !!tt && tt.kind === 'observe' && tt.env === env && tt.name === t.name; };
  const tick = () => {
    if (!still()) { clearInterval(OBST!); return; }
    if (obsBusy) return; obsBusy = true;
    void pollObs(o, target, src).finally(() => {
      obsBusy = false;
      if (!still()) return;
      const el = $('#obs-l'), top = el ? el.scrollTop : 0, atEnd = !el || el.scrollHeight - top - el.clientHeight < 30;
      services.tabs!.show(editorStore.currentTabId!); if (!atEnd) { const el2 = $('#obs-l'); if (el2) el2.scrollTop = top; }
    });
  };
  if (!o.polled) tick();
  OBST = setInterval(tick, OBS_MS);
}

/* ═══════════ tabela de acções (ADR-0002, Fase 4) ═══════════
   Liga o nome de acção (emitido como data-action por renderInfraPane/renderEnvsView/
   renderObserveView) ao efeito, servido pelo listener delegado de ui/actions.ts. Fica
   aqui — no resíduo, fora da subárvore governada por A7/A8 — porque só este ficheiro tem
   à mão o motor e o bridge. O payload viaja SÓ em data-on (o golden strippa data-action/
   data-on; um data-* à medida vazava); os valores interpolados escapam-se com `esc` à
   saída. Como os onclick antigos resolviam window.X ao clicar, os comandos chamam a versão
   window (late-binding): rtConnect/k8sConnect/dxRun/dxStop/dxDeploy/ctlLogs são
   reatribuídos/decorados por bridge.ts (real) e v5/v6. As mutações de estado usam ENVS/
   ENVX (a MESMA referência que envs()/envx()). */
const ACTIONS: ActionTable = {
  "dx-run": { on: "click", run: () => dxRun() },
  "dx-stop": { on: "click", run: () => dxStop() },
  "dx-deploy": { on: "click", run: () => dxDeployPublished() },
  "rt-set": { on: "click", run: e => { ENVS.rt = e.on; ENVS.rtOn = false; saveEnv(); infraDraw(); } },
  "rt-sock": { on: "change", run: e => { ENVS.sock[ENVS.rt] = e.value; ENVS.rtOn = false; saveEnv(); infraDraw(); } },
  "rt-connect": { on: "click", run: () => rtConnectPublished() },
  "open-pdc": { on: "click", run: () => services.tabs!.openPath(pDc()) },
  "dc-detach": { on: "click", run: () => dcDetachPublished() },
  "dc-attach": { on: "click", run: () => dcAttachPublished() },
  "ctl-logs": { on: "click", run: e => ctlLogs(e.on) },
  "kube-conf": { on: "change", run: e => { ENVS.kube = e.value; ENVS.k8sOn = false; saveEnv(); infraDraw(); } },
  "kube-ctx": { on: "change", run: e => { ENVS.ctx = e.value; setK8s(null); saveEnv(); infraDraw(); } },
  "kube-ns": { on: "change", run: e => { ENVS.ns = e.value; saveEnv(); } },
  "k8s-connect": { on: "click", run: () => k8sConnectPublished() },
  "k8s-scale": { on: "click", run: e => { const [n, d] = e.on.split("|"); k8sScalePublished(n, +d); } },
  "k8s-down": { on: "click", run: () => k8sDownPublished() },
  /* ADR-0006, R6c: no desktop abre um terminal com `ssh <host>` (features/remote.ts); no browser diz que não há como */
  "ssh-open": { on: "click", run: e => { if (!openSsh(e.on)) toast("SSH terminals need the desktop app"); } },
  "ssh-del": { on: "click", run: e => { ENVS.ssh.splice(+e.on, 1); saveEnv(); infraDraw(); } },
  "ssh-add": { on: "change", run: e => { if (e.value.trim()) { ENVS.ssh.push(e.value.trim()); saveEnv(); infraDraw(); } } },
  "env-chip": { on: "click", run: e => { ENVX.cur = e.on; saveEnvx(); infraDraw(); void refreshEnvs(); } },
  /* na app desktop, o contexto e o namespace são desta pasta (o painel do projecto, I2) */
  "env-ctx": { on: "change", run: e => { const v = envOf(e.on); if (isDesktop() && project.state().root && v) void project.setTarget(v, "ctx", e.value); else setEnvTarget(e.on, "ctx", e.value); } },
  "env-ns": { on: "change", run: e => { const v = envOf(e.on); if (isDesktop() && project.state().root && v) void project.setTarget(v, "ns", e.value); else setEnvTarget(e.on, "ns", e.value); } },
  "open-envs": { on: "click", run: () => openEnvs() },
  "observe": { on: "click", run: e => { const [env, n] = e.on.split("|"); openObserve(env, n); } },
  "promote": { on: "click", run: e => promote(e.on) },
  "deploy-envs": { on: "click", run: () => { dxDeployPublished(); services.tabs!.rerender("envs"); } },
  "redeploy": { on: "click", run: e => redeployEnv(e.on) },
  "env-select": { on: "click", run: e => { ENVX.cur = e.on; saveEnvx(); services.tabs!.rerender("envs"); infraDraw(); } },
  "toggle-sec": { on: "click", run: () => { SHOWSEC = !SHOWSEC; services.tabs!.rerender("envs"); } },
  "obs-clear": { on: "click", run: e => { const o = OBS[e.on]; if (!o) return; o.clearedAt = o.logs.length ? o.logs[o.logs.length - 1].iso || new Date().toISOString() : new Date().toISOString(); o.logs = []; services.tabs!.show(editorStore.currentTabId); } },
  "obs-follow": { on: "click", run: e => { const i = e.on.indexOf(":"), t = obsTargetOf(e.on.slice(0, i), e.on.slice(i + 1)), src = desktopPorts.infra?.obs; if (t && src) src.follow(t); } },
};
bindActions(ACTIONS);

/* registo das vistas (ADR-0004, U4g1 — antes eram shims no v6.ts; o bridge.ts decora
   depois o VIEW.observe, e continua a decorar esta versão) */
RP.infra = renderInfraPane;
VIEW.envs = renderEnvsView;
/* ADR-0004, U4h4: o VIEW.observe, o rtConnect/k8sConnect e o dxDeploy PUBLICADOS consultam a porta
   desktop (`desktopPorts.infra`, injectada por platform/desktop/infra.ts: socket/cluster/deploy e
   logs reais); antes o desktop reatribuía-os no `window`. */
VIEW.observe = (t, host) => renderObserveView(t as unknown as ObserveTab, host); /* os dados reais vêm da porta desktopPorts.infra.obs (ADR-0006, R5c2) */

/* ── o que vivia nas camadas v5/v6 (ADR-0004, U4g2) ──
   Corria ao carregar o v5.ts/v6.ts; agora corre aqui, que avalia antes — e nada entre os
   dois lia estes nomes por valor no eval (só chamadas tardias), por isso o que se vê em
   runtime é o mesmo (o bridge.ts continua a decorar por cima). Publica-se já composto:
   • dxDeploy: depois de um deploy, fixa a versão no cluster e prepara os secrets (v6).
   As chamadas internas do motor continuam a usar a versão base, como antes. (O override
   do ctlLogs — abrir o tab de observabilidade — foi dobrado no próprio motor.) */
const rtConnectPublished = () => { const d = desktopPorts.infra; return d ? d.rtConnect(rtConnect) : rtConnect(); };
const k8sConnectPublished = () => { const d = desktopPorts.infra; return d ? d.k8sConnect(k8sConnect) : k8sConnect(); };
const dxDeployPublished = () => { const d = desktopPorts.infra; return d ? d.dxDeploy(dxDeployPrimed) : dxDeployPrimed(); };
/* o dev-container e o scale/delete do K8s reais (ADR-0006, R5b) entram pela mesma porta */
const dcAttachPublished = () => { const d = desktopPorts.infra; return d && d.dcAttach ? d.dcAttach(dcAttach) : dcAttach(); };
const dcDetachPublished = () => { const d = desktopPorts.infra; return d && d.dcDetach ? d.dcDetach(dcDetach) : dcDetach(); };
const k8sScalePublished = (n: string, dlt: number) => { const d = desktopPorts.infra; return d && d.k8sScale ? d.k8sScale(n, dlt, k8sScale) : k8sScale(n, dlt); };
const k8sDownPublished = () => { const d = desktopPorts.infra; return d && d.k8sDown ? d.k8sDown(k8sDown) : k8sDown(); };
/* depois de um deploy, prepara os segredos dos ambientes; a versão e a hora já não se inventam aqui
   (eram o develop e o relógio): vêm das anotações que o deploy real põe no cluster (ADR-0006, R5c1) */
function dxDeployPrimed() { const r = dxDeploy(); if (r && r.ok) initSecrets(); return r; }

/* ── os nomes que a infra publicava no window (a superfície publish) são exports desde a U7p2 do ADR-0004: o arranque,
   o desktop, o auto-teste e as boas-vindas importam-nos; o stack, a equipa e a ponte da ext (avaliam antes) usam
   o registo. As versões exportadas do runtime/K8s/deploy/dev-container são as que consultam a porta desktop. ── */
export {
  ENVS, rtConnectPublished as rtConnect, k8sConnectPublished as k8sConnect, dxDeployPublished as dxDeploy, dcAttachPublished as dcAttach,
  dcDetachPublished as dcDetach, k8sScalePublished as k8sScale, k8sDownPublished as k8sDown,
  needRt, projectContext, devcontainerJson, drawRemote, infraDraw, appEnv, k8sInfra, k8sDocs, runTaskQuiet, ctlLogs, saveEnv, cli, hydrateEnvs,
  ENVX, saveEnvx, designApps, localSecrets, urlHosts, envDeps, envState, envHealth, secretCheck, commitsBetween, promote, redeployEnv,
  refreshEnvs, setEnvTarget, openEnvs, OBS, spark, openObserve, renderInfraPane, RTN, KCTX, infraRunChanged,
};
export { k8s, setK8s, devc, setDevc, pDc } from "./infra/infrastructure/legacy-bridge";
services.infra = { ENVS, needRt, infraDraw, projectContext, infraRunChanged };

/* ── comandos do terminal (ADR-0004, U4g2 — viviam no v5) ──
   Registados no XC de features/terminal.ts, que por isso avalia antes deste módulo:
   `kubectl get deploy|pods`, `devcontainer up` e `dx deploy`. Os subcomandos do `dx` que o
   app.ts acrescenta depois (test/sprint, run/stop) são disjuntos de `deploy`, por isso
   decorar antes deles não muda o resultado de nenhum. */
/* o registo de comandos do terminal (features/terminal.ts avalia antes): por import (ADR-0004, U7p1) */
import { XC as XCImport } from "./terminal";
import { services } from "../app/services";
import { dxRun, dxStop, stackState } from "./stack";
import { LS } from "../app/store/storage";
import { editorStore } from "../app/store/editor";
import { layoutStore } from "../app/store/layout";
const XC = XCImport as Record<string, (a: string[], v?: string) => unknown>;
/* o terminal emulado não fala com o cluster nem com o runtime (respondia com o estado K8S/DEVC
   simulado — ADR-0006, R5a): o kubectl/devcontainer reais correm no terminal da app desktop */
XC.kubectl = () => { echo(`<span class="dim">${txe("noCluster")}</span>`); };
XC.devcontainer = () => { echo(`<span class="dim">${txe("noContainers")}</span>`); };
const _dx5 = XC.dx;
XC.dx = (a: string[]) => { if (a[0] === 'deploy') return dxDeployPublished(); return _dx5(a); };
/* `docker compose up|down|ps`, `make run|stop` e `dx run|stop` (ADR-0004, U4j4a — eram do app.ts): chamam o
   dxRun/dxStop PUBLICADOS (com a porta desktop do stack). Os subcomandos do `dx` são disjuntos dos outros
   decoradores (deploy aqui, test/sprint no board), por isso a ordem da cadeia não muda o resultado. */
XC.docker=(a: string[])=>{if(a[0]==='compose'&&a[1]==='up')return dxRun(true);if(a[0]==='compose'&&a[1]==='down'){dxStop(true);return;}if(a[0]==='compose'&&a[1]==='ps'){const STACK=stackState();echo(STACK?STACK.map((s: { name: string; state: string; url: string })=>`${s.name.padEnd(20)} ${s.state.padEnd(9)} ${s.url}`).join('\n'):'<span class="dim">no containers</span>');return;}echo('<span class="dim">docker compose up | down | ps</span>');};
XC.make=(a: string[])=>{if(a[0]==='run')return dxRun(true);if(a[0]==='stop'){dxStop(true);return;}echo('<span class="dim">make run | stop</span>');};
const _dx4=XC.dx;XC.dx=(a: string[])=>{if(a[0]==='run')return dxRun(true);if(a[0]==='stop'){dxStop(true);return;}return _dx4(a);};
