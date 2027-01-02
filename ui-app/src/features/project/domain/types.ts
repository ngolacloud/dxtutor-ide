/* ═════════ feature `project` — domain types (docs/v2/UI-AUDIT.md, item 5) ═════════
   The shapes of the project store (`tutor_board::project`, serde camelCase) as the UI
   reads them, and the parsers that narrow the IPC payloads (`unknown`) into them.
   Pure: no DOM, no window, no Tauri. */

export type State = "todo" | "progress" | "review" | "accept" | "done";
export const STATES: readonly State[] = ["todo", "progress", "review", "accept", "done"];
export type Method = "kanban" | "scrum" | "xp" | "scrumxp";
export const METHODS: readonly Method[] = ["kanban", "scrum", "xp", "scrumxp"];
export type Kind = "story" | "bug" | "task" | "spike";
export const KINDS: readonly Kind[] = ["story", "bug", "task", "spike"];
export type Priority = "high" | "medium" | "low";
export const PRIORITIES: readonly Priority[] = ["high", "medium", "low"];
export type Cos = "expedite" | "fixed" | "standard" | "intangible";
export const COS: readonly Cos[] = ["expedite", "fixed", "standard", "intangible"];

export interface Criterion {
  text: string;
  done: boolean;
}

export interface Link {
  kind: string;
  ref: string;
  title: string;
  at: number;
}

/** One thing an issue lacks to be Ready: the store's code, what it is about, and the sentence it says. What decides
 *  is the code; `text` is only shown. */
export interface Lack {
  code: string;
  what: string;
  text: string;
}

/** A list of [`Lack`] from the store; what is not one is left out. */
export const parseLacks = (v: unknown): Lack[] =>
  (Array.isArray(v) ? v : [])
    .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && typeof (x as Record<string, unknown>).code === "string")
    .map((x) => ({ code: x.code as string, what: typeof x.what === "string" ? x.what : "", text: typeof x.text === "string" ? x.text : (x.code as string) }));

/** All of them in one line. */
export const lacksText = (l: ReadonlyArray<Pick<Lack, "text">>): string => l.map((x) => x.text).join("; ");

export interface Issue {
  key: string;
  /** ADR-0022 W1: its stable id (10 characters, made once): the key is the people's name and may change. */
  uid: string;
  title: string;
  kind: Kind;
  priority: Priority;
  points: number | null;
  assignee: string;
  pair: string;
  epic: string;
  /** The Studio component it implements (ADR-0014 P4a); empty: none. */
  component: string;
  cos: Cos;
  blocked: string | null;
  rank: number;
  state: State;
  sprint: string | null;
  ready: boolean;
  description: string;
  branch: string | null;
  acceptance: Criterion[];
  dodDone: boolean[];
  /** One flag per item of the project's own Definition of Ready (Board B), ticked like the DoD. */
  dorDone: boolean[];
  links: Link[];
  changeSets: number;
  created: number;
  updated: number;
  /** When it entered its current state. */
  since: number;
  /** The user story (RF-B01): «As … I want … so that …». */
  storyAs: string;
  storyWant: string;
  storySo: string;
  /** Files/folders Co-Dev may change (RF-G03). */
  scope: string[];
  /** E2b: the specification's requirements linked to it by hand (`RF-n`, `RNF-n`, `RN-n`, `RT-n`); the ids its
   *  text names count too (`issueRequirementIds`). */
  requirements: string[];
  /** Issues that must be Done first. */
  deps: string[];
  /** Who approved the Definition of Ready. */
  readyBy: string | null;
  /** Failed test runs after Co-Dev (RF-B07). */
  attempts: number;
  /** The criteria table Co-Dev answered (RF-B06). */
  criteriaReport: CriteriaReport | null;
  /** The prompt template version of the last run (RF-B04). */
  templateVersion: string | null;
  /** What it still lacks to be Ready (RF-B02, from the store); empty = Co-Dev may work on it. */
  missing: Lack[];
  /** Co-Dev budget in dollars (RF-T03) and what it spent (real cost of its turns, RF-T04). */
  budgetUsd: number | null;
  spentUsd: number;
  /** Multi Co-Dev (the integration gate): the functional approval recorded on it; `null`: none. */
  functional: FunctionalApproval | null;
}

