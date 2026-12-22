/* ═════════ feature `agents` — domínio (puro) ═════════
   Os agentes externos (as CLIs de outros: Claude Code, Codex CLI, Gemini CLI, Aider, OpenCode) que correm num
   terminal do dxtutor. O que se sabe de um agente vem do backend (`agents_detect`); aqui ficam o estado de cada
   corrida, o tempo, a ordem e o pedido de aprovação. Sem DOM, sem window, sem Tauri. */

import type { AcpCli } from "./acp";
import type { Recipe } from "./setup";

/** Uma CLI do catálogo do backend e onde está. */
export interface AgentCli {
  id: string;
  label: string;
  program: string;
  /** o caminho no PATH da shell de login; `null`: não instalada */
  found: string | null;
  install: string;
  /** ADR-0010 C1: de onde vem o comando de instalação e se pode correr aqui */
  recipe?: Recipe | null;
  /** ADR-0010 C1: o que a pessoa escolheu para ele (`opção → valor`: o modelo) */
  chosen?: Record<string, string>;
  /** W4: o ponto de entrada do Agent Client Protocol, quando o agente o tem (as escritas vêm ao editor) */
  acp?: AcpCli | null;
  /** ADR-0010 A1: os argumentos do próprio programa que abrem a entrada na conta (`[]`: ele pergunta ao abrir,
   *  ou com `/login`); ausente: o dxtutor não sabe abrir a entrada deste agente */
  login?: string[] | null;
  /** ADR-0010 C3: um agente que a pessoa acrescentou (fora do catálogo; é ela que o instala) */
  own?: boolean;
}

/** A worktree em que um agente trabalha (só quando a pessoa a pediu). */
export interface AgentWorktree {
  key: string;
  branch: string;
  path: string;
}

/** Uma corrida de um agente: um terminal. */
export interface AgentRun {
  /** o id do terminal (o do PTY) */
  id: string;
  agent: string;
  label: string;
  /** a pasta onde corre */
  cwd: string;
  worktree: AgentWorktree | null;
  startedAt: number;
  /** a última vez que escreveu alguma coisa no terminal */
  lastOutputAt: number;
  exitedAt: number | null;
  code: number | null;
}

/** O que se diz de uma corrida. «idle» é inferido do silêncio: um agente que espera pela pessoa, ou que
 *  pensa sem escrever — as CLIs não dizem qual, por isso a palavra é «quiet», nunca «waiting for you». */
export type AgentStatus = "working" | "quiet" | "done" | "failed";

/** Sem saída há tanto tempo, o agente está calado. */
export const QUIET_AFTER_MS = 5000;

export function statusOf(r: AgentRun, now: number): AgentStatus {
  if (r.exitedAt !== null) return r.code === 0 || r.code === 130 ? "done" : "failed";
  return now - r.lastOutputAt >= QUIET_AFTER_MS ? "quiet" : "working";
}

/** «12s», «4m», «2h», «3d» — o tempo desde `since`. */
export function age(since: number, now: number): string {
  const s = Math.max(0, Math.floor((now - since) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/** A ordem da lista: os vivos primeiro, os mais recentes à frente. */
export function ordered(runs: AgentRun[]): AgentRun[] {
  return [...runs].sort((a, b) => Number(a.exitedAt !== null) - Number(b.exitedAt !== null) || b.startedAt - a.startedAt);
}

/** O título do separador e do cartão: «Claude Code» ou «Claude Code · agent/claude-code-2». */
export function runTitle(r: Pick<AgentRun, "label" | "worktree">): string {
  return r.worktree ? `${r.label} · ${r.worktree.branch}` : r.label;
}

/** Um id de terminal que não colide com os do painel (`t1`, `task-…`). */
export function terminalId(agent: string, n: number): string {
  return `agent-${agent}-${n}`;
}

/** O comando que a aprovação mostra: o programa encontrado, na pasta; com a worktree, os comandos git antes. */
export function startCommand(cli: AgentCli, cwd: string, worktreeCommand: string | null): string {
  const run = `cd ${quote(cwd)} && ${cli.found ?? cli.program}`;
  return worktreeCommand ? `${worktreeCommand}\n${run}` : run;
}

/** ADR-0010 A1: a linha da entrada na conta, tal como o backend a compõe (o `agents_spawn` só a corre se for esta);
 *  `null` quando o agente não tem entrada no catálogo ou não está instalado. */
export function loginCommand(cli: AgentCli): string | null {
  if (!cli.login || !cli.found) return null;
  return [cli.found, ...cli.login].join(" ");
}

export function quote(s: string): string {
  return /^[\w./@%+=:,-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`;
}

/** Uma saída que conta como actividade: o que não é só o cursor a piscar nem sequências de controlo. */
export function isActivity(data: string): boolean {
  // eslint-disable-next-line no-control-regex
  return data.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|[\x00-\x1f]/g, "").trim().length > 0;
}
