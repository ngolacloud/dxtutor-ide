/* ═════════ feature `agents` — raiz de composição ═════════
   Os agentes externos (as CLIs de outros) a correr em terminais do dxtutor, ao lado do Co-Dev: a faixa «Agentes»
   por cima da conversa, um separador do editor por agente (o terminal dele) e a paleta («Agents: …»). Só existe no
   desktop com uma pasta aberta; no browser nada aparece. Regista `services.agents` para a barra lateral de
   projectos (fase seguinte) os ler. */

import { translator } from "../../app/i18n";
import { requestApproval } from "../../app/approval";
import { registerActions } from "../../app/actions";
import { bus } from "../../app/bus";
import { services } from "../../app/services";
import { VIEW } from "../../app/store/registry";
import { toast } from "../../core";
import { openTab, tabOf, closeTab } from "../tabs";
import { makeAgents } from "./application/agents-service";
import { runTitle, statusOf, type AgentRun } from "./domain/agents";
import { makeSetup } from "./application/setup-service";
import type { InstallPart } from "./domain/setup";
import { CONFIG_MESSAGES, type ConfigKey } from "./ui/config-messages";
import { configHtml, ownFormHtml } from "./ui/config-view";
import { tauriAgents, tauriAudit, tauriPty, tauriSetup } from "./infrastructure/tauri";
import { acpCommand, speaksAcp } from "./domain/acp";
import { desktopApp, paletteCommand, pick, workspacePort } from "./infrastructure/legacy-bridge";
import { renderStrip } from "./ui/strip-view";
import { makeAgentTerminals } from "./ui/terminal";
import { AGENTS_MESSAGES, type AgentsKey } from "./ui/messages";

const t = translator(AGENTS_MESSAGES);
const ct = translator(CONFIG_MESSAGES);
/** os textos dos casos de uso: os da faixa e dos separadores, e os da configuração */
const copy = (k: string, p?: Record<string, string | number>): string => (k in CONFIG_MESSAGES.en ? ct(k as ConfigKey, p) : t(k as AgentsKey, p));

export const agents = makeAgents({
  backend: tauriAgents(desktopApp),
  creating: {
    begin: (owner, key, title) => services.worktrees?.begin(owner, key, title),
    fail: (owner, key, error) => services.worktrees?.fail(owner, key, error) ?? Promise.resolve(false),
    finish: (owner, key) => services.worktrees?.finish(owner, key),
  },
  pty: tauriPty(),
  human: { approve: (r) => requestApproval(r) },
  audit: tauriAudit(),
  workspace: workspacePort,
  notifier: { toast },
  copy,
});

const terminals = makeAgentTerminals(agents, {
  warn: (r) => t("tabWarn", { label: r.label }),
  exited: (r) => t("exitedLine", { label: r.label, code: r.code ?? -1 }),
});

/* ───── o separador de um agente: o terminal dele (o mesmo nó em cada visita) ───── */
VIEW.xagent = (tab, host) => terminals.mount(tab.id, host);
function openRun(r: AgentRun): void {
  openTab({ id: r.id, title: runTitle(r), kind: "xagent" });
}

/* ───── ADR-0010 C1: os agentes ACP nas Definições (a página dá o sítio; o conteúdo é daqui) ───── */
const setupBackend = tauriSetup(desktopApp);
export const setup = makeSetup({
  // C4: uma escolha feita nas Definições vê-se logo no compositor do Co-Dev e vai às conversas abertas
  backend: { ...setupBackend, saveOptions: async (id, chosen) => { await setupBackend.saveOptions(id, chosen); bus.emit("agent:chosen", { id, chosen }); } },
  agents,
  human: { approve: (r) => requestApproval(r) },
  audit: tauriAudit(),
  workspace: workspacePort,
  notifier: { toast },
  copy,
  show: openRun,
});
let configHost: HTMLElement | null = null;
const drawConfig = (): void => {
  if (configHost?.isConnected) configHost.firstElementChild!.innerHTML = configHtml(setup.rows(), !!workspacePort.root(), ct);
};
setup.onChange(drawConfig);
function mountConfig(host: HTMLElement): void {
  if (!agents.available()) return;
  configHost = host;
  host.classList.add("agx-cfg-host");
  host.innerHTML = `<div></div><div>${ownFormHtml(ct)}</div>`;
  drawConfig();
  void setup.refresh();
}

/* ───── a faixa ───── */
let installed = false;
let tick: ReturnType<typeof setInterval> | null = null;
function draw(): void {
  const runs = agents.runs();
  renderStrip({ runs, leftovers: agents.leftovers(), canStart: installed && !!workspacePort.root(), now: Date.now(), t });
  const live = runs.some((r) => r.exitedAt === null);
  if (live && !tick) tick = setInterval(draw, 1000);
  if (!live && tick) { clearInterval(tick); tick = null; }
}
agents.onChange(draw);

async function refreshInstalled(): Promise<void> {
  if (!agents.available() || !workspacePort.root()) { installed = false; draw(); return; }
  installed = (await agents.detect(true)).some((c) => c.found);
  draw();
}

