/* ═══════════ feature `testing` — ui: os runners reais, os resultados e o histórico (A6; redesenho de 2026-12-22) ═══════════
   O markup da parte A6 do pane «Testing», a partir do estado de `runs-service.ts`: cada runner num
   cartão (o tipo, a pasta, o comando, «correr todos» e «correr os afectados», ou porque não está
   disponível); a correr, a barra indeterminada e o que está a correr; depois da corrida, o resumo
   (pastilhas e barra segmentada, a duração), cada suite com a sua mini-barra e cada teste com o estado
   e a duração — o aberto com a mensagem, a saída (o esperado/obtido realçado) e os pedidos ao Co-Dev —,
   «Watch», e os cartões do histórico (última corrida, taxa de sucesso com a tendência, instáveis, mais
   lentos com a barra da duração). Sem runners não desenha nada (o pane fica como antes).
   Acções: `data-action` + `data-on` (actions.ts). Sem `window`: o texto alheio passa sempre por `esc`. */

import { svg, esc } from "../../../core";
import { caseFilter, BENCH_NOISE, benchChange, counts, coveredPct, fmtNs, missedText, flakyCases, fmtMs, groupBySuite, passRateTrend, slowestCases, tail } from "../domain/runs";
import { matchesFilter, type ResultFilter } from "../domain/detail";
import type { CaseResult, Runner, RunnerKind } from "../domain/types";
import type { RunsState } from "../application/runs-service";
import { translator } from "../../../app/i18n";
import { PANE_MESSAGES } from "./pane-messages";
import { chip, detailLines, segBar, statusIcon, testName, type Tone } from "./bits";

const tp = translator(PANE_MESSAGES);

export interface RunsViewModel {
  state: RunsState;
  /** o Co-Dev está carregado (os botões de pedir só aparecem com ele) */
  canAsk: boolean;
  now: number;
  /** o filtro das listas (o mesmo dos testes descobertos) */
  filter?: ResultFilter;
}

const TONE: Record<string, Tone> = { passed: "pass", failed: "fail", skipped: "skip" };

const ago = (ms: number, now: number): string => {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  return m < 1 ? tp("justNow") : m < 60 ? tp("minAgo", { n: m }) : m < 1440 ? tp("hAgo", { n: Math.round(m / 60) }) : tp("dAgo", { n: Math.round(m / 1440) });
};

/** Abre o ficheiro do teste, na linha dele quando se sabe. */
const openCase = (c: CaseResult): string =>
  c.line ? `data-action="cov-open" data-on="${c.line}|${esc(c.file ?? "")}"` : `data-action="case-open" data-on="${esc(c.file ?? "")}"`;

/** As etiquetas de um runner: cada uma corre só os testes dela. */
function tagRow(r: Runner, dis: string): string {
  if (!r.available || !r.tags?.length) return "";
  return `<div class="tr-tags">${r.tags.slice(0, 24).map((t) => `<button class="tr-tag notr" title="${esc(tp("runTag", { tag: t }))}" data-action="runner-tag" data-on="${esc(`${t}|${r.id}`)}"${dis}>@${esc(t)}</button>`).join("")}</div>`;
}

