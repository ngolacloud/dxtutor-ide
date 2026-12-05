/* ═════════ feature `agents` — raiz de composição ═════════
   Os agentes externos (as CLIs de outros) a correr em terminais do dxtutor, ao lado do Co-Dev: a faixa «Agentes»
   por cima da conversa, um separador do editor por agente (o terminal dele) e a paleta («Agents: …»). Só existe no
   desktop com uma pasta aberta; no browser nada aparece. Regista `services.agents` para a barra lateral de
   projectos (fase seguinte) os ler. */

import { translator } from "../../app/i18n";
import { requestApproval } from "../../app/approval";
import { registerActions } from "../../app/actions";
import { services } from "../../app/services";
import { VIEW } from "../../app/store/registry";
import { toast } from "../../core";
import { openTab, tabOf, closeTab } from "../tabs";
import { makeAgents } from "./application/agents-service";
import { runTitle, statusOf, type AgentRun } from "./domain/agents";
import { tauriAgents, tauriAudit, tauriPty } from "./infrastructure/tauri";
import { desktopApp, paletteCommand, pick, workspacePort } from "./infrastructure/legacy-bridge";
import { renderStrip } from "./ui/strip-view";
import { makeAgentTerminals } from "./ui/terminal";
import { AGENTS_MESSAGES, type AgentsKey } from "./ui/messages";

const t = translator(AGENTS_MESSAGES);

const backend = tauriAgents(desktopApp);
export const agents = makeAgents({
  backend,
  pty: tauriPty(),
  human: { approve: (r) => requestApproval(r) },
  audit: tauriAudit(),
  workspace: workspacePort,
  notifier: { toast },
  copy: (k, p) => t(k as AgentsKey, p),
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
async function startFlow(agentId?: string, where?: "folder" | "worktree"): Promise<void> {
  if (!agents.available() || !workspacePort.root()) { toast(t("needFolder")); return; }
  const clis = await agents.detect();
  const id =
    agentId ??
    (await pick(
      t("pickAgent"),
      clis.map((c) => ({ id: c.id, label: c.label, detail: c.found ? t("installed", { path: c.found }) : t("notInstalled", { install: c.install }) })),
    ));
  if (!id) return;
  const cli = clis.find((c) => c.id === id);
  if (cli && !cli.found) { toast(t("missing", { label: cli.label, install: cli.install })); return; }
  const w =
    where ??
    (await pick(t("pickWhere", { label: cli?.label ?? id }), [
      { id: "folder", label: t("whereFolder"), detail: t("whereFolderD") },
      { id: "worktree", label: t("whereWorktree"), detail: t("whereWorktreeD", { branch: `agent/${id}-N` }) },
    ]));
  if (!w) return;
  let from: string | null = null;
  if (w === "worktree") {
    const root = workspacePort.root();
    const bases = root ? await backend.bases(root).catch(() => []) : [];
    if (bases.length > 1) {
      const KEYS = { head: ["fromHead", "fromHeadD"], branch: ["fromBranch", "fromBranchD"], remote: ["fromRemote", "fromRemoteD"], tag: ["fromTag", "fromTagD"] } as const;
      const chosen = await pick(
        t("pickFrom"),
        bases.map((b, i) => ({ id: String(i), label: t(KEYS[b.kind][0], { ref: b.ref }), detail: t(KEYS[b.kind][1]) })),
      );
      if (chosen === null) return;
      const b = bases[Number(chosen)];
      from = b && b.kind !== "head" ? b.ref : null;
    }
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

paletteCommand(t("cmdStart"), "", () => { void startFlow(); });
paletteCommand(t("cmdShow"), "", () => { void showRunning(); });

document.addEventListener("dx:workspace", () => {
  agents.folderChanged();
  void refreshInstalled();
});

services.agents = {
  runs: () => agents.runs(),
  open: (id: string) => { const r = agents.get(id); if (r) openRun(r); },
  start: (agent?: string) => startFlow(agent),
  onChange: (f: () => void) => agents.onChange(f),
  leftovers: () => agents.leftovers().map((w) => ({ key: w.key, branch: w.branch ?? w.key, path: w.path })),
};
