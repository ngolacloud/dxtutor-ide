/* ═════════ feature `integration` — domínio: a revisão Co-Dev e a porta de integração (Multi Co-Dev, fase 4) ═════════
   A regra do dono: uma mudança só entra no ramo por omissão se (1) todas as verificações obrigatórias
   passaram no candidato ACTUAL (o ramo da issue fundido na ponta actual do ramo por omissão), (2) o revisor
   Co-Dev confirmou cada critério de aceitação com evidência, para esse candidato e esses critérios, e (3) o
   responsável registou a aprovação funcional para os critérios de agora. Quem decide é o Rust
   (`tutor_board::project::integration::gate`, outra vez no clique); aqui só se estreitam as respostas de
   `codev_review_state`/`codev_review_integrate` e os eventos `codev-review://event`, e se calcula o que o
   painel mostra. PURO: sem DOM, sem window, sem Tauri. */

export type ConditionId = "checks" | "reviewer" | "functional";

/** Uma condição da porta: se vale e, como código, porquê (`items`: verificações, critérios, ficheiros…). */
export interface Condition {
  ok: boolean;
  code: string;
  items: string[];
}

export interface Gate {
  checks: Condition;
  reviewer: Condition;
  functional: Condition;
  ok: boolean;
}

export interface Tips {
  target: string;
  base: string;
  branch: string;
  head: string;
}

export interface Check {
  name: string;
  command: string;
}

export interface CheckRun extends Check {
  exit: number | null;
  passed: boolean;
  tail: string;
  ms: number;
  timedOut: boolean;
}

export interface ArchFinding {
  rule: string;
  message: string;
  path: string;
  line: number | null;
}

export interface Evidence {
  kind: string;
  ref: string;
  lines: string | null;
  detail: string | null;
}

export interface CriterionVerdict {
  index: number;
  text: string;
  status: string;
  evidence: Evidence[];
  note: string;
}

/** S3: a security weakness the reviewer found in the change (OWASP Top 10:2025). */
export interface SecurityFinding {
  /** `high` (blocks the gate), `medium`, `low` */
  severity: string;
  /** `A01`…`A10` */
  category: string;
  file: string;
  lines: string;
  issue: string;
  fix: string;
}

/** R1 (ADR-0021): a defect of the change the reviewer found besides the criteria and security. */
export interface ReviewFinding {
  /** `high` (blocks the gate), `medium`, `low` */
  severity: string;
  /** `bug`, `gap`, `test`, `design` */
  kind: string;
  file: string;
  lines: string;
  issue: string;
  /** the input or state, and the wrong result */
  scenario: string;
  fix: string;
}

export interface Verdict {
  overall: string;
  summary: string;
  criteria: CriterionVerdict[];
  /** S3: empty when the reviewer found none (and in verdicts kept before S3) */
  security: SecurityFinding[];
  /** R1: `null` in a verdict kept before the reviewer looked for defects (never «none found») */
  findings: ReviewFinding[] | null;
}

/** S4a: a finding of the enforced security analysis of the candidate (our rules on the added lines, the
 *  scanners that are installed, the packages the change adds). `high` blocks unless a person accepts it. */
export interface SecFinding {
  /** stable: what an accepted risk names */
  key: string;
  source: string;
  rule: string;
  category: string;
  severity: string;
  file: string;
  line: number | null;
  message: string;
  fix: string;
}

/** S4a: a tool of the analysis — `ran`, `not_installed`, `failed`, `skipped`. */
export interface SecTool {
  name: string;
  status: string;
  required: boolean;
  detail: string;
}

export interface SecurityScan {
  findings: SecFinding[];
  tools: SecTool[];
  files: number;
  lines: number;
}

/** S4a: an accepted security risk still in force (reason, who, until when). */
export interface AcceptedRisk {
  id: number;
  key: string;
  label: string;
  reason: string;
  actor: string;
  at: number;
  expires: number;
}

export interface SpecFollow {
  /** `REQUIREMENT_MISSING`, `CODE_NOT_RECORDED`, `UNTRACED`, `SPEC_ERROR` */
  code: string;
  subject: string;
  detail: string;
}

