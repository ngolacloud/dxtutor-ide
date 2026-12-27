/* ═════════ feature `schedules` — domínio ═════════
   Os agentes agendados (H6c, `src-tauri/src/schedule.rs`) como o painel os vê: a forma do que o backend devolve
   (`schedules_status`, `schedule_plan`), o `when` que o Rust aceita (`hourly`, `daily@HH:MM`, `weekly@Mon@HH:MM`) e
   os modelos de pedido. As regras são do Rust (nome, `when`, pasta, pedido): aqui só se lê e se compõe. PURO. */

export interface Schedule {
  id: string;
  name: string;
  when: string;
  cwd: string;
  prompt: string;
  write: boolean;
  provider: string | null;
  model: string | null;
  effort: string | null;
  created: number;
  paused: boolean;
}

export interface RunInfo {
  /** segundos desde a época */
  at: number;
  /** `done`, `refused`, `cancelled`, `cost_limit`, `request_limit`, `error: …` (o `Outcome` do Co-Dev sem janela) */
  outcome: string;
  /** o fim da resposta, já mascarado e cortado no Rust */
  result: string;
  requests: number;
  costUsd: number | null;
  refused: string[];
}

export type ItemState = "scheduled" | "running" | "paused" | "missing";

export interface Item {
  schedule: Schedule;
  state: ItemState;
  /** ms desde a época (null = não se sabe, ou em pausa) */
  next: number | null;
  last: number | null;
  /** as últimas execuções guardadas, a mais nova primeiro */
  runs: RunInfo[];
  /** o que «correr agora» e «remover» correm neste sistema (o Rust di-lo: systemd ou launchd), para a aprovação */
  runCommands: string[];
  removeCommands: string[];
}

export interface Status {
  available: boolean;
  reason: string | null;
  items: Item[];
}

export interface Plan {
  schedule: Schedule;
  /** os ficheiros do timer: `.service` e `.timer` (systemd) ou um `.plist` (launchd) */
  files: { name: string; text: string }[];
  commands: string[];
}

/** O que o painel manda para planear ou acrescentar (a pasta é a aberta). */
export interface ScheduleInput {
  name: string;
  when: string;
  prompt: string;
  write: boolean;
}

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const str = (x: unknown): string => (typeof x === "string" ? x : "");
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((c): c is string => typeof c === "string") : []);
const optStr = (x: unknown): string | null => (typeof x === "string" && x ? x : null);

export function parseSchedule(x: unknown): Schedule | null {
  const o = obj(x);
  if (!o || typeof o.id !== "string" || typeof o.name !== "string" || typeof o.when !== "string") return null;
  return {
    id: o.id, name: o.name, when: o.when, cwd: str(o.cwd), prompt: str(o.prompt), write: o.write === true,
    provider: optStr(o.provider), model: optStr(o.model), effort: optStr(o.effort), created: num(o.created) ?? 0, paused: o.paused === true,
  };
}

const STATES: ItemState[] = ["scheduled", "running", "paused", "missing"];

function parseRun(x: unknown): RunInfo | null {
  const o = obj(x);
  if (!o || num(o.at) === null) return null;
  return {
    at: num(o.at)!, outcome: str(o.outcome) || "unknown", result: str(o.result), requests: num(o.requests) ?? 0,
    costUsd: num(o.costUsd), refused: strs(o.refused),
  };
}

export function parseStatus(x: unknown): Status | null {
  const o = obj(x);
  if (!o || !Array.isArray(o.items)) return null;
  const items: Item[] = [];
  for (const it of o.items) {
    const i = obj(it);
    const schedule = parseSchedule(i?.schedule);
    if (!i || !schedule) continue;
    const timer = obj(i.timer);
    items.push({
      schedule,
      state: STATES.includes(i.state as ItemState) ? (i.state as ItemState) : "missing",
      next: num(timer?.nextMs),
      last: num(timer?.lastMs),
      runs: Array.isArray(i.runs) ? i.runs.map(parseRun).filter((r): r is RunInfo => r !== null) : [],
      runCommands: strs(i.runCommands),
      removeCommands: strs(i.removeCommands),
    });
  }
  return { available: o.available === true, reason: optStr(o.reason), items };
}

export function parsePlan(x: unknown): Plan | null {
  const o = obj(x);
  const schedule = parseSchedule(o?.schedule);
  if (!o || !schedule || !Array.isArray(o.commands)) return null;
  return {
    schedule, commands: strs(o.commands),
    files: (Array.isArray(o.files) ? o.files : []).map(obj).flatMap((f) => (f ? [{ name: str(f.name), text: str(f.text) }] : [])),
  };
}

