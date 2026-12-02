/* ═════════ dxtutor IDE — feature: the explorer's right-click on a folder ═════════
   A project folder of the workspace (H2) carries its development flow: «Create backlog with Co-Dev…» (the Co-Dev
   reads the whole project and proposes the backlog — `/backlog`), the Project board, a Co-Dev conversation in it,
   its tests and lint in a terminal, the RUN, a terminal there; every folder has New File/Folder and Copy Path.
   Composition root: the use case gets the workspace's projects, Co-Dev, the Project, the terminal, the RUN and the
   explorer's launchers; the hooks open the menu. The project entries only exist in the desktop app with a folder. */

import { toast } from "../../core";
import { translator } from "../../app/i18n";
import { services } from "../../app/services";
import { workspaceStore } from "../../app/store";
import { copyText } from "../../app/clipboard";
import { workspaceProjects } from "../../app/workspace-projects";
import { isDesktop } from "../../platform/tauri/core";
import { newFile, newFolder } from "../explorer";
import { newChat } from "../codev";
import { makeFolderMenu } from "./application/folder-menu";
import { bridge } from "./infrastructure/legacy-bridge";
import { bindMenuHooks } from "./ui/hooks";
import { EXPLORER_MENU_MESSAGES } from "./ui/messages";

const t = translator(EXPLORER_MENU_MESSAGES);

export const folderMenu = makeFolderMenu(
  {
    workspace: {
      root: () => workspaceProjects.root(),
      rootKey: () => workspaceStore.root,
      projects: () => workspaceProjects.list(),
      currentPath: () => workspaceProjects.currentPath(),
      select: (p) => workspaceProjects.select(p),
    },
    codev: {
      send: (q) => bridge.sendPrompt(q),
      newConversation: () => {
        newChat();
        bridge.focusChat();
      },
    },
    board: { open: () => services.project?.openProject() },
    terminal: {
      open: (cwd) => bridge.term()?.open?.(cwd),
      run: (cmd, cwd, label) => void bridge.term()?.runTask?.(cmd, { cwd, label }),
    },
    runner: { available: () => !!services.runner?.available(), run: () => void services.runner?.run() },
    files: { newFile: (p) => newFile(p), newFolder: (p) => newFolder(p) },
    copy: async (text) => void (await copyText(text)),
    toast: (m) => toast(m),
    desktop: () => isDesktop(),
  },
  (text) => t("copied", { text }),
);

/* a turn later: PairCode's right-click (registered while it evaluates) runs first and keeps its own */
setTimeout(() => bindMenuHooks(folderMenu, t), 0);
