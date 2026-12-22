/* ═════════ feature `agents` — caso de uso ═════════
   Lançar um agente externo (na pasta aberta ou numa worktree nova só dele), seguir-lhe o estado pelo PTY, pará-lo
   e limpar a worktree. Cada arranque passa pela aprovação partilhada — o comando exacto e o aviso de que o agente
   corre fora da política e da sandbox do dxtutor — e vai ao registo de auditoria antes e com o resultado; sem
   auditoria não corre. O terminal (o xterm) é da vista: o caso de uso só lhe dá o tamanho e os eventos. */

import { makeBacklog, type Backlog } from "../domain/backlog";
import { installSteps, type InstallPart } from "../domain/setup";
import { isActivity, loginCommand, ordered, quote, startCommand, terminalId, type AgentCli, type AgentRun, type AgentWorktree } from "../domain/agents";
import type { AgentsBackend, ApprovalPort, AuditPort, Copy, NotifierPort, PtyPort, WorkspacePort, WorktreeInfo, WorktreePlan } from "./ports";

/** O motivo de uma entrada do setup ficar de fora → a chave do texto. */
const SKIP_KEYS: Record<string, string> = {
  missing: "skipMissing", not_ignored: "skipNotIgnored", not_a_file: "skipNotFile", too_big: "skipTooBig", no_links: "skipNoLinks",
};
const skipKey = (reason: string): string => SKIP_KEYS[reason] ?? "skipMissing";

export interface AgentsDeps {
  backend: AgentsBackend;
  pty: PtyPort;
  human: ApprovalPort;
  audit: AuditPort;
  workspace: WorkspacePort;
  notifier: NotifierPort;
  copy: Copy;
  now?: () => number;
  /** fase 5b: o cartão das worktrees a serem criadas (os passos chegam do backend); sem ele, uma falha só se diz */
  creating?: CreatingPort;
}

/** O cartão das worktrees a serem criadas (features/worktrees), pela forma. `fail` espera pela pessoa: true = tentar
 *  outra vez (o mesmo comando aprovado), false = cancelar. */
export interface CreatingPort {
  begin(owner: "agent", key: string, title: string): void;
  fail(owner: "agent", key: string, error: string): Promise<boolean>;
  finish(owner: "agent", key: string): void;
}

export interface StartOptions {
  worktree: boolean;
  /** onde começa o ramo novo da worktree (um ramo, para trabalho empilhado, um remoto ou uma tag); omisso = o HEAD */
  from?: string | null;
  /** o tamanho inicial do terminal (a vista ajusta-o depois) */
  rows?: number;
  cols?: number;
}

export type DataListener = (id: string, data: string) => void;

