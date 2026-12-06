/* ═════════ feature `schedules` — portas ═════════
   O que o caso de uso precisa do mundo: o backend (`schedules_*`, `schedule_*`), a pasta aberta, o humano (o
   diálogo de aprovação partilhado, pela forma do `ApprovalRequest`) e os textos. */
import type { ScheduleInput } from "../domain/schedules";
import type { SchedulesKey } from "./messages";

export interface SchedulesBackend {
  available(): boolean;
  status(): Promise<unknown>;
  plan(root: string, input: ScheduleInput): Promise<unknown>;
  add(root: string, input: ScheduleInput, created: number): Promise<unknown>;
  remove(id: string): Promise<unknown>;
  pause(id: string, paused: boolean): Promise<unknown>;
  run(id: string): Promise<unknown>;
}

export interface WorkspacePort {
  root(): string | null;
}

export interface Approval {
  title: string;
  command: string;
  scope?: string;
  destructive?: boolean;
  reasonRequired?: boolean;
  list?: { heading: string; items: string[]; note?: string };
}

export interface HumanPort {
  approve(req: Approval): Promise<{ approved: boolean }>;
}

export type Copy = (key: SchedulesKey, params?: Record<string, string | number>) => string;

export interface SchedulesDeps {
  backend: SchedulesBackend;
  workspace: WorkspacePort;
  human: HumanPort;
  copy: Copy;
}
