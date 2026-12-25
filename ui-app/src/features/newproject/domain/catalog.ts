/* ═════════ feature `newproject` — domínio: o catálogo do New Project e o que o backend responde ═════════
   Os templates são os do Delonix (`delonix init -t`), embutidos pelo crate `tutor-scaffold`; as regras (nome,
   versão, tokens, segredos, git) são do Rust. Aqui só se estreitam as respostas, se agrupam os cartões e se
   antecipa a regra do nome (o backend volta a verificá-la). Puro. */

export type Group = "golden" | "language" | "framework" | "server" | "app" | "other";
export const GROUPS: Group[] = ["golden", "language", "framework", "server", "app", "other"];

export interface Template {
  id: string;
  name: string;
  group: Group;
  language: string;
  icon: string;
  summary: string;
  /** a versão por omissão (`""`: o template não tem) */
  version: string;
  /** as versões com que é validado (vazio: qualquer versão simples) */
  versions: string[];
  port: string;
  tlsPort: string | null;
  health: string;
  files: number;
  /** o comando que instala as dependências (`pnpm install`), quando o template as tem */
  install: string | null;
  /** um golden path (ADR-0015 O7): os ficheiros dizem o repositório, por isso pede o dono dele no GitHub */
  needsOwner: boolean;
}

export interface Plan {
  dir: string;
  template: string;
  version: string;
  files: number;
  port: string;
  tlsPort: string | null;
  /** o que acontece, em palavras (o diálogo de aprovação mostra-o e o registo guarda-o) */
  command: string;
  /** o comando exacto que instala as dependências, quando se instalam */
  install: string | null;
  /** o programa dele não está no PATH: a fase salta, com o comando */
  installMissing: boolean;
}

export type DepsOutcome =
  | { kind: "none" }
  | { kind: "installed"; command: string }
  | { kind: "skipped"; command: string }
  | { kind: "missing"; command: string }
  | { kind: "failed"; command: string; detail: string };

/** As fases da criação, pela ordem (`open` é da UI: abrir a pasta como workspace). */
export type PhaseId = "files" | "secrets" | "install" | "git" | "open";
export const PHASES: PhaseId[] = ["files", "secrets", "install", "git", "open"];
export type PhaseState = "pending" | "running" | "ok" | "skipped" | "failed";
export interface Phase {
  id: PhaseId;
  state: PhaseState;
  detail: string | null;
}
export const freshPhases = (): Phase[] => PHASES.map((id) => ({ id, state: "pending", detail: null }));

/** Um evento do backend: uma fase (`scaffold://progress`) ou uma linha da instalação (`scaffold://output`). */
export type ScaffoldEvent = { kind: "phase"; dir: string; phase: PhaseId; state: PhaseState; detail: string | null } | { kind: "line"; dir: string; line: string };

export type LockOutcome =
  | { kind: "none" }
  | { kind: "generated"; file: string }
  | { kind: "missing"; file: string; command: string }
  | { kind: "failed"; file: string; command: string; detail: string };

export type GitOutcome = { kind: "committed" } | { kind: "inside_repository" } | { kind: "needs_author" } | { kind: "failed"; detail: string };

export interface Created {
  dir: string;
  template: string;
  version: string;
  files: number;
  port: string;
  health: string;
  tlsPort: string | null;
  deps: DepsOutcome;
  lock: LockOutcome;
  git: GitOutcome;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const optStr = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function parseTemplates(v: unknown): Template[] {
  if (!Array.isArray(v)) return [];
  return v.filter(obj).filter((t) => str(t.id)).map((t) => ({
    id: str(t.id),
    name: str(t.name) || str(t.id),
    group: (GROUPS as string[]).includes(str(t.group)) ? (t.group as Group) : "other",
    language: str(t.language),
    icon: str(t.icon) || "📦",
    summary: str(t.summary),
    version: str(t.version),
    versions: Array.isArray(t.versions) ? t.versions.filter((x): x is string => typeof x === "string") : [],
    port: str(t.port),
    tlsPort: optStr(t.tlsPort),
    health: str(t.health),
    files: num(t.files),
    install: optStr(t.install),
    needsOwner: t.needsOwner === true,
  }));
}

/** Os cartões por grupo, pela ordem do diálogo (os grupos vazios não aparecem). */
export function byGroup(ts: Template[]): Array<{ group: Group; items: Template[] }> {
  return GROUPS.map((group) => ({ group, items: ts.filter((t) => t.group === group) })).filter((g) => g.items.length);
}

/** A regra do nome (a do Delonix: uma etiqueta DNS, porque vira nome de contentor, tag de imagem e de pacote). */
export function nameProblem(name: string): "empty" | "shape" | null {
  if (!name) return "empty";
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(name) ? null : "shape";
}

/** O dono de um repositório do GitHub (a regra é a do backend, que a volta a verificar). */
export function ownerProblem(owner: string): "empty" | "shape" | null {
  if (!owner) return "empty";
  return /^[a-z0-9]([a-z0-9_-]{0,37}[a-z0-9_])?$/i.test(owner) ? null : "shape";
}

/** O nome válido mais próximo. */
export function slug(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63).replace(/-+$/, "");
  return s || "app";
}

