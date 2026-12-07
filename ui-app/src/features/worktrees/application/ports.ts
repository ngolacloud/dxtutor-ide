/* feature `worktrees` — portas: o backend do setup e a pasta aberta. */
export interface SetupBackend {
  available(): boolean;
  get(root: string): Promise<unknown>;
  save(root: string, link: string[], copy: string[]): Promise<unknown>;
}

export interface WorkspacePort {
  root(): string | null;
}

export interface SetupDeps {
  backend: SetupBackend;
  workspace: WorkspacePort;
}

/* fase 10b: a vista dos recursos das worktrees (`worktrees_overview`, `worktree_remove`, `worktree_sleep`) */
export interface ResourcesBackend {
  available(): boolean;
  overview(root: string): Promise<unknown>;
  remove(root: string, path: string, command: string, decidedAt: number): Promise<unknown>;
  sleep(root: string, path: string, targets: { pid: number; start: number }[]): Promise<unknown>;
}

/** O diálogo de aprovação partilhado, pela forma do `ApprovalRequest` (sem importar `app/`). */
export interface HumanPort {
  approve(req: {
    title: string; command: string; scope?: string; destructive?: boolean;
    list?: { heading: string; items: string[]; note?: string };
  }): Promise<{ approved: boolean; decidedAt: number }>;
}

export interface ResourcesDeps {
  backend: ResourcesBackend;
  workspace: WorkspacePort;
  human: HumanPort;
  copy: (key: import("./resources-messages").ResourcesKey, params?: Record<string, string | number>) => string;
}
