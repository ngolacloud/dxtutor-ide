/* ═════════ feature `newproject` — caso de uso: o diálogo New Project ═════════
   Escolher um template (linguagem, framework, servidor ou aplicação), dar-lhe um nome, a pasta-mãe e a versão,
   e criar: o backend diz onde fica e o que acontece (`project_new_plan`), o humano aprova no diálogo partilhado,
   o backend cria (auditado) e a pasta abre-se logo como workspace. Enquanto cria, cada fase (ficheiros, segredos,
   dependências, git, abrir) e a saída da instalação chegam por eventos e a vista mostra-as. Sem DOM, sem window. */

import { applyPhase, freshPhases, nameProblem, ownerProblem, parseCreated, parseEvent, parsePlan, parseTemplates, slug, type Created, type Phase, type Template } from "../domain/catalog";
import type { HumanPort, NewProjectCopy, ScaffoldPort, WorkspacePort } from "./ports";

export interface NewProjectState {
  open: boolean;
  step: "pick" | "form" | "busy" | "done";
  templates: Template[] | null;
  loading: boolean;
  error: string | null;
  selected: Template | null;
  name: string;
  parent: string;
  version: string;
  /** o dono do repositório no GitHub (só num golden path) */
  owner: string;
  /** instalar as dependências (o template tem um comando para isso) */
  install: boolean;
  /** as fases da criação em curso (ou da última) */
  phases: Phase[];
  /** a saída da instalação (as últimas linhas) */
  log: string[];
  result: Created | null;
}

/** Quantas linhas da instalação se guardam. */
export const LOG_LINES = 400;

export interface NewProjectDeps {
  scaffold: ScaffoldPort;
  workspace: WorkspacePort;
  human: HumanPort;
  copy: NewProjectCopy;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : typeof e === "string" ? e : String(e));

export function makeNewProject(deps: NewProjectDeps) {
  let st: NewProjectState = { open: false, step: "pick", templates: null, loading: false, error: null, selected: null, name: "", parent: "", version: "", owner: "", install: true, phases: freshPhases(), log: [], result: null };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<NewProjectState>): void => {
    st = { ...st, ...patch };
    listeners.forEach((f) => f());
  };

  async function load(): Promise<void> {
    set({ loading: true, error: null });
    try {
      set({ templates: parseTemplates(await deps.scaffold.templates()), loading: false });
    } catch (e: unknown) {
      set({ loading: false, error: message(e) });
    }
  }

  return {
    state: (): NewProjectState => st,
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    /** Abre o diálogo na escolha do template. */
    open(): void {
      if (!deps.scaffold.available()) {
        set({ open: true, step: "pick", error: deps.copy("needsDesktop") });
        return;
      }
      set({ open: true, step: "pick", error: null, result: null, parent: st.parent || deps.workspace.defaultParent() || "" });
      if (!st.templates && !st.loading) void load();
    },
    close(): void {
      if (st.step !== "busy") set({ open: false });
    },
    pick(id: string): void {
      const t = st.templates?.find((x) => x.id === id);
      if (!t) return;
      set({ selected: t, step: "form", version: t.version, name: st.name || slug(`${t.id}-app`), install: true, error: null });
    },
    back(): void {
      if (st.step === "form") set({ step: "pick", error: null });
    },
    /** O nome enquanto se escreve (sem redesenhar: devolve o problema para a vista o mostrar). */
    setName(v: string): ReturnType<typeof nameProblem> {
      st = { ...st, name: v.trim() };
      return nameProblem(st.name);
    },
    setParent(v: string): void {
      st = { ...st, parent: v.trim() };
    },
    /** Como o nome: enquanto se escreve, sem redesenhar. */
    setOwner(v: string): ReturnType<typeof ownerProblem> {
      st = { ...st, owner: v.trim() };
      return ownerProblem(st.owner);
    },
    setVersion(v: string): void {
      st = { ...st, version: v };
    },
    setInstall(on: boolean): void {
      set({ install: on });
    },
    async chooseParent(): Promise<void> {
      const p = await deps.workspace.pickFolder();
      if (p) set({ parent: p });
    },
    /** Plano → aprovação → criação (as fases e a saída chegam por eventos) → a pasta abre-se como workspace. */
    async create(): Promise<boolean> {
      const t = st.selected;
      if (!t || st.step !== "form") return false;
      if (nameProblem(st.name) || !st.parent || (t.needsOwner && ownerProblem(st.owner))) {
        set({});
        return false;
      }
      const version = t.version ? st.version || t.version : null;
      const install = st.install && !!t.install;
      const owner = t.needsOwner ? st.owner : null;
      let off: (() => void) | null = null;
      let started = false;
      try {
        const plan = parsePlan(await deps.scaffold.plan(st.parent, st.name, t.id, version, install, owner));
        if (!plan) throw new Error(deps.copy("badResponse"));
        const list = plan.install ? { heading: deps.copy(plan.installMissing ? "approveInstallMissing" : "approveInstall"), items: [plan.install] } : undefined;
        const d = await deps.human.approve({ title: deps.copy("approveTitle", { name: st.name, template: t.name }), command: plan.command, scope: plan.dir, list });
        if (!d.approved) return false;
        set({ step: "busy", error: null, phases: freshPhases(), log: [], result: null });
        started = true;
        // só os eventos DESTA criação (pela pasta)
        off = deps.scaffold.onEvent((name, payload) => {
          const ev = parseEvent(name, payload);
          if (!ev || ev.dir !== plan.dir) return;
          if (ev.kind === "line") {
            const log = st.log.length >= LOG_LINES ? [...st.log.slice(1 - LOG_LINES), ev.line] : [...st.log, ev.line];
            set({ log });
          } else set({ phases: applyPhase(st.phases, ev.phase, ev.state, ev.detail) });
        });
        const made = parseCreated(await deps.scaffold.create(st.parent, st.name, t.id, version, install, owner));
        if (!made) throw new Error(deps.copy("badResponse"));
        set({ result: made, phases: applyPhase(st.phases, "open", "running", null) });
        await deps.workspace.open(made.dir);
        set({ step: "done", phases: applyPhase(st.phases, "open", "ok", null) });
        return true;
      } catch (e: unknown) {
        // um erro a meio da criação deixa à vista as fases e a saída; antes dela, volta ao formulário
        set({ step: started ? "done" : "form", error: message(e) });
        return false;
      } finally {
        off?.();
      }
    },
  };
}

export type NewProject = ReturnType<typeof makeNewProject>;
