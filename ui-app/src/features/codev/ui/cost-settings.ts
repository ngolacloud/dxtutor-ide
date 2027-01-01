/* ═════════ Co-Dev — vista: Definições › Custo e desempenho (só markup) ═════════ */
import { esc } from "../../../core";
import { EFFORTS } from "../domain/composer";
import { CHOICES, PRESET_IDS, presetOf, type CostSetup, type Tuning } from "../domain/tuning";
import { row, segmented } from "./settings-parts";
import type { CostSettingsKey } from "./cost-settings-messages";

type T = (k: CostSettingsKey, p?: Record<string, string | number>) => string;
const thousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, " ");

/** O que se lê em cada escolha; `null` diz o valor do harness. */
const SAY: { [K in keyof Tuning]: (t: T, v: Tuning[K]) => string } = {
  turnUsd: (t, v) => (v === null ? t("noLimit") : `$${v.toFixed(2)}`),
  maxRequests: (t, v) => (v === null ? t("usual", { v: 60 }) : String(v)),
  resultChars: (t, v) => (v === null ? t("usual", { v: t("chars", { n: thousands(30_000) }) }) : t("chars", { n: thousands(v) })),
  compactAt: (t, v) => (v === null ? t("usualModel") : t("tokens", { n: thousands(v) })),
  subagentEffort: (t, v) => (v === null ? t("same") : t(`effort_${v}`)),
};
const ORDER = ["subagentEffort", "turnUsd", "maxRequests", "resultChars", "compactAt"] as const;

function choice<K extends keyof Tuning>(t: T, k: K, now: Tuning[K]): string {
  const say = SAY[k] as (t: T, v: Tuning[K]) => string;
  return row(t(k), t(`${k}Sub`), `<select aria-label="${esc(t(k))}" data-action="set-tuning" data-on="${k}">${(CHOICES[k] as Array<Tuning[K]>)
    .map((v) => `<option value="${v ?? ""}"${v === now ? " selected" : ""}>${esc(say(t, v))}</option>`)
    .join("")}</select>`);
}

export function costSettingsHtml(t: T, c: CostSetup): string {
  const on = presetOf(c);
  return `<p class="set-note">${t("scope")}</p><div class="set-box">${row(t("preset"), on ? t("presetSub") : t("custom"), segmented("set-cost-preset", PRESET_IDS.map((id) => ({ id, on: id === on, html: t(id) }))))}</div>
    <div class="set-box">${row(t("effort"), t("effortSub"), `<select aria-label="${t("effort")}" data-action="set-effort">${EFFORTS.map((e) => `<option value="${e}"${e === c.effort ? " selected" : ""}>${t(`effort_${e}`)}</option>`).join("")}</select>`)}${
    row(t("light"), t("lightSub"), `<button class="sw${c.lightSubagents ? " on" : ""}" role="switch" aria-checked="${c.lightSubagents}" aria-label="${t("lightAria")}" data-action="set-light"></button>`)}${ORDER.map((k) => choice(t, k, c.tuning[k])).join("")}</div>
    <div class="set-foot"><button class="mini" data-action="open-costs">${t("see")}</button></div>`;
}
