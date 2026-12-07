/* ═════════ feature `worktrees` — domínio: a vista dos recursos (fase 10b) ═════════
   Cada worktree do repositório aberto como o backend a diz (`worktrees_overview`): de quem é (a principal, de um
   Co-Dev, de um agente externo, outra), o tamanho, as alterações por commitar, a última actividade e os processos
   que lá correm. Aqui só se lê, ordena e diz o que impede remover ou adormecer: as regras são do Rust. PURO. */

export type Kind = "main" | "codev" | "agent" | "other";

export interface Proc { pid: number; start: number; command: string; rssKb: number }

export interface Item {
  path: string;
  branch: string | null;
  head: string;
  main: boolean;
  locked: boolean;
  prunable: boolean;
  dirty: number;
  lastCommitMs: number | null;
  lastChangeMs: number | null;
  size: { bytes: number; files: number; partial: boolean };
  kind: Kind;
  key: string | null;
  issue: string | null;
  project: string | null;
  session: string | null;
  processes: Proc[];
  remove: string | null;
}

export interface Overview { measured: boolean; items: Item[] }

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const s = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const KINDS: Kind[] = ["main", "codev", "agent", "other"];

function parseProc(x: unknown): Proc | null {
  const o = obj(x);
  if (!o || num(o.pid) === null || num(o.start) === null) return null;
  return { pid: num(o.pid)!, start: num(o.start)!, command: s(o.command) ?? "?", rssKb: num(o.rssKb) ?? 0 };
}

export function parseOverview(x: unknown): Overview | null {
  const o = obj(x);
  if (!o || !Array.isArray(o.items)) return null;
  const items: Item[] = [];
  for (const it of o.items) {
    const i = obj(it);
    if (!i || typeof i.path !== "string") continue;
    const size = obj(i.size);
    items.push({
      path: i.path, branch: s(i.branch), head: s(i.head) ?? "", main: i.main === true, locked: i.locked === true,
      prunable: i.prunable === true, dirty: num(i.dirty) ?? 0, lastCommitMs: num(i.lastCommitMs), lastChangeMs: num(i.lastChangeMs),
      size: { bytes: num(size?.bytes) ?? 0, files: num(size?.files) ?? 0, partial: size?.partial === true },
      kind: KINDS.includes(i.kind as Kind) ? (i.kind as Kind) : "other",
      key: s(i.key), issue: s(i.issue), project: s(i.project), session: s(i.session),
      processes: Array.isArray(i.processes) ? i.processes.map(parseProc).filter((p): p is Proc => p !== null) : [],
      remove: s(i.remove),
    });
  }
  return { measured: o.measured === true, items };
}

/** A principal primeiro; depois as maiores (o que mais ocupa é o que mais interessa limpar). */
export const ordered = (items: Item[]): Item[] =>
  [...items].sort((a, b) => Number(b.main) - Number(a.main) || b.size.bytes - a.size.bytes || a.path.localeCompare(b.path));

/** A última actividade: a mais recente entre o último commit e a última mudança no disco. */
export const lastActivity = (i: Item): number | null => {
  const v = [i.lastCommitMs, i.lastChangeMs].filter((x): x is number => x !== null);
  return v.length ? Math.max(...v) : null;
};

/** Dias sem actividade (null = não se sabe). */
export const idleDays = (i: Item, now: number): number | null => {
  const l = lastActivity(i);
  return l === null ? null : Math.max(0, Math.floor((now - l) / 86_400_000));
};

/** Uma worktree que se pode limpar com proveito: ligada, sem alterações, sem sessão, sem processos e parada há 14 dias. */
export const STALE_DAYS = 14;
export function stale(i: Item, now: number): boolean {
  const d = idleDays(i, now);
  return !i.main && !i.dirty && !i.session && !i.processes.length && d !== null && d >= STALE_DAYS;
}

/** O que impede remover (por ordem: a primeira é a que se diz); vazio = pode. */
export type Block = "main" | "session" | "processes" | "dirty" | "locked";
export function removeBlocks(i: Item): Block[] {
  const b: Block[] = [];
  if (i.main) b.push("main");
  if (i.session) b.push("session");
  if (i.processes.length) b.push("processes");
  if (i.dirty) b.push("dirty");
  if (i.locked) b.push("locked");
  return b;
}

/** Adormecer = parar os processos que lá correm; só numa worktree ligada que os tem. */
export const canSleep = (i: Item): boolean => !i.main && i.processes.length > 0;

export const rssKb = (i: Item): number => i.processes.reduce((n, p) => n + p.rssKb, 0);

export function totals(items: Item[]): { bytes: number; processes: number; rssKb: number; partial: boolean } {
  return {
    bytes: items.reduce((n, i) => n + i.size.bytes, 0),
    processes: items.reduce((n, i) => n + i.processes.length, 0),
    rssKb: items.reduce((n, i) => n + rssKb(i), 0),
    partial: items.some((i) => i.size.partial),
  };
}

/** Bytes como se lêem (1 KB = 1024 B). */
export function fmtBytes(n: number): string {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let v = n, k = 0;
  while (v >= 1024 && k < u.length - 1) { v /= 1024; k++; }
  return k === 0 ? `${v} B` : `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u[k]}`;
}

/** O ramo sem `refs/heads/`. */
export const branchName = (b: string | null): string | null => (b ? b.replace(/^refs\/heads\//, "") : null);