export interface Review {
  id: number;
  key: string;
  tips: Tips;
  candidate: string;
  tree: string;
  criteria: string[];
  required: Check[];
  checks: CheckRun[];
  archRules: boolean;
  arch: ArchFinding[];
  /** E4b: como a especificação não acompanhou a mudança (vazio: acompanhou, não há, ou a porta guiada está desligada) */
  spec: SpecFollow[];
  conflicts: string[];
  /** S4a: the security analysis (`null`: it did not run — a review kept before S4a, or one that stopped before it) */
  security: SecurityScan | null;
  /** quantos achados o secret scan do que o candidato traz deu (`null`: não correu) */
  scanFindings: number | null;
  verdict: Verdict | null;
  /** R3: a revisão que uma pessoa deu, com o revisor desligado */
  person: PersonReview | null;
  reviewer: string | null;
  tokensIn: number;
  tokensOut: number;
  state: string;
  error: string | null;
  actor: string;
  created: number;
  updated: number;
}

export interface ReviewState {
  key: string;
  title: string;
  review: Review | null;
  running: boolean;
  tips: Tips | null;
  tipsError: string | null;
  ahead: number;
  checks: Check[];
  criteria: string[];
  gate: Gate;
  /** S4a: the accepted security risks still in force */
  accepted: AcceptedRisk[];
  request: string | null;
  requestBlocked: string | null;
  integrate: string | null;
  uncommitted: string[];
  session: string | null;
  /** R2: o que os achados da revisão ainda pedem (`null`: sem veredicto) */
  followUp: FollowUp | null;
  /** R3: o interruptor do revisor, do projecto e da sprint da issue */
  reviewer: ReviewerSwitch;
}

/** R3 (ADR-0021): a revisão de uma pessoa no lugar do revisor. */
export interface PersonReview {
  by: string;
  at: number;
  approved: boolean;
  note: string;
}

/** R3: uma escolha registada (quem, quando e porquê). */
export interface ReviewerChoice {
  on: boolean;
  by: string;
  at: number;
  reason: string;
}

export interface ReviewerSwitch {
  /** o que vale para a issue */
  on: boolean;
  /** `null`: ninguém escolheu, está ligado */
  project: ReviewerChoice | null;
  /** a sprint da issue; `own: null`: segue o projecto */
  sprint: { id: string; name: string; own: ReviewerChoice | null } | null;
}

export type ReviewerScope = "project" | "sprint";

/** R3: há uma alteração à espera da revisão de uma pessoa, ou já revista por uma (pode mudar de ideias até integrar). */
export const personReviews = (s: ReviewState): boolean =>
  !!s.review && s.review.state !== "integrated" && s.gate.checks.ok && ["awaiting_person", "person_ok", "person_refused"].includes(s.gate.reviewer.code);

/** R2 (ADR-0021): o destino dos achados do revisor. */
export interface FollowUp {
  /** as voltas ao Co-Dev desde que uma pessoa desbloqueou a issue pela última vez, e o máximo */
  rounds: number;
  limit: number;
  /** quantos achados graves tem esta revisão, e se já voltaram ao Co-Dev */
  serious: number;
  returned: boolean;
  /** os outros achados e a issue de cada um (`null`: por abrir) */
  others: Array<{ finding: string; key: string | null }>;
}

/** O que o backend fez com uma devolução: `message` é o que a sessão aberta (`session`) recebe. */
export interface SentBack {
  key: string;
  round: number;
  limit: number;
  blocked: boolean;
  session: string | null;
  message: string | null;
}

export interface FindingIssue {
  finding: string;
  key: string;
  created: boolean;
}

export interface Integrated {
  key: string;
  target: string;
  commit: string;
  snapshot: number;
  state: string;
  session: string | null;
  worktreeRemoved: boolean;
  worktreeKept: string[];
}