function caseRow(m: RunsViewModel, rid: string, kind: RunnerKind, c: CaseResult): string {
  const st = m.state, k = `${rid}|${c.id}`, open = st.selected === k;
  const dis = st.running ? " disabled" : "";
  const running = st.running?.runner === rid && st.running.what === caseFilter(kind, c);
  const tone: Tone = running ? "run" : TONE[c.status];
  const label = tp(c.status === "passed" ? "cPassed" : c.status === "failed" ? "cFailed" : "cSkipped");
  let h = `<div class="scm-row tr-case ${c.status}${running ? " is-running" : ""}${open ? " cur" : ""}" data-action="case-select" data-on="${esc(k)}" role="button" tabindex="0" title="${esc(c.name)}" aria-expanded="${open}">${statusIcon(tone, label)}${testName(c.name)}<span class="pth${c.durationMs !== null && c.durationMs >= 1000 ? " slow" : ""}">${esc(fmtMs(c.durationMs))}</span><span class="ra">${c.file ? `<button title="${esc(tp("openEditor"))}" aria-label="${esc(tp("openEditor"))}" ${openCase(c)}>${svg("popout")}</button>` : ""}${caseFilter(kind, c) ? `<button title="${esc(tp("runOne"))}" aria-label="${esc(tp("runOne"))}" data-action="case-run" data-on="${esc(k)}"${dis}>${svg("run")}</button>` : ""}</span></div>`;
  if (open) {
    const asks = c.status === "failed" && m.canAsk
      ? `<div class="tr-acts"><button class="btn ghost" data-action="ask-failure" data-on="explain|${esc(k)}">${svg("bulb")}<span>${esc(tp("explain"))}</span></button><button class="btn ghost" data-action="ask-failure" data-on="fix|${esc(k)}">${svg("sparkle")}<span>${esc(tp("fix"))}</span></button></div>`
      : "";
    const files = (c.artifacts ?? []).filter((a) => a.kind !== "other").map((a) => {
      const shot = a.kind === "image" && st.shot?.path === a.path ? st.shot : null;
      const [act, icon, text] = a.kind === "image" ? ["shot-toggle", "eye", a.name] : a.kind === "trace" ? ["trace-open", "history", tp("openTrace")] : ["video-open", "run", tp("openVideo")];
      const on = a.kind === "trace" ? `${rid}|${a.path}` : a.path;
      return `<button class="tr-file" title="${esc(a.path)}" data-action="${act}" data-on="${esc(on)}"${a.kind === "image" ? ` aria-expanded="${!!shot}"` : ""}>${svg(icon)}${esc(text)}</button>`
        + (shot ? shot.url ? `<img class="tr-shot" src="${esc(shot.url)}" alt="${esc(a.name)}">` : `<div class="tr-note">${esc(shot.error ?? tp("loading"))}</div>` : "");
    }).join("");
    const message = c.message
      ? `<div class="tr-msg notr">${esc(c.message)}</div>`
      : c.status === "failed" ? `<div class="tr-msg tr-nomsg">${esc(tp("noMessage"))}</div>` : "";
    h += `<div class="tr-detail ${c.status}">${message}${c.output ? `<pre class="tr-out notr">${detailLines(tail(c.output, 6000).split("\n"))}</pre>` : ""}${c.file ? `<button class="tr-file notr" ${openCase(c)}>${svg("popout")}${esc(c.file)}${c.line ? `:${c.line}` : ""}</button>` : ""}${files}${asks}</div>`;
  }
  return h;
}

/** «Medir a cobertura»; sem a ferramenta fica apagado e diz qual falta. */
function coverageButton(r: Runner, dis: string): string {
  if (r.coverageMissing === undefined) return "";
  const title = r.coverageMissing ? tp("coverageOff", { why: r.coverageMissing }) : tp("coverageRun");
  return `<button title="${esc(title)}" aria-label="${esc(title)}" data-action="runner-coverage" data-on="${esc(r.id)}"${r.coverageMissing ? " disabled" : dis}>${svg("layers")}</button>`;
}

function benchButton(r: Runner, dis: string): string {
  const title = tp(r.kind === "k6" ? "loadRun" : "benchRun");
  return `<button title="${esc(title)}" aria-label="${esc(title)}" data-action="runner-bench" data-on="${esc(r.id)}"${dis}>${svg("pulse")}</button>`;
}

