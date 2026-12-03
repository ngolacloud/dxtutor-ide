/* ═════════ Explorer menu — domain: what the right-click on a folder offers ═════════
   A folder of the open workspace that is one of its projects (`workspace_projects`, H2) gets the project's
   development flow: its backlog from the code, its Project board, a Co-Dev conversation in it, its tests and lint,
   the RUN (the workspace's root), a terminal there. Any other folder gets the file actions. Pure: no DOM, no window. */

export type EntryId =
  | "backlog"
  | "board"
  | "codev"
  | "select"
  | "test"
  | "lint"
  | "run"
  | "terminal"
  | "newFile"
  | "newFolder"
  | "copyPath"
  | "copyRel";

export interface Entry {
  id: EntryId;
  /** shown on the right, e.g. the test command */
  detail?: string;
}
export type Item = Entry | "sep";

/** A project of the workspace, as `workspace_projects` gives it. */
export interface MenuProject {
  name: string;
  /** relative to the workspace, `"."` for the root */
  path: string;
  test: string | null;
  lint: string | null;
}

export interface FolderFacts {
  /** the folder, relative to the workspace (`"."`: the root) */
  rel: string;
  /** the project this folder IS (not merely inside), or null */
  project: MenuProject | null;
  /** the workspace has more than one project */
  several: boolean;
  /** this project is already the current one */
  current: boolean;
  /** the desktop app with a folder open (terminal, Co-Dev, Project) */
  desktop: boolean;
  /** the RUN can run this workspace */
  runner: boolean;
}

/** The folder of a tree row, relative to the workspace: the row's `data-dpath` is the key in the file map
 *  (`<root key><rel>`; the root folder's is the root key without its `/`). `null`: not in the workspace. */
export function relOf(dpath: string, rootKey: string): string | null {
  const key = rootKey.endsWith("/") ? rootKey : `${rootKey}/`;
  if (dpath === key.slice(0, -1)) return ".";
  if (!dpath.startsWith(key)) return null;
  const rel = dpath.slice(key.length).replace(/\/+$/, "");
  return rel || ".";
}

/** The project whose folder is exactly `rel`. */
export const projectAt = <P extends { path: string }>(rel: string, projects: readonly P[]): P | null =>
  projects.find((p) => p.path === rel) ?? null;

/** The absolute folder: the workspace's folder and `rel`. */
export const absolute = (root: string, rel: string): string =>
  rel === "." ? root : `${root.replace(/\/+$/, "")}/${rel}`;

/** What goes in the file map for a new file or folder there (the palette's prefill). */
export const prefixOf = (rel: string): string => (rel === "." ? "" : `${rel}/`);

/** The entries for the folder. */
export function folderMenu(f: FolderFacts): Item[] {
  const files: Item[] = [{ id: "newFile" }, { id: "newFolder" }];
  const tail: Item[] = [
    ...(f.desktop ? ([{ id: "terminal" }] as Item[]) : []),
    "sep",
    { id: "copyPath" },
    { id: "copyRel" },
  ];
  const p = f.project;
  if (!p || !f.desktop) return [...files, ...tail];
  const flow: Item[] = [{ id: "backlog" }, { id: "board" }, { id: "codev" }];
  if (f.several && !f.current) flow.push({ id: "select" });
  const checks: Item[] = [];
  if (p.test) checks.push({ id: "test", detail: p.test });
  if (p.lint) checks.push({ id: "lint", detail: p.lint });
  if (f.runner && p.path === ".") checks.push({ id: "run" });
  return [...flow, "sep", ...(checks.length ? [...checks, "sep" as const] : []), ...files, ...tail];
}

/** The request that delegates the backlog to Co-Dev (`/backlog`, toolset 11): the whole project read, the features it
 *  already has and the ones still missing or broken. The session works in the current project (H2), which the menu
 *  selects first. */
export function backlogRequest(p: MenuProject): string {
  const where = p.path === "." ? "this folder" : `the project ${p.name} (folder ${p.path}/)`;
  return (
    `/backlog from the whole code of ${where}: read all of it — code, tests, README, docs and configuration — and ` +
    "list every feature it already implements and what is missing or broken (features to add and fixes)"
  );
}