/** A pasta-mãe de um caminho (a da pasta aberta é a sugestão para o projecto novo). */
export function parentOf(path: string): string {
  const p = path.replace(/\/+$/, "");
  const i = p.lastIndexOf("/");
  return i > 0 ? p.slice(0, i) : "/";
}

export const joinPath = (parent: string, name: string): string => `${parent.replace(/\/+$/, "")}/${name}`;

export function parsePlan(v: unknown): Plan | null {
  if (!obj(v) || !str(v.dir) || !str(v.command)) return null;
  return { dir: str(v.dir), template: str(v.template), version: str(v.version), files: num(v.files), port: str(v.port), tlsPort: optStr(v.tlsPort), command: str(v.command), install: optStr(v.install), installMissing: v.installMissing === true };
}

function parseDeps(v: unknown): DepsOutcome {
  if (!obj(v)) return { kind: "none" };
  if (v.kind === "installed" || v.kind === "skipped" || v.kind === "missing") return { kind: v.kind, command: str(v.command) };
  if (v.kind === "failed") return { kind: "failed", command: str(v.command), detail: str(v.detail) };
  return { kind: "none" };
}

const PHASE_STATES: PhaseState[] = ["running", "ok", "skipped", "failed"];

/** Um evento do backend, estreitado (`null`: não é um). */
export function parseEvent(name: "progress" | "output", v: unknown): ScaffoldEvent | null {
  if (!obj(v) || !str(v.dir)) return null;
  if (name === "output") return typeof v.line === "string" ? { kind: "line", dir: str(v.dir), line: v.line } : null;
  const phase = str(v.phase) as PhaseId, state = str(v.state) as PhaseState;
  if (!PHASES.includes(phase) || !PHASE_STATES.includes(state)) return null;
  return { kind: "phase", dir: str(v.dir), phase, state, detail: optStr(v.detail) };
}

/** As fases com um evento aplicado. */
export const applyPhase = (ps: Phase[], id: PhaseId, state: PhaseState, detail: string | null): Phase[] =>
  ps.map((p) => (p.id === id ? { id, state, detail: detail ?? (state === "running" ? null : p.detail) } : p));

function parseLock(v: unknown): LockOutcome {
  if (!obj(v)) return { kind: "none" };
  if (v.kind === "generated") return { kind: "generated", file: str(v.file) };
  if (v.kind === "missing") return { kind: "missing", file: str(v.file), command: str(v.command) };
  if (v.kind === "failed") return { kind: "failed", file: str(v.file), command: str(v.command), detail: str(v.detail) };
  return { kind: "none" };
}

function parseGit(v: unknown): GitOutcome {
  if (!obj(v)) return { kind: "failed", detail: "" };
  if (v.kind === "committed" || v.kind === "inside_repository" || v.kind === "needs_author") return { kind: v.kind };
  return { kind: "failed", detail: str(v.detail) };
}

export function parseCreated(v: unknown): Created | null {
  if (!obj(v) || !str(v.dir)) return null;
  return { dir: str(v.dir), template: str(v.template), version: str(v.version), files: num(v.files), port: str(v.port), health: str(v.health), tlsPort: optStr(v.tlsPort), deps: parseDeps(v.deps), lock: parseLock(v.lock), git: parseGit(v.git) };
}
