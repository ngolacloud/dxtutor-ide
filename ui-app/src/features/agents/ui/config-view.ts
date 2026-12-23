/* ═════════ feature `agents` — vista: os agentes ACP nas Definições (ADR-0010 C1) ═════════
   Um cartão por agente instalado (estado, versão, o comando que corre, testar, entrar, o modelo) e uma linha por cada um
   que falta instalar (o comando do fabricante e «Instalar»). As acções vão pelo despachante partilhado (`agents:cfg-*`). */

import { esc } from "../../../core";
import { acpCommand } from "../domain/acp";
import { installSteps, type AgentOption, type InstallStep, type SetupState } from "../domain/setup";
import type { SetupRow } from "../application/setup-service";
import type { ConfigKey } from "./config-messages";

type T = (k: ConfigKey, p?: Record<string, string | number>) => string;

const NOTE: Record<string, ConfigKey> = {
  "gemini-cli": "cfgNoteGemini", "antigravity-cli": "cfgNoteAntigravity", "codex-cli": "cfgNoteCodex", goose: "cfgNoteGoose", opencode: "cfgNoteOpencode",
};
const TONE: Record<SetupState, string> = { missing: "", adapter: "warn", failed: "bad", signIn: "warn", ready: "live", installed: "" };

const btn = (action: string, on: string, label: string, o: { main?: boolean; off?: boolean; tip?: string } = {}): string =>
  `<button class="mini${o.main ? " agx-main" : ""}" data-action="${action}" data-on="${esc(on)}"${o.off ? " disabled" : ""}${o.tip ? ` title="${esc(o.tip)}"` : ""}>${esc(label)}</button>`;

/** Uma instalação: o comando exacto do fabricante, de onde vem e o botão. */
function installRow(id: string, s: InstallStep, off: boolean, t: T): string {
  const missing = s.recipe && !s.recipe.available ? t("cfgNeeds", { needs: s.recipe.needs }) : s.recipe?.node ? t("cfgNode", { node: s.recipe.node }) : "";
  const source = s.recipe?.source ? `<a href="${esc(s.recipe.source)}" target="_blank" rel="noreferrer">${esc(t("cfgSource"))}</a>` : "";
  return `<div class="agx-inst"><code class="notr">${esc(s.command)}</code><span class="agx-meta">${[missing ? esc(missing) : "", source].filter(Boolean).join(" · ")}</span>${btn(
    "agents:cfg-install", `${id}|${s.part}`, t("cfgInstall", { program: s.program }), { off: off || !s.recipe?.available, tip: s.recipe?.runner })}</div>`;
}

/** O selector de uma opção: a do agente, ou uma das que ele oferece agora. */
function optionHtml(id: string, o: AgentOption, chosen: string, t: T): string {
  const name = o.values.find((v) => v.value === o.current)?.name ?? o.current;
  const gone = chosen && !o.values.some((v) => v.value === chosen);
  const opts = [
    `<option value="">${esc(name && !chosen ? t("cfgDefault", { name }) : t("cfgDefaultPlain"))}</option>`,
    gone ? `<option value="${esc(chosen)}" selected>${esc(t("cfgGone", { value: chosen }))}</option>` : "",
    ...o.values.map((v) => `<option value="${esc(v.value)}"${v.value === chosen ? " selected" : ""}>${esc(v.name)}</option>`),
  ].join("");
  return `<label class="agx-opt"><span class="notr">${esc(o.name)}</span><select class="notr" data-action="agents:cfg-option" data-on="${esc(`${id}|${o.id}`)}">${opts}</select></label>`;
}

function outcome(r: SetupRow, t: T): string {
  const { test, error } = r.known;
  if (error) return `<div class="agx-said err">${esc(t("cfgError", { error }))}</div>`;
  if (test?.message && r.state === "signIn") return `<div class="agx-said">${esc(t("cfgWants", { message: test.message }))}</div>`;
  if (test?.opened) return `<div class="agx-said">${esc(t("cfgAnswered", { name: [test.name ?? r.cli.label, test.version].filter(Boolean).join(" ") }))}</div>`;
  return "";
}

