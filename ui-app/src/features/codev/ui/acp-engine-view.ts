/* ═══════════ Co-Dev — vista: o interruptor «Agentes da tua conta (experimental)» das Definições (ADR-0010 A2) ═══════════
   Só na app desktop (a composição insere o host depois da pasta dos projectos). Ligado, o compositor oferece os
   agentes instalados que falam ACP; desligado, nenhuma conversa nova corre neles (e o escolhido esquece-se). */

import { esc } from "../../../core";
import type { CodevAcpKey } from "./acp-engine-messages";

type T = (k: CodevAcpKey, p?: Record<string, string | number>) => string;

/** Um agente da conta instalado (o id e o nome). */
export interface AcpInstalled {
  id: string;
  label: string;
}

const opt = (v: string, label: string, cur: string): string => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;

/** ADR-0010 G1: quem faz cada papel — o Coder (o mesmo valor que o chip) e o Planner. Só com agentes instalados. */
export function acpRolesHtml(t: T, installed: AcpInstalled[], roles: { code: string; plan: string; issue?: string; review?: string }): string {
  const agents = (cur: string) => installed.map((a) => opt(a.id, a.label, cur)).join("");
  const row = (label: string, action: string, options: string) =>
    `<div class="rowline"><b>${esc(label)}</b><span class="sp"></span><select class="cdv-role-pick" data-action="${action}">${options}</select></div>`;
  return `<div class="cc-gh">${esc(t("rolesH"))}</div>${row(t("roleCode"), "engine-role-code", opt("", t("roleCodeModel"), roles.code) + agents(roles.code))}${row(
    t("rolePlan"),
    "engine-role-plan",
    opt("", t("rolePlanSame"), roles.plan) + opt("model", t("rolePlanModel"), roles.plan) + agents(roles.plan),
  )}${row(t("roleIssue"), "engine-role-issue", opt("", t("roleIssueModel"), roles.issue ?? "") + agents(roles.issue ?? ""))}${row(
    t("roleReview"),
    "engine-role-review",
    opt("", t("roleIssueModel"), roles.review ?? "") + agents(roles.review ?? ""),
  )}<div class="rowline"><span class="cc-dim">${esc(t("rolesNote"))}</span></div>`;
}

export function acpSettingsHtml(t: T, on: boolean, installed: AcpInstalled[] | null, roles?: { code: string; plan: string; issue?: string; review?: string }): string {
  const found = installed === null ? "" : installed.length ? t("setFound", { list: installed.map((a) => a.label).join(", ") }) : t("setNone");
  return `<h2>${esc(t("setTitle"))}</h2><div class="sub">${esc(t("setBody"))}</div><div class="tbl-wrap cdv-acp-engine"><label class="rowline"><input type="checkbox" data-action="engine-acp-toggle"${
    on ? " checked" : ""
  }><span>${esc(t("setOn"))}</span></label>${on && found ? `<div class="rowline"><span class="cc-dim">${esc(found)}</span></div>` : ""}${
    on && installed?.length && roles ? acpRolesHtml(t, installed, roles) : ""
  }</div>`;
}
