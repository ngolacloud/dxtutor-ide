/* ═════════ Co-Dev — adaptador: o Co-Dev abre a pasta do projecto sozinho (ADR-0017 D2) ═════════
   Os três comandos de `commands/scaffold.rs` (`codev_project_intent`, `codev_project_create`) pelo cliente IPC, com as
   respostas estreitadas aqui; a pasta dos projectos e o «abrir pasta» vêm do bridge (o único com `window`). */

import { scaffoldClient } from "../../../platform/tauri/scaffold";
import { projectClient } from "../../../platform/tauri/project";
import { fsClient } from "../../../platform/tauri/fs";
import { readTextFile } from "../../../platform/tauri/arch";
import { asSize, type CreatedProject, type MemoryFile, type ProjectIntent } from "../domain/auto-project";
import { isMissingFileError } from "../domain/engine-reason";
import { asStanding, type Standing } from "../domain/phase";
import { asFromTemplate, type FromTemplate, type StartCheck } from "../domain/start";
import type { AnsweredQuestion } from "../domain/question";
import * as bridge from "./legacy-bridge";

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export const autoProjectGateway = {
  intent: async (request: string, context: string, provider: string, model: string | null): Promise<ProjectIntent> => {
    const r = (await scaffoldClient().codevIntent(request, context, provider, model)) as Record<string, unknown>;
    return { project: r?.project === true, name: str(r?.name) || "co-dev-project", source: str(r?.source), size: asSize(r?.size), reason: str(r?.reason) };
  },
  create: async (name: string, files: MemoryFile[], request: string): Promise<CreatedProject> => {
    const r = (await scaffoldClient().codevCreate(bridge.projectsHome(), name, files, request)) as Record<string, unknown>;
    const dir = str(r?.dir);
    if (!dir) throw new Error("the backend made no folder");
    return { dir, name: str(r?.name), files: typeof r?.files === "number" ? r.files : 0, git: str(r?.git) };
  },
  /** ADR-0024 N4: the phase the project is in, and the answers its brief keeps (how many it kept). */
  phase: async (root: string): Promise<Standing | null> => asStanding(await scaffoldClient().codevPhase(root)),
  answers: async (root: string, said: AnsweredQuestion[]): Promise<number> => Number(await scaffoldClient().codevAnswers(root, said)) || 0,
  /** ADR-0024 N5: what solves each condition of the project's start. */
  start: {
    accept: async (root: string, path: string): Promise<void> => void (await scaffoldClient().startStack(root, path)),
    template: async (root: string, id: string, write: boolean): Promise<FromTemplate> => asFromTemplate(await scaffoldClient().startTemplate(root, id, write)),
    issue: async (root: string): Promise<string> => str(await scaffoldClient().startIssue(root)),
    saveChecks: async (root: string, checks: StartCheck[]): Promise<void> => void (await projectClient().apply(root, { op: "settings", checks })),
    run: async (root: string, checks: StartCheck[]): Promise<boolean> => (await scaffoldClient().startRun(root, checks)) === true,
  },
  open: (dir: string): Promise<boolean> => bridge.openFolder(dir),
  /** D3: the projects folder (the chosen one or the default) and whether it exists / is granted. */
  home: async (): Promise<{ path: string; exists: boolean; granted: boolean; chosen: boolean }> => {
    const chosen = bridge.projectsHome();
    const r = (await scaffoldClient().codevHome(chosen)) as Record<string, unknown>;
    return { path: str(r?.path), exists: r?.exists === true, granted: r?.granted === true, chosen: !!chosen };
  },
  /** D3: the native folder dialog → the new projects folder (`false`: cancelled). */
  pickHome: async (): Promise<boolean> => {
    const p = await fsClient().pickFolder();
    if (!p) return false;
    bridge.setProjectsHome(p);
    return true;
  },
  resetHome: (): void => bridge.setProjectsHome(null),
  /** D3: does the open folder have this file? Only «does not exist» says no; any other error lets the agent decide. */
  fileExists: (path: string): Promise<boolean> =>
    readTextFile(path).then(
      () => true,
      (e: unknown) => !isMissingFileError(e instanceof Error ? e.message : String(e)),
    ),
};