/** The responsible person confirmed the issue does what its criteria ask (who and when: the store's). */
export interface FunctionalApproval {
  by: string;
  at: number;
  note: string;
}

/** A check every change must pass before it is integrated (a name and the exact command). */
export interface Check {
  name: string;
  command: string;
}

export interface CriteriaRow {
  index: number;
  criterion: string;
  met: boolean;
  evidence: string;
}

export interface CriteriaReport {
  criteria: CriteriaRow[];
  summary: string;
}

function parseReport(v: unknown): CriteriaReport | null {
  if (!isObj(v) || !Array.isArray(v.criteria)) return null;
  return {
    criteria: v.criteria.filter(isObj).map((r) => ({ index: num(r.index), criterion: str(r.criterion), met: r.met === true, evidence: str(r.evidence) })),
    summary: str(v.summary),
  };
}

export interface Sprint {
  id: string;
  name: string;
  goal: string;
  start: number;
  end: number;
  state: "planned" | "active" | "closed";
  capacity: number | null;
  /** Co-Dev budget in dollars (RF-T03), and what Co-Dev spent on the sprint's issues. */
  budgetUsd: number | null;
  spentUsd: number;
  /** How many Co-Devs work the sprint at the same time (Multi Co-Dev); `null`: not set (one). */
  codevs: number | null;
}

export interface Release {
  version: string;
  date: number;
  goal: string;
  epic: string;
}

export interface RetroNote {
  id: number;
  sprint: string | null;
  kind: "good" | "improve" | "action";
  text: string;
  at: number;
}

export interface InboxItem {
  id: number;
  title: string;
  kind: Kind;
  points: number | null;
  source: string;
  detail: string;
  created: number;
}

export interface Project {
  root: string;
  keyPrefix: string;
  method: Method;
  iterDays: number;
  wip: Partial<Record<State, number>>;
  dor: string[];
  dod: string[];
  /** The mandatory checks (the integration gate); empty: not set — the detected test command. */
  checks: Check[];
  /** E4: the guided gate — Co-Dev changes production code only for an issue or a requirement (on by default). */
  guided: boolean;
  /** ADR-0024 N5: the project's start is not over: only the skeleton's issue starts, and why not the others. */
  start?: { skeleton: string | null; why: string };
  issues: Issue[];
  sprints: Sprint[];
  releases: Release[];
  retro: RetroNote[];
  inbox: InboxItem[];
}

export interface Activity {
  at: number;
  actor: string;
  kind: string;
  from: State | null;
  to: State | null;
  note: string;
}

export interface ChangeSetRow {
  session: string;
  call: string;
  hunk: string;
  path: string;
  start: number;
  end: number;
  added: number;
  removed: number;
  decidedBy: string;
  decidedAt: number;
}

/** What Co-Dev used on an issue, summed from its turns in the audit log (RF-B08/T04). */
export interface IssueUsage {
  turns: number;
  sessions: number;
  models: string[];
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  /** turns with no price: their cost is not in `costUsd` */
  unpriced: number;
}

export interface IssueDetail {
  activity: Activity[];
  changeSets: ChangeSetRow[];
  usage: IssueUsage;
}

/** One day of the active sprint, with that day's scope and estimates (Board A). */
export interface BurnDay {
  day: number;
  remaining: number;
  scope: number;
  done: number;
}

export interface Burndown {
  sprint: string;
  name: string;
  start: number;
  end: number;
  /** Where the ideal line starts: the commitment, or (partial) the first day's scope. */
  total: number;
  committed: number | null;
  scope: number;
  days: BurnDay[];
  /** Started before the sprint history was recorded. */
  partial: boolean;
  unestimated: string[];
}

