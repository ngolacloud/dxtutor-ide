/* feature `update` — portas: o backend das actualizações, o humano que aprova e o registo de auditoria. */
import type { Progress, UpdateStatus } from "../domain/update";

export interface UpdateBackendPort {
  /** `null` = sem backend (browser) */
  check(): Promise<UpdateStatus | null>;
  /** descarrega, verifica, instala e reinicia o IDE (não volta quando corre bem) */
  install(): Promise<void>;
  onProgress(f: (p: Progress) => void): void;
}

/** A mesma forma do `requestApproval` de `app/approval.ts` (tipagem estrutural). */
export interface HumanPort {
  approve(req: { title: string; command: string; scope?: string; list?: { heading: string; items: string[]; note?: string } }): Promise<{ approved: boolean; reason: string; decidedAt: number }>;
}

export interface AuditPort {
  record(root: string, e: { action: string; command: string; scope?: string; approved: boolean; reason?: string; outcome?: "ok" | "failed"; decidedAt?: number }): Promise<void>;
}

export interface UpdateDeps {
  backend: UpdateBackendPort;
  human: HumanPort;
  audit: AuditPort;
  /** a pasta aberta, onde fica a linha de auditoria (`null` sem pasta) */
  root: () => string | null;
  copy: (key: string, params?: Record<string, string | number>) => string;
}