export function makeAgents(d: AgentsDeps) {
  const now = d.now ?? Date.now;
  const runs = new Map<string, AgentRun>();
  let clis: AgentCli[] | null = null;
  let kept: WorktreeInfo[] = [];
  let seq = 0;
  const changed = new Set<() => void>();
  const data = new Set<DataListener>();
  /* o que o terminal escreveu antes de a vista o mostrar (e para a voltar a desenhar): o fim, até BACKLOG */
  const backlog = new Map<string, Backlog>();
  const BACKLOG = 512 * 1024;
  const emit = (): void => changed.forEach((f) => f());

  d.pty.onData((id, s) => {
    const r = runs.get(id);
    if (!r) return;
    if (isActivity(s)) r.lastOutputAt = now();
    let b = backlog.get(id);
    if (!b) backlog.set(id, (b = makeBacklog(BACKLOG)));
    b.push(s);
    data.forEach((f) => f(id, s));
  });
  d.pty.onExit((id, code) => {
    const r = runs.get(id);
    if (!r || r.exitedAt !== null) return;
    r.exitedAt = now();
    r.code = code;
    emit();
    void refreshWorktrees();
  });

  async function detect(force = false): Promise<AgentCli[]> {
    if (!clis || force) clis = await d.backend.detect().catch(() => []);
    return clis;
  }

  async function refreshWorktrees(): Promise<void> {
    const root = d.workspace.root();
    if (!root || !d.backend.available()) { kept = []; emit(); return; }
    // a backend that answers anything but a list (an IPC without the command) leaves none
    const got: unknown = await d.backend.worktrees(root).catch(() => []);
    kept = Array.isArray(got) ? (got as WorktreeInfo[]) : [];
    emit();
  }

  /** As worktrees de agentes sem corrida viva (sobram de uma corrida que acabou, ou de outra execução). */
  function leftovers(): WorktreeInfo[] {
    const live = new Set([...runs.values()].filter((r) => r.exitedAt === null && r.worktree).map((r) => r.worktree!.key));
    return kept.filter((w) => !live.has(w.key));
  }

  /** O que o diálogo de aprovação mostra antes do comando: o que a worktree recebe do setup e o que fica de fora. */
  function setupList(plan: WorktreePlan): { heading: string; items: string[]; note?: string } | undefined {
    const items = (plan.setup ?? [])
      .filter((s) => s.kind !== "exclude")
      .map((s) => d.copy(s.kind === "link" ? "setupLink" : "setupCopy", { path: s.path }));
    const out = (plan.skipped ?? []).map((s) => d.copy("setupSkipped", { path: s.path, why: d.copy(skipKey(s.reason)) }));
    const from = plan.from ? d.copy("setupFrom", { from: plan.from }) : "";
    if (!items.length && !out.length && !from) return undefined;
    const note = [from, ...out].filter(Boolean).join("\n") || undefined;
    return { heading: d.copy("setupHeading"), items: items.length ? items : [d.copy("setupNone")], note };
  }

  async function start(agent: string, o: StartOptions): Promise<AgentRun | null> {
    const root = d.workspace.root();
    if (!d.backend.available() || !root) { d.notifier.toast(d.copy("needFolder")); return null; }
    const cli = (await detect()).find((c) => c.id === agent);
    if (!cli) { d.notifier.toast(d.copy("unknown", { agent })); return null; }
    if (!cli.found) { d.notifier.toast(d.copy("missing", { label: cli.label, install: cli.install })); return null; }

    let plan: Awaited<ReturnType<AgentsBackend["worktreePlan"]>> | null = null;
    if (o.worktree) {
      try { plan = await d.backend.worktreePlan(root, agent, o.from ?? null); } catch (e) { d.notifier.toast(d.copy("worktreeFailed", { error: String(e) })); return null; }
      if (!plan.available) { d.notifier.toast(d.copy("noWorktree", { reason: plan.reason ?? "" })); return null; }
    }
    const cwd = plan ? plan.path : root;
    const command = startCommand(cli, cwd, plan?.command || null);
    const scope = plan ? d.copy("scopeWorktree", { branch: plan.branch, path: plan.path }) : d.copy("scopeFolder", { path: root });
    const decision = await d.human.approve({ title: d.copy("approveTitle", { label: cli.label }), command, scope, list: plan ? setupList(plan) : undefined });
    const entry = { action: "agents.start", command, scope, approved: decision.approved, reason: decision.reason || d.copy("outsidePolicy"), decidedAt: decision.decidedAt };
    try { await d.audit.record(root, entry); } catch (e) { d.notifier.toast(d.copy("noAudit", { error: String(e) })); return null; }
    if (!decision.approved) return null;

    let worktree: AgentWorktree | null = null;
    if (plan) {
      // fase 5b: os passos vão para o cartão; uma falha espera pela pessoa (tentar outra vez = o mesmo comando aprovado)
      for (;;) {
        d.creating?.begin("agent", plan.key, `${cli.label} · ${plan.branch}`);
        try {
          const w = await d.backend.worktreeCreate(root, plan.key, plan.command, o.from ?? null);
          d.creating?.finish("agent", plan.key);
          const failed = (w.setup ?? []).filter((s) => s.outcome === "failed");
          if (failed.length) d.notifier.toast(d.copy("setupFailed", { paths: failed.map((s) => `${s.path} (${s.error ?? ""})`).join(", ") }));
          worktree = { key: w.key, branch: w.branch ?? plan.branch, path: w.path };
          break;
        } catch (e) {
          void d.audit.record(root, { ...entry, outcome: "failed", reason: String(e) }).catch(() => {});
          if (d.creating && (await d.creating.fail("agent", plan.key, String(e)))) continue;
          d.notifier.toast(d.copy("worktreeFailed", { error: String(e) }));
          return null;
        }
      }
    }
    const id = terminalId(agent, ++seq);
    const t = now();
    const run: AgentRun = { id, agent, label: cli.label, cwd: worktree ? worktree.path : root, worktree, startedAt: t, lastOutputAt: t, exitedAt: null, code: null };
    runs.set(id, run);
    try {
      await d.backend.spawn({ id, rows: o.rows ?? 30, cols: o.cols ?? 100, agent, cwd: run.cwd });
    } catch (e) {
      runs.delete(id);
      backlog.delete(id);
      void d.audit.record(root, { ...entry, outcome: "failed", reason: String(e) }).catch(() => {});
      d.notifier.toast(d.copy("startFailed", { label: cli.label, error: String(e) }));
      emit();
      return null;
    }
    void d.audit.record(root, { ...entry, outcome: "ok" }).catch(() => {});
    emit();
    if (worktree) void refreshWorktrees();
    return run;
  }

  /** ADR-0010 A1: abre a entrada na conta do PRÓPRIO programa do fabricante num terminal, na pasta aberta (aprovada
   *  e auditada como um arranque). A pessoa entra lá, no fluxo do fabricante; o dxtutor não lê nem guarda nada. */
  async function signIn(agent: string, o: { rows?: number; cols?: number } = {}): Promise<AgentRun | null> {
    const root = d.workspace.root();
    if (!d.backend.available() || !root) { d.notifier.toast(d.copy("needFolder")); return null; }
    const cli = (await detect(true)).find((c) => c.id === agent);
    if (!cli) { d.notifier.toast(d.copy("unknown", { agent })); return null; }
    if (!cli.found) { d.notifier.toast(d.copy("missing", { label: cli.label, install: cli.install })); return null; }
    const line = loginCommand(cli);
    if (!line) { d.notifier.toast(d.copy("loginNone", { label: cli.label })); return null; }
    const command = `cd ${quote(root)} && ${line}`;
    const scope = d.copy("scopeFolder", { path: root });
    const decision = await d.human.approve({
      title: d.copy("loginApproveTitle", { label: cli.label }),
      command,
      scope,
      list: { heading: d.copy("loginHeading"), items: [d.copy("loginVendor", { label: cli.label }), d.copy("loginNoTokens"), d.copy("loginPlan")] },
    });
    const entry = { action: "agents.login", command, scope, approved: decision.approved, reason: decision.reason || d.copy("loginReason"), decidedAt: decision.decidedAt };
    return inTerminal(root, entry, { agent, label: d.copy("loginTab", { label: cli.label }), cwd: root }, (id) =>
      d.backend.spawn({ id, rows: o.rows ?? 30, cols: o.cols ?? 100, agent, cwd: root, login: line }));
  }

  /** ADR-0010 C1: instala o que falta de um agente com o comando do fabricante (o do catálogo do backend), aprovado e
   *  auditado, num terminal à vista. Quem diz se ficou instalado é o `detect` seguinte. */
  async function install(agent: string, part: InstallPart, o: { rows?: number; cols?: number } = {}): Promise<AgentRun | null> {
    const root = d.workspace.root();
    if (!d.backend.available() || !root) { d.notifier.toast(d.copy("needFolder")); return null; }
    const cli = (await detect(true)).find((c) => c.id === agent);
    const step = cli && installSteps(cli).find((s) => s.part === part);
    if (!step) return null;
    if (!step.recipe?.available) { d.notifier.toast(d.copy("installUnavailable", { program: step.program, needs: step.recipe?.needs ?? "" })); return null; }
    const decision = await d.human.approve({
      title: d.copy("installApproveTitle", { program: step.program }),
      command: step.command,
      scope: step.recipe.source,
      list: { heading: d.copy("installHeading"), items: [d.copy("installVendor"), d.copy("installYours"), d.copy("installNoAccount")] },
    });
    const entry = { action: "agents.install", command: step.command, scope: step.recipe.source, approved: decision.approved, reason: decision.reason || d.copy("installReason"), decidedAt: decision.decidedAt };
    return inTerminal(root, entry, { agent, label: d.copy("installTab", { program: step.program }), cwd: "~" }, (id) =>
      d.backend.install({ id, rows: o.rows ?? 30, cols: o.cols ?? 100, agent, part, command: step.command }));
  }

  /** O que a entrada na conta e a instalação têm em comum: a auditoria antes (sem ela não corre) e com o resultado, e o
   *  programa num terminal da faixa. */
  async function inTerminal(
    root: string,
    entry: Parameters<AuditPort["record"]>[1],
    r: { agent: string; label: string; cwd: string },
    spawn: (id: string) => Promise<unknown>,
  ): Promise<AgentRun | null> {
    try { await d.audit.record(root, entry); } catch (e) { d.notifier.toast(d.copy("noAudit", { error: String(e) })); return null; }
    if (!entry.approved) return null;
    const id = terminalId(r.agent, ++seq);
    const t = now();
    const run: AgentRun = { id, agent: r.agent, label: r.label, cwd: r.cwd, worktree: null, startedAt: t, lastOutputAt: t, exitedAt: null, code: null };
    runs.set(id, run);
    try {
      await spawn(id);
    } catch (e) {
      runs.delete(id);
      backlog.delete(id);
      void d.audit.record(root, { ...entry, outcome: "failed", reason: String(e) }).catch(() => {});
      d.notifier.toast(d.copy("startFailed", { label: r.label, error: String(e) }));
      emit();
      return null;
    }
    void d.audit.record(root, { ...entry, outcome: "ok" }).catch(() => {});
    emit();
    return run;
  }

  async function stop(id: string): Promise<void> {
    const r = runs.get(id);
    if (r && r.exitedAt === null) await d.pty.kill(id).catch(() => false);
  }

  /** Esquecer uma corrida que acabou (o terminal sai da lista). */
  function dismiss(id: string): void {
    const r = runs.get(id);
    if (r && r.exitedAt !== null) { runs.delete(id); backlog.delete(id); emit(); }
  }

  /** Remove a worktree `key` (aprovada; nunca forçada — alterações por commitar mantêm-na; o ramo fica). */
  async function removeWorktree(key: string): Promise<void> {
    const root = d.workspace.root();
    if (!root) return;
    let plan;
    try { plan = await d.backend.worktreeRemove(root, key); } catch (e) { d.notifier.toast(String(e)); return; }
    if (plan.dirty.length) { d.notifier.toast(d.copy("dirty", { files: plan.dirty.slice(0, 5).join(", ") })); return; }
    const decision = await d.human.approve({ title: d.copy("removeTitle", { key }), command: plan.command, scope: d.copy("scopeFolder", { path: root }), destructive: true });
    const entry = { action: "agents.worktree.remove", command: plan.command, approved: decision.approved, reason: decision.reason, decidedAt: decision.decidedAt };
    try { await d.audit.record(root, entry); } catch (e) { d.notifier.toast(d.copy("noAudit", { error: String(e) })); return; }
    if (!decision.approved) return;
    try {
      const r = await d.backend.worktreeRemove(root, key, plan.command);
      void d.audit.record(root, { ...entry, outcome: r.removed ? "ok" : "failed", reason: r.removed ? entry.reason : `kept: ${r.dirty.join(", ")}` }).catch(() => {});
      d.notifier.toast(r.removed ? d.copy("removed", { key }) : d.copy("dirty", { files: r.dirty.slice(0, 5).join(", ") }));
    } catch (e) {
      void d.audit.record(root, { ...entry, outcome: "failed", reason: String(e) }).catch(() => {});
      d.notifier.toast(String(e));
    }
    await refreshWorktrees();
  }

  /** Trocar de pasta: as corridas continuam (são terminais), as worktrees listam-se de novo. */
  function folderChanged(): void {
    clis = null;
    void refreshWorktrees();
  }

  return {
    available: () => d.backend.available(),
    detect,
    start,
    signIn,
    install,
    stop,
    dismiss,
    removeWorktree,
    folderChanged,
    refreshWorktrees,
    leftovers,
    runs: (): AgentRun[] => ordered([...runs.values()]),
    get: (id: string): AgentRun | undefined => runs.get(id),
    backlog: (id: string): string => backlog.get(id)?.text() ?? "",
    /** quantos caracteres o terminal `id` já escreveu (uma marca para o `since`) */
    received: (id: string): number => backlog.get(id)?.received() ?? 0,
    /** o que o terminal escreveu depois da marca; `null` quando parte disso já saiu do registo */
    since: (id: string, mark: number): string | null => backlog.get(id)?.since(mark) ?? (mark === 0 ? "" : null),
    write: (id: string, s: string) => d.pty.write(id, s),
    resize: (id: string, rows: number, cols: number) => d.pty.resize(id, rows, cols),
    onChange: (f: () => void) => { changed.add(f); return () => changed.delete(f); },
    onData: (f: DataListener) => { data.add(f); return () => data.delete(f); },
  };
}

export type Agents = ReturnType<typeof makeAgents>;
