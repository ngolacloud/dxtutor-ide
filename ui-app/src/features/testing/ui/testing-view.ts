/* ═══════════ feature `testing` — ui: o markup do pane (ADR-0006, R2a; redesenho de 2026-12-22) ═══════════
   Desenha o pane «Testing» a partir do estado do serviço. De cima para baixo: os runners reais (A6,
   `runs-view.ts`), o cartão de resumo dos testes descobertos (o veredicto, a barra segmentada
   passou/falhou/ignorado/por correr, as pastilhas e os filtros todos/falharam/passaram), a lista por
   ficheiro (cada ficheiro com a sua mini-barra; cada teste com o estado — o que está a correr realçado e
   a rodar —, a linha e «correr este»; a saída das falhas com o esperado/obtido realçado), a última
   corrida da suíte e o comando de testes do projecto. As acções são `data-action`+`data-on` (listener
   delegado em `actions.ts`). Sem `window`: o texto alheio passa sempre por `esc`. */

import { openFolderButton } from "../../../app/open-folder";
import { hd, svg, esc } from "../../../core";
import { countStates, groupByFile, testKey } from "../domain/results";
import { matchesFilter, passRate, type ResultFilter } from "../domain/detail";
import type { TestStatus } from "../domain/types";
import type { TestingState } from "../application/testing-service";
import { translator } from "../../../app/i18n";
import { SHELL_MESSAGES } from "../../shell.messages";
import { TESTING_MESSAGES } from "./messages";
import { PANE_MESSAGES } from "./pane-messages";
import { chip, detailLines, segBar, statusIcon, testName, type Tone } from "./bits";

const tx = translator(TESTING_MESSAGES);
const tp = translator(PANE_MESSAGES);
const ts = translator(SHELL_MESSAGES);

export interface TestingViewModel {
  /** Há pasta aberta (no desktop). */
  open: boolean;
  state: TestingState;
  /** O comando de testes detectado no projecto (`.dxtutor/commands.json`, package.json, …). */
  projectCmd: string | null;
  /** A6: as secções dos runners reais (`runs-view.ts`); vazio/ausente = o pane como antes. */
  runs?: string;
  /** A6: o histórico das execuções, a seguir aos testes */
  history?: string;
  /** o filtro das listas (todos/falharam/passaram) */
  filter?: ResultFilter;
}

const TONE: Record<TestStatus, Tone> = { idle: "idle", running: "run", passed: "pass", failed: "fail", ignored: "skip" };

/** O fim de uma saída longa (o que interessa num teste que falhou está no fim). */
const tail = (s: string, n = 4000): string => (s.length > n ? "…\n" + s.slice(-n) : s);

/** Os botões de filtro (partilhados com a parte A6, que filtra pelos mesmos). */
export function filterBar(f: ResultFilter, n: { all: number; failed: number; passed: number }): string {
  const b = (k: "all" | "failed" | "passed", label: string) =>
    `<button class="tx-f f-${k}${f === k ? " on" : ""}" data-action="filter" data-on="${k}" aria-pressed="${f === k}"${k !== "all" && !n[k] && f !== k ? " disabled" : ""}>${esc(label)}<span class="tx-fn">${n[k]}</span></button>`;
  return `<div class="tx-filters" role="group" aria-label="${esc(tp("filter"))}">${b("all", tp("fAll"))}${b("failed", tp("fFailed"))}${b("passed", tp("fPassed"))}</div>`;
}

