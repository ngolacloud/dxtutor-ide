/* Explorer menu — the ports: what the menu's actions need from the rest of the IDE (injected by `index.ts`). */

import type { MenuProject } from "../domain/menu";

export interface WorkspacePort {
  /** the open workspace's folder (absolute), or null (browser, no folder) */
  root(): string | null;
  /** the key of the root folder in the file map (`<name>/`) */
  rootKey(): string;
  projects(): MenuProject[];
  currentPath(): string;
  select(path: string): void;
}

export interface CodevPort {
  /** sends a prompt as if typed in the chat (`/backlog …` included) */
  send(q: string): void;
  /** a new conversation, shown */
  newConversation(): void;
}

export interface MenuPorts {
  workspace: WorkspacePort;
  codev: CodevPort;
  board: { open(): void };
  terminal: { open(cwd: string): void; run(cmd: string, cwd: string, label: string): void };
  runner: { available(): boolean; run(): void };
  files: { newFile(prefix: string): void; newFolder(prefix: string): void };
  copy(text: string): Promise<void>;
  toast(m: string): void;
  desktop(): boolean;
}
