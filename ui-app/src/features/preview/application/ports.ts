/* ═════════ feature `preview` — portas ═════════
   O que o caso de uso precisa do mundo: as portas em escuta (`ports_list`, só no desktop), a pasta aberta e o browser
   do sistema. Os adaptadores estão em `infrastructure/`. */

import type { SeenPort } from "../domain/url";

export interface PortsPort {
  /** as portas TCP em escuta dos processos do utilizador, com as desta pasta marcadas */
  list(root: string | null): Promise<SeenPort[]>;
}

export interface WorkspacePort {
  root(): string | null;
  /** a app desktop (há backend para perguntar as portas) */
  desktop(): boolean;
}

export interface ExternalPort {
  /** abre o endereço no browser do sistema */
  open(url: string): void;
}

export interface PreviewDeps {
  ports: PortsPort;
  workspace: WorkspacePort;
  external: ExternalPort;
}
