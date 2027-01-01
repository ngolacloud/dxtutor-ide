/* ═════════ feature `panel` — adaptadores Tauri ═════════
   Implementam as portas do painel sobre o cliente IPC tipado (`platform/tauri/core`):
   pty_* (a saída e o fim de cada terminal vêm pelo canal dele); open_system_terminal; problems_scan + problems://check + lsp://diagnostics; ports_list.
   Não tocam em `window` (o cliente tipado é que o faz, fora da subárvore). */

import { channel, invoke, listen } from "../../../platform/tauri/core";
import type { CheckEvent, LspPublish, PortsPort, ProblemsPort, PtyPort } from "../application/ports";
import type { PortInfo, PtyInfo, ScanResult, ShellProfile } from "../domain/types";
import { fromRuleViolations, type RuleViolation } from "../domain/problems";
import type { LspLogLine } from "../domain/lsp-log";

/* A saída de cada terminal vem pelo canal dele (criado no `spawn`, em lotes de poucos milissegundos), com o código de saída
   no fim, pela mesma ordem: uma mensagem é o texto, e a última `{exit: código}`. */
const output = new Set<(id: string, data: string) => void>();
const ends = new Set<(id: string, code: number) => void>();
function deliver(id: string, m: unknown): void {
  if (typeof m === "string") { output.forEach((f) => f(id, m)); return; }
  const code = (m as { exit?: unknown } | null)?.exit;
  if (typeof code === "number") ends.forEach((f) => f(id, code));
}

export const tauriPty: PtyPort = {
  spawn: (r) => {
    const onData = channel<unknown>((m) => deliver(r.id, m));
    if (!onData) return Promise.reject(new Error("IPC without channels: pty_spawn"));
    return invoke<void>("pty_spawn", { id: r.id, rows: r.rows, cols: r.cols, cwd: r.cwd ?? null, shell: r.shell ?? null, command: r.command ?? null, env: r.env ?? null, vault: r.vault ?? null, onData });
  },
  write: (id, data) => invoke<void>("pty_write", { id, data }),
  resize: (id, rows, cols) => invoke<void>("pty_resize", { id, rows, cols }),
  kill: (id) => invoke<boolean>("pty_kill", { id }),
  shells: () => invoke<ShellProfile[]>("pty_shells"),
  info: (id) => invoke<PtyInfo>("pty_info", { id }),
  ack: (id, units) => invoke<void>("pty_ack", { id, units }),
  onData: async (cb) => { output.add(cb); return () => void output.delete(cb); },
  onExit: async (cb) => { ends.add(cb); return () => void ends.delete(cb); },
};

/** Abre a pasta `dir` (dentro de `root`, a aberta) no terminal do sistema; dá o nome do que abriu. */
export const openSystemTerminal = (root: string, dir: string): Promise<string> => invoke<string>("open_system_terminal", { root, dir });

export const tauriProblems: ProblemsPort = {
  // RF-A05: the compilers' and linters' problems, and the drift of the architect's rules
  scan: async (root) => {
    const [r, rules] = await Promise.all([
      invoke<ScanResult>("problems_scan", { root }),
      invoke<RuleViolation[] | null>("arch_conformance", { root }).catch(() => null),
    ]);
    const extra = fromRuleViolations(rules);
    return extra.length ? { ...r, problems: [...r.problems, ...extra] } : r;
  },
  onCheck: (cb) => listen("problems://check", (p) => cb(p as CheckEvent)),
  onLsp: (cb) =>
    listen("lsp://diagnostics", (p) => {
      const e = p as LspPublish;
      if (e && typeof e.uri === "string" && Array.isArray(e.diagnostics)) cb(e);
    }),
};

export const tauriPorts: PortsPort = {
  list: (root) => invoke<PortInfo[]>("ports_list", { root }),
};

/** Progresso de indexação de um language server (`$/progress` → lsp://status). */
export interface LspStatus { root?: string; server: string; kind: string; title: string; message: string; percentage: number | null }
export const onLspStatus = (cb: (s: LspStatus) => void) =>
  listen("lsp://status", (p) => {
    const s = p as Partial<LspStatus>;
    if (s && typeof s.server === "string") cb({ server: s.server, kind: s.kind ?? "", title: s.title ?? "", message: s.message ?? "", percentage: s.percentage ?? null });
  });

/** O registo dos servidores de linguagem (LSP P6): cada linha nova (`lsp://log`) e o registo guardado
 *  (`lsp_server_log`, todos os servidores), para o canal «Language servers» do Output. */
export const onLspLog = (cb: (lines: LspLogLine[]) => void) =>
  listen("lsp://log", (p) => {
    const lines = (p as { lines?: unknown }).lines;
    if (Array.isArray(lines)) cb(lines as LspLogLine[]);
  });
export const lspLogBacklog = (): Promise<LspLogLine[]> => invoke<LspLogLine[]>("lsp_server_log", { key: null });

/** Abre um URL no browser do sistema (xdg-open / open / start), pelo comando `exec`. */
export function openExternal(url: string, os: string): void {
  if (!/^https?:\/\//.test(url)) return;
  const [program, args]: [string, string[]] =
    os === "windows" ? ["cmd", ["/C", "start", "", url]] : os === "macos" ? ["open", [url]] : ["xdg-open", [url]];
  void invoke("exec", { program, args, cwd: null, env: null, stdin: null, timeoutMs: 15000 }).catch(() => {});
}
