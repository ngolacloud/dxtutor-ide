/* ═════════ feature `worktrees` — adaptador Tauri ═════════
   `worktree_setup_get`/`worktree_setup_save` (src-tauri/src/commands/codev_worktree.rs), o `git_refs` (de onde um
   ramo novo pode começar) e o evento `worktree://progress` (cada passo de uma worktree a ser criada). Sem `window`. */
import { invoke, isDesktop, listen, type Invoker } from "../../../platform/tauri/core";
import type { SetupBackend } from "../application/ports";
import { baseRefs, type BaseRef, type RefsDto } from "../domain/bases";

export const tauriSetup = (inv: Invoker = invoke, desktop: () => boolean = isDesktop): SetupBackend => ({
  available: () => desktop(),
  get: (root) => inv<unknown>("worktree_setup_get", { root }),
  save: (root, link, copy) => inv<unknown>("worktree_setup_save", { root, link, copy }),
});

/** Os pontos de partida de um ramo novo no repositório de `root` (o ramo actual primeiro). */
export const tauriBases = (inv: Invoker = invoke) => async (root: string): Promise<BaseRef[]> =>
  baseRefs(await inv<RefsDto>("git_refs", { root }));

/** Cada passo de uma worktree a ser criada, como o backend o diz (só na app desktop). */
export function onProgress(cb: (payload: unknown) => void): void {
  if (isDesktop()) void listen("worktree://progress", cb);
}