export interface Velocity {
  sprint: string;
  name: string;
  /** Points finished in the sprint. */
  points: number;
  committed: number | null;
  committedDone: number | null;
  added: number | null;
  removed: number | null;
  carried: number | null;
  partial: boolean;
}

export const SEVERITIES = ["risk", "warn", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];
export type InsightParams = Record<string, string | number | boolean | null>;

/** Feedback for the manager, computed in the backend (`tutor_board::project::insights`). */
export interface Insight {
  code: string;
  severity: Severity;
  params: InsightParams;
  keys: string[];
}

/** An insight the history cannot support yet, and what is missing. */
export interface Withheld {
  code: string;
  params: InsightParams;
}

export interface Reports {
  cycle: Array<{ key: string; days: number; doneAt: number }>;
  cycleMedian: number | null;
  cycleP85: number | null;
  throughput: Array<{ start: number; done: number }>;
  cfd: Array<{ day: number; counts: number[] }>;
  burndown: Burndown | null;
  velocity: Velocity[];
  insights: Insight[];
  withheld: Withheld[];
  /** When the sprint history began to be recorded for this project. */
  historySince: number | null;
}

/** A refused change: which rule (`code`), and whether a reason may override it. */
export interface ProjectError {
  code: string;
  message: string;
  overridable: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const oneOf = <T extends string>(v: unknown, set: readonly T[], d: T): T => (set.includes(v as T) ? (v as T) : d);

function parseIssue(o: Record<string, unknown>): Issue {
  return {
    key: str(o.key),
    uid: str(o.uid),
    title: str(o.title),
    kind: oneOf(o.kind, KINDS, "story"),
    priority: oneOf(o.priority, PRIORITIES, "medium"),
    points: numOrNull(o.points),
    assignee: str(o.assignee),
    pair: str(o.pair),
    epic: str(o.epic),
    component: str(o.component),
    cos: oneOf(o.cos, COS, "standard"),
    blocked: strOrNull(o.blocked),
    rank: num(o.rank),
    state: oneOf(o.state, STATES, "todo"),
    sprint: strOrNull(o.sprint),
    ready: o.ready === true,
    description: str(o.description),
    branch: strOrNull(o.branch),
    acceptance: arr(o.acceptance).filter(isObj).map((c) => ({ text: str(c.text), done: c.done === true })),
    dodDone: arr(o.dodDone).map((b) => b === true),
    dorDone: arr(o.dorDone).map((b) => b === true),
    links: arr(o.links).filter(isObj).map((l) => ({ kind: str(l.kind), ref: str(l.ref), title: str(l.title), at: num(l.at) })),
    changeSets: num(o.changeSets),
    created: num(o.created),
    updated: num(o.updated),
    since: num(o.since, num(o.created)),
    storyAs: str(o.storyAs),
    storyWant: str(o.storyWant),
    storySo: str(o.storySo),
    scope: arr(o.scope).filter((x): x is string => typeof x === "string"),
    requirements: arr(o.requirements).filter((x): x is string => typeof x === "string"),
    deps: arr(o.deps).filter((x): x is string => typeof x === "string"),
    readyBy: strOrNull(o.readyBy),
    attempts: num(o.attempts),
    criteriaReport: parseReport(o.criteriaReport),
    templateVersion: strOrNull(o.templateVersion),
    missing: parseLacks(o.missing),
    budgetUsd: numOrNull(o.budgetUsd),
    spentUsd: num(o.spentUsd),
    functional: isObj(o.functional) && typeof o.functional.by === "string" ? { by: o.functional.by, at: num(o.functional.at), note: str(o.functional.note) } : null,
  };
}

/** What the tests of an issue in Testing said: `passed` stays there, `failed`/`no_tests` go back to In progress,
 *  `not_run` (timed out, or its branch is checked out nowhere) to Review; `moved`: a person moved it meanwhile. */
export const TEST_OUTCOMES = ["passed", "failed", "no_tests", "not_run", "moved"] as const;
export type TestOutcome = (typeof TEST_OUTCOMES)[number];
export interface TestVerdict { outcome: TestOutcome; summary: string; project: Project }

export function parseTestVerdict(v: unknown): TestVerdict | null {
  const o = (v ?? {}) as { outcome?: unknown; summary?: unknown; project?: unknown };
  const outcome = TEST_OUTCOMES.find((x) => x === o.outcome), project = parseProject(o.project);
  return outcome && project ? { outcome, summary: typeof o.summary === "string" ? o.summary : "", project } : null;
}

export function parseProject(v: unknown): Project | null {
  if (!isObj(v) || typeof v.root !== "string" || !Array.isArray(v.issues)) return null;
  const wip: Partial<Record<State, number>> = {};
  if (isObj(v.wip)) for (const s of STATES) if (typeof v.wip[s] === "number") wip[s] = v.wip[s] as number;
  return {
    root: v.root,
    keyPrefix: str(v.keyPrefix, "DX"),
    method: oneOf(v.method, METHODS, "kanban"),
    iterDays: num(v.iterDays, 14),
    wip,
    dor: arr(v.dor).map((x) => str(x)).filter(Boolean),
    dod: arr(v.dod).map((x) => str(x)).filter(Boolean),
    checks: arr(v.checks)
      .filter(isObj)
      .map((c) => ({ name: str(c.name), command: str(c.command) }))
      .filter((c) => c.name && c.command),
    guided: v.guided !== false,
    ...(isObj(v.start) ? { start: { skeleton: typeof v.start.skeleton === "string" ? v.start.skeleton : null, why: String(v.start.why ?? "") } } : {}),
    issues: arr(v.issues).filter(isObj).map(parseIssue).filter((i) => i.key),
    sprints: arr(v.sprints)
      .filter(isObj)
      .map((s) => ({
        id: str(s.id),
        name: str(s.name),
        goal: str(s.goal),
        start: num(s.start),
        end: num(s.end),
        state: oneOf(s.state, ["planned", "active", "closed"] as const, "planned"),
        capacity: numOrNull(s.capacity),
        budgetUsd: numOrNull(s.budgetUsd),
        spentUsd: num(s.spentUsd),
        codevs: numOrNull(s.codevs),
      })),
    releases: arr(v.releases).filter(isObj).map((r) => ({ version: str(r.version), date: num(r.date), goal: str(r.goal), epic: str(r.epic) })),
    retro: arr(v.retro)
      .filter(isObj)
      .map((r) => ({ id: num(r.id), sprint: strOrNull(r.sprint), kind: oneOf(r.kind, ["good", "improve", "action"] as const, "good"), text: str(r.text), at: num(r.at) })),
    inbox: arr(v.inbox)
      .filter(isObj)
      .map((i) => ({ id: num(i.id), title: str(i.title), kind: oneOf(i.kind, KINDS, "story"), points: numOrNull(i.points), source: str(i.source), detail: str(i.detail), created: num(i.created) })),
  };
}

export function parseDetail(v: unknown): IssueDetail {
  const o = isObj(v) ? v : {};
  return {
    activity: arr(o.activity)
      .filter(isObj)
      .map((a) => ({
        at: num(a.at),
        actor: str(a.actor),
        kind: str(a.kind),
        from: STATES.includes(a.from as State) ? (a.from as State) : null,
        to: STATES.includes(a.to as State) ? (a.to as State) : null,
        note: str(a.note),
      })),
    changeSets: arr(o.changeSets)
      .filter(isObj)
      .map((c) => ({
        session: str(c.session),
        call: str(c.call),
        hunk: str(c.hunk),
        path: str(c.path),
        start: num(c.start),
        end: num(c.end),
        added: num(c.added),
        removed: num(c.removed),
        decidedBy: str(c.decidedBy),
        decidedAt: num(c.decidedAt),
      })),
    usage: parseUsage(o.usage),
  };
}

function parseUsage(v: unknown): IssueUsage {
  const u = isObj(v) ? v : {};
  return {
    turns: num(u.turns),
    sessions: num(u.sessions),
    models: arr(u.models).filter((m): m is string => typeof m === "string" && m !== ""),
    tokensIn: num(u.tokensIn),
    tokensOut: num(u.tokensOut),
    costUsd: num(u.costUsd),
    unpriced: num(u.unpriced),
  };
}

export function parseReports(v: unknown): Reports {
  const o = isObj(v) ? v : {};
  const bd = isObj(o.burndown) ? o.burndown : null;
  return {
    cycle: arr(o.cycle).filter(isObj).map((c) => ({ key: str(c.key), days: num(c.days), doneAt: num(c.doneAt) })),
    cycleMedian: numOrNull(o.cycleMedian),
    cycleP85: numOrNull(o.cycleP85),
    throughput: arr(o.throughput).filter(isObj).map((w) => ({ start: num(w.start), done: num(w.done) })),
    cfd: arr(o.cfd).filter(isObj).map((d) => ({ day: num(d.day), counts: arr(d.counts).map((n) => num(n)) })),
    burndown: bd
      ? {
          sprint: str(bd.sprint),
          name: str(bd.name, str(bd.sprint)),
          start: num(bd.start),
          end: num(bd.end),
          total: num(bd.total),
          committed: numOrNull(bd.committed),
          scope: num(bd.scope, num(bd.total)),
          days: arr(bd.days)
            .filter(isObj)
            .map((d) => ({ day: num(d.day), remaining: num(d.remaining), scope: num(d.scope, num(d.remaining)), done: num(d.done) })),
          partial: bd.partial === true,
          unestimated: arr(bd.unestimated).filter((k): k is string => typeof k === "string"),
        }
      : null,
    velocity: arr(o.velocity)
      .filter(isObj)
      .map((x) => ({
        sprint: str(x.sprint),
        name: str(x.name),
        points: num(x.points),
        committed: numOrNull(x.committed),
        committedDone: numOrNull(x.committedDone),
        added: numOrNull(x.added),
        removed: numOrNull(x.removed),
        carried: numOrNull(x.carried),
        partial: x.partial === true,
      })),
    insights: arr(o.insights)
      .filter(isObj)
      .map((i) => ({ code: str(i.code), severity: oneOf(i.severity, SEVERITIES, "info"), params: parseParams(i.params), keys: arr(i.keys).filter((k): k is string => typeof k === "string") })),
    withheld: arr(o.withheld)
      .filter(isObj)
      .map((w) => ({ code: str(w.code), params: parseParams(w.params) })),
    historySince: numOrNull(o.historySince),
  };
}

/** One setting a method change sets (`changes`) or keeps because the user set it (`kept`): `field` is
 *  `iter_days`, `wip.progress`, `wip.review`, `wip.accept`, `dor` or `dod`; `from`/`to` as JSON
 *  (`null`: no WIP limit). From `project_method_preview` (Board B). */
export interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

export interface MethodChange {
  from: Method;
  to: Method;
  changes: FieldChange[];
  kept: FieldChange[];
}

export function parseMethodChange(v: unknown): MethodChange | null {
  if (!isObj(v) || !METHODS.includes(v.to as Method)) return null;
  const rows = (x: unknown): FieldChange[] => arr(x).filter(isObj).map((r) => ({ field: str(r.field), from: r.from ?? null, to: r.to ?? null })).filter((r) => r.field);
  return { from: oneOf(v.from, METHODS, "kanban"), to: v.to as Method, changes: rows(v.changes), kept: rows(v.kept) };
}

function parseParams(v: unknown): InsightParams {
  const out: InsightParams = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    if (typeof x === "string" || typeof x === "boolean" || x === null || (typeof x === "number" && Number.isFinite(x))) out[k] = x;
  }
  return out;
}

/** A rejected IPC call as a ProjectError (rule errors carry their code; anything else is `db`). */
export function parseError(e: unknown): ProjectError {
  if (isObj(e) && typeof e.message === "string") {
    return { code: str(e.code, "db"), message: e.message, overridable: e.overridable === true };
  }
  return { code: "db", message: e instanceof Error ? e.message : String(e), overridable: false };
}
