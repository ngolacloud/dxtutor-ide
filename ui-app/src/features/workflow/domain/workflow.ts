/* ═════════ feature `workflow` — domínio (ADR-0022) ═════════
   O desenho que os agentes seguem (`.dxtutor/workflow.json`; as regras estão no Rust, `tutor_board::project::workflow`):
   aqui lê-se o que o backend manda, muda-se um passo e calcula-se o desenho. Puro. */

export const STEP_KINDS = ["specify", "sprint", "code", "pair", "verify", "review", "integrate", "person", "end"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const ISSUE_KINDS = ["story", "task", "bug", "spike"] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];
export type On = "success" | "rejected" | "blocked";

export interface Step { id: string; kind: StepKind; title: string; note?: string; count?: number; returns?: number }
export interface Link { from: string; to: string; on: On }
export interface Workflow { id: string; name: string; description?: string; kinds?: string[]; steps: Step[]; links: Link[] }
export interface WorkflowFile { version: number; default: string; workflows: Workflow[] }
export interface Simulation { id: string; path: string[]; enters: string[]; waits: number; stops: string[] }
export interface Loaded {
  file: WorkflowFile;
  /** `null`: ainda não há ficheiro */
  hash: string | null;
  /** os agentes seguem-no */
  on: boolean;
  problems: string[];
  simulations: Simulation[];
  templates: WorkflowFile;
  /** o ficheiro existe e não se consegue ler */
  error: string | null;
}
export interface Proposal { file: WorkflowFile; simulations: Simulation[] }

/** O evento `workflow://proposal`, já validado pelo backend: só se confirma que é um desenho. */
export function parseProposal(raw: unknown): Proposal | null {
  const p = raw as Partial<Proposal> | null;
  return p && Array.isArray(p.file?.workflows) && p.file.workflows.length ? { file: p.file, simulations: p.simulations ?? [] } : null;
}

const next = (w: Workflow, id: string, on: On): string | undefined => w.links.find((l) => l.from === id && l.on === on)?.to;

function reached(w: Workflow, from: string): number {
  const seen = new Set([from]);
  for (const at of seen) for (const l of w.links) if (l.from === at) seen.add(l.to);
  return seen.size;
}

/** Os passos por ordem, quando tudo corre bem. Começa no que chega a todos (só uma recusa pode voltar a ele). */
export function mainPath(w: Workflow): Step[] {
  const out: Step[] = [];
  let at = w.steps.find((s) => !w.links.some((l) => l.to === s.id && l.on !== "rejected") && reached(w, s.id) === w.steps.length);
  while (at && !out.includes(at)) {
    out.push(at);
    const to = next(w, at.id, "success");
    at = w.steps.find((s) => s.id === to);
  }
  return out;
}

const RETURNS = 2;
/** O que cada tipo de passo pode levar. */
export const hasCount = (k: StepKind): boolean => k === "code" || k === "sprint";
export const hasReturns = (k: StepKind): boolean => k === "verify" || k === "review";
export const MAX_RETURNS = RETURNS;
export const maxCount = (k: StepKind): number => (k === "code" ? 8 : 50);

export const patchStep = (w: Workflow, id: string, p: Partial<Step>): Workflow => ({ ...w, steps: w.steps.map((s) => (s.id === id ? { ...s, ...p } : s)) });

/** Um passo novo entre `id` e o que vinha a seguir. Um que julga (verificar, rever, a pessoa) manda o recusado ao
 *  último código antes dele. */
export function addAfter(w: Workflow, id: string, kind: StepKind, title: string): Workflow {
  let n = 1;
  while (w.steps.some((s) => s.id === `${kind}-${n}`)) n++;
  const step: Step = { id: `${kind}-${n}`, kind, title, ...(hasReturns(kind) ? { returns: RETURNS } : {}) };
  const path = mainPath(w);
  const at = w.steps.findIndex((s) => s.id === id);
  const back = path.slice(0, path.findIndex((s) => s.id === id) + 1).reverse().find((s) => s.kind === "code" || s.kind === "pair");
  const links = w.links.map((l) => (l.from === id && l.on === "success" ? { ...l, from: step.id } : l));
  links.push({ from: id, to: step.id, on: "success" });
  if (back && (hasReturns(kind) || kind === "person")) links.push({ from: step.id, to: back.id, on: "rejected" });
  return { ...w, steps: [...w.steps.slice(0, at + 1), step, ...w.steps.slice(at + 1)], links };
}

/** Tira um passo: quem chegava a ele passa a chegar ao que vinha depois. */
export function removeStep(w: Workflow, id: string): Workflow {
  const to = next(w, id, "success");
  return {
    ...w,
    steps: w.steps.filter((s) => s.id !== id),
    links: w.links
      .filter((l) => l.from !== id)
      .flatMap((l) => (l.to !== id ? [l] : to && to !== l.from ? [{ ...l, to }] : [])),
  };
}

/** Um tipo de issue é de um só workflow: dá-lo a um tira-o aos outros. */
export const setKind = (f: WorkflowFile, id: string, kind: string, on: boolean): WorkflowFile => ({
  ...f,
  workflows: f.workflows.map((w) => {
    const kinds = (w.kinds ?? []).filter((k) => k !== kind);
    return { ...w, kinds: w.id === id && on ? [...kinds, kind] : kinds };
  }),
});

export interface Box { step: Step; x: number; y: number }
export interface Arrow { d: string; on: On }
export interface Drawing { boxes: Box[]; arrows: Arrow[]; width: number; height: number }
export const BOX = { w: 142, h: 58, gap: 30 };
const PAD = 14;
const LANE = 16;

/** O desenho: o caminho feliz em linha; as recusas voltam por baixo, cada uma na sua linha; o que está fora do caminho
 *  fica numa segunda fila. */
export function layout(w: Workflow): Drawing {
  const main = mainPath(w);
  const others = w.steps.filter((s) => !main.includes(s));
  const x = (i: number): number => PAD + i * (BOX.w + BOX.gap);
  const lines = w.links.filter((l) => !(l.on === "success" && main.findIndex((s) => s.id === l.to) === main.findIndex((s) => s.id === l.from) + 1 && main.some((s) => s.id === l.from)));
  const floor = PAD + BOX.h + LANE * (lines.length + 1);
  const boxes: Box[] = [...main.map((step, i) => ({ step, x: x(i), y: PAD })), ...others.map((step, i) => ({ step, x: x(i), y: floor }))];
  const at = new Map(boxes.map((b) => [b.step.id, b]));
  const arrows: Arrow[] = [];
  for (const l of w.links) {
    const a = at.get(l.from), b = at.get(l.to);
    if (!a || !b) continue;
    const lane = lines.indexOf(l);
    if (lane < 0) { arrows.push({ on: l.on, d: `M${a.x + BOX.w} ${a.y + BOX.h / 2}H${b.x - 2}` }); continue; }
    // each line leaves and arrives at its own point, so two of them never lie one over the other
    const off = (lane % 5) * 10 - 20;
    const y = PAD + BOX.h + LANE * (lane + 1);
    const from = a.y === PAD ? a.y + BOX.h : a.y, to = b.y === PAD ? b.y + BOX.h + 2 : b.y - 2;
    arrows.push({ on: l.on, d: `M${a.x + BOX.w / 2 + off + 5} ${from}V${y}H${b.x + BOX.w / 2 + off}V${to}` });
  }
  return { boxes, arrows, width: x(Math.max(main.length, others.length)) - BOX.gap + PAD, height: others.length ? floor + BOX.h + PAD : floor };
}
