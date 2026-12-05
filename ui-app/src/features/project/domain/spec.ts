/* ═════════ feature `project` — the specification as the Project shows it (E2b) ═════════
   Narrows the backend's `project_spec` answer (`tutor_board::project::spec::View`): the
   specification files of the folder (`docs/spec`, `docs/adr`), the problems its rules found,
   and, per item id, the issues that implement it — linked by hand (`Issue.requirements`) or
   naming the id in their text. The rules are Rust's; here only the reading and the small
   selectors the view needs. Pure. */

export type SpecKind = "requirements" | "rules" | "quality" | "constraints";
export const SPEC_KINDS: readonly SpecKind[] = ["requirements", "rules", "quality", "constraints"];

export interface SpecItem {
  id: string;
  title: string;
  file: string;
  line: number;
  /** The `Key: value` lines, by the key as written (lower case). */
  fields: Record<string, string>;
  criteria: string[];
  code: string[];
  refs: string[];
}

export interface SpecAdr {
  id: string;
  title: string;
  file: string;
  status: string;
}

export interface SpecProblem {
  code: string;
  /** `error` (a rule broken) or `gap` (what only a person knows). */
  severity: "error" | "gap";
  file: string;
  line: number;
  id: string;
  message: string;
}

export interface SpecIssue {
  key: string;
  title: string;
  state: string;
  /** Linked by hand (otherwise the issue's text names the id). */
  linked: boolean;
}

export interface SpecView {
  exists: boolean;
  title: string;
  context: Record<string, string>;
  requirements: SpecItem[];
  rules: SpecItem[];
  quality: SpecItem[];
  constraints: SpecItem[];
  adrs: SpecAdr[];
  problems: SpecProblem[];
  confirmed: number;
  inferred: number;
  inferredIds: string[];
  issues: Record<string, SpecIssue[]>;
}

type O = Record<string, unknown>;
const isObj = (v: unknown): v is O => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === "string");
const record = (v: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (isObj(v)) for (const [k, x] of Object.entries(v)) if (typeof x === "string") out[k] = x;
  return out;
};

function item(v: unknown): SpecItem | null {
  if (!isObj(v) || !str(v.id)) return null;
  return { id: str(v.id), title: str(v.title), file: str(v.file), line: num(v.line), fields: record(v.fields), criteria: strs(v.criteria), code: strs(v.code), refs: strs(v.refs) };
}

const items = (v: unknown): SpecItem[] => arr(v).map(item).filter((x): x is SpecItem => x !== null);

/** The backend's answer, or `null` when it is not one. */
export function parseSpecView(v: unknown): SpecView | null {
  if (!isObj(v) || typeof v.exists !== "boolean") return null;
  const issues: Record<string, SpecIssue[]> = {};
  if (isObj(v.issues)) {
    for (const [id, list] of Object.entries(v.issues)) {
      issues[id] = arr(list)
        .filter(isObj)
        .filter((x) => str(x.key))
        .map((x) => ({ key: str(x.key), title: str(x.title), state: str(x.state), linked: x.linked === true }));
    }
  }
  return {
    exists: v.exists,
    title: str(v.title),
    context: record(v.context),
    requirements: items(v.requirements),
    rules: items(v.rules),
    quality: items(v.quality),
    constraints: items(v.constraints),
    adrs: arr(v.adrs)
      .filter(isObj)
      .filter((a) => str(a.id))
      .map((a) => ({ id: str(a.id), title: str(a.title), file: str(a.file), status: str(a.statusText) || str(a.status) })),
    problems: arr(v.problems)
      .filter(isObj)
      .map((p) => ({ code: str(p.code), severity: p.severity === "error" ? ("error" as const) : ("gap" as const), file: str(p.file), line: num(p.line), id: str(p.id), message: str(p.message) })),
    confirmed: num(v.confirmed),
    inferred: num(v.inferred),
    inferredIds: strs(v.inferredIds),
    issues,
  };
}

/** A field by any of its names (Portuguese or English, as `spec::field` reads them). */
export function specField(it: SpecItem, names: readonly string[]): string {
  for (const n of names) {
    const v = it.fields[n];
    if (v !== undefined && v.trim()) return v.trim();
  }
  return "";
}

export const priorityOf = (it: SpecItem): string => specField(it, ["prioridade", "priority"]);
export const statusOf = (it: SpecItem): string => specField(it, ["estado", "status"]);

/** Every item id of the specification, for linking an issue (the ones an issue implements: not the ADRs). */
export const specIds = (s: SpecView): string[] => SPEC_KINDS.flatMap((k) => s[k].map((i) => i.id));

/** The problems of one item, errors first. */
export const problemsOf = (s: SpecView, id: string): SpecProblem[] =>
  s.problems.filter((p) => p.id === id).sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));

/** An id an issue may link: one `RF-n`/`RNF-n`/`RN-n`/`RT-n` (the Rust's rule; the store checks it again). */
export function requirementId(raw: string): string | null {
  const t = raw.trim().toUpperCase();
  return /^(RF|RNF|RN|RT)-\d+$/.test(t) ? t : null;
}

/** The requirements an issue implements (`issue_requirements` of the store): linked first, then the ids its
 *  text names (title, story, description, criteria), without repeats. */
export function issueRequirementIds(i: { requirements: string[]; title: string; storyAs: string; storyWant: string; storySo: string; description: string; acceptance: { text: string }[] }): { id: string; linked: boolean }[] {
  const out = i.requirements.map((id) => ({ id, linked: true }));
  const text = [i.title, i.storyAs, i.storyWant, i.storySo, i.description, ...i.acceptance.map((c) => c.text)].join("\n");
  // as `spec::ids_in` reads them: upper case, a whole word, the number as written
  for (const m of text.matchAll(/(?:^|[^\p{L}\p{N}])((?:RNF|RF|RN|RT)-\d+)(?![\p{L}\p{N}])/gu)) {
    const id = m[1]!;
    if (!out.some((x) => x.id === id)) out.push({ id, linked: false });
  }
  return out;
}