/** Um passo de uma revisão a correr. */
export interface ReviewEvent {
  root: string;
  /** o projecto do workspace em que a issue está (vazio: a raiz) */
  project: string;
  key: string;
  review: number;
  stage: string;
  name: string | null;
  index: number | null;
  passed: boolean | null;
  tool: string | null;
  state: string | null;
}

/* ───── estreitar ───── */

type O = Record<string, unknown>;
const obj = (v: unknown): O | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as O) : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strOr = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const numOr = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const list = <T>(v: unknown, f: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null) : []);

const parseCondition = (v: unknown): Condition => {
  const o = obj(v);
  return { ok: o?.ok === true, code: str(o?.code) || "unknown", items: strs(o?.items) };
};

const parseTips = (v: unknown): Tips | null => {
  const o = obj(v);
  if (!o || !str(o.target) || !str(o.branch)) return null;
  return { target: str(o.target), base: str(o.base), branch: str(o.branch), head: str(o.head) };
};

const parseCheck = (v: unknown): Check | null => {
  const o = obj(v);
  return o && str(o.name) ? { name: str(o.name), command: str(o.command) } : null;
};

const parseRun = (v: unknown): CheckRun | null => {
  const o = obj(v);
  if (!o || !str(o.name)) return null;
  return { name: str(o.name), command: str(o.command), exit: numOr(o.exit), passed: o.passed === true, tail: str(o.tail), ms: num(o.ms), timedOut: o.timedOut === true };
};

const parseEvidence = (v: unknown): Evidence | null => {
  const o = obj(v);
  return o && str(o.kind) && str(o.ref) ? { kind: str(o.kind), ref: str(o.ref), lines: strOr(o.lines), detail: strOr(o.detail) } : null;
};

const parseVerdict = (v: unknown): Verdict | null => {
  const o = obj(v);
  if (!o || !str(o.overall)) return null;
  return {
    overall: str(o.overall),
    summary: str(o.summary),
    criteria: list(o.criteria, (c) => {
      const x = obj(c);
      return x && typeof x.index === "number"
        ? { index: x.index, text: str(x.text), status: str(x.status), evidence: list(x.evidence, parseEvidence), note: str(x.note) }
        : null;
    }),
    security: list(o.security, (f) => {
      const x = obj(f);
      return x && str(x.file)
        ? { severity: str(x.severity), category: str(x.category), file: str(x.file), lines: str(x.lines), issue: str(x.issue), fix: str(x.fix) }
        : null;
    }),
    findings: Array.isArray(o.findings)
      ? list(o.findings, (f) => {
          const x = obj(f);
          return x && str(x.file)
            ? { severity: str(x.severity), kind: str(x.kind), file: str(x.file), lines: str(x.lines), issue: str(x.issue), scenario: str(x.scenario), fix: str(x.fix) }
            : null;
        })
      : null,
  };
};

const parseSecFinding = (v: unknown): SecFinding | null => {
  const o = obj(v);
  return o && str(o.key)
    ? { key: str(o.key), source: str(o.source), rule: str(o.rule), category: str(o.category), severity: str(o.severity), file: str(o.file), line: numOr(o.line), message: str(o.message), fix: str(o.fix) }
    : null;
};

const parseSecurity = (v: unknown): SecurityScan | null => {
  const o = obj(v);
  if (!o) return null;
  return {
    findings: list(o.findings, parseSecFinding),
    tools: list(o.tools, (t) => {
      const x = obj(t);
      return x && str(x.name) ? { name: str(x.name), status: str(x.status), required: x.required === true, detail: str(x.detail) } : null;
    }),
    files: num(o.files),
    lines: num(o.lines),
  };
};

export const parseAcceptedRisk = (v: unknown): AcceptedRisk | null => {
  const o = obj(v);
  return o && typeof o.id === "number" && str(o.key)
    ? { id: o.id, key: str(o.key), label: str(o.label), reason: str(o.reason), actor: str(o.actor), at: num(o.at), expires: num(o.expires) }
    : null;
};

