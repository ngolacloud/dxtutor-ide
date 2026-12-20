/* ═════════ Co-Dev — adaptador: o Co-Dev abre a pasta do projecto sozinho (ADR-0017 D2) ═════════
   Os três comandos de `commands/scaffold.rs` (`codev_project_intent`, `codev_project_create`) pelo cliente IPC, com as
   respostas estreitadas aqui; a pasta dos projectos e o «abrir pasta» vêm do bridge (o único com `window`). */

import { scaffoldClient } from "../../../platform/tauri/scaffold";
import type { CreatedProject, MemoryFile, ProjectIntent } from "../domain/auto-project";
import * as bridge from "./legacy-bridge";

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export const autoProjectGateway = {
  intent: async (request: string, context: string, provider: string, model: string | null): Promise<ProjectIntent> => {
    const r = (await scaffoldClient().codevIntent(request, context, provider, model)) as Record<string, unknown>;
    return { project: r?.project === true, name: str(r?.name) || "co-dev-project", source: str(r?.source) };
  },
  create: async (name: string, files: MemoryFile[]): Promise<CreatedProject> => {
    const r = (await scaffoldClient().codevCreate(bridge.projectsHome(), name, files)) as Record<string, unknown>;
    const dir = str(r?.dir);
    if (!dir) throw new Error("the backend made no folder");
    return { dir, name: str(r?.name), files: typeof r?.files === "number" ? r.files : 0, git: str(r?.git) };
  },
  open: (dir: string): Promise<boolean> => bridge.openFolder(dir),
};
