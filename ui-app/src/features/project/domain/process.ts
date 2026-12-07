/* ═════════ feature `project` — domain: the issue's process ═════════
   Narrows the backend's `project_issue_process` answer (`tutor_board::project::process::Process`): the six steps —
   requirements → architecture → implementation → tests → documentation → review — each with its state and the items
   that make it. The rules are Rust's: nothing here decides a state. What the backend says that this code does not know
   is never shown as good: an unknown state reads as `todo`, an unknown step is left out. PURE. */

export const PROCESS_STEPS = ["requirements", "architecture", "implementation", "tests", "documentation", "review"] as const;
export type ProcessStepId = (typeof PROCESS_STEPS)[number];

export const STEP_STATES = ["done", "doing", "attention", "todo"] as const;
export type StepState = (typeof STEP_STATES)[number];

export interface ProcessItem {
  code: string;
  /** `true` good, `false` to fix or decide, `null` only said */
  ok: boolean | null;
  subject: string;
  args: string[];
}

export interface ProcessStep {
  id: ProcessStepId;
  state: StepState;
  items: ProcessItem[];
}

export interface IssueProcess {
  key: string;
  steps: ProcessStep[];
}

const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

function parseItem(v: unknown): ProcessItem | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const code = str(o.code);
  if (!code) return null;
  return {
    code,
    ok: typeof o.ok === "boolean" ? o.ok : null,
    subject: str(o.subject),
    args: Array.isArray(o.args) ? o.args.map(str) : [],
  };
}

/** The backend's answer, or `null` when it is not one. */
export function parseProcess(v: unknown): IssueProcess | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.key !== "string" || !Array.isArray(o.steps)) return null;
  const steps: ProcessStep[] = [];
  for (const raw of o.steps) {
    if (typeof raw !== "object" || raw === null) continue;
    const s = raw as Record<string, unknown>;
    const id = str(s.id) as ProcessStepId;
    if (!PROCESS_STEPS.includes(id)) continue;
    const st = str(s.state) as StepState;
    steps.push({
      id,
      state: STEP_STATES.includes(st) ? st : "todo",
      items: Array.isArray(s.items) ? s.items.map(parseItem).filter((x): x is ProcessItem => x !== null) : [],
    });
  }
  return { key: o.key, steps };
}

/** The first step that is not done (where the issue is), or `null` when all are. */
export function currentStep(p: IssueProcess): ProcessStepId | null {
  return p.steps.find((s) => s.state !== "done")?.id ?? null;
}
