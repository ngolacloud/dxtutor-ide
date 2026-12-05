/* ═════════ feature `agents` — adaptadores Tauri ═════════
   `agents_*` (commands/agents.rs), os eventos do PTY e o registo de auditoria. Sem `window` (o cliente tipado é
   que o toca, fora da subárvore). */

import { invoke, isDesktop, listen, type Invoker } from "../../../platform/tauri/core";
import { auditClient } from "../../../platform/tauri/audit";
import type { AgentCli } from "../domain/agents";
import type { AgentsBackend, AuditPort, BaseRef, PtyPort, Removal, WorktreeInfo, WorktreePlan } from "../application/ports";

interface RefsDto {
  head?: string | null;
  branches?: { name: string; current?: boolean }[];
  remoteBranches?: { remote: string; name: string }[];
  tags?: { name: string }[];
}

/** O `git_refs` como pontos de partida: o ramo actual, os outros locais, os remotos (sem o `HEAD` de um remoto), as tags. */
export function baseRefs(r: RefsDto): BaseRef[] {
  const out: BaseRef[] = [];
  if (r.head) out.push({ ref: r.head, kind: "head" });
  for (const b of r.branches ?? []) if (b.name !== r.head) out.push({ ref: b.name, kind: "branch" });
  for (const b of r.remoteBranches ?? []) if (b.name !== "HEAD") out.push({ ref: `${b.remote}/${b.name}`, kind: "remote" });
  for (const t of r.tags ?? []) out.push({ ref: t.name, kind: "tag" });
  return out;
}

export const tauriAgents = (desktop: () => boolean, inv: Invoker = invoke): AgentsBackend => ({
  available: () => isDesktop() && desktop(),
  detect: () => inv<AgentCli[]>("agents_detect"),
  spawn: (r) => inv<string>("agents_spawn", { id: r.id, rows: r.rows, cols: r.cols, agent: r.agent, cwd: r.cwd }),
  worktreePlan: (root, agent, from) => inv<WorktreePlan>("agents_worktree_plan", { root, agent, from: from ?? null }),
  worktreeCreate: (root, key, command, from) => inv<WorktreeInfo>("agents_worktree_create", { root, key, command, from: from ?? null }),
  bases: async (root) => baseRefs(await inv<RefsDto>("git_refs", { root })),
  worktrees: (root) => inv<WorktreeInfo[]>("agents_worktrees", { root }),
  worktreeRemove: (root, key, command) => inv<Removal>("agents_worktree_remove", { root, key, command: command ?? null }),
});

export const tauriPty = (inv: Invoker = invoke): PtyPort => ({
  write: (id, data) => inv<void>("pty_write", { id, data }),
  resize: (id, rows, cols) => inv<void>("pty_resize", { id, rows, cols }),
  kill: (id) => inv<boolean>("pty_kill", { id }),
  onData: (cb) => {
    if (!isDesktop()) return;
    listen("pty://data", (p) => {
      const e = p as { id?: string; data?: string };
      if (e && typeof e.id === "string" && e.id.startsWith("agent-")) cb(e.id, String(e.data ?? ""));
    }).catch(() => {});
  },
  onExit: (cb) => {
    if (!isDesktop()) return;
    listen("pty://exit", (p) => {
      const e = p as { id?: string; code?: number };
      if (e && typeof e.id === "string" && e.id.startsWith("agent-")) cb(e.id, typeof e.code === "number" ? e.code : -1);
    }).catch(() => {});
  },
});

export const tauriAudit = (inv: Invoker = invoke): AuditPort => {
  const c = auditClient(inv);
  return { record: (root, e) => c.record(root, { feature: "agents", ...e }) };
};
