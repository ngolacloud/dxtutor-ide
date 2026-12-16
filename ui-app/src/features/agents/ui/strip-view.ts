/* ═════════ feature `agents` — a faixa «Agentes» ═════════
   Dona do DOM de `#ag-agents`, por cima da conversa do Co-Dev (depois da faixa dos Co-Devs, quando existe): um
   cartão por agente externo — estado, idade, ramo — e as worktrees de agentes que ficaram sem agente. Só existe
   quando há alguma coisa para mostrar, ou uma CLI instalada para lançar (desktop com pasta): no browser e nos
   goldens não aparece. As acções vão pelo despachante partilhado (`agents:*`). */

import { esc } from "../../../core";
import { age, runTitle, statusOf, type AgentRun } from "../domain/agents";
import type { WorktreeInfo } from "../application/ports";
import type { AcpRun } from "../domain/acp";
import type { AgentsKey } from "./messages";

type T = (k: AgentsKey, p?: Record<string, string | number>) => string;

const ID = "ag-agents";

function card(r: AgentRun, now: number, t: T): string {
  const st = statusOf(r, now);
  const label = st === "failed" ? t("failed", { code: r.code ?? -1 }) : t(st);
  const when = age(r.exitedAt ?? r.startedAt, now);
  const tip = st === "quiet" ? ` title="${esc(t("quietTitle"))}"` : "";
  const live = r.exitedAt === null;
  return `<span class="agx-card st-${st}"><button class="agx-pick" data-action="agents:open" data-on="${esc(r.id)}" title="${esc(r.cwd)}"><span class="agx-dot"></span><span class="agx-l notr">${esc(runTitle(r))}</span><span class="agx-m"${tip}>${esc(label)} · ${esc(when)}</span></button>${
    live
      ? `<button class="agx-x" data-action="agents:stop" data-on="${esc(r.id)}" title="${esc(t("stop"))}" aria-label="${esc(t("stop"))}">■</button>`
      : `<button class="agx-x" data-action="agents:dismiss" data-on="${esc(r.id)}" title="${esc(t("dismiss"))}" aria-label="${esc(t("dismiss"))}">✕</button>`
  }</span>`;
}

function kept(w: WorktreeInfo, t: T): string {
  return `<span class="agx-card st-kept" title="${esc(t("keptTitle", { key: w.key, branch: w.branch ?? "—" }))}"><span class="agx-pick"><span class="agx-dot"></span><span class="agx-l notr">${esc(w.branch ?? w.key)}</span></span><button class="agx-clean" data-action="agents:clean" data-on="${esc(w.key)}">${esc(t("clean"))}</button></span>`;
}

/** Desenha (ou tira) a faixa. `canStart`: há uma CLI instalada e uma pasta aberta. */
/** W4: um agente ACP (a conversa num separador; as escritas no editor). */
function acpCard(r: AcpRun, now: number, t: T): string {
  const st = r.stopped ? "done" : r.busy ? "working" : "quiet";
  const action = r.stopped
    ? `<button class="agx-x" data-action="agents:acp-dismiss" data-on="${esc(r.id)}" title="${esc(t("dismiss"))}" aria-label="${esc(t("dismiss"))}">✕</button>`
    : `<button class="agx-x" data-action="agents:acp-stop" data-on="${esc(r.id)}" title="${esc(t("stop"))}" aria-label="${esc(t("stop"))}">■</button>`;
  return `<span class="agx-card st-${st}"><button class="agx-pick" data-action="agents:acp-open" data-on="${esc(r.id)}" title="${esc(r.command)}"><span class="agx-dot"></span><span class="agx-l notr">${esc(r.label)}</span><span class="agx-m">${esc(t("acpTag"))} · ${esc(age(r.startedAt, now))}</span></button>${action}</span>`;
}

export function renderStrip(o: { runs: AgentRun[]; acp?: AcpRun[]; leftovers: WorktreeInfo[]; canStart: boolean; now: number; t: T }): void {
  let host = document.getElementById(ID);
  const acp = o.acp ?? [];
  if (!o.runs.length && !acp.length && !o.leftovers.length && !o.canStart) {
    host?.remove();
    return;
  }
  if (!host) {
    const msgs = document.getElementById("ag-msgs");
    if (!msgs) return;
    host = document.createElement("div");
    host.id = ID;
    host.className = "ag-agents";
    msgs.before(host);
  }
  host.title = o.t("stripTitle");
  host.innerHTML =
    `<span class="agx-h">${esc(o.t("strip"))}</span>` +
    o.runs.map((r) => card(r, o.now, o.t)).join("") +
    acp.map((r) => acpCard(r, o.now, o.t)).join("") +
    o.leftovers.map((w) => kept(w, o.t)).join("") +
    (o.canStart ? `<button class="agx-add" data-action="agents:start" title="${esc(o.t("start"))}">${esc(o.t("startShort"))}</button>` : "");
}
