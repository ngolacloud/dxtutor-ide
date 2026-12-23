/* ═════════ feature `project` — use case: the Project views and their operations ═════════
   Keeps what the views draw (the project, the view, the selected issue and its history,
   the reports, the filters) and turns every human action into one atomic operation on the
   store. When the store refuses a move because of a rule (WIP, DoR, DoD, a skipped step, a
   block) the human may override it with a reason, which the store records. Nothing is
   kept locally: the store is the source of truth, and each operation returns the project
   after it. No DOM, no window: everything through the ports. */

import { issueDrift, parseViolations, type IssueDrift } from "../domain/drift";
import type { IssuePrompt, ProjectDeps } from "./ports";

/** Narrows the backend's `project_issue_prompt` answer. */
export function parsePrompt(v: unknown): IssuePrompt | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.text !== "string" || !o.text) return null;
  return {
    text: o.text,
    lang: typeof o.lang === "string" ? o.lang : "",
    source: typeof o.source === "string" ? o.source : "",
    version: typeof o.version === "string" ? o.version : "",
    tokens: typeof o.tokens === "number" ? o.tokens : 0,
    template: typeof o.template === "string" ? o.template : "",
  };
}
import { BOARD_FILE, parseBoardFile, parseExported, parseImported, some } from "../domain/board-file";
import { parseBacklogCreated, type BacklogCreated, type BacklogCreateRequest } from "../domain/backlog";
import { branchName, startWipRefusal, viewsFor, type Filters, type QuickFilter, type Swim, type View } from "../domain/board";
import { ptCopy } from "./messages";
import { MAX_CODEVS, parseSprintPlan, type SprintPlan } from "../domain/plan";
import { parseSpecView, requirementId, type SpecView } from "../domain/spec";
import { parseProcess, type IssueProcess } from "../domain/process";
import { parseTeam, spanStart, type Span, type Team } from "../domain/team";
import {
  parseDetail,
  parseError,
  parseMethodChange,
  parseProject, parseTestVerdict,
  parseReports,
  type Issue,
  type IssueDetail,
  type Kind,
  type Method,
  type MethodChange,
  type Project,
  type ProjectError,
  type Reports,
  type State,
} from "../domain/types";

export interface ProjectState {
  /** `idle` before the first load; `unavailable` outside the desktop app or without a folder. */
  status: "idle" | "loading" | "ready" | "unavailable" | "error";
  project: Project | null;
  error: string | null;
  view: View;
  selected: string | null;
  detail: IssueDetail | null;
  reports: Reports | null;
  filters: Filters;
  swim: Swim;
  /** «Ver prompt» (RF-B03): the exact prompt of the selected issue, when open. */
  prompt: (IssuePrompt & { key: string }) | null;
  /** RF-A05: the architect's rules broken in the files Co-Dev changed for the selected issue
   *  (`null`: not loaded, no rules file, or no change sets). */
  drift: IssueDrift | null;
  /** Multi Co-Dev (phase 1): the parallel plan of one sprint, when open (read-only). */
  sprintPlan: { sprint: string; loading: boolean; data: SprintPlan | null; error: string | null } | null;
  /** The folder's detected test command (the default mandatory check when the project sets none). */
  testCommand: string | null;
  /** Board B: what choosing a method would change, shown in Settings until applied or cancelled. */
  methodPreview: MethodChange | null;
  /** E2b: the folder's specification (`project_spec`), read for the «Spec» view and the issue's requirements;
   *  `null` before the first read. */
  spec: { loading: boolean; data: SpecView | null; error: string | null } | null;
  /** The selected issue's process (`project_issue_process`), read with its detail; `null`: not read (or no backend). */
  process: { key: string; loading: boolean; data: IssueProcess | null; error: string | null } | null;
  /** ADR-0018 G5a: what «Daily» and «Team & pairs» draw; `null` before the first read. */
  team?: { span: Span; loading: boolean; data: Team | null; error: string | null } | null;
  /** The issues in Testing whose tests are running. */
  testing?: string[];
}

/** Operations whose rule refusals a reason may override (the store records it): moves, and the sprint
 *  capacity when planning, estimating or creating into a sprint (Board B). */
const OVERRIDABLE_OPS = new Set(["move", "plan_issue", "update_issue", "create_issue"]);

const TEST_TOAST = { passed: "testsPassed", failed: "testsFailed", no_tests: "testsNone", not_run: "testsNotRun", moved: "testsMoved" } as const;

