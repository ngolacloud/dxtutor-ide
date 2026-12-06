/* ═════════ feature `schedules` — ui: o painel ═════════
   Um modal (`#sched`, criado à primeira abertura: fora dos goldens) com cada agente agendado — estado, quando, a
   pasta, se escreve, a próxima e a última execução, as últimas execuções com o resultado — e o formulário de um
   novo, com os modelos. Só DOM; as acções vão por `data-action` (despachante partilhado). */
import { esc } from "../../../core";
import { DAYS, TEMPLATES, firstLine, ordered, partsOf, type Item, type RunInfo, type Status, type Template, type WhenParts } from "../domain/schedules";
import { whenText } from "../application/schedules-service";
import type { Copy } from "../application/ports";
import type { SchedulesKey } from "../application/messages";

export interface FormState {
  template: string;
  name: string;
  when: WhenParts;
  prompt: string;
  write: boolean;
}

export const emptyForm = (): FormState => ({ template: "", name: "", when: { kind: "daily", day: "Mon", time: "07:30" }, prompt: "", write: false });

export function formOf(t: Template): FormState {
  return { template: t.id, name: t.name, when: partsOf(t.when) ?? emptyForm().when, prompt: t.prompt, write: t.write };
}

const TPL: Record<string, SchedulesKey> = {
  "review-yesterday": "tplReview", "dependency-vulns": "tplVulns", "flaky-tests": "tplFlaky", "todos-this-week": "tplTodos",
};
const STATE: Record<Item["state"], SchedulesKey> = { scheduled: "stScheduled", running: "stRunning", paused: "stPaused", missing: "stMissing" };

/** A classe de um resultado: a primeira palavra (`done`, `refused`, `error: …` → `error`). */
const outcomeClass = (o: string): string => (o.split(":")[0] ?? "").replace(/[^a-z_]/g, "");

const at = (ms: number | null, t: Copy): string => (ms ? new Date(ms).toLocaleString() : t("never"));

function runRow(r: RunInfo, t: Copy): string {
  const bits = [new Date(r.at * 1000).toLocaleString(), r.outcome, t("requests", { n: r.requests })];
  if (r.costUsd !== null) bits.push(t("cost", { usd: r.costUsd.toFixed(2) }));
  const refused = r.refused.length ? `<div class="sc-refused">${esc(t("refused", { list: r.refused.join(", ") }))}</div>` : "";
  return `<li class="sc-run sc-o-${esc(outcomeClass(r.outcome))}"><div class="sc-run-h">${esc(bits.join(" · "))}</div>${refused}` +
    (r.result ? `<pre class="sc-result">${esc(r.result)}</pre>` : "") + `</li>`;
}

function itemRow(i: Item, t: Copy, unavailable: boolean): string {
  const s = i.schedule;
  const id = esc(s.id);
  const off = unavailable ? " disabled" : "";
  const toggle = i.state === "paused"
    ? `<button class="mini" data-action="schedules:resume" data-on="${id}"${off}>${esc(t("resume"))}</button>`
    : `<button class="mini" data-action="schedules:pause" data-on="${id}"${off || (i.state === "missing" ? " disabled" : "")}>${esc(t("pause"))}</button>`;
  const runs = i.runs.length
    ? `<details class="sc-runs"><summary>${esc(t("runs", { n: i.runs.length }))}</summary><ul>${i.runs.map((r) => runRow(r, t)).join("")}</ul></details>`
    : `<div class="sc-dim">${esc(t("noRuns"))}</div>`;
  return `<li class="sc-item sc-st-${i.state}" data-id="${id}">
<div class="sc-h"><b class="sc-name">${esc(s.name)}</b><span class="tag sc-state">${esc(t(STATE[i.state]))}</span><span class="tag${s.write ? " sc-w" : ""}">${esc(t(s.write ? "mayWrite" : "readOnly"))}</span>
<span class="sc-when">${esc(whenText(s.when, t))}</span></div>
<div class="sc-dim sc-cwd">${esc(s.cwd)}</div>
<div class="sc-prompt">${esc(firstLine(s.prompt))}</div>
<div class="sc-dim sc-times">${esc(t("next", { at: i.state === "paused" ? t("never") : at(i.next, t) }))} · ${esc(t("last", { at: at(i.last, t) }))}</div>
${runs}
<div class="sc-a"><button class="mini" data-action="schedules:run" data-on="${id}"${off || (i.state === "running" || i.state === "missing" ? " disabled" : "")}>${esc(t("runNow"))}</button>${toggle}<button class="mini danger" data-action="schedules:remove" data-on="${id}"${off}>${esc(t("remove"))}</button></div>
</li>`;
}

