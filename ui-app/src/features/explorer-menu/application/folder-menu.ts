/* Explorer menu — use case: the entries of a folder and what each one does. */

import {
  absolute,
  backlogRequest,
  folderMenu,
  prefixOf,
  projectAt,
  relOf,
  type EntryId,
  type Item,
  type MenuProject,
} from "../domain/menu";
import type { MenuPorts } from "./ports";

export interface Target {
  rel: string;
  project: MenuProject | null;
  items: Item[];
}

export function makeFolderMenu(ports: MenuPorts, copied: (what: string) => string) {
  const { workspace } = ports;

  /** The menu for a tree row's folder (`data-dpath`); null when the folder is not in the workspace. */
  function target(dpath: string): Target | null {
    const rel = relOf(dpath, workspace.rootKey());
    if (rel === null) return null;
    const desktop = ports.desktop() && workspace.root() !== null;
    const projects = workspace.projects();
    const project = desktop ? projectAt(rel, projects) : null;
    const items = folderMenu({
      rel,
      project,
      several: projects.length > 1,
      current: !!project && project.path === workspace.currentPath(),
      desktop,
      runner: ports.runner.available(),
    });
    return { rel, project, items };
  }

  /** The project first becomes the current one: the Project board, the new conversation and the backlog session
   *  work in the current project (H2). */
  const inProject = (t: Target): MenuProject => {
    const p = t.project!;
    workspace.select(p.path);
    return p;
  };

  async function run(t: Target, id: EntryId): Promise<void> {
    const root = workspace.root();
    const dir = root ? absolute(root, t.rel) : null;
    switch (id) {
      case "backlog":
        ports.codev.send(backlogRequest(inProject(t)));
        return;
      case "board":
        inProject(t);
        ports.board.open();
        return;
      case "codev":
        inProject(t);
        ports.codev.newConversation();
        return;
      case "select":
        inProject(t);
        return;
      case "test":
      case "lint": {
        const p = t.project!,
          cmd = id === "test" ? p.test : p.lint;
        if (cmd && dir) ports.terminal.run(cmd, dir, `${id === "test" ? "Tests" : "Lint"}: ${p.name}`);
        return;
      }
      case "run":
        ports.runner.run();
        return;
      case "terminal":
        if (dir) ports.terminal.open(dir);
        return;
      case "newFile":
        ports.files.newFile(prefixOf(t.rel));
        return;
      case "newFolder":
        ports.files.newFolder(prefixOf(t.rel));
        return;
      case "copyPath":
      case "copyRel": {
        const text = id === "copyRel" ? t.rel : (dir ?? t.rel);
        await ports.copy(text);
        ports.toast(copied(text));
        return;
      }
    }
  }

  return { target, run };
}

export type FolderMenu = ReturnType<typeof makeFolderMenu>;
