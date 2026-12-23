/* ═════════ feature `project` — `.dxtutor/board.json` (ADR-0014 P5) ═════════
   What the store says of the file (`project_import_preview`), narrowed. Pure. */

import type { Check } from "./types";
import { parseProject, type Project } from "./types";

export const BOARD_FILE = ".dxtutor/board.json";

export interface BoardFile {
  /** The version of the file that was looked at: only that one is imported. */
  hash: string;
  issues: number;
  sprints: number;
  added: string[];
  changed: string[];
  /** Issues only this Project has: an import loses them, an export takes them to the file. */
  removed: string[];
  settingsChanged: boolean;
  planningChanged: boolean;
  /** The mandatory checks the file brings, when they are not the ones here (they are commands that run). */
  checks: Check[] | null;
  guidedOff: boolean;
  approvals: string[];
  same: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** `null`: there is no file (or the answer is not one). */
export function parseBoardFile(v: unknown): BoardFile | null {
  if (!isObj(v) || typeof v.hash !== "string" || !v.hash) return null;
  return {
    hash: v.hash,
    issues: num(v.issues),
    sprints: num(v.sprints),
    added: strs(v.added),
    changed: strs(v.changed),
    removed: strs(v.removed),
    settingsChanged: v.settingsChanged === true,
    planningChanged: v.planningChanged === true,
    checks: Array.isArray(v.checks) ? v.checks.filter(isObj).map((c) => ({ name: String(c.name ?? ""), command: String(c.command ?? "") })) : null,
    guidedOff: v.guidedOff === true,
    approvals: strs(v.approvals),
    same: v.same === true,
  };
}

export function parseExported(v: unknown): { issues: number; masked: number } | null {
  return isObj(v) && typeof v.path === "string" ? { issues: num(v.issues), masked: num(v.masked) } : null;
}

export function parseImported(v: unknown): { project: Project; backup: string | null } | null {
  const project = isObj(v) ? parseProject(v.project) : null;
  return project && isObj(v) ? { project, backup: typeof v.backup === "string" ? v.backup : null } : null;
}

/** `A, B, C and 4 more`, with the caller's words for the rest. */
export function some(keys: string[], more: (n: number) => string, max = 12): string {
  return keys.length > max ? `${keys.slice(0, max).join(", ")} ${more(keys.length - max)}` : keys.join(", ");
}
