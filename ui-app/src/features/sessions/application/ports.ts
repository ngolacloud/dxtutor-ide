/* Sessões — as portas: quem diz o que corre (o Co-Dev, os agentes externos) e a pasta aberta. A composição liga-as
   ao `services.codevWork`, ao `services.agents` e aos projectos do workspace (`app/workspace-projects.ts`). */

import type { AgentRun, AgentWorktree } from "../../agents/domain/agents";
import type { CodevInput, CodevWorktreeInput, QueuedInput } from "../domain/tree";

export type Unsubscribe = () => unknown;

/** As conversas do Co-Dev abertas, as issues à espera e as worktrees do Co-Dev. */
export interface CodevWorkPort {
  slots(): CodevInput[];
  queued(): QueuedInput[];
  worktrees(): CodevWorktreeInput[];
  /** Mostra a conversa no painel do Co-Dev. */
  show(id: number): void;
  onChange(f: () => void): Unsubscribe;
}

/** Os agentes externos (as CLIs de outros a correr em terminais do dxtutor). */
export interface AgentsPort {
  runs(): AgentRun[];
  leftovers(): AgentWorktree[];
  open(id: string): void;
  start(): Promise<void>;
  onChange(f: () => void): Unsubscribe;
}

/** A pasta aberta, o ramo da pasta principal e os projectos do workspace. */
export interface WorkspacePort {
  root(): string | null;
  branch(): string;
  projects(): Array<{ name: string; path: string }>;
  current(): string;
  select(path: string): void;
  onChange(f: () => void): Unsubscribe;
}