/* ───── o `when` ───── */

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type Day = (typeof DAYS)[number];
export type WhenKind = "hourly" | "daily" | "weekly";
export interface WhenParts { kind: WhenKind; day: Day; time: string }

/** `HH:MM` (ou `H:MM`) válido, normalizado com dois dígitos; null quando não é. */
export function normTime(t: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? `${String(h).padStart(2, "0")}:${m[2]}` : null;
}

/** O `when` que o Rust aceita, das partes do formulário (null = a hora não é válida). */
export function whenOf(p: WhenParts): string | null {
  if (p.kind === "hourly") return "hourly";
  const t = normTime(p.time);
  if (!t) return null;
  return p.kind === "daily" ? `daily@${t}` : `weekly@${p.day}@${t}`;
}

/** As partes de um `when` (para o mostrar ou preencher o formulário); null quando não é uma das três formas. */
export function partsOf(when: string): WhenParts | null {
  const p = when.trim().split("@");
  if (p.length === 1 && p[0] === "hourly") return { kind: "hourly", day: "Mon", time: "09:00" };
  if (p.length === 2 && p[0] === "daily") {
    const t = normTime(p[1]);
    return t ? { kind: "daily", day: "Mon", time: t } : null;
  }
  if (p.length === 3 && p[0] === "weekly" && (DAYS as readonly string[]).includes(p[1])) {
    const t = normTime(p[2]);
    return t ? { kind: "weekly", day: p[1] as Day, time: t } : null;
  }
  return null;
}

/** O nome como o Rust o aceita: letras, dígitos, `-` e `_`, até 40. */
export const validName = (n: string): boolean => /^[A-Za-z0-9_-]{1,40}$/.test(n.trim());

/* ───── modelos ───── */

export interface Template {
  id: string;
  name: string;
  when: string;
  write: boolean;
  /** o pedido (vai ao modelo tal e qual; a pessoa pode mudá-lo antes de acrescentar) */
  prompt: string;
}

/** Modelos só de leitura: cada um diz o que ler e o que responder, nunca o que mudar. */
export const TEMPLATES: Template[] = [
  {
    id: "review-yesterday", name: "review-yesterday", when: "daily@07:30", write: false,
    prompt:
      "Review the commits made in this repository since yesterday morning (git log --since=yesterday). For each one, say in one line what it changes and list anything that looks like a bug, a missing test or a security problem, with the file and line. End with the three things most worth a look today.",
  },
  {
    id: "dependency-vulns", name: "dependency-vulns", when: "weekly@Mon@08:00", write: false,
    prompt:
      "Check the dependencies of this project for published vulnerabilities with the tools that are installed (cargo audit, npm audit, pip-audit, govulncheck). List each vulnerable package with the version, the advisory id, the severity and the version that fixes it. Say which tools were missing. Change nothing.",
  },
  {
    id: "flaky-tests", name: "flaky-tests", when: "daily@06:00", write: false,
    prompt:
      "Run the project's tests twice and compare. List every test whose result differs between the runs, and every test that takes more than ten seconds, with the file. Change nothing.",
  },
  {
    id: "todos-this-week", name: "todos-this-week", when: "weekly@Fri@16:00", write: false,
    prompt:
      "List the TODO, FIXME and HACK comments added in the last seven days (git log -p --since='7 days ago'), with the file, the line, the author and what each one asks for. Group them by file.",
  },
];

export const templateOf = (id: string): Template | undefined => TEMPLATES.find((t) => t.id === id);

/** O que vem primeiro: a correr, depois os agendados pela próxima hora, depois os pausados e os que faltam. */
export function ordered(items: Item[]): Item[] {
  const rank: Record<ItemState, number> = { running: 0, scheduled: 1, paused: 2, missing: 3 };
  return [...items].sort((a, b) =>
    rank[a.state] - rank[b.state] || (a.next ?? Infinity) - (b.next ?? Infinity) || a.schedule.name.localeCompare(b.schedule.name));
}

/** A primeira linha do pedido, cortada (para a lista e para o diálogo). */
export function firstLine(s: string, max = 120): string {
  const l = s.trim().split("\n")[0] ?? "";
  return l.length > max ? `${l.slice(0, max - 1)}…` : l;
}