export function makeProjectService(deps: ProjectDeps) {
  const copy = deps.copy ?? ptCopy;
  let st: ProjectState = {
    status: "idle",
    project: null,
    error: null,
    view: "board",
    selected: null,
    detail: null,
    reports: null,
    filters: { q: "", quick: [], me: "" },
    swim: "epic",
    prompt: null,
    drift: null,
    sprintPlan: null,
    testCommand: null,
    methodPreview: null,
    spec: null,
    process: null,
    testing: [],
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<ProjectState>): void => {
    st = { ...st, ...patch };
    listeners.forEach((f) => f());
  };
  const testing = (): string[] => st.testing ?? [];
  const root = (): string | null => deps.workspace.root();
  const lang = (): "pt" | "en" => deps.lang?.() ?? "pt";
  /** The parallel plan's requests: only the newest one paints. */
  let planSeq = 0;
  /** The specification's reads: only the newest one paints (another folder may open meanwhile). */
  let specSeq = 0;
  let teamSeq = 0;

  async function open(): Promise<void> {
    const r = root();
    if (!deps.gateway.available() || !r) {
      set({ status: "unavailable", project: null });
      return;
    }
    planSeq++;
    specSeq++;
    teamSeq++;
    set({ status: "loading", error: null, sprintPlan: null, spec: null, team: st.team ? { ...st.team, loading: false, data: null, error: null } : null, filters: { ...st.filters, me: deps.workspace.me() }, testCommand: deps.workspace.testCommand?.() ?? null });
    try {
      const p = parseProject(await deps.gateway.load(r));
      if (!p) throw new Error(copy("badResponse"));
      set({ status: "ready", project: p, view: viewsFor(p.method).includes(st.view) ? st.view : "board" });
      if (st.view === "reports") void loadReports();
      if (teamShown()) void loadTeam();
      if (st.view === "spec" || st.selected) void loadSpec();
      if (st.selected) void loadDetail(st.selected);
    } catch (e: unknown) {
      set({ status: "error", error: parseError(e).message });
    }
  }

  /** Applies an operation. A refused move may be overridden with a reason (asked here). */
  async function apply(op: Record<string, unknown>): Promise<boolean> {
    const r = root();
    if (!r) return false;
    try {
      const ws = deps.workspace.workspaceRoot?.() ?? r;
      const p = parseProject(await (ws === r ? deps.gateway.apply(r, op) : deps.gateway.apply(r, op, ws)));
      if (p) set({ project: p, error: null });
      if (st.selected) void loadDetail(st.selected);
      // the open parallel plan follows the project (a new issue in the sprint, a scope, a dependency…)
      if (st.sprintPlan) void loadPlan(st.sprintPlan.sprint);
      if (st.view === "reports") void loadReports();
      if (teamShown()) void loadTeam();
      // the issues of each item follow the project (a link, a title that names an id…)
      if (st.view === "spec") void loadSpec();
      return true;
    } catch (e: unknown) {
      const err: ProjectError = parseError(e);
      if (err.overridable && OVERRIDABLE_OPS.has(String(op.op)) && !op.reason) {
        const reason = await deps.dialog.prompt(copy("overrideReason", { error: err.message }));
        if (reason && reason.trim()) return apply({ ...op, reason: reason.trim() });
        return false;
      }
      deps.notify.toast(err.message);
      return false;
    }
  }

  /** Runs the tests of `key`, now in Testing (the verdict and where the issue goes are the backend's). */
  async function testIssue(key: string): Promise<void> {
    const r = root();
    if (!r || !deps.gateway.testIssue || testing().includes(key)) return;
    const ws = deps.workspace.workspaceRoot?.() ?? r;
    set({ testing: [...testing(), key] });
    deps.notify.toast(copy("testsRunning", { key }));
    try {
      await deps.workspace.save?.();
      const v = parseTestVerdict(await (ws === r ? deps.gateway.testIssue(r, key) : deps.gateway.testIssue(r, key, ws)));
      if (!v) throw new Error(copy("badResponse"));
      // another folder may have opened while the tests ran
      if (root() === r) {
        set({ project: v.project });
        if (st.selected) void loadDetail(st.selected);
        if (st.view === "reports") void loadReports();
        if (teamShown()) void loadTeam();
      }
      deps.notify.toast(copy(TEST_TOAST[v.outcome], { key, why: v.summary }));
    } catch (e: unknown) {
      deps.notify.toast(copy("testsError", { key, why: parseError(e).message }));
    } finally {
      set({ testing: testing().filter((k) => k !== key) });
    }
  }

  async function loadDetail(key: string): Promise<void> {
    const r = root();
    if (!r) return;
    try {
      const d = parseDetail(await deps.gateway.issue(r, key));
      if (st.selected === key) set({ detail: d });
      void loadProcess(r, key);
      // RF-A05: the drift of the rules in the files of the issue's change sets
      if (d.changeSets.length && deps.gateway.conformance) {
        const raw = await deps.gateway.conformance(r).catch(() => null);
        const drift = raw === null ? null : issueDrift(d.changeSets, parseViolations(raw));
        if (st.selected === key) set({ drift });
      }
    } catch (e: unknown) {
      deps.notify.toast(parseError(e).message);
    }
  }

  /** The issue's process: only the newest read for the selected issue paints. */
  let processSeq = 0;
  async function loadProcess(r: string, key: string): Promise<void> {
    if (!deps.gateway.process) return;
    const seq = ++processSeq;
    // a reload keeps what was read until the answer comes
    const kept = st.process?.key === key ? st.process.data : null;
    set({ process: { key, loading: true, data: kept, error: null } });
    try {
      const data = parseProcess(await deps.gateway.process(r, key));
      if (seq !== processSeq || st.selected !== key) return;
      set({ process: { key, loading: false, data, error: data ? null : copy("badResponse") } });
    } catch (e: unknown) {
      if (seq !== processSeq || st.selected !== key) return;
      set({ process: { key, loading: false, data: null, error: parseError(e).message } });
    }
  }

  async function loadReports(): Promise<void> {
    const r = root();
    if (!r) return;
    try {
      set({ reports: parseReports(await deps.gateway.reports(r)) });
    } catch (e: unknown) {
      deps.notify.toast(parseError(e).message);
    }
  }

  const teamShown = (): boolean => st.view === "daily" || st.view === "team";
  /** ADR-0018 G5a: reads who did what since the period began (read-only). A newer read wins; until it answers the
   *  screen keeps what it had. */
  async function loadTeam(span: Span = st.team?.span ?? "day"): Promise<void> {
    const r = root();
    if (!r || !deps.gateway.team) return;
    const seq = ++teamSeq;
    const kept = st.team?.span === span ? st.team.data : null;
    set({ team: { span, loading: true, data: kept, error: null } });
    try {
      const data = parseTeam(await deps.gateway.team(r, spanStart(span, deps.now())));
      if (seq !== teamSeq) return;
      if (!data) throw new Error(copy("badResponse"));
      set({ team: { span, loading: false, data, error: null } });
    } catch (e: unknown) {
      if (seq !== teamSeq) return;
      set({ team: { span, loading: false, data: null, error: parseError(e).message } });
    }
  }

  /** E2b: reads the folder's specification (read-only; the rules and the issues of each item are the store's). */
  async function loadSpec(): Promise<void> {
    const r = root();
    if (!r || !deps.gateway.spec) {
      set({ spec: { loading: false, data: null, error: null } });
      return;
    }
    const seq = ++specSeq;
    set({ spec: { loading: true, data: st.spec?.data ?? null, error: null } });
    try {
      const data = parseSpecView(await deps.gateway.spec(r));
      if (seq !== specSeq) return;
      if (!data) throw new Error(copy("badResponse"));
      set({ spec: { loading: false, data, error: null } });
    } catch (e: unknown) {
      if (seq !== specSeq) return;
      set({ spec: { loading: false, data: null, error: parseError(e).message } });
    }
  }

  /** Multi Co-Dev (phase 1): asks the planner for the sprint's parallel plan (nothing runs). A newer request wins. */
  async function loadPlan(sprint: string): Promise<void> {
    const r = root();
    if (!r || !deps.gateway.sprintPlan) {
      deps.notify.toast(copy("planNeedsDesktop"));
      return;
    }
    const seq = ++planSeq;
    set({ sprintPlan: { sprint, loading: true, data: st.sprintPlan?.sprint === sprint ? st.sprintPlan.data : null, error: null } });
    try {
      const data = parseSprintPlan(await deps.gateway.sprintPlan(r, sprint, null));
      if (seq !== planSeq) return;
      if (!data) throw new Error(copy("planBad"));
      set({ sprintPlan: { sprint, loading: false, data, error: null } });
    } catch (e: unknown) {
      if (seq !== planSeq) return;
      set({ sprintPlan: { sprint, loading: false, data: null, error: parseError(e).message } });
    }
  }

  const issue = (key: string): Issue | undefined => st.project?.issues.find((i) => i.key === key);

  return {
    state: (): ProjectState => st,
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    open,
    apply,
    setView(v: View): void {
      set({ view: v });
      if (v === "reports") void loadReports();
      if (teamShown()) void loadTeam();
      if (v === "spec") void loadSpec();
    },
    select(key: string | null): void {
      set({ selected: key, detail: null, drift: null, process: null });
      if (key) void loadDetail(key);
      // the issue's requirements say which ids the specification has
      if (key && !st.spec) void loadSpec();
    },
    loadSpec,
    loadTeam,
    /** Reads the selected issue's process again. */
    reloadProcess(): void {
      const r = root();
      if (r && st.selected) void loadProcess(r, st.selected);
    },
    /** E2b: links a requirement of the specification to the issue (the store checks the id again). */
    linkRequirement(key: string, raw: string): Promise<boolean> {
      const i = issue(key);
      if (!i) return Promise.resolve(false);
      const id = requirementId(raw);
      if (!id) {
        deps.notify.toast(copy("requirementBad", { id: raw.trim() }));
        return Promise.resolve(false);
      }
      if (i.requirements.includes(id)) return Promise.resolve(true);
      return apply({ op: "update_issue", key, requirements: [...i.requirements, id] });
    },
    unlinkRequirement(key: string, id: string): Promise<boolean> {
      const i = issue(key);
      if (!i || !i.requirements.includes(id)) return Promise.resolve(false);
      return apply({ op: "update_issue", key, requirements: i.requirements.filter((x) => x !== id) });
    },
    search(q: string): void {
      set({ filters: { ...st.filters, q } });
    },
    toggleQuick(f: QuickFilter): void {
      const quick = st.filters.quick.includes(f) ? st.filters.quick.filter((x) => x !== f) : [...st.filters.quick, f];
      set({ filters: { ...st.filters, quick } });
    },
    setSwim(s: Swim): void {
      set({ swim: s });
    },
    /** Moves an issue. One that enters Testing has its tests run, and goes back without a green run. */
    async move(key: string, to: State): Promise<boolean> {
      const from = st.project?.issues.find((i) => i.key === key)?.state;
      const ok = await apply({ op: "move", key, to });
      if (ok && to === "accept" && from !== "accept") void testIssue(key);
      return ok;
    },
    create(title: string, sprint?: string | null): Promise<boolean> {
      if (!title.trim()) return Promise.resolve(false);
      return apply({ op: "create_issue", title: title.trim(), sprint: sprint ?? null });
    },
    /** ADR-0014 P4b2: creates an issue outside any sprint and gives its key (the newest with that title). */
    async createIssue(title: string, kind: Kind): Promise<string | null> {
      const t = title.trim();
      if (!t || !(await apply({ op: "create_issue", title: t, kind }))) return null;
      const n = (key: string): number => Number(key.slice(key.lastIndexOf("-") + 1)) || 0;
      const made = (st.project?.issues ?? []).filter((i) => i.title === t).sort((a, b) => n(b.key) - n(a.key))[0];
      return made?.key ?? null;
    },
    update: (key: string, patch: Record<string, unknown>): Promise<boolean> => apply({ op: "update_issue", key, ...patch }),
    toggleCriterion(key: string, idx: number): Promise<boolean> {
      const i = issue(key);
      if (!i) return Promise.resolve(false);
      const items = i.acceptance.map((c, k) => (k === idx ? { ...c, done: !c.done } : c));
      return apply({ op: "set_acceptance", key, items });
    },
    addCriterion(key: string, text: string): Promise<boolean> {
      const i = issue(key);
      if (!i || !text.trim()) return Promise.resolve(false);
      return apply({ op: "set_acceptance", key, items: [...i.acceptance, { text: text.trim(), done: false }] });
    },
    removeCriterion(key: string, idx: number): Promise<boolean> {
      const i = issue(key);
      if (!i) return Promise.resolve(false);
      return apply({ op: "set_acceptance", key, items: i.acceptance.filter((_, k) => k !== idx) });
    },
    /** Board B: ticks an item of the project's own Definition of Ready on the issue (like the DoD). */
    toggleDor(key: string, idx: number): Promise<boolean> {
      const i = issue(key);
      const p = st.project;
      if (!i || !p) return Promise.resolve(false);
      const flags = p.dor.map((_, k) => (k === idx ? !i.dorDone[k] : !!i.dorDone[k]));
      return apply({ op: "update_issue", key, dor_done: flags });
    },
    /** Board B: choosing a method first shows what it changes (the store's preview: its defaults where the
     *  user set nothing, and what stays); `applyMethod` makes it so. Without a preview (no desktop), at once. */
    async chooseMethod(method: Method): Promise<boolean> {
      const r = root();
      if (!r || !st.project) return false;
      if (method === st.project.method) {
        set({ methodPreview: null });
        return true;
      }
      if (!deps.gateway.methodPreview) return apply({ op: "settings", method, lang: lang() });
      try {
        const ch = parseMethodChange(await deps.gateway.methodPreview(r, method, lang()));
        if (!ch) throw new Error(copy("methodPreviewBad"));
        set({ methodPreview: ch });
        return true;
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
        return false;
      }
    },
    async applyMethod(): Promise<boolean> {
      const ch = st.methodPreview;
      if (!ch) return false;
      const ok = await apply({ op: "settings", method: ch.to, lang: lang() });
      if (ok) set({ methodPreview: null });
      return ok;
    },
    cancelMethod(): void {
      set({ methodPreview: null });
    },
    toggleDod(key: string, idx: number): Promise<boolean> {
      const i = issue(key);
      const p = st.project;
      if (!i || !p) return Promise.resolve(false);
      const flags = p.dod.map((_, k) => (k === idx ? !i.dodDone[k] : !!i.dodDone[k]));
      return apply({ op: "update_issue", key, dod_done: flags });
    },
    async remove(key: string): Promise<boolean> {
      if (!await deps.dialog.confirm(`Apagar ${key}? A actividade fica registada.`)) return false;
      const ok = await apply({ op: "delete_issue", key });
      if (ok && st.selected === key) set({ selected: null, detail: null, process: null });
      return ok;
    },
    comment: (key: string, text: string): Promise<boolean> => (text.trim() ? apply({ op: "comment", key, text }) : Promise.resolve(false)),
    plan: (key: string, sprint: string | null): Promise<boolean> => apply({ op: "plan_issue", key, sprint }),
    rank: (key: string, before: string | null): Promise<boolean> => apply({ op: "rank", key, before }),
    accept: (id: number): Promise<boolean> => apply({ op: "accept_proposal", id }),
    dismiss: (id: number): Promise<boolean> => apply({ op: "dismiss_proposal", id }),
    /** Exports the Co-Dev audit log of an issue as JSON (RF-T01): every action, who asked,
     *  the mode, who decided and when, model and tokens. */
    async exportAudit(key: string): Promise<void> {
      const r = root();
      if (!r || !deps.gateway.audit || !deps.download) {
        deps.notify.toast("O registo de auditoria só existe na app desktop, com uma pasta aberta");
        return;
      }
      try {
        const rows = await deps.gateway.audit(r, key);
        if (!Array.isArray(rows) || !rows.length) {
          deps.notify.toast(`Ainda não há registo do Co-Dev para ${key}`);
          return;
        }
        deps.download(`audit-${key}.json`, JSON.stringify(rows, null, 2) + "\n");
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
      }
    },
    /** Links the commits that cite issue keys (read from `git log`). */
    async syncCommits(): Promise<void> {
      if (!deps.git.available() || !st.project) return;
      try {
        const commits = await deps.git.log();
        if (commits.length) await apply({ op: "link_commits", commits });
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
      }
    },
    /** ADR-0014 P2: the app made a commit — it is linked to the issues its subject or its branch's name cites
     *  (`feature/DXT-12-…`) and to the issue with that branch recorded. Only with a Project in the folder: the backend
     *  never creates one. The Project on screen follows; a closed one reads it on the next open. P2b: a lane commit
     *  names its branch (`lane`) — the backend reads that branch's tip instead of `HEAD`. */
    async linkHead(lane?: string): Promise<void> {
      const r = root();
      if (!r || !deps.gateway.available() || !deps.gateway.linkHead) return;
      try {
        const p = parseProject(await deps.gateway.linkHead(r, lane));
        if (!p || st.status !== "ready" || root() !== r) return;
        set({ project: p });
        if (st.selected) void loadDetail(st.selected);
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
      }
    },
    /** Creates the issue's branch with the exact git command and records it on the issue. */
    async createBranch(key: string): Promise<void> {
      const i = issue(key);
      if (!i) return;
      if (!deps.git.available()) {
        deps.notify.toast(copy("notARepo"));
        return;
      }
      const name = branchName(i);
      try {
        await deps.git.branch(name);
        await apply({ op: "update_issue", key, branch: name });
        deps.notify.toast(`git checkout -b ${name}`);
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
      }
    },
    /** `/project` (from the Co-Dev chat): creates the Project from `.dxtutor/backlog.json` and the plan Co-Dev
     *  proposed, after the human confirms the exact action (the shared dialog). The store creates it all in one
     *  transaction (and audits it); `null` when refused, outside the desktop app or when the store says no.
     *  The issues the draft says are already built go straight to Done only when `o.done` (the person chose it on the
     *  card) — the dialog lists them with their evidence, and the store checks it again in the folder. */
    async createFromBacklog(o: BacklogCreateRequest): Promise<BacklogCreated | null> {
      const r = root();
      if (!r || !deps.gateway.available() || !deps.gateway.createFromBacklog) {
        deps.notify.toast(copy("backlogNeedsDesktop"));
        return null;
      }
      if (deps.human) {
        const n = { issues: o.issues, sprints: o.sprints };
        const built = o.built ?? [];
        const done = !!o.done && built.length > 0;
        const d = await deps.human.approve({
          title: copy(o.ready ? "backlogCreateReady" : "backlogCreateTitle", n),
          command: `project_create_from_backlog .dxtutor/backlog.json · ${o.issues} issues · ${o.sprints} sprints${o.ready ? " · ready" : ""}${done ? ` · done ${built.length}` : ""}`,
          scope: r,
          ...(built.length
            ? { list: { heading: copy(done ? "backlogBuiltDone" : "backlogBuiltTodo", { n: built.length }), items: built, note: copy(done ? "backlogBuiltDoneNote" : "backlogBuiltTodoNote") } }
            : {}),
        });
        if (!d.approved) return null;
      }
      try {
        const c = parseBacklogCreated(await deps.gateway.createFromBacklog(r, o.hash, o.plan, o.ready, lang(), deps.workspace.workspaceRoot?.() ?? null, !!o.done));
        if (!c) throw new Error(copy("backlogBad"));
        set({ status: "ready", project: c.project, error: null, view: "backlog" });
        return c;
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
        return null;
      }
    },
    /** ADR-0014 P5: writes the Project to `.dxtutor/board.json`, after the person saw what goes and what it replaces. */
    async exportBoard(): Promise<boolean> {
      const r = root();
      const g = deps.gateway;
      if (!r || !g.available() || !g.exportBoard || !g.importPreview || !deps.human) return deps.notify.toast(copy("boardDesktop")), false;
      const items = [copy("boardExportWhat"), copy("boardExportSecrets")];
      try {
        const there = parseBoardFile(await g.importPreview(r));
        if (there) items.push(copy("boardExportReplaces"));
        if (there?.added.length) items.push(copy("boardExportLoses", { keys: some(there.added, (n) => copy("boardMore", { n })) }));
      } catch (e: unknown) {
        items.push(copy("boardExportBad", { error: parseError(e).message }));
      }
      const d = await deps.human.approve({ title: copy("boardExportTitle"), command: `project_export ${BOARD_FILE}`, scope: r, list: { heading: copy("boardExportHeading"), items } });
      if (!d.approved) return false;
      try {
        const o = parseExported(await g.exportBoard(r));
        if (!o) throw new Error(copy("backlogBad"));
        deps.notify.toast(copy(o.masked ? "boardExportedMasked" : "boardExported", { issues: o.issues, masked: o.masked }));
        return true;
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
        return false;
      }
    },
    /** Replaces the Project by `.dxtutor/board.json`: the dialog says what is new, what is lost and what the file
     *  decides (checks, guided gate, approvals), and only the version it was read from is imported. */
    async importBoard(): Promise<boolean> {
      const r = root();
      const g = deps.gateway;
      if (!r || !g.available() || !g.importPreview || !g.importBoard || !deps.human) return deps.notify.toast(copy("boardDesktop")), false;
      try {
        const f = parseBoardFile(await g.importPreview(r));
        if (!f) return deps.notify.toast(copy("boardNoFile")), false;
        if (f.same) return deps.notify.toast(copy("boardSame")), false;
        const keys = (k: string[]) => ({ n: k.length, keys: some(k, (n) => copy("boardMore", { n })) });
        const items = [
          ...(f.removed.length ? [copy("boardImportRemoved", keys(f.removed))] : []),
          ...(f.guidedOff ? [copy("boardImportGuided")] : []),
          ...(f.checks ? (f.checks.length ? f.checks.map((c) => copy("boardImportCheck", { name: c.name, command: c.command })) : [copy("boardImportNoChecks")]) : []),
          ...f.approvals.map((who) => copy("boardImportApproval", { who })),
          ...(f.added.length ? [copy("boardImportAdded", keys(f.added))] : []),
          ...(f.changed.length ? [copy("boardImportChanged", keys(f.changed))] : []),
          ...(f.settingsChanged ? [copy("boardImportSettings")] : []),
          ...(f.planningChanged ? [copy("boardImportPlanning")] : []),
        ];
        const d = await deps.human.approve({
          title: copy("boardImportTitle", { issues: f.issues, sprints: f.sprints }),
          command: `project_import ${BOARD_FILE} · ${f.hash}`,
          scope: r,
          destructive: true,
          list: { heading: copy("boardImportHeading"), items, note: copy("boardImportNote") },
        });
        if (!d.approved) return false;
        const o = parseImported(await g.importBoard(r, f.hash));
        if (!o) throw new Error(copy("backlogBad"));
        // another folder may have been opened while the dialog was up
        if (root() === r) set({ status: "ready", project: o.project, error: null, selected: null });
        deps.notify.toast(o.backup ? copy("boardImportedCopy", { backup: o.backup }) : copy("boardImported"));
        return true;
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
        return false;
      }
    },
    /** Hands the issue to Co-Dev (the agent's changes are recorded as its change sets). With the
     *  store's prompt (F4): only when the Definition of Ready is complete, and with the exact
     *  prompt the backend assembled from the project's template (RF-B02/B03). */
    async work(key: string): Promise<void> {
      const i = issue(key);
      if (!i || !st.project) return;
      if (!deps.codev.available()) {
        deps.notify.toast(copy("needsAgent"));
        return;
      }
      if (deps.canDrive && !deps.canDrive()) {
        deps.notify.toast(deps.navigatorMessage ?? "Só quem conduz a sessão PairCode executa issues com o Co-Dev");
        return;
      }
      const r = root();
      if (r && deps.gateway.issuePrompt && deps.codev.workWith) {
        if (i.missing.length) {
          deps.notify.toast(`${key} ainda não está Ready — falta: ${i.missing.join("; ")}`);
          return;
        }
        // Board B: the issue goes to In progress by the normal move when its Co-Dev session really starts
        // (the backend, `codev_agent::send`: a session may wait for another's files). When the WIP limit
        // would refuse it, ask now: with a reason it moves as a recorded override; without one, no start
        const full = startWipRefusal(st.project, i);
        if (full) {
          const reason = await deps.dialog.prompt(copy("startWip", { key, count: full.count, limit: full.limit }));
          if (!reason || !reason.trim()) return;
          if (!(await apply({ op: "move", key, to: "progress", reason: reason.trim() }))) return;
        }
        try {
          const p = parsePrompt(await deps.gateway.issuePrompt(r, key));
          if (!p) throw new Error("o prompt da issue veio vazio");
          // the project is the one the prompt was read from: another may have been picked meanwhile
          const ws = deps.workspace.workspaceRoot?.()?.replace(/\/+$/, "");
          deps.codev.workWith(i, p, ...(ws && r.startsWith(`${ws}/`) ? [r.slice(ws.length + 1)] : []));
        } catch (e: unknown) {
          deps.notify.toast(parseError(e).message);
        }
        return;
      }
      deps.codev.work(i, st.project);
    },
    /** «Ver prompt» (RF-B03): the exact text the issue goes with, and its tokens. */
    async viewPrompt(key: string): Promise<void> {
      const r = root();
      if (!r || !deps.gateway.issuePrompt) {
        deps.notify.toast("O prompt da issue é montado pela app desktop, com uma pasta aberta");
        return;
      }
      try {
        const p = parsePrompt(await deps.gateway.issuePrompt(r, key));
        if (p) set({ prompt: { ...p, key } });
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
      }
    },
    closePrompt(): void {
      set({ prompt: null });
    },
    /** RF-A05: the Problems panel with only the files Co-Dev changed for the selected issue. */
    driftInProblems(): void {
      const k = st.selected, d = st.drift;
      if (!k || !d || !d.files.length || !deps.showInProblems) return;
      deps.showInProblems(k, d.files);
    },
    /** Opens a violation's file at its line. */
    openViolation(path: string, line: number | null): void {
      deps.openAt?.(path, line ?? 1);
    },
    /** RF-B04 (F4): edit the prompt template in the IDE. With the built-in one in use, the project's
     *  file (`.dxtutor/prompts/issue.<lang>.md`) is created from it first — after the human
     *  confirms; then it opens in the editor. «View prompt» shows the new version afterwards. */
    async editTemplate(): Promise<void> {
      const r = root(), p = st.prompt, files = deps.templates;
      if (!r || !p || !files) {
        deps.notify.toast("O template edita-se na app desktop, com uma pasta aberta");
        return;
      }
      const lang = p.lang === "pt" ? "pt" : "en";
      const rel = p.source && p.source !== "builtin" ? p.source : `.dxtutor/prompts/issue.${lang}.md`;
      try {
        if (!p.source || p.source === "builtin") {
          if (!p.template.trim()) throw new Error("o backend não mandou o texto do template");
          const ok = await deps.dialog.confirm(
            `Create ${rel} from the built-in template?\n\nIt becomes this project's template: commit it with the code. Changes to it are the architect's or the tech lead's.`,
          );
          if (!ok) return;
          await files.write(r, rel, p.template);
          // the project's template from now on: «Commit template» shows
          if (st.prompt) set({ prompt: { ...st.prompt, source: rel } });
        }
        await files.open(rel);
        deps.notify.toast(`${rel}: edit it and save — «View prompt» shows the new version`);
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
      }
    },
    /** RF-B04 (F4.4): the template's own commit — only that file, by the architect or the tech lead. */
    async commitTemplate(): Promise<string | null> {
      const r = root(), p = st.prompt, files = deps.templates;
      if (!r || !p || !files || !p.source || p.source === "builtin") return null;
      const lang = p.lang === "pt" ? "pt" : "en";
      const message = await deps.dialog.prompt(`Commit only ${p.source}. Message:`, `docs(prompt): update the issue template (${lang})`);
      if (!message || !message.trim()) return null;
      try {
        const hash = await files.commit(r, p.source, message.trim());
        deps.notify.toast(`${p.source} committed (${hash})`);
        return hash;
      } catch (e: unknown) {
        deps.notify.toast(parseError(e).message);
        return null;
      }
    },
    loadReports,
    loadPlan,
    closePlan(): void {
      planSeq++;
      set({ sprintPlan: null });
    },
    /** Multi Co-Dev (the integration gate): records that the issue does what its criteria ask. The store
     *  decides who and when, and refuses without criteria; the command checks who may (the issue's
     *  responsible, or a Product Owner / Tech Lead). The note is optional; cancelling the dialog stops. */
    async approveFunctional(key: string): Promise<boolean> {
      const note = await deps.dialog.prompt(copy("approveNote", { key }), "");
      if (note === null) return false;
      const ok = await apply({ op: "approve_functional", key, note: note.trim() || null });
      if (ok) deps.notify.toast(copy("approved", { key }));
      return ok;
    },
    /** Withdraws the functional approval, with a reason (recorded and audited). */
    async revokeFunctional(key: string): Promise<boolean> {
      const by = issue(key)?.functional?.by ?? "";
      const reason = await deps.dialog.prompt(copy("revokeReason", { key, by }), "");
      if (!reason || !reason.trim()) return false;
      const ok = await apply({ op: "revoke_functional", key, reason: reason.trim() });
      if (ok) deps.notify.toast(copy("revoked", { key }));
      return ok;
    },
    /** How many Co-Devs work the sprint (1…8, `null` unsets it); the open plan is recomputed (as after any change). */
    async setCodevs(sprint: string, codevs: number | null | undefined): Promise<boolean> {
      if (codevs === undefined) {
        deps.notify.toast(copy("codevsRange", { max: MAX_CODEVS }));
        return false;
      }
      return apply({ op: "set_sprint_codevs", id: sprint, codevs });
    },
  };
}

export type ProjectService = ReturnType<typeof makeProjectService>;
