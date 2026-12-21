/* ═════════ Co-Dev — vista: o cartão do Co-Dev que abre a pasta do projecto sozinho (ADR-0017 D2) ═════════
   Um cartão na conversa que diz o que está a acontecer (a criar, criada e aberta, falhou); os parâmetros (a pasta, o
   erro) são escapados antes de entrar no HTML do catálogo. */

import { esc } from "../../../core";
import { card } from "./chat-view";
import type { AutoProjectCopyKey, AutoProjectStatus } from "../application/auto-project";

export function autoProjectStatus(t: (k: AutoProjectCopyKey, p?: Record<string, string | number>) => string): AutoProjectStatus {
  const c = card("co-dev", "");
  c.el.classList.add("cdv-auto-project");
  return {
    set: (k, params) => {
      const safe: Record<string, string | number> = {};
      Object.entries(params ?? {}).forEach(([key, v]) => (safe[key] = typeof v === "number" ? v : esc(v)));
      c.bd.innerHTML = t(k, safe);
    },
    remove: () => c.el.remove(),
  };
}
