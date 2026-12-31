/* ═════════ feature `project` — composition root (docs/v2/UI-AUDIT.md, item 5; phase A5) ═════════
   Wires the Tauri gateway and the legacy bridge into the use case and the view, registers
   the `VIEW.project` tab and the delegated listener, and reloads the project when another
   folder opens. Whoever opens the Project imports `openProject` (activity bar, menu,
   palette) — no window global. Kanban, Scrum, XP or Scrum + XP over the SQLite store. */

import { services } from "../../app/services";
import { workspaceProjects } from "../../app/workspace-projects";
import { RP, VIEW } from "../../app/store/registry";
import { layoutStore } from "../../app/store/layout";
import { makeProjectService } from "./application/project-service";
import { makeTaskFeed } from "./application/task-feed";
import { makeProjectView } from "./ui/view";
import { bindActions, type ActionEvent, type ActionTable } from "./ui/actions";
import { commitProjectFile, tauriProjectGateway, writeProjectFile } from "./infrastructure/tauri";
import { codev, dialog, git, loadMe, notify, openAt, openDiff, openProjectFile, openTab, saveEditor, workspace } from "./infrastructure/legacy-bridge";
import { problemsScope } from "../../app/problems-scope";
import { viewsFor, type QuickFilter, type Swim, type View } from "./domain/board";
import { parseError, type Method, type State } from "./domain/types";
import { parseSprintNow, type Span } from "./domain/team";
import { drawSprint } from "./ui/sprint-status";
import { makePoker } from "./application/poker";
import { similar } from "./domain/poker";
import { drawPoker, pokerText } from "./ui/poker-view";
import { parseCodevs } from "./domain/plan";
import { parseChecks } from "./domain/gate";
import { projectInbox } from "../../app/project-inbox";
import { NAVIGATOR_MESSAGE, pairState } from "../../app/pair-state";
import { currentLocale, translator } from "../../app/i18n";
import { lb } from "./ui/labels";
import { PROJECT_ENGINE_MESSAGES } from "./application/messages";
import { requestApproval } from "../../app/approval";

const copy = translator(PROJECT_ENGINE_MESSAGES);

export const projectService = makeProjectService({
  copy,
  gateway: tauriProjectGateway,
  workspace: { ...workspace, save: saveEditor },
  git,
  codev,
  dialog,
  notify,
  now: () => Date.now(),
  canDrive: () => pairState.canDrive(),
  navigatorMessage: NAVIGATOR_MESSAGE,
  showInProblems: (label, files) => problemsScope.show({ label, files }),
  openAt,
  lang: () => (currentLocale() === "ptAO" ? "pt" : "en"),
  human: { approve: (req) => requestApproval(req) },
  templates: {
    write: writeProjectFile,
    open: openProjectFile,
    commit: async (root, rel, message) => {
      await saveEditor();
      return commitProjectFile(root, rel, message);
    },
  },
  download: (name, text) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
});
const view = makeProjectView(projectService, () => Date.now());

VIEW.project = (_t, host) => view.mount(host);

/* PROJ-06 (ADR-0018 G5a): the running sprint in the status bar — read when a folder opens, when the Project changes, and
   when the window comes back (the days left change overnight). Reading it never creates a Project. */
let sprintSeq = 0;
export async function refreshSprint(): Promise<void> {
  const r = workspace.root();
  const seq = ++sprintSeq;
  const s = r && tauriProjectGateway.available() ? parseSprintNow(await tauriProjectGateway.sprint?.(r).catch(() => null)) : null;
  if (seq === sprintSeq) drawSprint(s);
}
let drawn: unknown = null;
projectService.onChange(() => {
  const p = projectService.state().project;
  if (p === drawn) return;
  drawn = p;
  void refreshSprint();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) void refreshSprint(); });

/* ADR-0018 G5b: planning poker. The host of a PairCode session opens the vote and saves; the guest votes in the same
   dialog, without the Project. */