/* ───── lançar: que agente, e onde ───── */
async function startFlow(agentId?: string, where?: "folder" | "worktree" | "codev"): Promise<void> {
  if (!agents.available() || !workspacePort.root()) { toast(t("needFolder")); return; }
  const clis = await agents.detect();
  const id =
    agentId ??
    (await pick(
      t("pickAgent"),
      clis.map((c) => ({ id: c.id, label: c.label, detail: c.found ? t("installed", { path: c.found }) : c.own ? ct("ownMissing") + " " + c.program : t("notInstalled", { install: c.install }) })),
    ));
  if (!id) return;
  const cli = clis.find((c) => c.id === id);
  if (cli?.own && !cli.found) { toast(`${ct("ownMissing")} ${cli.program}`); return; }
  if (cli && !cli.found) { toast(t("missing", { label: cli.label, install: cli.install })); return; }
  const w =
    where ??
    // C3: um agente da pessoa é um programa do protocolo: num terminal não dizia nada
    (cli?.own ? "codev" : null) ??
    (await pick(t("pickWhere", { label: cli?.label ?? id }), [
      // um agente que fala ACP conversa no painel do Co-Dev; sem o adaptador, o Co-Dev diz como o instalar
      ...(cli?.acp ? [{ id: "codev", label: t("whereCodev"), detail: speaksAcp(cli) ? t("whereCodevD", { command: acpCommand(cli.acp) }) : t("whereCodevMissing", { program: cli.acp.program }) }] : []),
      { id: "folder", label: t("whereFolder"), detail: t("whereFolderD") },
      { id: "worktree", label: t("whereWorktree"), detail: t("whereWorktreeD", { branch: `agent/${id}-N` }) },
    ]));
  if (!w) return;
  if (w === "codev") {
    services.codev?.useAccount(id, cli?.label ?? id);
    return;
  }
  let from: string | null = null;
  const root = workspacePort.root();
  if (w === "worktree" && root && services.worktrees) {
    // de onde começa o ramo novo (features/worktrees, o mesmo escolhedor do Co-Dev)
    const chosen = await services.worktrees.chooseFrom(root);
    if (chosen === null) return;
    from = chosen.from;
  }
  const r = await agents.start(id, { worktree: w === "worktree", from });
  if (r) openRun(r);
}

async function showRunning(): Promise<void> {
  const runs = agents.runs();
  if (!runs.length) { void startFlow(); return; }
  const id = await pick(t("cmdShow"), runs.map((r) => ({ id: r.id, label: runTitle(r), detail: `${t(statusOf(r, Date.now()))} · ${r.cwd}` })));
  const r = id ? agents.get(id) : undefined;
  if (r) openRun(r);
}

registerActions({
  "agents:start": { click: () => { void startFlow(); } },
  "agents:open": { click: (c) => { const r = agents.get(c.on); if (r) openRun(r); } },
  "agents:stop": { click: (c) => { c.stop(); void agents.stop(c.on); } },
  "agents:dismiss": {
    click: (c) => {
      c.stop();
      if (tabOf(c.on)) closeTab(c.on);
      agents.dismiss(c.on);
    },
  },
  "agents:clean": { click: (c) => { c.stop(); void agents.removeWorktree(c.on); } },
});

/** C3: o que está escrito no formulário; limpa-se só quando o agente fica guardado. */
async function addOwn(): Promise<void> {
  const [name, line] = ["name", "line"].map((k) => configHost?.querySelector<HTMLInputElement>(`#agx-own-${k}`));
  if (name && line && (await setup.addOwn(name.value, line.value))) name.value = line.value = "";
}

registerActions({
  "agents:cfg-own-add": { click: () => { void addOwn(); } },
  "agents:cfg-own-remove": { click: (c) => { void setup.removeOwn(c.on); } },
  "agents:cfg-refresh": { click: () => { void setup.refresh(); } },
  "agents:cfg-test": { click: (c) => { void setup.test(c.on); } },
  "agents:cfg-login": { click: (c) => { void setup.signIn(c.on); } },
  "agents:cfg-install": { click: (c) => { const [id, part] = c.on.split("|"); void setup.install(id, part as InstallPart); } },
  "agents:cfg-option": { change: (c) => { const [id, option] = c.on.split("|"); void setup.choose(id, option, c.value); } },
});

paletteCommand(t("cmdStart"), "", () => { void startFlow(); });
paletteCommand(t("cmdShow"), "", () => { void showRunning(); });

document.addEventListener("dx:workspace", () => {
  agents.folderChanged();
  void refreshInstalled();
});

/** O passo a dar no programa de cada fabricante, dito quando o terminal da entrada abre. */
const LOGIN_HINT: Record<string, AgentsKey> = {
  "claude-code": "loginHintClaude", "gemini-cli": "loginHintGemini", "codex-cli": "loginHintCodex", opencode: "loginHintOpencode",
};
async function signInWithHint(agent: string): Promise<void> {
  const before = new Set(agents.runs().map((r) => r.id));
  await setup.signIn(agent);
  if (LOGIN_HINT[agent] && agents.runs().some((r) => r.agent === agent && !before.has(r.id))) toast(t(LOGIN_HINT[agent]));
}

services.agents = {
  runs: () => agents.runs(),
  open: (id: string) => { const r = agents.get(id); if (r) openRun(r); },
  start: (agent?: string) => startFlow(agent),
  onChange: (f: () => void) => agents.onChange(f),
  config: mountConfig,
  states: () => setup.rows()?.map((r) => ({ id: r.cli.id, label: r.cli.label, state: r.state })) ?? null,
  onConfig: (f) => setup.onChange(f),
  signIn: signInWithHint,
  probe: (agent) => setup.probe(agent),
  leftovers: () => agents.leftovers().map((w) => ({ key: w.key, branch: w.branch ?? w.key, path: w.path })),
};
