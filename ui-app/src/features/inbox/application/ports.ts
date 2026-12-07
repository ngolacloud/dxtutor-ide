/* ═════════ feature `inbox` — portas ═════════ */

import type { AgentRun } from "../../agents/domain/agents";
import type { CodevSource, InboxItem, StopSource, WorktreeSource } from "../domain/inbox";

/** O que os donos dizem, lido no acto (cada um regista-se em `services` quando avalia). */
export interface SourcesPort {
  codev(): CodevSource[];
  agents(): AgentRun[];
  worktrees(): WorktreeSource[];
  stops(): StopSource[];
  /** avisa quando algum dono mudou; devolve como deixar de ouvir */
  onChange(f: () => void): () => void;
}

/** Quem faz o que o clique pede (cada dono). */
export interface ActionsPort {
  showCodev(id: number): void;
  openAgent(id: string): void;
  /** mostra o cartão das worktrees a serem criadas */
  showWorktrees(): void;
  retryWorktree(id: string): void;
  cancelWorktree(id: string): void;
  openIntegration(ref: string): void;
  clearStop(ref: string): void;
}

/** A janela tem o foco (com ele, nada de notificação: a pessoa está a ver). */
export interface FocusPort {
  focused(): boolean;
}

/** A notificação do sistema: `false` quando não se pôde mostrar. */
export interface NotifierPort {
  notify(title: string, body: string): Promise<boolean>;
}

/** A preferência da pessoa (guardada nesta máquina). */
export interface SettingsPort {
  notifyOn(): boolean;
  setNotify(on: boolean): void;
}

/** O texto da notificação (o catálogo da feature). */
export interface CopyPort {
  reason(i: InboxItem): string;
  many(n: number): string;
}
