/* ═════════ feature `project` — gateway over the Tauri commands `project_*` ═════════ */

import { projectClient } from "../../../platform/tauri/project";
import { workspaceProjects } from "../../../app/workspace-projects";
import { isDesktop } from "../../../platform/tauri/core";
import { fsClient } from "../../../platform/tauri/fs";
import { archRulesCommit } from "../../../platform/tauri/arch";
import type { ProjectGateway } from "../application/ports";

const client = projectClient();

export const tauriProjectGateway: ProjectGateway = {
  available: () => isDesktop(),
  load: (root) => client.load(root),
  peek: (root) => client.peek(root),
  apply: (root, op, workspace) => client.apply(root, op, workspace),
  issue: (root, key) => client.issue(root, key),
  linkHead: (root, lane) => client.linkHead(root, lane),
  testIssue: (root, key, workspace) => client.testIssue(root, key, workspace),
  reports: (root) => client.reports(root),
  sprint: (root) => client.sprint(root),
  team: (root, since) => client.team(root, since),
  audit: (root, issue) => client.audit(root, issue),
  issuePrompt: (root, key) => client.issuePrompt(root, key, workspaceProjects.root()),
  conformance: (root) => client.conformance(root),
  sprintPlan: (root, sprint, codevs) => client.sprintPlan(root, sprint, codevs, workspaceProjects.root()),
  spec: (root) => client.spec(root),
  // the backend wants the open folder and the project inside it (H2): the Project's folder is the current project's
  process: (root, key) => {
    const ws = workspaceProjects.root();
    const path = workspaceProjects.currentPath();
    return ws && path !== "." && workspaceProjects.currentDir() === root ? client.process(ws, key, path) : client.process(root, key, null);
  },
  methodPreview: (root, method, lang) => client.methodPreview(root, method, lang),
  createFromBacklog: (root, hash, plan, ready, lang, draftRoot, done) => client.createFromBacklog(root, hash, plan, ready, lang, draftRoot ?? null, done ?? false),
  exportBoard: (root) => client.exportBoard(root, workspaceProjects.root()),
  importPreview: (root) => client.importPreview(root),
  importBoard: (root, hash) => client.importBoard(root, hash, workspaceProjects.root()),
};

/** RF-B04: writes a template file inside the open folder (`write_file`). */
export const writeProjectFile = (root: string, rel: string, content: string): Promise<void> => fsClient().writeFile(root, rel, content);

/** RF-B04 (F4.4): the template's own commit (`arch_rules_commit` takes only `.dxtutor/prompts/*.md`
 *  from the tech lead). */
export const commitProjectFile = (root: string, rel: string, message: string): Promise<string> => archRulesCommit(root, [rel], message);
