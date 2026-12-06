/* ═════════ feature `inbox` — adaptador Tauri ═════════
   `notify_desktop` (src-tauri/src/commands/notify.rs): a notificação do sistema, com o programa fixo no Rust e o
   texto mascarado lá. Sem `window` (o cliente tipado é que o toca). */
import { invoke, isDesktop, type Invoker } from "../../../platform/tauri/core";
import type { NotifierPort } from "../application/ports";

export const desktop = (): boolean => isDesktop();

export const tauriNotifier = (inv: Invoker = invoke, isDesk: () => boolean = desktop): NotifierPort => ({
  notify: async (title, body) => (isDesk() ? inv<boolean>("notify_desktop", { title, body }) : false),
});