function benchBlock(m: RunsViewModel, r: Runner): string {
  const got = m.state.benches[r.id];
  if (!got) return "";
  const { rep, at, prev } = got, list = rep.benches ?? [];
  let h = `<div class="tr-cov tr-bench"><div class="tr-cov-hd"><span class="tr-cov-t">${esc(tp(r.kind === "k6" ? "load" : "benches"))}</span><span class="tr-dim">${esc(ago(at, m.now))}</span></div>`;
  if (rep.note) h += `<div class="tr-note notr">${esc(rep.note)}</div>`;
  h += list.map((b) => {
    const ch = benchChange(b, prev), cls = ch === null || Math.abs(ch) < BENCH_NOISE ? "" : ch > 0 ? " slower" : " faster";
    const more = [
      b.suite,
      b.low !== null && b.high !== null ? tp("benchRange", { low: fmtNs(b.low), high: fmtNs(b.high) }) : "",
      b.p95 !== null ? `p95 ${fmtNs(b.p95)}` : "",
      b.bytes !== null && b.allocs !== null ? tp("benchAllocs", { b: b.bytes, n: b.allocs }) : "",
    ].filter(Boolean).join(" · ");
    return `<div class="tr-bn" title="${esc(`${b.name} · ${more}`)}"><div class="tr-fl"><span class="nm notr">${esc(b.name)}</span><span class="sp"></span>${ch === null ? "" : `<span class="tr-ch${cls}" title="${esc(tp("benchChange"))}">${ch > 0 ? "+" : ""}${ch.toFixed(1)}%</span>`}<span class="pth">${esc(fmtNs(b.ns))}</span></div>${more ? `<div class="tr-bm notr">${esc(more)}</div>` : ""}</div>`;
  }).join("");
  if (rep.output && (!rep.ok || !list.length)) h += `<pre class="tr-out notr">${detailLines(tail(rep.output, 6000).split("\n"))}</pre>`;
  return h + `</div>`;
}

/** Quantos ficheiros a lista mostra (os menos cobertos). */
const COVERAGE_ROWS = 40;

function coverageBlock(m: RunsViewModel, id: string): string {
  const got = m.state.coverage[id];
  if (!got) return "";
  const { cov, at } = got;
  const n = tp(cov.unit === "statements" ? "covStatements" : "covLines", { c: cov.covered, n: cov.total });
  const bar = (c: { covered: number; total: number }, label: string, size: "md" | "sm") => segBar({ pass: c.covered, fail: 0, skip: 0, total: c.total, size, label });
  let h = `<div class="tr-cov"><div class="tr-cov-hd"><span class="tr-cov-t">${esc(tp("coverage"))}</span><b>${coveredPct(cov)}%</b><span class="tr-dim">${esc(n)}</span><span class="sp"></span><span class="tr-dim">${esc(ago(at, m.now))}</span></div><div class="tr-sumbar">${bar(cov, tp("coverage"), "md")}</div>`;
  h += cov.files.slice(0, COVERAGE_ROWS).map((f) => {
    const gaps = missedText(f.missed), first = f.missed[0]?.[0] ?? 1, i = f.file.lastIndexOf("/");
    const title = gaps ? tp("covMissed", { file: f.file, lines: gaps }) : f.file;
    return `<div class="scm-row tr-cov-row" data-action="cov-open" data-on="${first}|${esc(f.file)}" role="button" tabindex="0" title="${esc(title)}"><span class="nm notr">${esc(f.file.slice(i + 1))}</span><span class="tx-mod notr">${esc(i > 0 ? f.file.slice(0, i) : "")}</span>${bar(f, f.file, "sm")}<span class="pth">${coveredPct(f)}%</span></div>`;
  }).join("");
  if (cov.files.length > COVERAGE_ROWS) h += `<div class="tr-note">${esc(tp("covMore", { n: cov.files.length - COVERAGE_ROWS }))}</div>`;
  return h + `</div>`;
}

