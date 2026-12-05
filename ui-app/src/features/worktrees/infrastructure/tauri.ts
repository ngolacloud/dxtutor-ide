/* ═════════ feature `worktrees` — adaptador Tauri ═════════
   `worktree_setup_get`/`worktree_setup_save` (src-tauri/src/commands/codev_worktree.rs). Sem `window`. */
import { invoke, isDesktop, type Invoker } from "../../../platform/tauri/core";
import type { SetupBackend } from "../application/ports";

export const tauriSetup = (inv: Invoker = invoke, desktop: () => boolean = isDesktop): SetupBackend => ({
  available: () => desktop(),
  get: (root) => inv<unknown>("worktree_setup_get", { root }),
  save: (root, link, copy) => inv<unknown>("worktree_setup_save", { root, link, copy }),
});
