/* ═════════ feature `agents` — portas ═════════
   O que o caso de uso precisa do mundo: o backend (`agents_*`), os PTY (dados, saída, escrever, matar), a
   aprovação partilhada, o registo de auditoria, a pasta aberta, os avisos e o relógio. */

import type { AgentCli } from "../domain/agents";

export interface WorktreePlan {
  available: boolean;
  reason: string | null;
  key: string;
  branch: string;
  path: string;
  exists: boolean;
  newBranch: boolean;
  /** onde começa o ramo novo, como foi pedido (`null` = o HEAD da árvore principal) */
  from?: string | null;
  /** o que a worktree nova recebe da árvore principal (o setup da pessoa para este repositório) */
  setup?: { kind: "link" | "copy" | "exclude"; path: string }[];
  /** as entradas do setup que não se fazem, e porquê */
  skipped?: { kind: string; path: string; reason: string }[];
  command: string;
}

/** Um ponto de partida para o ramo novo de uma worktree: um ramo local, um remoto ou uma tag. */
export interface BaseRef {
  ref: string;
  kind: "head" | "branch" | "remote" | "tag";
}

export interface WorktreeInfo {
  key: string;
  path: string;
  branch: string | null;
  dirty: string[];
  prunable: boolean;
  /** o que o setup fez ao criá-la (só na resposta que a criou) */
  setup?: { kind: string; path: string; outcome: "done" | "present" | "failed"; error?: string }[];
}

export interface Removal {
  key: string;
  path: string;
  branch: string | null;
  command: string;
  removed: boolean;
  dirty: string[];
}

export interface AgentsBackend {
  available(): boolean;
  detect(): Promise<AgentCli[]>;
  spawn(r: { id: string; rows: number; cols: number; agent: string; cwd: string }): Promise<string>;
  worktreePlan(root: string, agent: string, from?: string | null): Promise<WorktreePlan>;
  worktreeCreate(root: string, key: string, command: string, from?: string | null): Promise<WorktreeInfo>;
  /** os ramos, remotos e tags de onde um ramo novo pode começar (o actual primeiro) */
  bases(root: string): Promise<BaseRef[]>;
  worktrees(root: string): Promise<WorktreeInfo[]>;
  worktreeRemove(root: string, key: string, command?: string): Promise<Removal>;
}

export interface PtyPort {
  write(id: string, data: string): Promise<void>;
  resize(id: string, rows: number, cols: number): Promise<void>;
  kill(id: string): Promise<boolean>;
  onData(cb: (id: string, data: string) => void): void;
  onExit(cb: (id: string, code: number) => void): void;
}

/** A mesma forma do `requestApproval` partilhado (app/approval.ts). */
export interface ApprovalPort {
  approve(r: { title: string; command: string; scope?: string; destructive?: boolean; list?: { heading: string; items: string[]; note?: string } }): Promise<{ approved: boolean; reason: string; decidedAt: number }>;
}

export interface AuditPort {
  record(root: string, e: { action: string; command: string; scope?: string; approved: boolean; reason?: string; outcome?: "sent" | "ok" | "failed"; decidedAt?: number }): Promise<void>;
}

export interface WorkspacePort {
  root(): string | null;
}

export interface NotifierPort {
  toast(text: string): void;
}

export type Copy = (key: string, params?: Record<string, string | number>) => string;