export function parseReview(v: unknown): Review | null {
  const o = obj(v);
  const tips = parseTips(o?.tips);
  if (!o || !tips || typeof o.id !== "number") return null;
  const scan = obj(o.scan);
  return {
    id: o.id,
    key: str(o.key),
    tips,
    candidate: str(o.candidate),
    tree: str(o.tree),
    criteria: strs(o.criteria),
    required: list(o.required, parseCheck),
    checks: list(o.checks, parseRun),
    archRules: o.archRules === true,
    arch: list(o.arch, (a) => {
      const x = obj(a);
      return x ? { rule: str(x.rule), message: str(x.message), path: str(x.path), line: numOr(x.line) } : null;
    }),
    spec: list(o.spec, (a) => {
      const x = obj(a);
      return x ? { code: str(x.code), subject: str(x.subject), detail: str(x.detail) } : null;
    }),
    conflicts: strs(o.conflicts),
    security: parseSecurity(o.security),
    scanFindings: scan && Array.isArray(scan.findings) ? scan.findings.length : null,
    verdict: parseVerdict(o.verdict),
    person: parsePersonReview(o.person),
    reviewer: strOr(o.reviewer),
    tokensIn: num(o.tokensIn),
    tokensOut: num(o.tokensOut),
    state: str(o.state),
    error: strOr(o.error),
    actor: str(o.actor),
    created: num(o.created),
    updated: num(o.updated),
  };
}

export function parseState(v: unknown): ReviewState | null {
  const o = obj(v);
  const g = obj(o?.gate);
  if (!o || !str(o.key) || !g) return null;
  return {
    key: str(o.key),
    title: str(o.title),
    review: parseReview(o.review),
    running: o.running === true,
    tips: parseTips(o.tips),
    tipsError: strOr(o.tipsError),
    ahead: num(o.ahead),
    checks: list(o.checks, parseCheck),
    criteria: strs(o.criteria),
    // a gate that does not parse never opens: every condition false
    gate: { checks: parseCondition(g.checks), reviewer: parseCondition(g.reviewer), functional: parseCondition(g.functional), ok: g.ok === true },
    accepted: list(o.accepted, parseAcceptedRisk),
    request: strOr(o.request),
    requestBlocked: strOr(o.requestBlocked),
    integrate: strOr(o.integrate),
    uncommitted: strs(o.uncommitted),
    session: strOr(o.session),
    followUp: parseFollowUp(o.followUp),
    reviewer: parseReviewerSwitch(o.reviewer) ?? { on: true, project: null, sprint: null },
  };
}

export function parsePersonReview(v: unknown): PersonReview | null {
  const o = obj(v);
  return o && str(o.by) ? { by: str(o.by), at: num(o.at), approved: o.approved === true, note: str(o.note) } : null;
}

const parseChoice = (v: unknown): ReviewerChoice | null => {
  const o = obj(v);
  return o && typeof o.on === "boolean" ? { on: o.on, by: str(o.by), at: num(o.at), reason: str(o.reason) } : null;
};

export function parseReviewerSwitch(v: unknown): ReviewerSwitch | null {
  const o = obj(v);
  if (!o || typeof o.on !== "boolean") return null;
  const sp = obj(o.sprint);
  return { on: o.on, project: parseChoice(o.project), sprint: sp && str(sp.id) ? { id: str(sp.id), name: str(sp.name), own: parseChoice(sp.own) } : null };
}

function parseFollowUp(v: unknown): FollowUp | null {
  const o = obj(v);
  if (!o) return null;
  const others = list(o.others, (x) => (Array.isArray(x) && typeof x[0] === "string" ? { finding: x[0], key: strOr(x[1]) } : null));
  // sem um «não» explícito, conta como já devolvida: o painel nunca oferece mais do que o backend
  return { rounds: num(o.rounds), limit: num(o.limit), serious: num(o.serious), returned: o.returned !== false, others };
}

export function parseSentBack(v: unknown): SentBack | null {
  const o = obj(v);
  if (!o || !str(o.key) || typeof o.round !== "number") return null;
  return { key: str(o.key), round: o.round, limit: num(o.limit), blocked: o.blocked === true, session: strOr(o.session), message: strOr(o.message) };
}

