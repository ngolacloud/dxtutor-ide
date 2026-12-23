/* ═══════════ feature `hood` — ui: «Execution trace» (A8, docs/v2/UI-AUDIT.md item 7, VIZ-01) ═══════════
   The real execution step by step: the source with the line about to run, the stack, the locals (what
   changed since the previous step of the same frame), and the output printed so far. Actions:
   data-action="tr-…" + data-on. No window. */

import { esc } from "../../../core";
import { changedAt, fmtMs, lanesEnd, spanAt, spanState, stackAt, stdoutAt } from "../domain/rules";
import type { TraceState } from "../application/hood-service";
import { HEAD, ROW, WIDTH, heapAt, heapView } from "../domain/heap";
import type { Trace, TraceStep } from "../domain/types";
import type { T } from "./hood-view";

/** The threads over time, only when the program has more than one: a lane each, a block per line it was on (a click goes
 *  to its step), and where each one is at the moment of the step on screen. */
function threadsCard(t: T, tr: Trace, st: TraceStep | undefined): string {
  if (tr.threads.length < 2) return "";
  const end = lanesEnd(tr.threads), pct = (us: number): string => ((us / end) * 100).toFixed(3);
  const seen = new Set(tr.threads.flatMap((l) => l.spans.map(spanState)));
  const lanes = tr.threads.map((l) => {
    const now = st ? spanAt(l, st.tUs) : null;
    const blocks = l.spans.map((s) => {
      const k = spanState(s), what = [t("laneLine", { n: s.line }), fmtMs((s.toUs - s.fromUs) / 1000), t(`lane_${k}`), s.count > 1 ? t("laneMany", { n: s.count }) : ""].filter(Boolean).join(" · ");
      return `<button class="tr-span ${k}" style="left:${pct(s.fromUs)}%;width:${pct(s.toUs - s.fromUs)}%" data-action="tr-step" data-on="${s.step}" title="${esc(what)}" aria-label="${esc(what)}"></button>`;
    }).join("");
    return `<span class="tr-name notr${st && l.id === st.thread ? " on" : ""}">${esc(l.name)}</span><span class="tr-at">${now ? esc(t("laneLine", { n: now.line })) : ""}</span><div class="tr-lane">${blocks}${st ? `<i class="tr-now" style="left:${pct(Math.min(st.tUs, end))}%"></i>` : ""}</div>`;
  }).join("");
  const legend = (["run", "idle", "stuck", "unknown"] as const).filter((k) => seen.has(k)).map((k) => `<span><i class="tr-key ${k}"></i>${t(`lane_${k}`)}</span>`).join("");
  return `<div class="hd-card tr-threads"><div class="hd-ct">${t("threads")}<span class="hd-sp"></span><span class="notr">${fmtMs(end / 1000)}</span></div><div class="tr-lanes">${lanes}</div><div class="hd-meta tr-legend">${legend}</div><div class="hd-meta">${t("threadsNote")}</div></div>`;
}

/** The heap at this step: the variables that lead to an object, the objects, and an arrow per reference. */
function heapCard(t: T, tr: Trace, i: number): string {
  const v = heapView(tr.steps[i]?.locals ?? [], heapAt(tr.steps, i));
  if (!v.boxes.length) return "";
  const text = (x: number, y: number, s: string, cls = ""): string => `<text x="${x}" y="${y}"${cls ? ` class="${cls}"` : ""}>${esc(s)}</text>`;
  const boxes = v.boxes.map((b) => {
    const top = b.y + HEAD + (b.note ? ROW : 0);
    return `<g class="hp-box${b.shared ? " shared" : ""}"><title>${esc(`${b.ty} · ${b.id}`)}</title><rect x="${b.x}" y="${b.y}" width="${WIDTH}" height="${b.h}" rx="4"/>${text(b.x + 8, b.y + 14, b.ty, "hp-ty")}${b.note ? text(b.x + 8, b.y + HEAD + 12, b.note, "hp-note") : ""}${b.rows.map((r, k) => text(b.x + 8, top + k * ROW + 13, r)).join("")}${b.more ? text(b.x + 8, top + b.rows.length * ROW + 13, t("heapMore", { n: b.more }), "hp-note") : ""}</g>`;
  }).join("");
  // forward: straight across; back or in the same column: out and around on the right
  const edges = v.edges.map((e) => { const c = e.x2 > e.x1 ? (e.x2 - e.x1) / 2 : 40; return `<path d="M${e.x1} ${e.y1}C${e.x1 + c} ${e.y1} ${e.x2 > e.x1 ? e.x2 - c : e.x2 + c} ${e.y2} ${e.x2} ${e.y2}" marker-end="url(#hp-tip)"/>`; }).join("");
  const label = t("heapLabel", { o: v.boxes.length, r: v.edges.length });
  return `<div class="hd-card"><div class="hd-ct">${t("heap")}<span class="hd-sp"></span>${esc(label)}</div><div class="hp-scroll notr"><svg class="hp" width="${v.width + 4}" height="${v.height + 4}" viewBox="-2 -2 ${v.width + 4} ${v.height + 4}" role="img" aria-label="${esc(label)}"><defs><marker id="hp-tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>${v.vars.map((n) => text(0, n.y + 4, n.name, "hp-var")).join("")}${boxes}<g class="hp-edges">${edges}</g></svg></div><div class="hd-meta">${t("heapNote")}</div></div>`;
}