export const poker = makePoker({
  session: () => {
    const v = pairState.view();
    return v && { me: v.me, peer: v.peer || "PairCode" };
  },
  send: (m) => pairState.pokerOut(m),
  save: (key, points) => projectService.update(key, { points }),
  changed: (r) => drawPoker(r, r?.role === "host" ? similar(projectService.state().project?.issues ?? [], r.topic.key) : [], () => poker.close()),
  ended: (k, p) => notify.toast(p === null ? pokerText("ended", { k }) : pokerText("endedPoints", { k, p })),
  newId: () => crypto.randomUUID(),
});
pairState.onPoker((m) => poker.receive(m), () => poker.sessionChanged());

/** Opens (or focuses) the Project tab. */
export function openProject(sub?: View): void {
  /* o Kanban não tem sprints: sem essa vista, abre o quadro */
  const p = projectService.state().project;
  if (sub) projectService.setView(sub === "planning" && p && !viewsFor(p.method).includes(sub) ? "board" : sub);
  openTab({ id: "project", title: lb("project"), kind: "project" });
}
/* ADR-0014 P4b1: the Tasks pane lists the Project's issues. It reads them here and draws them itself (features/tasks.ts). */
const tasks = makeTaskFeed({
  available: () => tauriProjectGateway.available(),
  root: () => workspace.root(),
  peek: (r) => tauriProjectGateway.peek!(r),
  now: () => Date.now(),
  changed: () => {
    services.shell?.badges();
    if (layoutStore.pane === "tasks") RP.tasks?.();
  },
  failed: (e) => services.shell?.log("project", copy("tasksReadFail", { error: parseError(e).message })),
});
/* every operation on the Project gives the service another snapshot: the pane reads the store again */
let lastProject = projectService.state().project;
projectService.onChange(() => {
  const p = projectService.state().project;
  if (p === lastProject) return;
  lastProject = p;
  void tasks.refresh();
});

/* the Welcome walkthroughs open it; they evaluate before this module (r23 F6). Co-Dev's `/project` card creates the
   Project from the backlog and hands an issue to Co-Dev through it (Co-Dev evaluates before this module too). */
services.project = {
  openProject,
  createFromBacklog: (o) => projectService.createFromBacklog(o),
  workOn: async (key) => {
    if (projectService.state().status !== "ready") await projectService.open();
    projectService.select(key);
    await projectService.work(key);
  },
  linkHead: (lane?: string) => projectService.linkHead(lane),
  tasks: () => tasks.current(),
  createIssue: (title, kind) => projectService.createIssue(title, kind),
  openIssue: async (key) => {
    openProject("board");
    if (projectService.state().status !== "ready") await projectService.open();
    projectService.select(key);
  },
  refresh: () => {
    void tasks.refresh();
    if (projectService.state().status !== "idle") void projectService.open();
    else void refreshSprint();
  },
};

const sel = (): string | null => projectService.state().selected;
const DAY = 86_400_000;

/** The named fields of the inline form the button belongs to. */
function formValues(e: ActionEvent): Record<string, string> {
  const form = e.el.closest(".pj-form");
  const out: Record<string, string> = {};
  form
    ?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[name]")
    .forEach((f) => (out[f.name] = f instanceof HTMLInputElement && f.type === "checkbox" ? (f.checked ? "1" : "") : f.value));
  return out;
}

