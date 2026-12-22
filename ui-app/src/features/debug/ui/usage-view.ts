/* ═══════════ feature `debug` — ui: os recursos, o custo de um troço e as anomalias (2026-12-22) ═══════════
   Uma linha por recurso (CPU, memória, disco, GPU, NPU), cada uma com a sua linha no tempo e a sua escala: o valor de
   agora, e ao lado o máximo ou o total. Um recurso que não se usou di-lo; um que a máquina não mede também — nunca um
   zero inventado. Uma cor só para todos os gráficos; o amarelo fica para o recurso com uma anomalia. As larguras são
   atributos do SVG. Markup só: sem DOM, sem `window`, textos por chave. */

import { esc } from "../../../core";
import { cpuShare, diskOf, fmtBytes, fmtDur, series, sparkPoints, totals, type Finding, type FindingKind, type Leg, type Meter, type Series, type SeriesKind } from "../domain/usage";
import type { MeterOff } from "../application/resource-meter";
import { findingText, type TU } from "./usage-text";
import { icon } from "./dbgx-view";

const OF: Record<FindingKind, SeriesKind> = { memGrowth: "mem", memJump: "mem", cpuHot: "cpu", waiting: "cpu", diskHeavy: "disk", gpuHot: "gpu" };
const W = 100, H = 22;

function spark(s: Series): string {
  const pts = sparkPoints(s, W, H - 2).map(([x, y]) => `${x},${y + 1}`);
  if (pts.length < 2) return `<span class="ru-s"></span>`;
  return `<svg class="ru-s" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polygon class="ru-a" points="0,${H} ${pts.join(" ")} ${W},${H}"/><polyline class="ru-l" points="${pts.join(" ")}"/></svg>`;
}

function row(t: TU, m: Meter, k: SeriesKind, hot: boolean): string {
  const s = series(m, k), last = m.samples[m.samples.length - 1].u;
  const line = (cls: string, title: string, mid: string, v: string, x: string): string =>
    `<div class="ru${cls}" data-res="${k}" title="${esc(title)}"><span class="ru-k">${esc(t(k))}</span>${mid}<span class="ru-v notr">${esc(v)}</span><span class="ru-x">${x}</span></div>`;
  if (!s) return line(" off", t("unmeasuredTitle"), `<span class="ru-s ru-t">${esc(t("unmeasured"))}</span>`, "–", "");
  const pctNpu = k === "npu" && last.npuMs !== null;
  if (k !== "cpu" && k !== "mem" && s.max === 0) return line(" off", t(`${k}Title` as "gpuTitle", { total: fmtDur(0), read: fmtBytes(0), written: fmtBytes(0) }), `<span class="ru-s ru-t">${esc(t("unused"))}</span>`, "0", "");
  const pct = `${Math.round(s.now)}%`;
  const total = (v: string): string => esc(t("total", { v }));
  const [title, v, x] = k === "cpu" ? [t("cpuTitle", { total: fmtDur(last.cpuMs) }), pct, total(fmtDur(last.cpuMs))]
    : k === "mem" ? [t("memTitle", { peak: fmtBytes(last.memPeak) }), fmtBytes(s.now), esc(t("peak", { v: fmtBytes(last.memPeak) }))]
    : k === "disk" ? [t("diskTitle", { read: fmtBytes(last.diskRead ?? 0), written: fmtBytes(last.diskWritten ?? 0) }), t("perS", { v: fmtBytes(s.now) }), total(fmtBytes(diskOf(last) ?? 0))]
    : k === "gpu" ? [t("gpuTitle", { total: fmtDur(last.gpuMs ?? 0) }), pct, total(fmtDur(last.gpuMs ?? 0))]
    : [t("npuTitle"), pctNpu ? pct : fmtBytes(s.now), pctNpu ? total(fmtDur(last.npuMs ?? 0)) : esc(t("peak", { v: fmtBytes(s.max) }))];
  return line(hot ? " hot" : "", title, spark(s), v, x);
}

