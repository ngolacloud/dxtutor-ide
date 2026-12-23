/* ═════════ cliente IPC: Project (SQLite) — docs/v2/UI-AUDIT.md, item 5 (fase A5) ═════════
   Contratos de `project_load`, `project_apply`, `project_issue` e `project_reports`
   (src-tauri/src/board.rs sobre `tutor_board::project`). Os payloads chegam como `unknown`: a
   feature `project` estreita-os no seu domínio. Um erro de regra chega rejeitado com
   `{code, message, overridable}`. Ver IPC-MATRIX.md §17. */
import { invoke, listen, type Invoker } from "./core";

export const projectClient = (inv: Invoker = invoke) => ({
  load: (root: string): Promise<unknown> => inv<unknown>("project_load", { root }),
  /** ADR-0014 P4b1: the folder's Project, or `null` without one — never creates it (`load` does). */
  peek: (root: string): Promise<unknown> => inv<unknown>("project_peek", { root }),
  /** Uma operação atómica (`{op: "move", key, to, reason?}`, `{op: "create_issue", …}`, …). */
  /** H2: `workspace` — a pasta aberta, quando o Project (`root`) é o de um projecto dentro dela. */
  apply: (root: string, op: Record<string, unknown>, workspace?: string | null): Promise<unknown> =>
    inv<unknown>("project_apply", { root, op, ...(workspace && workspace !== root ? { workspace } : {}) }),
  issue: (root: string, key: string): Promise<unknown> => inv<unknown>("project_issue", { root, key }),
  /** ADR-0014 P2: links the commit at `HEAD` of `root` (read from git in Rust, with its branch) to the issues its subject
   *  or branch name cites; `null` without a Project in the folder (none is created). P2b: a lane commit (made on another
   *  branch without a checkout) names its branch in `lane` — its tip is the commit. */
  linkHead: (root: string, lane?: string): Promise<unknown> => inv<unknown>("project_link_head", { root, ...(lane ? { lane } : {}) }),
  /** Runs the tests of an issue in Testing: `{outcome: passed|failed|no_tests|not_run|moved, summary, commands, project}`. */
  testIssue: (root: string, key: string, workspace?: string | null): Promise<unknown> =>
    inv<unknown>("project_test_issue", { root, key, ...(workspace && workspace !== root ? { workspace } : {}) }),
  reports: (root: string): Promise<unknown> => inv<unknown>("project_reports", { root }),
  /** ADR-0018 G5a: the running sprint in one line; `null` without one (no Project is created). */
  sprint: (root: string): Promise<unknown> => inv<unknown>("project_sprint", { root }),
  /** ADR-0018 G5a: what each person did since `since` (ms), what they have now, and who pairs with whom. */
  team: (root: string, since: number): Promise<unknown> => inv<unknown>("project_team", { root, since }),
  /** O prompt exacto com que a issue vai ao Co-Dev (RF-B03): template do projecto ou embutido. */
  /** H2: `workspace` — the open folder the paths of the issue are relative to (the Project's may be inside it). */
  issuePrompt: (root: string, key: string, workspace: string | null = null): Promise<unknown> => inv<unknown>("project_issue_prompt", { root, key, workspace }),
  /** O registo de auditoria do Co-Dev (RF-T01): de uma issue, ou da pasta com `issue: null`. */
  audit: (root: string, issue: string | null): Promise<unknown> => inv<unknown>("project_audit", { root, issue }),
  /** RF-A05: the repository against the architect's rules (`arch_conformance`; `null`: no rules file). */
  conformance: (root: string): Promise<unknown> => inv<unknown>("arch_conformance", { root }),
  /** Multi Co-Dev (phase 1): the parallel plan of a sprint (read-only) — `sprint: null` the active one, else the next
   *  planned; `codevs: null` the sprint's own count. */
  sprintPlan: (root: string, sprint: string | null, codevs: number | null, workspace: string | null = null): Promise<unknown> =>
    inv<unknown>("project_sprint_plan", { root, sprint, codevs, workspace }),
  /** Multi Co-Dev (phase 2): may a Co-Dev session start `key` while the sessions of `running` work in the same
   *  tree? `{overlaps: [{a, b, paths, total, globs}], files}` — empty `overlaps`: it may (read-only). H2: `project`
   *  and `runningProjects` (one per `running`) say in which project of the workspace each issue is (`""`: the root's). */
  scopeOverlap: (root: string, key: string, running: string[], project: string | null = null, runningProjects: string[] | null = null): Promise<unknown> =>
    inv<unknown>("project_scope_overlap", { root, key, running, ...(runningProjects ? { project, runningProjects } : {}) }),
  /** E2b: the folder's specification with its problems and the issues that implement each item (read-only). */
  spec: (root: string): Promise<unknown> => inv<unknown>("project_spec", { root }),
  /** The issue's process (requirements → architecture → implementation → tests → documentation → review), each step
   *  with its state read from what the IDE recorded (read-only). `root`: the open folder; `project`: the project of the
   *  workspace the issue is in (`null`: the root's). */
  process: (root: string, key: string, project: string | null = null): Promise<unknown> => inv<unknown>("project_issue_process", { root, key, project }),
  /** Board B: what choosing `method` changes in the settings, and what stays (the user's); writes nothing. */
  methodPreview: (root: string, method: string, lang: string): Promise<unknown> => inv<unknown>("project_method_preview", { root, method, lang }),
  /** `/project`: creates the Project from `.dxtutor/backlog.json` and the plan Co-Dev proposed, if the file is still
   *  the one the plan was made from (`hash`); `ready` approves as Ready the issues that lack nothing else (audited);
   *  `done` creates the issues the draft says are already built (evidence checked in Rust) straight in Done.
   *  `{project, created, existing, sprints, ready, done, notReady}`. */
  createFromBacklog: (root: string, hash: string, plan: unknown, ready: boolean, lang: string, draftRoot: string | null = null, done = false): Promise<unknown> =>
    inv<unknown>("project_create_from_backlog", { root, hash, plan, ready, lang, draftRoot, done }),
  /** ADR-0014 P5: writes the Project to `.dxtutor/board.json` (audited; the secrets masked): `{path, issues, masked}`. */
  exportBoard: (root: string, workspace: string | null = null): Promise<unknown> => inv<unknown>("project_export", { root, workspace }),
  /** What importing that file would change, with its version (`hash`); `null` without a file. Writes nothing. */
  importPreview: (root: string): Promise<unknown> => inv<unknown>("project_import_preview", { root }),
  /** Replaces the Project by the file, if it is still the version `hash` (audited; what was here is kept in a copy):
   *  `{project, backup}`. */
  importBoard: (root: string, hash: string, workspace: string | null = null): Promise<unknown> => inv<unknown>("project_import", { root, hash, workspace }),
});

/** `backlog://proposal` — a backlog session's tool (`backlog_propose`/`project_propose`) proposed something:
 *  `{session, proposal: {kind, path, hash, draft, plan}}`. */
export const onBacklogProposal = (h: (payload: unknown) => void): Promise<() => void> => listen("backlog://proposal", h);

export type ProjectClient = ReturnType<typeof projectClient>;
