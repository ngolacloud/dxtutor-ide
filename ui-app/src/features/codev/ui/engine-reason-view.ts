/* ═════════ Co-Dev — vista: porque é que o Co-Dev responde sem ferramentas (ADR-0017 D3) ═════════
   O HTML da razão e do botão que a resolve (`data-action="engine-fix"`, a razão em `data-on`); os parâmetros (o nome do
   fornecedor, o modelo, o comando) são escapados antes de entrar no HTML do catálogo. */

import { esc } from "../../../core";
import { engineFix, type EngineReason } from "../domain/engine-reason";
import type { CODEV_ENGINE_REASON_MESSAGES } from "./engine-reason-messages";

type Key = keyof (typeof CODEV_ENGINE_REASON_MESSAGES)["en"];
export type ReasonT = (k: Key, p?: Record<string, string | number>) => string;

/** O que diz o cartão: a razão e, quando há, o botão que a resolve. `command`: o `/comando` que a pessoa pediu. */
export function engineReasonHtml(t: ReasonT, r: EngineReason, o: { provider?: string; model?: string; command?: string } = {}): string {
  const p = { provider: esc(o.provider ?? ""), model: esc(o.model ?? "") };
  const head = o.command ? `${t("needsAgent", { command: esc(o.command) })} ` : "";
  const fix = engineFix(r);
  const btn = fix ? ` <button class="mini cdv-engine-fix" data-action="engine-fix" data-on="${r}">${t(fix)}</button>` : "";
  return `<div class="cdv-engine-reason">${head}${t(r, p)}${btn}</div>`;
}

/** `/project` sem `.dxtutor/backlog.json`: primeiro o `/backlog` (o botão escreve-o no compositor). */
export function projectNeedsBacklogHtml(t: ReasonT, file: string): string {
  return `<div class="cdv-engine-reason">${t("projectNeedsBacklog", { file: esc(file) })} <button class="mini" data-action="engine-prefill" data-on="/backlog ">${t("writeBacklog")}</button></div>`;
}

/** As Definições (só no desktop): a pasta onde o Co-Dev cria os projectos, se já está autorizada, mudar e voltar à
 *  por omissão (`engine-home-pick`, `engine-home-reset`). `home` `null`: ainda não se leu. */
export function projectsHomeHtml(t: ReasonT, home: { path: string; granted: boolean; chosen: boolean } | null): string {
  const where = home?.path ? `<code>${esc(home.path)}</code>` : esc(t("homeUnknown"));
  const tag = home ? `<span class="tag${home.granted ? " live" : ""}">${t(home.granted ? "homeGranted" : "homeAsk")}</span>` : "";
  const reset = home?.chosen ? `<button class="mini" data-action="engine-home-reset">${t("homeDefault")}</button>` : "";
  return `<h2>${t("homeTitle")}</h2><div class="sub">${t("homeSub")}</div><div class="tbl-wrap cdv-projects-home"><div class="rowline">${where}${tag}<span class="sp"></span><button class="mini" data-action="engine-home-pick">${t("homeChange")}</button>${reset}</div></div>`;
}
