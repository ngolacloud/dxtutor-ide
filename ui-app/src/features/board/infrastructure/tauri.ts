/* ═════════ feature `board` — adaptador Tauri (ADR-0006, R3b) ═════════
   `board_load`/`board_save`/`board_move_to_project` (src-tauri/src/board.rs): o backlog de uma pasta, num SQLite da
   app (chaveado pela raiz). Não toca em `window` (o cliente tipado é que o faz). */

import { invoke, type Invoker } from "../../../platform/tauri/core";
import type { BacklogDto } from "../domain/persist";

/** `(old id, key)` of the issues created in the Project, and of the ones it already had by title. */
export interface MovedDto { created: Array<[string, string]>; present: Array<[string, string]> }

export const tauriBoard = (inv: Invoker = invoke) => ({
  load: (root: string): Promise<BacklogDto | null> => inv<BacklogDto | null>("board_load", { root }),
  /** ADR-0014 P4b3: the board of `root` moves to the Project of `project` (once); `null` when there was nothing to move. */
  move: (root: string, project: string, lang: string): Promise<MovedDto | null> => inv<MovedDto | null>("board_move_to_project", { root, project, lang }),
  save: (root: string, backlog: BacklogDto): Promise<void> => inv<void>("board_save", { root, backlog }),
});
