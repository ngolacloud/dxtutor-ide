/* ═════════ feature `agents` — adaptadores Tauri ═════════
   `agents_*` (commands/agents.rs), o PTY e o registo de auditoria. Sem `window` (o cliente tipado é que o toca, fora
   da subárvore). A saída de cada agente chega pelo canal da sua corrida (criado no `spawn`, em lotes de poucos
   milissegundos), nunca pelo `pty://data` global: este acorda cada ouvinte da página a cada pedaço de cada terminal. */

import { channel, invoke, isDesktop, listen, type Invoker } from "../../../platform/tauri/core";
import { auditClient } from "../../../platform/tauri/audit";
import type { AgentCli } from "../domain/agents";
import type { AgentCheck, AgentTest, OwnPlan } from "../domain/setup";
import type { AcpBackend, AcpStarted, AgentsBackend, AuditPort, PtyPort, Removal, SetupBackend, WorktreeInfo, WorktreePlan } from "../application/ports";

/** Quem recebe a saída e o fim dos terminais dos agentes (o `onData`/`onExit` do PtyPort); o canal de cada corrida
 *  entrega aqui: uma mensagem é o texto, e a última `{exit: código}` (pela mesma ordem do canal, depois da saída). */
const output = new Set<(id: string, data: string) => void>();
const ends = new Set<(id: string, code: number) => void>();
const deliver = (id: string, m: unknown): void => {
  if (typeof m === "string") { output.forEach((f) => f(id, m)); return; }
  const code = (m as { exit?: unknown } | null)?.exit;
  if (typeof code === "number") ends.forEach((f) => f(id, code));
};

export const tauriAgents = (desktop: () => boolean, inv: Invoker = invoke): AgentsBackend => ({
  available: () => isDesktop() && desktop(),
  detect: () => inv<AgentCli[]>("agents_detect"),
  spawn: (r) => {
    const onData = channel<unknown>((m) => deliver(r.id, m));
    if (!onData) return Promise.reject(new Error("IPC without channels: agents_spawn"));
    return inv<string>("agents_spawn", { id: r.id, rows: r.rows, cols: r.cols, agent: r.agent, cwd: r.cwd, login: r.login ?? null, onData });
  },
  install: (r) => {
    const onData = channel<unknown>((m) => deliver(r.id, m));
    if (!onData) return Promise.reject(new Error("IPC without channels: agents_install"));
    return inv<void>("agents_install", { ...r, onData });
  },
  worktreePlan: (root, agent, from) => inv<WorktreePlan>("agents_worktree_plan", { root, agent, from: from ?? null }),
  worktreeCreate: (root, key, command, from) => inv<WorktreeInfo>("agents_worktree_create", { root, key, command, from: from ?? null }),
  worktrees: (root) => inv<WorktreeInfo[]>("agents_worktrees", { root }),
  worktreeRemove: (root, key, command) => inv<Removal>("agents_worktree_remove", { root, key, command: command ?? null }),
});

/** ADR-0010 C1: o estado, o teste de ligação e as escolhas de cada agente (as Definições). */
export const tauriSetup = (desktop: () => boolean, inv: Invoker = invoke): SetupBackend => ({
  available: () => isDesktop() && desktop(),
  check: (agent) => inv<AgentCheck>("agents_check", { agent }),
  test: (agent, command) => inv<AgentTest>("agents_acp_test", { agent, command }),
  saveOptions: (agent, options) => inv<void>("agents_options_save", { agent, options }),
  saveOwn: (o, command) => inv<OwnPlan>("agents_own_save", { ...o, command: command ?? null }),
  removeOwn: (agent) => inv<void>("agents_own_remove", { agent }),
});

export const tauriPty = (inv: Invoker = invoke): PtyPort => ({
  write: (id, data) => inv<void>("pty_write", { id, data }),
  resize: (id, rows, cols) => inv<void>("pty_resize", { id, rows, cols }),
  kill: (id) => inv<boolean>("pty_kill", { id }),
  onData: (cb) => { output.add(cb); },
  onExit: (cb) => { ends.add(cb); },
});

export const tauriAudit = (inv: Invoker = invoke): AuditPort => {
  const c = auditClient(inv);
  return { record: (root, e) => c.record(root, { feature: "agents", ...e }) };
};

/** W4: os agentes externos pelo Agent Client Protocol (`agents_acp_*`, `acp://event`). */
export const tauriAcp = (desktop: () => boolean, inv: Invoker = invoke): AcpBackend => ({
  available: () => isDesktop() && desktop(),
  // ADR-0010 G2a: `issue` liga os blocos aceites à issue do Project (o separador não a passa)
  // G2b: `where` leva-o à worktree da issue (o backend encontra-a; a UI nunca manda um caminho)
  start: (root, agent, command, issue, where) =>
    inv<AcpStarted>("agents_acp_start", { root, agent, command, issue: issue ?? null, worktree: !!where?.worktree, project: where?.project ?? null }),
  prompt: (run, text) => inv<string>("agents_acp_prompt", { run, text }),
  cancel: (run) => inv<void>("agents_acp_cancel", { run }),
  review: (run, call, decisions) => inv<void>("agents_acp_review", { run, call, decisions }),
  permission: (run, request, option) => inv<void>("agents_acp_permission", { run, request, option }),
  stop: (run, keepWorktree) => inv<void>("agents_acp_stop", { run, keepWorktree: !!keepWorktree }),
  onEvent: (cb) => {
    if (!isDesktop()) return;
    listen("acp://event", cb).catch(() => {});
  },
});
