/* ═════════ feature `agents` — portas ═════════
   O que o caso de uso precisa do mundo: o backend (`agents_*`), os PTY (dados, saída, escrever, matar), a
   aprovação partilhada, o registo de auditoria, a pasta aberta, os avisos e o relógio. */

import type { AgentCli } from "../domain/agents";
import type { AgentCheck, AgentTest, InstallPart, OwnPlan } from "../domain/setup";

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
  /** `login` (ADR-0010 A1): a linha aprovada da entrada na conta; o backend só a corre se for a do catálogo */
  spawn(r: { id: string; rows: number; cols: number; agent: string; cwd: string; login?: string }): Promise<string>;
  /** ADR-0010 C1: instala num terminal; `command` é a linha aprovada (o backend só corre a do catálogo) */
  install(r: { id: string; rows: number; cols: number; agent: string; part: InstallPart; command: string }): Promise<void>;
  worktreePlan(root: string, agent: string, from?: string | null): Promise<WorktreePlan>;
  worktreeCreate(root: string, key: string, command: string, from?: string | null): Promise<WorktreeInfo>;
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

/** W4: o que o backend diz quando um agente ACP começa. */
export interface AcpStarted {
  run: string;
  agent: string;
  label: string;
  command: string;
  root: string;
  agentInfo?: unknown;
  /** ADR-0010 C1: as escolhas da pessoa que o agente não aceitou, e porquê */
  optionsRefused?: { option: string; why: string }[];
}

/** ADR-0010 C1: o que o ecrã das Definições pergunta ao backend sobre um agente. */
export interface SetupBackend {
  available(): boolean;
  check(agent: string): Promise<AgentCheck>;
  /** `command`: a linha à vista (o backend recusa outra) */
  test(agent: string, command: string): Promise<AgentTest>;
  saveOptions(agent: string, options: Record<string, string>): Promise<void>;
  /** C3: sem `command` só diz a linha que passará a correr; com a aprovada, guarda o agente */
  saveOwn(o: { label: string; program: string; args: string[] }, command?: string): Promise<OwnPlan>;
  removeOwn(agent: string): Promise<void>;
}

/** W4: os comandos `agents_acp_*` e o evento `acp://event`. */
export interface AcpBackend {
  available(): boolean;
  /** ADR-0010 G2a: com `issue`, os blocos aceites ficam ligados a ela no Project. */
  start(root: string, agent: string, command: string, issue?: string | null, where?: { worktree?: boolean; project?: string | null }): Promise<AcpStarted>;
  prompt(run: string, text: string): Promise<string>;
  cancel(run: string): Promise<void>;
  review(run: string, call: string, decisions: Array<{ hunk: string; accept: boolean; reason?: string }>): Promise<void>;
  permission(run: string, request: string, option: string | null): Promise<void>;
  /** ADR-0010 G2b: `keepWorktree` deixa a worktree da issue (a mesma issue recomeça nela). */
  stop(run: string, keepWorktree?: boolean): Promise<void>;
  onEvent(cb: (e: unknown) => void): void;
}
