/* ═════════ feature `schedules` — adaptador Tauri ═════════
   `schedules_status`, `schedule_plan`, `schedule_add`, `schedule_remove`, `schedule_pause`, `schedule_run`
   (src-tauri/src/commands/schedules.rs). Sem `window`. */
import { invoke, isDesktop, type Invoker } from "../../../platform/tauri/core";
import type { SchedulesBackend } from "../application/ports";

export const tauriSchedules = (inv: Invoker = invoke, desktop: () => boolean = isDesktop): SchedulesBackend => ({
  available: () => desktop(),
  status: () => inv<unknown>("schedules_status"),
  plan: (root, input) => inv<unknown>("schedule_plan", { root, input }),
  add: (root, input, created) => inv<unknown>("schedule_add", { root, input, created }),
  remove: (id) => inv<unknown>("schedule_remove", { id }),
  pause: (id, paused) => inv<unknown>("schedule_pause", { id, paused }),
  run: (id) => inv<unknown>("schedule_run", { id }),
});
