/* ═════════ Co-Dev — domínio: o arranque de um projecto que nasceu de um pedido (ADR-0024 N5) ═════════
   Entre o Project criado e a primeira issue há cinco condições, que o Rust confere (`codev_project_phase`, campo `start`).
   Aqui estreita-se a resposta e diz-se que acções resolvem a primeira que falta. Puro. */

export const START_STEPS = ["stack", "skeleton", "checks", "commit", "passed"] as const;
export type StartStep = (typeof START_STEPS)[number];
export interface StartCheck { name: string; command: string }

export interface Start {
  /** o que falta, pela ordem em que se resolve */
  missing: StartStep[];
  decisions: Array<{ id: string; title: string; path: string }>;
  templates: Array<{ id: string; name: string }>;
  /** a issue do esqueleto, a única que pode começar */
  skeleton: string | null;
  /** as verificações do Project, ou as propostas enquanto ele não tem nenhuma */
  checks: StartCheck[];
  failed: { name: string; tail: string } | null;
  /** há regras de arquitectura (`.dxtutor/architecture.toml`)? */
  rules: boolean;
}

/** O que um modelo de esqueleto escreve (ou escreveu) na pasta. */
export interface FromTemplate { writes: string[]; keeps: string[]; install: string | null; problem: string | null }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj) : []);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function asStart(v: unknown): Start | null {
  const r = obj(v);
  const missing = START_STEPS.filter((s) => strs(r.missing).includes(s));
  if (!missing.length) return null;
  const f = obj(r.failed);
  return {
    missing,
    decisions: list(r.decisions).map((d) => ({ id: str(d.id), title: str(d.title), path: str(d.path) })).filter((d) => d.path),
    templates: list(r.templates).map((t) => ({ id: str(t.id), name: str(t.name) })).filter((t) => t.id),
    skeleton: str(r.skeleton) || null,
    checks: list(r.checks).map((c) => ({ name: str(c.name), command: str(c.command) })).filter((c) => c.command),
    failed: f.name ? { name: str(f.name), tail: str(f.tail) } : null,
    rules: r.rules === true,
  };
}

export const asFromTemplate = (v: unknown): FromTemplate => {
  const r = obj(v);
  return { writes: strs(r.writes), keeps: strs(r.keeps), install: str(r.install) || null, problem: str(r.problem) || null };
};

/** O que os botões fazem; o valor (um caminho, um modelo, uma chave) vai a seguir aos dois pontos. */
export type StartAction = "accept" | "propose" | "template" | "issue" | "work" | "checks" | "commit" | "run" | "again";

/** As acções que resolvem a primeira condição que falta. */
export function startActions(s: Start): Array<{ act: StartAction; arg: string; label: string }> {
  const a = (act: StartAction, arg = "", label = ""): { act: StartAction; arg: string; label: string } => ({ act, arg, label });
  switch (s.missing[0]) {
    case "stack": return [...s.decisions.map((d) => a("accept", d.path, `${d.id} · ${d.title}`)), a("propose")];
    case "skeleton": return [...s.templates.map((t) => a("template", t.id, t.name)), s.skeleton ? a("work", s.skeleton, s.skeleton) : a("issue")];
    case "checks": return s.checks.length ? [a("checks")] : s.skeleton ? [a("work", s.skeleton, s.skeleton)] : [a("issue")];
    case "commit": return [a("commit")];
    default: return [a("run")];
  }
}
