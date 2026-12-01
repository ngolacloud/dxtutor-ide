/* ═════════ feature `runner` — portas do caso de uso ═════════ */
import type { RunConfig } from "../domain/plan";
import type { RunLog } from "./run-log";

export interface PlanPort {
  /** a app desktop com uma pasta aberta (no browser não há RUN) */
  available(): boolean;
  /** `run_plan(root)`: a resposta crua (o domínio lê-a) */
  plan(root: string): Promise<unknown>;
}
export interface DevcontainerPort {
  /** `devcontainer_session_up`: constrói a imagem se for preciso e arranca a sessão (com as portas do projecto) */
  up(root: string): Promise<{ ok: boolean; ran: string; stderr: string }>;
}
export interface TerminalPort {
  /** corre num terminal de tarefa e resolve com o código de saída */
  runTask(line: string, o: { label: string; cwd: string; env: Record<string, string>; onData?: (data: string) => void }): Promise<number>;
  /** Ctrl+C, e se não sair, mata */
  stopTask(label: string): Promise<boolean>;
  focusTask(label: string): boolean;
  log(text: string, err?: boolean): void;
}
/** Processos sem terminal, linha a linha (os `logs -f` dos serviços de um destacado). */
export interface ProcPort {
  stream(line: string, o: { line: (text: string, err?: boolean) => void; onId?: (id: string) => void }): Promise<number>;
  kill(id: string): Promise<boolean>;
}
export interface WorkspacePort {
  root(): string | null;
  /** grava o que o editor tem por gravar antes de correr */
  flush(): Promise<void>;
}
export interface PickerPort {
  choose(title: string, items: { id: string; label: string; detail: string }[]): Promise<string | null>;
}
export interface Approval {
  title: string;
  command: string;
  scope?: string;
  list?: { heading: string; items: string[]; note?: string };
}
export interface HumanPort {
  approve(r: Approval): Promise<{ approved: boolean; reason: string; decidedAt: number }>;
}
export interface AuditPort {
  record(root: string, e: { action: string; command: string; scope: string; approved: boolean; reason?: string; outcome?: "sent" | "ok" | "failed"; decidedAt?: number }): Promise<void>;
}
export interface MemoryPort {
  /** a escolha lembrada para a pasta */
  choice(root: string): string | null;
  setChoice(root: string, id: string): void;
  /** as impressões digitais já aprovadas nesta pasta */
  trusted(root: string): string[];
  setTrusted(root: string, fps: string[]): void;
  /** o modo dev/debug do RUN nesta pasta */
  dev(root: string): boolean;
  setDev(root: string, on: boolean): void;
}
export interface NotifierPort { toast(m: string): void }
export type RunCopy = (key: string, params?: Record<string, string | number>) => string;

export interface RunnerDeps {
  plan: PlanPort;
  devcontainer: DevcontainerPort;
  terminal: TerminalPort;
  workspace: WorkspacePort;
  picker: PickerPort;
  human: HumanPort;
  audit: AuditPort;
  memory: MemoryPort;
  notifier: NotifierPort;
  copy: RunCopy;
  /** o «Run log» (R3) */
  log: RunLog;
  procs: ProcPort;
  /** mostra o separador «Run log» */
  reveal(): void;
}

/** O que está a correr (ou, num destacado, de pé). */
export interface Running { root: string; config: RunConfig; label: string; exit: number | null; since: number; dev: boolean; procs: string[] }