export function renderTrace(t: T, s: TraceState | null, canAsk: boolean): string {
  if (!s) return `<div class="hd"><div class="sec-empty">${t("needFile")}</div></div>`;
  const head = `<div class="hd-top"><b>${t("traceTitle")}</b><span class="hd-chip notr">${esc(s.path.split("/").slice(-2).join("/"))}</span><span class="hd-sp"></span></div>`;
  if (s.loading) return `<div class="hd">${head}<div class="sec-empty">${t("loading")}</div></div>`;
  if (s.error) return `<div class="hd">${head}<pre class="hd-err notr">${esc(s.error)}</pre></div>`;
  const tr = s.trace;
  if (!tr || !tr.supported) return `<div class="hd">${head}<div class="sec-empty">${esc(t("unsupported", { why: tr?.notes ?? "" }))}</div></div>`;
  const n = tr.steps.length, st = tr.steps[s.i];
  const changed = changedAt(tr.steps, s.i), stack = stackAt(tr.steps, s.i);
  const src = s.text.split("\n").map((l, i) => `<div class="hd-l${st && st.line === i + 1 ? " sel" : ""}" data-action="tr-open" data-on="${i + 1}"><span class="hd-n">${i + 1}</span><span class="hd-c">${esc(l) || " "}</span></div>`).join("");
  const ctl = `<div class="hd-row tr-ctl">${`<button class="btn ghost" data-action="tr-step" data-on="${s.i - 1}" title="${t("prev")}"${s.i <= 0 ? " disabled" : ""}>◀</button>`}<button class="btn ghost" data-action="tr-play">${s.playing ? t("pause") : t("play")}</button><button class="btn ghost" data-action="tr-step" data-on="${s.i + 1}" title="${t("next")}"${s.i >= n - 1 ? " disabled" : ""}>▶</button><input type="range" min="0" max="${Math.max(0, n - 1)}" value="${s.i}" data-action="tr-seek"><span class="hd-meta">${t("step", { i: n ? s.i + 1 : 0, n })}</span>${canAsk && st ? `<button class="btn ghost hd-ai" data-action="tr-ask">${t("askStepBtn")}</button>` : ""}</div>`;
  const side = st
    ? `<div class="hd-card"><div class="hd-ct">${t("stack")}</div>${stack.map((f, i) => `<div class="hd-meta notr"${i === stack.length - 1 ? ' style="color:var(--fg)"' : ""}>${"  ".repeat(i)}${esc(f)}</div>`).join("")}<div class="hd-meta notr">${esc(st.event)} · ${esc(st.func)}:${st.line}</div></div>`
      + `<div class="hd-card"><div class="hd-ct">${t("locals")}</div>${st.locals.length ? st.locals.map((v) => `<div class="hd-var${changed.has(v.name) ? " chg" : ""}"><span class="notr">${esc(v.name)}</span><i class="notr">${esc(v.ty)}</i><b class="notr">${esc(v.value)}</b></div>`).join("") : `<div class="sec-empty">${t("noLocals")}</div>`}</div>`
      + heapCard(t, tr, s.i)
      + `<div class="hd-card"><div class="hd-ct">${t("output")}</div><pre class="hd-code notr">${esc(stdoutAt(tr.stdout, tr.steps, s.i)) || " "}</pre></div>`
    : "";
  return `<div class="hd">${head}<div class="hd-meta">${t("realNote")}${tr.notes ? ` <span class="notr">${esc(tr.notes)}</span>` : ""}</div>${ctl}${threadsCard(t, tr, st)}<div class="hd-cols"><div class="hd-col"><div class="hd-src notr">${src}</div></div><div class="hd-col">${side}</div></div></div>`;
}