function rowHtml(r: SetupRow, folder: boolean, t: T): string {
  const { cli, state, known } = r;
  const note: ConfigKey | undefined = cli.own ? "ownNote" : NOTE[cli.id];
  const chosen = cli.chosen ?? {};
  const here = state !== "missing";
  const off = !folder || r.busy;
  const tag = `<span class="tag ${TONE[state]}"${state === "installed" ? ` title="${esc(t("cfgInstalledTip"))}"` : ""}>${esc(t(`cfg_${state}`))}</span>`;
  const signable = !!cli.login && !!cli.found;
  const actions = r.busy
    ? `<span class="agx-meta">${esc(t("cfgBusy"))}</span>`
    : [
        signable && state === "signIn" ? btn("agents:cfg-login", cli.id, t("cfgSignIn"), { main: true, off }) : "",
        cli.acp?.found ? btn("agents:cfg-test", cli.id, t(r.testing ? "cfgTesting" : "cfgTest"), { off: off || r.testing, tip: t("cfgTestTip") }) : "",
        signable && (state === "installed" || state === "failed") ? btn("agents:cfg-login", cli.id, t("cfgSignIn"), { off }) : "",
        signable && state === "ready" ? btn("agents:cfg-login", cli.id, t("cfgSignInAgain"), { off }) : "",
      ].join("");
  const remove = cli.own && !r.busy ? btn("agents:cfg-own-remove", cli.id, t("ownRemove"), { off: off || r.testing, tip: t("ownRemoveTip") }) : "";
  const options = known.test?.options ?? [];
  const kept = Object.entries(chosen).map(([k, v]) => `${k} = ${v}`).join(", ");
  return `<div class="agx-row st-${state}" data-agent="${esc(cli.id)}"><div class="agx-top"><b class="notr">${esc(cli.label)}</b>${
    known.check?.version ? `<span class="agx-meta notr">${esc(known.check.version)}</span>` : ""
  }${tag}<span class="sp"></span>${here || r.busy ? actions : ""}${remove}</div>${note ? `<div class="agx-note">${esc(t(note))}</div>` : ""}${
    cli.acp?.found ? `<div class="agx-meta">${esc(t("cfgRuns"))} <code class="notr">${esc(acpCommand(cli.acp))}</code></div>` : ""
  }${cli.own && !here ? `<div class="agx-note">${esc(t("ownMissing"))} <code class="notr">${esc(cli.program)}</code></div>` : ""}${state === "adapter" ? `<div class="agx-note">${esc(t("cfgAdapter", { label: cli.label, program: cli.acp?.program ?? "" }))}</div>` : ""}${installSteps(cli)
    .map((s) => installRow(cli.id, s, off, t))
    .join("")}${outcome(r, t)}${
    options.length
      ? `<div class="agx-opts">${options.map((o) => optionHtml(cli.id, o, chosen[o.id] ?? "", t)).join("")}</div><div class="agx-meta">${esc(t("cfgModeNote"))}</div>`
      : kept ? `<div class="agx-meta">${esc(t("cfgChosen", { list: kept }))}</div>` : ""
  }</div>`;
}

export function configHtml(rows: SetupRow[] | null, folder: boolean, t: T): string {
  const head = `<h2>${esc(t("cfgTitle"))}</h2><div class="sub">${esc(t("cfgSub"))}</div>`;
  if (!rows) return `${head}<div class="agx-cfg"><div class="agx-row agx-meta">${esc(t("cfgLoading"))}</div></div>`;
  const here = rows.filter((r) => r.state !== "missing");
  const missing = rows.filter((r) => r.state === "missing");
  const group = (list: SetupRow[]): string => (list.length ? `<div class="agx-cfg">${list.map((r) => rowHtml(r, folder, t)).join("")}</div>` : "");
  return `${head}${folder ? "" : `<div class="agx-need">${esc(t("cfgNeedFolder"))}</div>`}${group(here)}${
    missing.length ? `<div class="agx-more">${esc(t("cfgMore"))}</div>${group(missing)}` : ""
  }<div class="agx-foot">${btn("agents:cfg-refresh", "", t("cfgRefresh"))}</div>`;
}

/** C3: o formulário de um agente da pessoa. Desenha-se uma vez, fora da lista, para o que se escreve não se perder
 *  quando ela se redesenha. */
export const ownFormHtml = (t: T): string =>
  `<div class="agx-more">${esc(t("ownTitle"))}</div><div class="agx-cfg"><div class="agx-row"><div class="agx-note">${esc(t("ownSub"))}</div><div class="agx-own"><label><span>${esc(
    t("ownName"))}</span><input id="agx-own-name" maxlength="40" autocomplete="off" spellcheck="false"></label><label class="agx-own-line"><span>${esc(
    t("ownLine"))}</span><input id="agx-own-line" class="notr" placeholder="my-agent --acp" autocomplete="off" spellcheck="false"></label>${btn(
    "agents:cfg-own-add", "", t("ownAdd"))}</div></div></div>`;