function runnerBlock(m: RunsViewModel, r: Runner): string {
  const st = m.state, rep = st.reports[r.id], busy = st.running?.runner === r.id ? st.running.what : null, err = st.errors[r.id];
  const dis = st.running ? " disabled" : "", filter = m.filter ?? "all";
  const btns = r.available && r.kind === "k6"
    ? `<span class="tr-btns">${benchButton(r, dis)}</span>`
    : r.available
    ? `<span class="tr-btns"><button title="${esc(tp("runnerAll", { cmd: r.command }))}" aria-label="${esc(tp("runnerAll", { cmd: r.command }))}" data-action="runner-all" data-on="${esc(r.id)}"${dis}>${svg("run")}</button><button title="${esc(tp("runnerChanged"))}" aria-label="${esc(tp("runnerChanged"))}" data-action="runner-changed" data-on="${esc(r.id)}"${dis}>${svg("branch-sm")}</button>${coverageButton(r, dis)}${r.benches ? benchButton(r, dis) : ""}</span>`
    : "";
  const state = !r.available ? "off" : busy ? "busy" : rep ? (rep.ok ? "ok" : "bad") : "idle";
  let h = `<div class="tr-runner st-${state}"><div class="tr-rhd" title="${esc(r.command)}"><span class="tr-kind k-${esc(r.kind)}">${esc(r.kind)}</span>${r.dir !== "." ? `<span class="tr-dir notr">${esc(r.dir)}</span>` : ""}<code class="tr-cmd notr">${esc(r.command)}</code>${btns}</div>`;
  if (!r.available) h += `<div class="tr-off">${r.reason ? `<span class="notr">${esc(r.reason)}</span>` : esc(tp("notAvailable"))}</div>`;
  h += tagRow(r, dis);
  if (busy) {
    const what = busy === "all" ? tp("runningAll") : busy === "changed" ? tp("runningChanged") : busy === "coverage" ? tp("runningCoverage") : busy === "bench" ? tp("runningBench") : tp("runningOne", { name: busy });
    h += `<div class="tr-busy"><div class="tr-busy-t"><i class="tx-spin" aria-hidden="true"></i><span class="notr">${esc(what)}</span></div>${segBar({ pass: 0, fail: 0, skip: 0, running: true, indeterminate: true, size: "sm", label: what })}</div>`;
  }
  if (err) h += `<div class="tx-err notr">${statusIcon("fail")}<span>${esc(err)}</span></div>`;
  if (rep) {
    const n = counts(rep.results);
    h += `<div class="tr-sum">${chip("pass", n.passed, tp("cPassed"))}${chip("fail", n.failed, tp("cFailed"))}${n.skipped ? chip("skip", n.skipped, tp("cSkipped")) : ""}<span class="sp"></span><span class="tr-dur">${svg("history")}${esc(fmtMs(rep.durationMs))}</span></div>`;
    if (rep.results.length) h += `<div class="tr-sumbar">${segBar({ pass: n.passed, fail: n.failed, skip: n.skipped, size: "md", label: tp("progress") })}</div>`;
    if (rep.note) h += `<div class="tr-note notr">${esc(rep.note)}</div>`;
    if (!rep.ran || (!rep.results.length && rep.output)) h += `<pre class="tr-out notr">${detailLines(tail(rep.output, 6000).split("\n"))}</pre>`;
    for (const g of groupBySuite(rep.results)) {
      const vis = [...g.cases].filter((c) => matchesFilter(filter, c.status)).sort((a, b) => (a.status === "failed" ? 0 : 1) - (b.status === "failed" ? 0 : 1));
      if (!vis.length) continue;
      const gn = counts(g.cases);
      h += `<div class="tr-suite${g.failed ? " has-fail" : ""}">${statusIcon(g.failed ? "fail" : "pass")}<span class="tr-sname notr">${esc(g.suite)}</span>${segBar({ pass: gn.passed, fail: gn.failed, skip: gn.skipped, size: "sm", label: g.suite })}<span class="cnt">${gn.passed}/${g.cases.length}</span></div>`;
      h += vis.map((c) => caseRow(m, r.id, r.kind, c)).join("");
    }
  }
  return h + coverageBlock(m, r.id) + benchBlock(m, r) + `</div>`;
}

function spark(vals: number[]): string {
  if (!vals.length) return "";
  const w = 8, gap = 3, hgt = 28, width = vals.length * (w + gap);
  return `<svg class="tr-spark" width="${width}" height="${hgt}" viewBox="0 0 ${width} ${hgt}" aria-hidden="true">${vals
    .map((v, i) => { const h = Math.max(2, Math.round((v / 100) * hgt)); return `<rect class="${v === 100 ? "sp-ok" : v >= 80 ? "sp-warn" : "sp-bad"}" x="${i * (w + gap)}" y="${hgt - h}" width="${w}" height="${h}" rx="1.5"><title>${v}%</title></rect>`; })
    .join("")}</svg>`;
}

/** A barra da duração de um teste lento, relativa ao mais lento. */
const durBar = (v: number, max: number): string =>
  `<svg class="tr-durbar" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true"><rect class="s-trk" x="0" y="0" width="100" height="1"/><rect class="s-dur" x="0" y="0" width="${Math.max(2, Math.round((v / max) * 100))}" height="1"/></svg>`;

