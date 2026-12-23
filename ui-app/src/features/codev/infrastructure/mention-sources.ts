/* ═══════════ Co-Dev — adaptador: de onde vêm as menções «@» (ADR-0018 G1) ═══════════
   Os comandos Tauri de leitura (`list_symbols`, `git_log`, `git_show`, `project_load`) e o que a feature Testing e o
   painel registam em `services`. Não toca no `window` (regra A8). */

import { isDesktop } from "../../../platform/tauri/core";
import { codeintelClient } from "../../../platform/tauri/codeintel";
import { gitClient } from "../../../platform/tauri/git";
import { projectClient } from "../../../platform/tauri/project";
import { services } from "../../../app/services";
import { workspaceProjects } from "../../../app/workspace-projects";
import type { MentionSources } from "../application/mentions";
import * as bridge from "./legacy-bridge";

const MAX_COMMITS = 200;
const folder = (): string | null => (isDesktop() ? workspaceProjects.root() : null);

/** O texto de um ficheiro pelo caminho relativo (as chaves do workspace são absolutas). */
function textOf(rel: string): string | null {
  const files = bridge.files() ?? {};
  const key = Object.keys(files).find((k) => bridge.shortPath(k) === rel);
  return key ? files[key].content : null;
}

export const mentionSources: MentionSources = {
  files: () => Object.keys(bridge.files() ?? {}).map((k) => bridge.shortPath(k)),
  text: textOf,
  symbols: async () => {
    const root = folder();
    return root ? codeintelClient().symbols(root) : [];
  },
  tests: async () => (await services.tests?.known?.()) ?? [],
  project: async () => {
    const root = isDesktop() ? workspaceProjects.currentDir() : null;
    return root ? projectClient().load(root) : null;
  },
  commits: async () => {
    const root = folder();
    return root ? gitClient().log(root, MAX_COMMITS) : [];
  },
  show: async (hash) => {
    const root = folder();
    return root ? gitClient().show(root, hash) : "";
  },
  terminals: () => services.panel?.terminals?.() ?? [],
};
