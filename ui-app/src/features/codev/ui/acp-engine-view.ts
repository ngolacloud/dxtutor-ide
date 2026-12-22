/* ═══════════ Co-Dev — vista: o interruptor «Agentes da tua conta (experimental)» das Definições (ADR-0010 A2) ═══════════
   Só na app desktop (a composição insere o host depois da pasta dos projectos). Ligado, o compositor oferece os
   agentes instalados que falam ACP; desligado, nenhuma conversa nova corre neles (e o escolhido esquece-se). */

import { esc } from "../../../core";
import type { CodevAcpKey } from "./acp-engine-messages";

type T = (k: CodevAcpKey, p?: Record<string, string | number>) => string;

/** Um agente da conta (o id e o nome). ADR-0010 C2: `state` é o do ecrã «Configurar os agentes», quando já se sabe;
 *  `missing`, um que não está instalado (só aparece se algum papel ainda o tiver escolhido). */
export interface AcpInstalled {
  id: string;
  label: string;
  state?: string;
  missing?: boolean;
}

const opt = (v: string, label: string, cur: string): string => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;

/** ADR-0010 G1: quem faz cada papel — o Coder (o mesmo valor que o chip), o Planner, as Issues e o Revisor. C2: cada
 *  agente com o que lhe falta; uma escolha que já não está instalada continua à vista, com o aviso. */
export function acpRolesHtml(t: T, all: AcpInstalled[], roles: { code: string; plan: string; issue?: string; review?: string }): string {
  const here = all.filter((a) => !a.missing);
  const named = (a: AcpInstalled): string => (a.state === "signIn" ? t("roleSignIn", { label: a.label }) : a.state === "failed" ? t("roleFailed", { label: a.label }) : a.label);
  const row = (label: string, action: string, own: [string, string][], cur: string): string => {
    const agent = cur && !own.some(([v]) => v === cur) ? cur : "";
    const chosen = here.find((a) => a.id === agent);
    const gone = agent && !chosen ? (all.find((a) => a.id === agent)?.label ?? agent) : "";
    const warn = gone ? t("roleWarnGone", { label: gone }) : chosen?.state === "signIn" ? t("roleWarnSignIn", { label: chosen.label }) : "";
    const options = own.map(([v, l]) => opt(v, l, cur)).join("") + here.map((a) => opt(a.id, named(a), cur)).join("") + (gone ? opt(agent, t("roleGone", { label: gone }), cur) : "");
    return `<div class="rowline"><b>${esc(label)}</b><span class="sp"></span><select class="cdv-role-pick" data-action="${action}">${options}</select></div>${
      warn ? `<div class="rowline"><span class="cc-dim">${esc(warn)}</span></div>` : ""
    }`;
  };
  return `<div class="cc-gh">${esc(t("rolesH"))}</div>${row(t("roleCode"), "engine-role-code", [["", t("roleCodeModel")]], roles.code)}${row(
    t("rolePlan"),
    "engine-role-plan",
    [["", t("rolePlanSame")], ["model", t("rolePlanModel")]],
    roles.plan,
  )}${row(t("roleIssue"), "engine-role-issue", [["", t("roleIssueModel")]], roles.issue ?? "")}${row(
    t("roleReview"),
    "engine-role-review",
    [["", t("roleIssueModel")]],
    roles.review ?? "",
  )}<div class="rowline"><span class="cc-dim">${esc(t("rolesNote"))}</span></div>`;
}

export function acpSettingsHtml(t: T, on: boolean, all: AcpInstalled[] | null, roles?: { code: string; plan: string; issue?: string; review?: string }): string {
  const installed = all?.filter((a) => !a.missing) ?? null;
  // uma escolha por resolver mostra-se mesmo sem nenhum agente instalado
  const chosen = !!roles && [roles.code, roles.plan, roles.issue, roles.review].some((v) => v && v !== "model");
  const found = installed === null ? "" : installed.length ? t("setFound", { list: installed.map((a) => a.label).join(", ") }) : t("setNone");
  return `<h2>${esc(t("setTitle"))}</h2><div class="sub">${esc(t("setBody"))}</div><div class="tbl-wrap cdv-acp-engine"><label class="rowline"><input type="checkbox" data-action="engine-acp-toggle"${
    on ? " checked" : ""
  }><span>${esc(t("setOn"))}</span></label>${on && found ? `<div class="rowline"><span class="cc-dim">${esc(found)}</span></div>` : ""}${
    on && all && roles && (installed?.length || chosen) ? acpRolesHtml(t, all, roles) : ""
  }</div>`;
}