function historyCards(m: RunsViewModel): string {
  const h = m.state.history;
  if (!h) return `<div class="sec-empty tx-loading"><i class="tx-spin" aria-hidden="true"></i>${esc(tp("loading"))}</div>`;
  if (!h.runs.length) return `<div class="sec-empty">${esc(tp("noRuns"))}</div>`;
  const last = h.runs[0], trend = passRateTrend(h.runs), flaky = flakyCases(h.cases), slow = slowestCases(h.cases);
  const dots = (s: string) => [...s].map((ch) => `<i class="tr-dot ${ch === "p" ? "p" : ch === "f" ? "f" : "s"}"></i>`).join("");
  const card = (t: string, b: string, cls = "") => `<div class="tr-card${cls}"><div class="tr-ct">${esc(t)}</div>${b}</div>`;
  const tone: Tone = last.ok ? "pass" : "fail";
  const maxMs = Math.max(1, ...slow.map((c) => c.avgMs as number));
  return `<div class="tr-cards">`
    + card(tp("lastRun"), `<div class="tr-lr"><span class="tx-pill p-${tone}">${statusIcon(tone)}${esc(tp(last.ok ? "runPassed" : "runFailed"))}</span><span class="tr-dim">${esc(ago(last.at, m.now))}</span><span class="sp"></span><span class="tr-dim" title="${esc(last.command)}">${esc(fmtMs(last.durationMs))}</span></div><div class="tr-lrc">${chip("pass", last.passed, tp("cPassed"))}${chip("fail", last.failed, tp("cFailed"))}${last.skipped ? chip("skip", last.skipped, tp("cSkipped")) : ""}</div>`, ` v-${tone}`)
    + card(tp("passRate"), trend.length ? `<div class="tr-big ${trend[trend.length - 1] === 100 ? "ok" : trend[trend.length - 1] >= 80 ? "warn" : "bad"}">${trend[trend.length - 1]}%</div>${spark(trend)}<div class="tr-dim">${esc(tp("greenN", { g: trend.filter((v) => v === 100).length, n: trend.length }))}</div>` : `<div class="tr-dim">${esc(tp("noRunTests"))}</div>`)
    + card(tp("flaky"), flaky.length
      ? flaky.slice(0, 5).map((c) => `<div class="tr-fl" title="${esc(c.name)} · ${esc(c.suite)}">${testName(c.name)}<span class="tr-dots" title="${esc(tp("recent"))}">${dots(c.recent)}</span>${m.canAsk ? `<button class="mini" title="${esc(tp("askFlaky"))}" aria-label="${esc(tp("askFlaky"))}" data-action="ask-flaky" data-on="${esc(c.caseId)}">${svg("bulb")}</button>` : ""}</div>`).join("")
      : `<div class="tr-dim">${esc(tp("noFlaky"))}</div>`)
    + card(tp("slowest"), slow.length
      ? slow.map((c) => `<div class="tr-sl"><div class="tr-fl" title="${esc(c.name)} · ${esc(c.suite)}">${testName(c.name)}<span class="tr-dim">${esc(fmtMs(c.avgMs))}</span></div>${durBar(c.avgMs as number, maxMs)}</div>`).join("")
      : `<div class="tr-dim">${esc(tp("noDurations"))}</div>`)
    + `</div>`;
}

/** As secções A6 do pane; vazio quando a pasta não tem runners (o pane fica como antes). */
export function renderRuns(m: RunsViewModel): string {
  const rs = m.state.runners;
  if (!rs.length) return "";
  let h = `<div class="scm-grp">${esc(tp("runners"))}</div>` + rs.map((r) => runnerBlock(m, r)).join("");
  if (rs.some((r) => r.available)) {
    h += `<div class="tr-bar"><label class="tr-watch" title="${esc(tp("watchHint"))}"><input type="checkbox" class="tx-switch" data-action="watch"${m.state.watch ? " checked" : ""}><span>${esc(tp("watch"))}</span></label>${m.canAsk ? `<button class="btn ghost" data-action="write-test">${svg("sparkle")}<span>${esc(tp("writeTest"))}</span></button>` : ""}</div>`;
  }
  return h;
}

/** O histórico, no fim do pane: primeiro os testes, depois como têm corrido. */
export const renderHistory = (m: RunsViewModel): string =>
  m.state.runners.length ? `<div class="scm-grp">${esc(tp("history"))}</div>` + historyCards(m) : "";