/** O interior do bloco dos recursos (o que se redesenha a cada leitura). */
export function resourceRows(t: TU, m: Meter | null, off: MeterOff): string {
  if (off || !m) return `<div class="dbg-note">${esc(t(off === "gdb" ? "resNoDap" : off === "remote" ? "resNone" : "resWaiting"))}</div>`;
  if (!m.samples.length) return `<div class="dbg-note">${esc(t("resWaiting"))}</div>`;
  const hot = new Set(m.findings.map((f) => OF[f.kind]));
  return (["cpu", "mem", "disk", "gpu", "npu"] as const).map((k) => row(t, m, k, hot.has(k))).join("");
}
export const resourceBox = (t: TU, m: Meter | null, off: MeterOff): string => `<div class="ru-box">${resourceRows(t, m, off)}</div>`;

const signed = (n: number): string => (n > 0 ? "+" : n < 0 ? "−" : "") + fmtBytes(Math.abs(n));

/** O custo de um troço numa linha: quanto correu, a CPU, a memória que mudou, o disco e a GPU (só o que houve). */
export function legLine(t: TU, l: Leg): string {
  const share = cpuShare(l), parts = [t("legRan", { t: fmtDur(l.ms) }), share === null ? t("legNoCpu", { t: fmtDur(l.cpuMs) }) : t("legCpu", { p: share })];
  if (Math.abs(l.mem) >= 64 * 1024) parts.push(signed(l.mem));
  if (l.disk) parts.push(t("legDisk", { v: fmtBytes(l.disk) }));
  if (l.gpuMs && l.gpuMs >= 1) parts.push(t("legGpu", { v: fmtDur(l.gpuMs) }));
  return `<div class="dbg-cost" title="${esc(t("legTitle"))}">${parts.map((p) => `<span class="notr">${esc(p)}</span>`).join("")}</div>`;
}

/** O total da sessão, para o fim do diário (vazio sem leituras). */
export function totalLine(t: TU, m: Meter | null): string {
  const x = m && totals(m);
  if (!x) return "";
  return `<div class="dbg-cost end"><span class="notr">${esc(t("endTotals", { t: fmtDur(x.ms), cpu: fmtDur(x.cpuMs), peak: fmtBytes(x.peak) })
    + (x.disk ? t("endDisk", { v: fmtBytes(x.disk) }) : "") + (x.gpuMs && x.gpuMs >= 1 ? t("endGpu", { v: fmtDur(x.gpuMs) }) : ""))}</span></div>`;
}

/** Uma anomalia: o que se mediu, o que costuma ser, e o pedido ao Co-Dev (só com um clique: gasta o modelo da pessoa). */
export function findingCard(t: TU, f: Finding, i: number, canAsk: boolean): string {
  const w = findingText(t, f);
  return `<div class="dbg-tip" data-finding="${f.kind}"><div class="h">${icon("bolt", 13)}<b>${esc(w.title)}</b></div>`
    + `<div class="e">${esc(w.evidence)}</div><div class="a">${esc(w.hint)}</div>`
    + (canAsk ? `<button class="mini" data-action="dbg-optimise" data-on="${i}">${icon("spark", 12)} ${esc(t("optimise"))}</button>` : "") + `</div>`;
}
/** O pane lateral é estreito: só a anomalia mais recente, sem o conselho (fica no título), e quantas mais há no diário. */
export function lastFinding(t: TU, m: Meter | null, canAsk: boolean): string {
  const list = m?.findings ?? [], n = list.length;
  if (!n) return "";
  const more = n > 1 ? `<div class="more">${esc(t(n === 2 ? "tipMore1" : "tipMore", { n: n - 1 }))}</div>` : "";
  return findingCard(t, list[n - 1], n - 1, canAsk).replace(/<div class="a">.*?<\/div>/, "").replace(/<\/div>$/, `${more}</div>`)
    .replace('<div class="dbg-tip"', `<div class="dbg-tip" title="${esc(findingText(t, list[n - 1]).hint)}"`);
}
