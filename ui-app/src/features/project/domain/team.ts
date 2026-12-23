/* ═════════ feature `project` — domain: the running sprint, the Daily and «Team & pairs» (ADR-0018 G5a) ═════════
   The shapes of `project_sprint` and `project_team` (`tutor_board::project::team`), narrowed from `unknown`, and the
   period a Daily covers. Pure. */

import { STATES, type State } from "./types";

export interface SprintNow { id: string; name: string; goal: string; daysLeft: number; points: number; donePoints: number; issues: number; doneIssues: number }
export interface TeamItem { key: string; title: string; state: State; from: State | null; commits: number; entered: number; blocked: string | null; with: string }
export interface Person { name: string; done: TeamItem[]; moved: TeamItem[]; now: TeamItem[]; next: TeamItem[]; points: number; donePoints: number }
export interface Pair { a: string; b: string; keys: string[]; active: boolean }
export interface Team { since: number; pairDays: number; people: Person[]; pairs: Pair[]; apart: Array<[string, string]> }

/** The period of the Daily: since the last working day began, or the last seven days. */
export type Span = "day" | "week";
export const SPANS: readonly Span[] = ["day", "week"];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const state = (v: unknown): State | null => STATES.find((s) => s === v) ?? null;

export function parseSprintNow(v: unknown): SprintNow | null {
  if (!isObj(v) || !str(v.name)) return null;
  return { id: str(v.id), name: str(v.name), goal: str(v.goal), daysLeft: num(v.daysLeft), points: num(v.points), donePoints: num(v.donePoints), issues: num(v.issues), doneIssues: num(v.doneIssues) };
}

const items = (v: unknown): TeamItem[] =>
  list(v).map((i) => ({ key: str(i.key), title: str(i.title), state: state(i.state) ?? "todo", from: state(i.from), commits: num(i.commits), entered: num(i.entered), blocked: str(i.blocked) || null, with: str(i.with) }));

export function parseTeam(v: unknown): Team | null {
  if (!isObj(v) || !Array.isArray(v.people)) return null;
  return {
    since: num(v.since),
    pairDays: num(v.pairDays),
    people: list(v.people).map((p) => ({ name: str(p.name), done: items(p.done), moved: items(p.moved), now: items(p.now), next: items(p.next), points: num(p.points), donePoints: num(p.donePoints) })),
    pairs: list(v.pairs).map((p) => ({ a: str(p.a), b: str(p.b), keys: Array.isArray(p.keys) ? p.keys.map(str).filter(Boolean) : [], active: p.active === true })),
    apart: (Array.isArray(v.apart) ? v.apart : []).filter((x): x is [string, string] => Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === "string")),
  };
}

/** When the period begins, in the person's own time zone: the start of the last working day before today (on a Monday
 *  the Friday, so the weekend's work is in it too), or of the day a week ago. */
export function spanStart(span: Span, now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (span === "week") {
    d.setDate(d.getDate() - 7);
    return d.getTime();
  }
  do d.setDate(d.getDate() - 1);
  while (d.getDay() === 0 || d.getDay() === 6);
  return d.getTime();
}
