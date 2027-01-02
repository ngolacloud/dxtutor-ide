/* ═════════ Co-Dev — vista: o cartão do Co-Dev que abre a pasta do projecto sozinho (ADR-0017 D2) ═════════
   Um cartão na conversa que diz o que está a acontecer (a criar, criada e aberta, falhou); os parâmetros (a pasta, o
   erro) são escapados antes de entrar no HTML do catálogo.
   ADR-0024 N3: por baixo, o tamanho do pedido com o motivo (texto do modelo: escapado) e os botões que o escolhem ou mudam
   (`data-action="project-size"`, o tamanho em `data-on`). */

import { esc } from "../../../core";
import { card } from "./chat-view";
import type { AutoProjectCopyKey, AutoProjectStatus, TriageState } from "../application/auto-project";
import type { CODEV_AUTO_PROJECT_MESSAGES } from "./auto-project-messages";

type Key = keyof (typeof CODEV_AUTO_PROJECT_MESSAGES)["en"];
type T = (k: Key, p?: Record<string, string | number>) => string;

const sizeButton = (size: "small" | "product", label: string): string =>
  `<button class="mini" data-action="project-size" data-on="${size}">${label}</button>`;

/** O tamanho do pedido, o motivo e o que a pessoa pode fazer. */
export function triageHtml(t: T, s: TriageState): string {
  if (s.how === "ask" || !s.size) {
    const why = s.reason ? ` ${t("sizeWhy", { reason: esc(s.reason) })}` : "";
    return `<div class="cdv-triage">${t("sizeAsk")}${why}<div class="cdv-triage-acts">${sizeButton("small", t("askSmall"))} ${sizeButton("product", t("askProduct"))}</div></div>`;
  }
  const small = s.size === "small";
  const why = s.reason ? ` ${t("sizeWhy", { reason: esc(s.reason) })}` : "";
  const change = small ? sizeButton("product", t("toProduct")) : sizeButton("small", t("toSmall"));
  return `<div class="cdv-triage">${t(small ? "isSmall" : "isProduct")}${why} ${change}</div>`;
}

export function autoProjectStatus(t: T): AutoProjectStatus {
  const c = card("co-dev", "");
  c.el.classList.add("cdv-auto-project");
  let text = "", size = "";
  const draw = (): void => void (c.bd.innerHTML = text + size);
  return {
    set: (k: AutoProjectCopyKey, params) => {
      const safe: Record<string, string | number> = {};
      Object.entries(params ?? {}).forEach(([key, v]) => (safe[key] = typeof v === "number" ? v : esc(v)));
      text = t(k, safe);
      draw();
    },
    remove: () => c.el.remove(),
    triage: (s) => {
      size = s ? triageHtml(t, s) : "";
      draw();
    },
    alive: () => c.el.isConnected,
  };
}