function form(f: FormState, root: string | null, t: Copy, unavailable: boolean): string {
  if (!root) return `<h3>${esc(t("newTitle"))}</h3><p class="sc-dim">${esc(t("noFolder"))}</p>`;
  const tpls = TEMPLATES.map((x) =>
    `<button class="mini${f.template === x.id ? " on" : ""}" data-action="schedules:template" data-on="${esc(x.id)}">${esc(t(TPL[x.id] ?? "tplReview"))}</button>`).join("");
  const kinds = (["hourly", "daily", "weekly"] as const).map((k) =>
    `<option value="${k}"${f.when.kind === k ? " selected" : ""}>${esc(k === "hourly" ? t("hourly") : t(k, { day: t(f.when.day), time: f.when.time }))}</option>`).join("");
  const days = DAYS.map((d) => `<option value="${d}"${f.when.day === d ? " selected" : ""}>${esc(t(d))}</option>`).join("");
  const hide = (show: boolean): string => (show ? "" : " hidden");
  return `<h3>${esc(t("newTitle"))}</h3>
<p class="sc-dim sc-cwd">${esc(t("folder", { root }))}</p>
<div class="sc-tpls"><span class="sc-dim">${esc(t("templates"))}</span>${tpls}</div>
<div class="sc-row"><label class="sc-l">${esc(t("name"))}<input id="sc-name" class="inp" spellcheck="false" maxlength="40" placeholder="${esc(t("namePh"))}" value="${esc(f.name)}"></label>
<label class="sc-l">${esc(t("when"))}<select id="sc-kind" class="inp" data-action="schedules:kind">${kinds}</select></label>
<label class="sc-l"${hide(f.when.kind === "weekly")} id="sc-day-l">${esc(t("day"))}<select id="sc-day" class="inp">${days}</select></label>
<label class="sc-l"${hide(f.when.kind !== "hourly")} id="sc-time-l">${esc(t("time"))}<input id="sc-time" class="inp" type="time" value="${esc(f.when.time)}"></label></div>
<label class="sc-l">${esc(t("prompt"))}<textarea id="sc-prompt" rows="4" spellcheck="false" placeholder="${esc(t("promptPh"))}">${esc(f.prompt)}</textarea></label>
<label class="sc-check"><input type="checkbox" id="sc-write"${f.write ? " checked" : ""}> ${esc(t("write"))}</label>
<p class="sc-dim">${esc(t("writeHint"))}</p>
<div class="dlg-f"><button class="mini pri" data-action="schedules:add"${unavailable ? " disabled" : ""}>${esc(t("add"))}</button></div>`;
}

export function renderPanel(status: Status | null, f: FormState, root: string | null, t: Copy, error = ""): string {
  const unavailable = status !== null && !status.available;
  const items = status ? ordered(status.items) : [];
  const list = status === null ? "" : items.length
    ? `<ul class="sc-list">${items.map((i) => itemRow(i, t, unavailable)).join("")}</ul>`
    : `<p class="sc-dim sc-empty">${esc(t("empty"))}</p>`;
  return `<div class="dlg-box sc-box" role="dialog" aria-labelledby="sc-title">
<div class="sc-top"><h2 id="sc-title">${esc(t("title"))}</h2><button class="mini" data-action="schedules:refresh">${esc(t("refresh"))}</button></div>
<p class="sc-dim">${esc(t("intro"))}</p>
${unavailable ? `<p class="sc-warn">${esc(t("unavailable", { reason: status?.reason ?? "" }))}</p>` : ""}
${list}
${form(f, root, t, unavailable)}
<div class="dlg-err" id="sc-err">${esc(error)}</div>
<div class="dlg-f"><button class="mini" data-action="schedules:close">${esc(t("close"))}</button></div></div>`;
}

/** O que está escrito no formulário agora (o painel redesenha-se a cada leitura: o que a pessoa escreveu fica). */
export function readForm(prev: FormState): FormState {
  const v = (id: string): string | null => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null)?.value ?? null;
  const kind = v("sc-kind");
  if (kind === null) return prev;
  return {
    template: prev.template,
    name: v("sc-name") ?? prev.name,
    when: {
      kind: kind === "hourly" || kind === "weekly" ? kind : "daily",
      day: ((DAYS as readonly string[]).includes(v("sc-day") ?? "") ? v("sc-day") : prev.when.day) as WhenParts["day"],
      time: v("sc-time") ?? prev.when.time,
    },
    prompt: v("sc-prompt") ?? prev.prompt,
    write: (document.getElementById("sc-write") as HTMLInputElement | null)?.checked ?? prev.write,
  };
}

/** O modal, criado à primeira abertura. */
export function panelHost(onBackdrop: () => void): HTMLElement {
  let o = document.getElementById("sched");
  if (!o) {
    o = document.createElement("div");
    o.id = "sched";
    document.body.appendChild(o);
    o.addEventListener("click", (e) => {
      if (e.target === o) onBackdrop();
    });
  }
  return o;
}