export const parseFindingIssues = (v: unknown): FindingIssue[] =>
  list(v, (x) => {
    const o = obj(x);
    return o && str(o.key) ? { finding: str(o.finding), key: str(o.key), created: o.created === true } : null;
  });

export function parseIntegrated(v: unknown): Integrated | null {
  const o = obj(v);
  if (!o || !str(o.commit) || !str(o.key)) return null;
  return {
    key: str(o.key),
    target: str(o.target),
    commit: str(o.commit),
    snapshot: num(o.snapshot),
    state: str(o.state),
    session: strOr(o.session),
    worktreeRemoved: o.worktreeRemoved === true,
    worktreeKept: strs(o.worktreeKept),
  };
}

export function parseEvent(v: unknown): ReviewEvent | null {
  const o = obj(v);
  if (!o || !str(o.key) || !str(o.stage)) return null;
  return {
    root: str(o.root),
    project: str(o.project),
    key: str(o.key),
    review: num(o.review),
    stage: str(o.stage),
    name: strOr(o.name),
    index: numOr(o.index),
    passed: typeof o.passed === "boolean" ? o.passed : null,
    tool: strOr(o.tool),
    state: strOr(o.state),
  };
}

/* ───── o que o painel mostra ───── */

/** As três condições pela ordem da regra. */
export const conditions = (g: Gate): Array<{ id: ConditionId; c: Condition }> => [
  { id: "checks", c: g.checks },
  { id: "reviewer", c: g.reviewer },
  { id: "functional", c: g.functional },
];

/** Porque é que «Integrate» está desligado: as condições que não valem (vazio: pode integrar — e só se o
 *  backend também deu o comando). */
export const blockers = (s: ReviewState): Array<{ id: ConditionId; c: Condition }> => conditions(s.gate).filter((x) => !x.c.ok);

/** O botão «Integrate» acende só com a porta aberta E o comando do backend. */
export const canIntegrate = (s: ReviewState): boolean => s.gate.ok && !!s.integrate && blockers(s).length === 0 && !s.running;

/** A evidência como uma linha: `src/pay.rs:12-30`, `test pays_a_cart`, `output tests — «ok»`. */
export function evidenceText(e: Evidence): string {
  if (e.kind === "file") return e.lines ? `${e.ref}:${e.lines}` : e.ref;
  if (e.kind === "test") return `test ${e.ref}`;
  return `output ${e.ref}${e.detail ? ` — «${e.detail}»` : ""}`;
}

/** Abreviatura de um commit. */
export const short = (sha: string): string => sha.slice(0, 8);

/** A revisão tem verificações a mostrar com o seu estado (corrida ou à espera, durante uma revisão a correr). */
export function checkRows(s: ReviewState): Array<{ name: string; command: string; run: CheckRun | null }> {
  const r = s.review;
  const required = r && r.required.length ? r.required : s.checks;
  return required.map((c) => ({ name: c.name, command: c.command, run: r?.checks.find((x) => x.name === c.name && x.command === c.command) ?? null }));
}

/** S4a: the analysis' findings as the panel lists them — the high ones first — each with whether it blocks
 *  (high and not accepted) and the accepted risk that covers it. */
export function securityRows(s: ReviewState): Array<{ f: SecFinding; blocks: boolean; accepted: AcceptedRisk | null }> {
  const scan = s.review?.security;
  if (!scan) return [];
  const rank = (x: string): number => (x === "high" ? 0 : x === "medium" ? 1 : 2);
  return [...scan.findings]
    .sort((a, b) => rank(a.severity) - rank(b.severity))
    .map((f) => {
      const accepted = s.accepted.find((r) => r.key === f.key) ?? null;
      return { f, blocks: f.severity === "high" && !accepted, accepted };
    });
}

/** S4a: how a finding is named (`A05 app/db.py:2 py-sql`), the same text as the Rust `label()`. */
export const secLabel = (f: SecFinding): string => `${f.category} ${f.file}${f.line !== null ? `:${f.line}` : ""} ${f.rule}`;
