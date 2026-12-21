/* ═══════════ Co-Dev — vista: o interruptor «Agentes da tua conta (experimental)» das Definições (ADR-0010 A2) ═══════════
   Só na app desktop (a composição insere o host depois da pasta dos projectos). Ligado, o compositor oferece os
   agentes instalados que falam ACP; desligado, nenhuma conversa nova corre neles (e o escolhido esquece-se). */

import { esc } from "../../../core";
import type { CodevAcpKey } from "./acp-engine-messages";

type T = (k: CodevAcpKey, p?: Record<string, string | number>) => string;

export function acpSettingsHtml(t: T, on: boolean, installed: string[] | null): string {
  const found = installed === null ? "" : installed.length ? t("setFound", { list: installed.join(", ") }) : t("setNone");
  return `<h2>${esc(t("setTitle"))}</h2><div class="sub">${esc(t("setBody"))}</div><div class="tbl-wrap cdv-acp-engine"><label class="rowline"><input type="checkbox" data-action="engine-acp-toggle"${
    on ? " checked" : ""
  }><span>${esc(t("setOn"))}</span></label>${on && found ? `<div class="rowline"><span class="cc-dim">${esc(found)}</span></div>` : ""}</div>`;
}