const lines = (s: string | undefined): string[] => (s ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
const enter = (f: (e: ActionEvent) => void) => (e: ActionEvent) => {
  const k = e.ev as KeyboardEvent;
  if (k.key !== "Enter" || k.shiftKey) return;
  e.ev.preventDefault();
  const v = (e.el as HTMLInputElement).value;
  if (!v.trim()) return;
  f({ ...e, value: v });
  (e.el as HTMLInputElement).value = "";
};

function submit(e: ActionEvent): void {
  const v = formValues(e);
  const s = projectService;
  if (e.on === "sprint") {
    const start = Date.parse(v.start ?? "");
    const end = Date.parse(v.end ?? "") + DAY - 1;
    if (!v.name?.trim() || !Number.isFinite(start) || !Number.isFinite(end)) return notify.toast(copy("sprintNeeds"));
    void s.apply({ op: "create_sprint", name: v.name, goal: v.goal ?? "", start, end, capacity: v.capacity ? Number(v.capacity) : null });
  } else if (e.on === "release") {
    const date = Date.parse(v.date ?? "");
    if (!v.version?.trim() || !Number.isFinite(date)) return notify.toast(copy("releaseNeeds"));
    void s.apply({ op: "create_release", version: v.version, date, goal: v.goal ?? "", epic: v.epic ?? "" });
  } else if (e.on === "settings") {
    const wip: Record<string, number> = {};
    for (const st of ["progress", "review", "accept"]) {
      const n = v[`wip_${st}`];
      if (n && Number(n) > 0) wip[st] = Number(n);
    }
    // Multi Co-Dev (the integration gate): the mandatory checks, `name: command` per line
    const checks = parseChecks(v.checks ?? "");
    if ("error" in checks) return notify.toast(copy("checksBad", { line: checks.error }));
    void s.apply({ op: "settings", key_prefix: v.key_prefix, iter_days: Number(v.iter_days), wip, dor: lines(v.dor), dod: lines(v.dod), checks: checks.checks, guided: v.guided === "1" });
  }
}

function field(e: ActionEvent): void {
  const key = sel();
  if (!key) return;
  const f = e.on;
  let value: unknown = e.value;
  if (f === "title") value = e.value.replace(/\s*\n\s*/g, " ").trim();
  if (f === "points") value = e.value === "" ? null : Math.max(0, Math.round(Number(e.value)));
  if (f === "blocked") value = e.value.trim() ? e.value.trim() : null;
  if (f === "scope" || f === "deps") value = e.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  if (f === "budget_usd") value = e.value.trim() === "" ? null : Math.max(0, Number(e.value));
  void projectService.update(key, { [f]: value });
}

const table: ActionTable = {
  "pj-view": { click: (e) => projectService.setView(e.on as View) },
  "pj-card": {
    click: (e) => projectService.select(e.on),
    dragstart: (e) => (e.ev as DragEvent).dataTransfer?.setData("text/plain", e.on),
  },
  "pj-col": {
    dragover: (e) => {
      e.ev.preventDefault();
      e.el.classList.add("drop");
    },
    dragleave: (e) => e.el.classList.remove("drop"),
    drop: (e) => {
      e.ev.preventDefault();
      e.el.classList.remove("drop");
      const key = (e.ev as DragEvent).dataTransfer?.getData("text/plain");
      if (key) void projectService.move(key, e.on as State);
    },
  },
  "pj-open": { click: (e) => projectService.select(e.on) },
  "pj-close": { click: () => projectService.select(null) },
  "pj-search": { input: (e) => projectService.search(e.value) },
  "pj-quick": { click: (e) => projectService.toggleQuick(e.on as QuickFilter) },
  "pj-swim": { click: (e) => projectService.setSwim(e.on as Swim) },
  "pj-sync": { click: () => void projectService.syncCommits() },
  "pj-new": { keydown: enter((e) => void projectService.create(e.value, e.on || null)) },
  "pj-plan": { change: (e) => void projectService.plan(e.on, e.value || null) },
  "pj-plan-to": { click: (e) => { const [k, s] = e.on.split("|"); void projectService.plan(k, s || null); } },
  "pj-unplan": { click: (e) => void projectService.plan(e.on, null) },
  "pj-up": { click: (e) => { const [k, b] = e.on.split("|"); void projectService.rank(k, b || null); } },
  "pj-down": { click: (e) => { const [k, b] = e.on.split("|"); void projectService.rank(k, b || null); } },
  "pj-accept": { click: (e) => void projectService.accept(Number(e.on)) },
  "pj-dismiss": { click: (e) => void projectService.dismiss(Number(e.on)) },
  "pj-move": { click: (e) => { const k = sel(); if (k) void projectService.move(k, e.on as State); } },
  "pj-field": {
    change: field,
    // the title wraps in the panel, but it is one line: Enter keeps it
    keydown: (e) => { if (e.on === "title" && (e.ev as KeyboardEvent).key === "Enter") { e.ev.preventDefault(); e.el.blur(); } },
  },
  "pj-crit": { change: (e) => { const k = sel(); if (k) void projectService.toggleCriterion(k, Number(e.on)); } },
  "pj-crit-del": { click: (e) => { const k = sel(); if (k) void projectService.removeCriterion(k, Number(e.on)); } },
  "pj-crit-add": { keydown: enter((e) => { const k = sel(); if (k) void projectService.addCriterion(k, e.value); }) },
  "pj-ready": { change: (e) => { const k = sel(); if (k) void projectService.update(k, { ready: e.checked }); } },
  "pj-dod": { change: (e) => { const k = sel(); if (k) void projectService.toggleDod(k, Number(e.on)); } },
  "pj-dor": { change: (e) => { const k = sel(); if (k) void projectService.toggleDor(k, Number(e.on)); } },
  "pj-branch": { click: () => { const k = sel(); if (k) void projectService.createBranch(k); } },
  "pj-work": { click: () => { const k = sel(); if (k) void projectService.work(k); } },
  "pj-prompt": { click: () => { const k = sel(); if (k) void projectService.viewPrompt(k); } },
  "pj-prompt-close": { click: () => projectService.closePrompt() },
  "pj-template": { click: () => void projectService.editTemplate() },
  "pj-template-commit": { click: () => void projectService.commitTemplate() },
  /* Multi Co-Dev (phase 1): the sprint's Co-Devs and its parallel plan (read-only) */
  "pj-sprint-codevs": { change: (e) => void projectService.setCodevs(e.on, parseCodevs(e.value)) },
  "pj-sprint-plan": { click: (e) => void projectService.loadPlan(e.on) },
  "pj-plan-close": { click: () => projectService.closePlan() },
  "pj-sprint-budget": { change: (e) => void projectService.apply({ op: "set_sprint_budget", id: e.on, budget_usd: e.value.trim() === "" ? null : Math.max(0, Number(e.value)) }) },
  /* Multi Co-Dev (the integration gate): the functional approval of the selected issue */
  /* ADR-0014 P5: the Project in `.dxtutor/board.json` */
  "pj-board-export": { click: () => void projectService.exportBoard() },
  "pj-board-import": { click: () => void projectService.importBoard() },
  "pj-functional-approve": { click: () => { const k = sel(); if (k) void projectService.approveFunctional(k); } },
  "pj-functional-revoke": { click: () => { const k = sel(); if (k) void projectService.revokeFunctional(k); } },
  /* Multi Co-Dev (fase 4): o painel «Rever e integrar» da issue (features/integration, no acto) */
  "pj-integration": {
    click: () => {
      const k = sel();
      const p = workspaceProjects.currentPath();
      if (k) services.integration?.open(k, p === "." ? undefined : p);
    },
  },
  "pj-audit": { click: () => { const k = sel(); if (k) void projectService.exportAudit(k); } },
  "pj-diff": { click: (e) => openDiff(e.on) },
  /* RF-A05: the drift of the rules in the issue's files */
  "pj-drift-open": { click: (e) => { const i = e.on.indexOf(":"); projectService.openViolation(e.on.slice(i + 1), Number(e.on.slice(0, i)) || null); } },
  "pj-drift-problems": { click: () => projectService.driftInProblems() },
  "pj-delete": { click: (e) => void projectService.remove(e.on) },
  "pj-comment": { keydown: enter((e) => { const k = sel(); if (k) void projectService.comment(k, e.value); }) },
  "pj-submit": { click: submit },
  "pj-sprint-start": { click: (e) => void projectService.apply({ op: "start_sprint", id: e.on }) },
  "pj-sprint-close": {
    click: async (e) => {
      const id = e.on, p = projectService.state().project;
      const next = p?.sprints.find((s) => s.state === "planned" && s.id !== id) ?? null;
      const where = next ? next.name : lb("theBacklog");
      if (await dialog.confirm(lb("closeSprint", { where }))) {
        void projectService.apply({ op: "close_sprint", id, carry_to: next?.id ?? null });
      }
    },
  },
  "pj-rel-del": { click: async (e) => { const version = e.on; if (await dialog.confirm(lb("deleteRelease", { version }))) void projectService.apply({ op: "delete_release", version }); } },
  "pj-retro-add": {
    keydown: enter((e) => {
      const active = projectService.state().project?.sprints.find((s) => s.state === "active");
      void projectService.apply({ op: "retro_add", kind: e.on, text: e.value, sprint: active?.id ?? null });
    }),
  },
  "pj-retro-del": { click: (e) => void projectService.apply({ op: "retro_delete", id: Number(e.on) }) },
  "pj-retro-backlog": {
    click: async () => {
      const p = projectService.state().project;
      for (const n of p?.retro.filter((x) => x.kind === "action") ?? []) {
        await projectService.apply({ op: "propose", title: n.text, kind: "task", source: "retro" });
      }
      projectService.setView("backlog");
    },
  },
  /* Board B: a method shows what it changes first; Apply makes it so */
  "pj-method": { click: (e) => void projectService.chooseMethod(e.on as Method) },
  "pj-method-apply": { click: () => void projectService.applyMethod() },
  "pj-method-cancel": { click: () => projectService.cancelMethod() },
  "pj-poker": { click: () => { const i = projectService.state().project?.issues.find((x) => x.key === sel()); if (i) poker.open(i); } },
  "pj-poker-card": { click: (e) => poker.pick(e.on) },
  "pj-poker-again": { click: () => poker.again() },
  "pj-poker-save": { click: () => void poker.save() },
  "pj-poker-close": { click: () => poker.close() },
  "pj-team-span": { click: (e) => void projectService.loadTeam(e.on as Span) },
  "pj-team-reload": { click: () => void projectService.loadTeam() },
  "pj-sprint-open": { click: () => openProject("board") },
  "pj-reload": { click: () => void projectService.open() },
  /* E2b: the specification view and the issue's requirements */
  "pj-spec-reload": { click: () => void projectService.loadSpec() },
  "pj-process-reload": { click: () => projectService.reloadProcess() },
  "pj-spec-open": {
    click: (e) => {
      const k = e.on.lastIndexOf("|");
      projectService.openViolation(e.on.slice(0, k), Number(e.on.slice(k + 1)) || null);
    },
  },
  "pj-req-add": { keydown: enter((e) => { const k = sel(); if (k) void projectService.linkRequirement(k, e.value); }) },
  "pj-req-del": { click: (e) => { const k = sel(); if (k) void projectService.unlinkRequirement(k, e.on); } },
};
bindActions(table);

/* other features send proposals to the inbox (PROJ-01): never issues straight into the project */
projectInbox.register(async (items) => {
  if (!tauriProjectGateway.available() || !workspace.root()) return 0;
  let n = 0;
  for (const it of items) if (await projectService.apply({ op: "propose", ...it })) n++;
  return n;
});

/* H2: another project of the workspace picked (status bar): the board is that project's */
workspaceProjects.onChange(() => {
  void refreshSprint();
  void tasks.refresh();
  if (projectService.state().status !== "idle") void projectService.open();
});

/* another folder opened in the desktop app: the project is that folder's */
document.addEventListener("dx:workspace", () => {
  const r = workspace.root();
  void refreshSprint();
  if (!r) return;
  void loadMe(r).then(() => {
    if (projectService.state().status !== "idle") void projectService.open();
  });
});
