/* ═════════ dxtutor IDE — desktop: tipos partilhados (ADR-0004, U4h1) ═════════
   Os contratos do lado desktop (o objecto `DXR`, o estado git real, as opções do sampler…)
   e o `declare global` das globais do monólito que só o desktop usa. Viviam no topo do
   bridge.ts; os módulos de platform/desktop/ importam-nos daqui. */

import type { LoadedWorkspace } from "../tauri/workspace";
import type { VerifyKind, VerifyCommand } from "../../features/codev/domain/project-commands";
import type { AgentTask } from "../tauri/agent-tasks";
import type { AppInfo } from "../tauri/app";

export interface ProcHandler { line: (l: string, err?: boolean) => void; exit: (code: number) => void }
/** Workspace carregado: contrato tipado do adaptador `platform/tauri/workspace`. */
export type Workspace = LoadedWorkspace;
export interface CommitNode { h: string; m: string; p: string[]; b: string | null; a: string; t: number; files: unknown[] }
export interface GitState {
  c: Record<string, CommitNode>; order: string[]; refs: Record<string, string>;
  trees: Record<string, Record<string, string>>; base: Record<string, unknown>; tags: Record<string, string>;
}
export interface Prov { name: string; model: string; ep?: string; on?: boolean; local?: boolean; col?: string }
export interface Envs { rt: string; rtOn: boolean; sock: Record<string, string>; kube: string; k8sOn: boolean; ctx: string; ns: string }
export interface Tool { name: string; description?: string; inputSchema?: Record<string, unknown>; execute: (input: Record<string, unknown>) => unknown }
export interface SampleOpts { tools?: Tool[]; signal?: AbortSignal | null; onText?: (x: { text: string }) => void; step?: string | null; cache?: boolean; modelTier?: string; modelHint?: string }
export interface SampleMsg { role: string; content?: unknown }
/** O que o sampler devolve: o texto da resposta e o que o provedor junta (tokens, provedor). */
export interface SampleOutput { text?: string; [k: string]: unknown }

/** O objecto R exposto como window.DXR — tem de continuar atribuível ao Dxr que o pair.ts declara. */
/** Resultado real de um comando corrido pelo Co-Dev: `ok` vem do código de saída. */
export interface VerifyOutcome { ok: boolean; code: number | null; sum: string; out: string }
export interface Desktop {
  root: string | null; name: string | null; git: boolean; prefix: string;
  disk: Record<string, string>; cwd: string | null; info: AppInfo;
  keys: Record<string, unknown>; proc: string | null;
  handlers: Record<string, ProcHandler>; errors: string[]; busy: number;
  remote?: boolean; ready?: boolean; user?: string; host?: string; gitName?: string; gitEmail?: string; sock?: string; kube?: string;
  idle?: () => Promise<unknown>; flush?: () => void;
  reloadDisk?: () => Promise<void>; syncGit?: () => Promise<void>;
  termLine?: (t: string, e?: boolean) => void; envFor?: () => Record<string, string>;
  gitInit?: () => unknown; approve?: (id: string, ok: boolean) => void;
  open?: (p?: string) => unknown; close?: () => void;
  /** why the last `openFolder` failed (the folder was moved or deleted…), until the next one opens */
  openError?: string;
  /** the folder of the last session that did not reopen at startup: the Welcome page says so (and offers a way on) */
  reopenFailed?: { path: string; error: string } | null;
  delegate?: (writes: [string, string][], o?: { signal?: AbortSignal | null; onStatus?: (s: string) => void }) => Promise<DelegateResult>;
  cancelTask?: (id: string) => Promise<boolean>;
  exec?: (cmd: string) => Promise<VerifyOutcome>;
  /** Corre uma linha na pasta e entrega a saída linha a linha (`proc-line`); resolve com o código de saída. */
  streamCmd?: (line: string, o: { line: (l: string, err?: boolean) => void; onId?: (id: string) => void }) => Promise<number>;
  /** Pára um processo do `streamCmd` (o grupo inteiro: os filhos também). */
  killCmd?: (id: string) => Promise<boolean>;
  projectCmd?: (kind: VerifyKind) => VerifyCommand | null;
  delegateReview?: (title: string, writes: [string, string][]) => Promise<void>;
  readStack?: () => Promise<void>;
  /** Redesenha o pane Containers com os contentores e as imagens reais (ADR-0006, R5a). */
  drawContainers?: () => Promise<void>;
  /** Terminais reais (features/panel): tarefas num PTY + canais do Output. Só no desktop. */
  term?: {
    runTask: (line: string, o?: { env?: Record<string, string>; cwd?: string; label?: string; vault?: { addr: string; namespace?: string | null; lease?: string | null }; onData?: (data: string) => void }) => Promise<number>;
    log: (channel: string, text: string, err?: boolean) => void;
    stopTask?: (label: string, graceMs?: number) => Promise<boolean>;
    focusTask?: (label: string) => boolean;
    inspect: () => {
      terminals: { id: string; kind: string; label: string | null; shell: string; process: string | null; cwd: string | null; exited: number | null }[];
      failures: { command: string; exitCode: number; output: string }[];
      problems: number; scanning: boolean; scanned: boolean;
      create: (cwd?: string) => string; write: (id: string, data: string) => void; kill: (id: string) => void; text: (id: string) => string;
    };
  };
}
/** Resultado de uma delegação isolada (agent_task_* → git worktree de HEAD). */
export type DelegateResult = AgentTask;

declare global {
  // Globais lexicais (let/const em boot.js/app.js) que o pair.ts não declara.
  const STAGED: Set<string>;
  const GIT: GitState;
  const COMMITS: { h: string; m: string }[];
  const LS: { get: <T = unknown>(k: string, d?: T) => T; set: (k: string, v: unknown) => void };
  const PROV: Record<string, Prov>;
  const ENVS: Envs;
  var ACTIVE: string;
  const stOf: (p: string) => unknown;
  const use: (p: string, tok: number) => void;
  let SAMPLE: ((input: string | SampleMsg[], o?: SampleOpts) => Promise<SampleOutput>) | null;
  // Globais function-declaradas (vivem no window): re-atribuíveis a partir do módulo.
  var card: (w: string, html: string) => { el: HTMLElement; bd: HTMLElement; tools: HTMLElement };
  var commit: (msg?: string, author?: string) => unknown;
  var checkout: (b: string, create?: boolean) => boolean;
  var gfStart: (kind: string, name: string) => string;
  var gfFinish: (b?: string, author?: string) => CommitNode | null;
  var updateAgentUI: (...a: unknown[]) => void;
  var JSZip: unknown;
  // Donas de features/codereview.ts, lidas pelo selftest (passo `codereview`).
}
