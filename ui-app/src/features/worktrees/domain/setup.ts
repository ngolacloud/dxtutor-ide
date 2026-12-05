/* ═════════ feature `worktrees` — domínio: o setup de uma worktree nova ═════════
   O que cada worktree nova de um repositório recebe da árvore principal além do checkout (fase 5a): caminhos a
   LIGAR (`node_modules`, um venv) e ficheiros a COPIAR (`.env`). As regras são do Rust (`tutor_eval::gitwork::setup`);
   aqui só a forma do que o backend devolve e o texto do editor (um caminho por linha).
   PURO: sem DOM, sem `window`. */

export interface SetupStep {
  /** `exclude` = a linha ancorada no `info/exclude` que mantém uma ligação ignorada */
  kind: "link" | "copy" | "exclude";
  path: string;
}

export interface SetupSkipped {
  kind: string;
  path: string;
  /** `missing`, `not_ignored`, `not_a_file`, `too_big`, `no_links` */
  reason: string;
}

export interface SetupState {
  repo: string;
  /** o topo da árvore principal: os caminhos são relativos a ele */
  top: string;
  setup: { link: string[]; copy: string[] };
  steps: SetupStep[];
  skipped: SetupSkipped[];
}

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function parseState(raw: unknown): SetupState | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.repo !== "string" || typeof o.top !== "string") return null;
  const s = (o.setup ?? {}) as Record<string, unknown>;
  const steps = (Array.isArray(o.steps) ? o.steps : []).flatMap((x): SetupStep[] => {
    const e = x as Record<string, unknown>;
    return (e.kind === "link" || e.kind === "copy" || e.kind === "exclude") && typeof e.path === "string" ? [{ kind: e.kind, path: e.path }] : [];
  });
  const skipped = (Array.isArray(o.skipped) ? o.skipped : []).flatMap((x): SetupSkipped[] => {
    const e = x as Record<string, unknown>;
    return typeof e.path === "string" && typeof e.reason === "string" ? [{ kind: String(e.kind ?? ""), path: e.path, reason: e.reason }] : [];
  });
  return { repo: o.repo, top: o.top, setup: { link: strs(s.link), copy: strs(s.copy) }, steps, skipped };
}

/** O texto do editor → os caminhos: um por linha; linhas vazias e comentários (`#`) não contam. */
export function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

/** As ligações e cópias que uma worktree nova faria agora (sem as linhas do `info/exclude`). */
export const visibleSteps = (s: SetupState): SetupStep[] => s.steps.filter((x) => x.kind !== "exclude");