export function renderTesting(m: TestingViewModel): string {
  const { state: st } = m, busy = st.running || st.loading, dis = busy ? " disabled" : "", filter = m.filter ?? "all";
  const acts = m.open
    ? `<button title="${esc(tp("runAll"))}" aria-label="${esc(tp("runAll"))}" data-action="run-all"${dis || (st.items.length ? "" : " disabled")}>${svg("run")}</button><button title="${esc(tp("refresh"))}" aria-label="${esc(tp("refresh"))}" data-action="refresh"${dis}>${svg("refresh")}</button>`
    : "";
  if (!m.open) return hd(ts("view_test"), "") + `<div class="sections tx"><div class="tx-empty"><span class="tx-empty-ic" aria-hidden="true">${svg("test")}</span><p>${tx("noFolder")}</p>${openFolderButton()}</div></div>`;

  const parts: string[] = [];
  if (m.runs) parts.push(m.runs);
  if (st.error) parts.push(`<div class="tx-err">${statusIcon("fail")}<span>${esc(tp("error", { e: st.error }))}</span></div>`);
  if (st.loading && !st.items.length) parts.push(`<div class="sec-empty tx-loading"><i class="tx-spin" aria-hidden="true"></i>${tx("searching")}</div>`);
  else if (st.loaded && !st.items.length && !st.error) parts.push(`<div class="sec-empty">${tx("noTests")}</div>`);

  if (st.items.length) {
    const c = countStates(st.items, st.states);
    const runningN = st.items.filter((t) => st.states[testKey(t)]?.status === "running").length;
    const notRun = Math.max(0, c.total - c.passed - c.failed - c.ignored - runningN);
    if (m.runs) parts.push(`<div class="scm-grp">${esc(tp("inCode"))}</div>`);
    const [vTone, vText]: [Tone, string] = st.running
      ? ["run", tp("vRunning")]
      : c.failed ? ["fail", tp("vFailed", { f: c.failed, n: c.total })]
      : c.passed && !notRun ? ["pass", tp("vPassed", { n: c.total })]
      : c.passed ? ["pass", tp("vPartial", { d: c.passed + c.ignored, n: c.total })]
      : ["idle", tp("vIdle", { n: c.total })];
    const rate = passRate(c.passed, c.failed);
    parts.push(`<div class="tx-card tx-summary v-${vTone}"><div class="tx-sumtop">${statusIcon(vTone)}<b class="tx-verdict">${esc(vText)}</b><span class="sp"></span>${rate !== null ? `<span class="tx-rate">${rate}%</span>` : ""}</div>`
      + segBar({ pass: c.passed, fail: c.failed, skip: c.ignored, total: c.total, running: st.running, size: "md", label: tp("progress") })
      + `<div class="tx-chips">${chip("pass", c.passed, tp("cPassed"))}${chip("fail", c.failed, tp("cFailed"))}${c.ignored ? chip("skip", c.ignored, tp("cSkipped")) : ""}${notRun ? chip("idle", notRun, tp("cNotRun")) : ""}</div>`
      + filterBar(filter, { all: c.total, failed: c.failed, passed: c.passed }) + `</div>`);

    let shown = 0;
    for (const g of groupByFile(st.items)) {
      const sts = g.items.map((t) => st.states[testKey(t)]?.status ?? ((t.ignored ? "ignored" : "idle") as TestStatus));
      const vis = g.items.map((t, i) => ({ t, s: sts[i] })).filter(({ s }) => matchesFilter(filter, s));
      if (!vis.length) continue;
      shown += vis.length;
      const gp = sts.filter((s) => s === "passed").length, gf = sts.filter((s) => s === "failed").length, gs = sts.filter((s) => s === "ignored").length;
      const gRun = sts.includes("running");
      parts.push(`<div class="tx-file${gf ? " has-fail" : ""}${gRun ? " is-running" : ""}" title="${esc(g.file)}">${svg("file")}<span class="tx-fname notr">${esc(g.file)}</span>${segBar({ pass: gp, fail: gf, skip: gs, total: g.items.length, running: gRun, size: "sm", label: g.file })}<span class="tx-fcnt notr">${gp}/${g.items.length}</span></div>`);
      for (const { t } of vis) {
        const k = testKey(t), s = st.states[k] ?? { status: (t.ignored ? "ignored" : "idle") as TestStatus };
        const label = s.status === "running" ? tp("running") : s.status === "passed" ? tp("cPassed") : s.status === "failed" ? tp("cFailed") : s.status === "ignored" ? tp("cSkipped") : tp("cNotRun");
        parts.push(`<div class="scm-row tx-row is-${s.status}" data-action="open-test" data-on="${esc(k)}" role="button" tabindex="0" title="${esc(t.path)} · ${esc(t.lang)}">${statusIcon(TONE[s.status], label)}${testName(t.name)}<span class="pth">:${t.line}</span><span class="ra"><button title="${esc(tp("runOne"))}" aria-label="${esc(tp("runOne"))}" data-action="run-test" data-on="${esc(k)}"${dis}>${svg("run")}</button></span></div>`);
        if (s.status === "failed" && s.output) parts.push(`<pre class="tx-out is-fail notr">${detailLines(tail(s.output).split("\n"))}</pre>`);
      }
    }
    if (!shown) parts.push(`<div class="sec-empty">${esc(tp("noMatch"))}</div>`);
  }

  if (st.suite) {
    const s = st.suite, tone: Tone = s.ran && s.passed ? "pass" : "fail";
    const verdict = s.ran ? (s.passed ? tp("suitePassed") : tp("suiteFailed")) : tp("suiteNotRun");
    parts.push(`<details class="tx-card tx-suiterun v-${tone}" data-suite-run${s.ran && s.passed ? "" : " open"}><summary>${svg("chev", "tx-chev")}<span class="tx-sttl">${esc(tp("suiteRun"))}</span><span class="tx-pill p-${tone}">${statusIcon(tone)}${esc(verdict)}</span></summary><pre class="tx-out notr">${detailLines(tail(s.output).split("\n"))}</pre></details>`);
  }

  if (m.history) parts.push(m.history);
  if (m.projectCmd) {
    parts.push(`<div class="scm-grp">${esc(tp("projectCmd"))}</div><div class="tx-cmd"><code class="notr">${esc(m.projectCmd)}</code><button class="btn ghost tx-cmd-run" data-action="run-project-cmd">${svg("run")}<span>${esc(tp("runInTerminal"))}</span></button></div>`);
  } else if (st.loaded && !st.items.length) {
    parts.push(`<div class="sec-empty">${tx("noCommand", { file: "<code>.dxtutor/commands.json</code>" })}</div>`);
  }

  return hd(ts("view_test"), acts) + `<div class="sections tx">${parts.join("")}</div>`;
}
