/* ═════════ feature `newproject` — portas do caso de uso ═════════ */

/** Os comandos `project_templates`/`project_new_plan`/`project_new` (payloads estreitados pelo domínio). */
export interface ScaffoldPort {
  /** a app desktop (pastas no disco, git) */
  available(): boolean;
  templates(): Promise<unknown>;
  plan(parent: string, name: string, template: string, version: string | null, install: boolean, owner: string | null): Promise<unknown>;
  create(parent: string, name: string, template: string, version: string | null, install: boolean, owner: string | null): Promise<unknown>;
  /** os eventos da criação (`scaffold://progress` e `scaffold://output`), por nome; devolve o que pára de ouvir */
  onEvent(f: (name: "progress" | "output", payload: unknown) => void): () => void;
}

export interface WorkspacePort {
  /** onde sugerir o projecto novo: ao lado da pasta aberta, ou a pasta pessoal */
  defaultParent(): string | null;
  /** o diálogo do sistema para escolher uma pasta */
  pickFolder(): Promise<string | null>;
  /** abre a pasta como workspace */
  open(dir: string): Promise<void>;
}

/** O diálogo de aprovação partilhado (`app/approval.ts`), pela forma. */
export interface HumanPort {
  approve(r: { title: string; command: string; scope?: string; list?: { heading: string; items: string[] } }): Promise<{ approved: boolean }>;
}

export type NewProjectCopy = (key: "approveTitle" | "approveInstall" | "approveInstallMissing" | "badResponse" | "needsDesktop", params?: Record<string, string | number>) => string;
