/* ═════════ feature `project` — use case: what the Tasks pane reads of the Project (ADR-0014 P4b1) ═════════
   Keeps the last list read for the current project's folder. Reading never creates a Project (`project_peek`), and an
   answer that arrives after another folder opened is dropped. `changed` runs only when the list is another one, so
   the pane may ask on every draw without looping. No DOM, no window. */

import { taskList, type TaskList } from "../domain/task-list";
import { parseProject } from "../domain/types";

export interface TaskFeedDeps {
  available(): boolean;
  root(): string | null;
  /** The Project of the folder, or `null` when it has none. */
  peek(root: string): Promise<unknown>;
  now(): number;
  changed(): void;
  failed(e: unknown): void;
}

/** A draw reads again what is older than this: Co-Dev and the integration gate move issues in the backend. */
const STALE_MS = 2000;

export function makeTaskFeed(d: TaskFeedDeps) {
  let of: string | null = null;
  let list: TaskList | null = null;
  let at = -Infinity;
  let seq = 0;
  let reading: string | null = null;

  function take(root: string | null, next: TaskList | null): void {
    const same = of === root && JSON.stringify(next) === JSON.stringify(list);
    const nothing = next === null && list === null;
    of = root;
    list = next;
    if (!same && !nothing) d.changed();
  }

  async function refresh(): Promise<void> {
    const r = d.root();
    const n = ++seq;
    if (!d.available() || !r) return take(null, null);
    reading = r;
    try {
      const raw = await d.peek(r);
      if (n !== seq || d.root() !== r) return;
      take(r, taskList(raw === null ? null : parseProject(raw)));
    } catch (e: unknown) {
      if (n === seq) d.failed(e); // what was read before stays on the screen
    } finally {
      if (n === seq) {
        reading = null;
        at = d.now();
      }
    }
  }

  return {
    refresh,
    /** The list of the current folder now; reads it in the background when it is old or another folder's. */
    current(): TaskList | null {
      const r = d.root();
      if (d.available() && r && reading !== r && (of !== r || d.now() - at > STALE_MS)) void refresh();
      return of === r ? list : null;
    },
  };
}
