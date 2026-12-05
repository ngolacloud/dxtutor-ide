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
