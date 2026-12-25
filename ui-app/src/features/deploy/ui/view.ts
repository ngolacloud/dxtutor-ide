/* ═══════════ feature `deploy` — ui: the guided deploy (r23 F4c2) ═══════════
   Eight steps, each with its checks and their status («not installed» / «not connected» never green); waivers with a
   reason; the exact commands; the rollout's lines; the record. Actions: data-action="deploy:…" + data-on. No window. */
import { esc } from "../../../core";
import { PERIODS, SHARES, canaryBlocking, foundLine, gateTone, greenCan, greenFoundLine, greenOther, greenWorkloadLine, preflightGates, pct, secretGates, short, stepTone, stepGates, stillBlocking, STEPS, workloadShare, type Step } from "../domain/rules";
import type { DeployState } from "../application/deploy-service";
import type { CanaryAnalysis, CanaryPoint, DeployPlan, DeployRecord, Gate, GateStatus, GreenState } from "../domain/types";
import type { DeployKey } from "./messages";

export type T = (k: DeployKey, p?: Record<string, string | number>) => string;
const ST: Record<GateStatus, DeployKey> = { ok: "stOk", failed: "stFailed", not_installed: "stNotInstalled", not_connected: "stNotConnected", skipped: "stSkipped", warning: "stWarning" };
const btn = (act: string, label: string, on = "", cls = "btn ghost", dis = false): string =>
  `<button class="${cls}" data-action="deploy:${act}"${on ? ` data-on="${esc(on)}"` : ""}${dis ? " disabled" : ""}>${label}</button>`;

function gateRow(t: T, p: DeployPlan, g: Gate, st: DeployState): string {
  const tone = gateTone(p, g, st.waivers);
  const w = st.waivers[g.id];
  const acts = tone === "blocked" && p.waivable.includes(g.id) ? btn("waive", t("waive"), g.id, "dp-mini") : tone === "waived" ? `<span class="dp-dim">${esc(t("waived", { r: w }))}</span>${btn("unwaive", t("unwaive"), g.id, "dp-mini")}` : "";
  const check = g.id === "secret-check" && p.secretCheck ? btn("secret-check", t(st.busy === "secrets" ? "checkingSecrets" : "checkSecrets"), "", "dp-mini", st.busy !== null || !!st.record) : "";
  const open = st.open === g.id;
  return `<div class="dp-gate g-${tone}" data-action="deploy:toggle" data-on="${esc(g.id)}"><span class="dp-st">${t(ST[g.status])}</span><b class="notr">${esc(g.id)}</b><span class="dp-dim notr">${esc(g.summary)}</span>${tone === "blocked" ? `<span class="dp-blk">${t("blocks")}</span>` : ""}<span class="dp-sp"></span>${check}${acts}</div>`
    + (open || (g.hint && g.status === "not_installed") ? `<div class="dp-gd">${g.hint ? `<code class="notr">${esc(g.hint)}</code>` : ""}${open && g.detail ? `<pre class="notr">${esc(g.detail)}</pre>` : ""}</div>` : "");
}

const kv = (k: string, v: string): string => `<div class="dp-kv"><span>${k}</span><span class="notr">${v}</span></div>`;

function stepBody(t: T, s: Step, st: DeployState, p: DeployPlan): string {
  switch (s) {
    case "target": return kv(t("env"), esc(p.env)) + kv(t("cluster"), `${esc(p.context)} / ${esc(p.namespace)}`) + kv(t("version"), `<code>${esc(short(p.version))}</code> ${esc(p.subject)}`) + kv(t("issue"), esc(p.issue ?? "—")) + kv(t("manifests"), esc(p.manifests.join(", "))) + kv(t("workloads"), esc(p.deployments.join(", ") || "—")) + stepGates(p, "target").map((g) => gateRow(t, p, g, st)).join("");
    case "identity": return kv(t("gitUser"), esc(p.identity.git || "—")) + kv(t("clusterUser"), esc(p.identity.cluster ?? t("notConnected"))) + kv(t("vaultUser"), esc(p.identity.vault ?? t("notConnected")))
      + stepGates(p, "identity").map((g) => gateRow(t, p, g, st)).join("");
    case "secrets": return `<div class="dp-dim">${p.secretsFromVault.length ? esc(t("fromVault", { l: p.secretsFromVault.join(", ") })) : t("noSecretObjects")}</div>` + secretGates(p).map((g) => gateRow(t, p, g, st)).join("")
      + (st.checkLines.length ? `<pre class="dp-out notr">${esc(st.checkLines.join("\n"))}</pre>` : "");
    case "preflight": return preflightGates(p).map((g) => gateRow(t, p, g, st)).join("");
    case "strategy": return strategyBody(t, st);
    case "approve": {
      const left = stillBlocking(p, st.waivers);
      return `<div class="dp-ct">${t("commands")}</div><pre class="dp-cmds notr">${esc(p.commands.join("\n"))}</pre>`
        + (p.env === "production" ? `<div class="dp-dim">${esc(t("prodNeeds", { who: p.approver ?? t("noApprover") }))}</div>` : "")
        + (left.length ? `<div class="dp-verdict bad">${esc(t("blockedBy", { l: left.join(", ") }))}</div>` : `<div class="dp-verdict ok">${t("ready")}</div>`)
        + `<div class="dp-bar">${st.strategy === "canary"
          ? canaryBar(t, st, p, left.length > 0)
          : st.strategy === "blue-green"
          ? greenBar(t, st, p, left.length > 0)
          : btn("rollout", st.busy === "rollout" ? t("deploying") : t("deploy"), "", p.env === "production" ? "btn danger" : "btn", !!left.length || st.busy !== null || !!st.record)}</div>`;
    }
    case "rollout": return (st.analysis && st.analysis.found.length ? canaryView(t, st, st.analysis) : "")
      + (st.greenState && st.greenState.found.length ? greenView(t, p, st.greenState) : "")
      + (st.lines.length ? `<pre class="dp-out notr">${esc(st.lines.join("\n"))}</pre>` : "");
    case "record": return st.record ? recRow(t, st.record) : "";
  }
}

const opt = (on: string, label: string, hint: string, chosen: boolean): string =>
  `<label class="dp-opt" data-action="deploy:strategy" data-on="${esc(on)}">`
  + `<input type="radio"${chosen ? " checked" : ""} disabled> ${label}<span class="dp-dim">${esc(hint)}</span></label>`;

const periodPicks = (t: T, st: DeployState): string =>
  `<div class="dp-kv"><span>${t("period")}</span><span>${PERIODS.map((x) => btn("period", x, x, x === st.period ? "dp-mini on" : "dp-mini")).join("")}</span></div>`;
const refusals = (t: T, rs: Array<{ deployment: string; code: string; why: string }>): string =>
  rs.map((r) => `<div class="dp-gate g-warn"><span class="dp-st notr">${esc(r.code)}</span><span class="dp-dim notr">${esc(t("canaryRefused", { d: r.deployment, why: r.why }))}</span></div>`).join("");

/** The Strategy step: rolling, canary or blue-green, and what the chosen one would do. */
function strategyBody(t: T, st: DeployState): string {
  const chosen = st.strategy;
  const head = opt("rolling", t("rolling"), t("rollingWhat"), chosen === "rolling")
    + opt("canary", t("canary"), t("canaryWhat"), chosen === "canary")
    + opt("blue-green", t("blueGreen"), t("blueGreenWhat"), chosen === "blue-green");
  if (chosen === "blue-green") return head + periodPicks(t, st) + `<div class="dp-dim">${t("greenHow")}</div>` + greenPlanView(t, st);
  if (chosen !== "canary") return head;
  const picks = `<div class="dp-kv"><span>${t("share")}</span><span>${SHARES.map((s) => btn("share", `${s}%`, String(s), s === st.share ? "dp-mini on" : "dp-mini")).join("")}</span></div>`
    + periodPicks(t, st);
  const cp = st.canary;
  const body = !cp
    ? `<div class="dp-dim">${t("canaryPlanning")}</div>`
    : cp.blocked
      ? `<div class="dp-verdict bad">${esc(t("canaryBlocked", { why: cp.blocked }))}</div>`
      : cp.workloads.map((w) => `<div class="dp-kv"><span class="notr">${esc(w.deployment)}</span><span class="notr">${esc(t("canaryOf", { canary: w.canary, share: workloadShare(w), service: w.service }))}</span></div>`).join("")
        + refusals(t, cp.refusals)
        + (cp.notCanaried.length ? `<div class="dp-dim notr">${esc(t("canaryNotCanaried", { l: cp.notCanaried.join(", ") }))}</div>` : "")
        + `<pre class="dp-cmds notr">${esc(cp.commands.join("\n"))}</pre>`;
  return head + picks + `<div class="dp-dim">${t("canaryNoRouting")}</div>` + body;
}

const VERDICT: Record<string, DeployKey> = { healthy: "vHealthy", degraded: "vDegraded", unknown: "vUnknown", none: "vNone" };

/** The canary's buttons and, once it runs, what its pods and the metrics say. */
function canaryBar(t: T, st: DeployState, p: DeployPlan, blocked: boolean): string {
  const a = st.analysis;
  if (!a || !a.found.length) {
    const can = !!st.canary && !st.canary.blocked && !blocked && st.busy === null && !st.record;
    return btn("canary-start", st.busy === "canary" ? t("canaryStarting") : t("canaryStart"), "", "btn", !can);
  }
  const held = canaryBlocking(a, st.canaryWaivers);
  return btn("promote", st.busy === "rollout" ? t("deploying") : t("promote"), "", p.env === "production" ? "btn danger" : "btn", held.length > 0 || st.busy !== null || !!st.record)
    + btn("abort", t("abort"), "", "btn ghost", st.busy !== null)
    + btn("canary-refresh", t("canaryRefresh"), "", "btn ghost", st.busy !== null);
}

/** The analysis, in the Rollout step: the pods, the errors, the verdict and what holds the promote. */
function canaryView(t: T, st: DeployState, a: CanaryAnalysis): string {
  const rows = a.found.map((f) => `<div class="dp-kv"><span class="notr">${esc(f.deployment)}</span><span class="notr">${esc(foundLine(f))}</span></div>`).join("");
  const points = a.points.map((pt) => {
    const w = st.canaryWaivers[pt.id];
    const tone = pt.status === "ok" ? "ok" : a.blockers.includes(pt.id) ? (w && a.waivable.includes(pt.id) ? "waived" : "blocked") : "warn";
    const acts = tone === "blocked" && a.waivable.includes(pt.id) ? btn("canary-waive", t("waive"), pt.id, "dp-mini")
      : tone === "waived" ? `<span class="dp-dim">${esc(t("waived", { r: w }))}</span>${btn("canary-unwaive", t("unwaive"), pt.id, "dp-mini")}` : "";
    return `<div class="dp-gate g-${tone}"><span class="dp-st">${t(ST[pt.status])}</span><b class="notr">${esc(pt.id)}</b><span class="dp-dim notr">${esc(pt.summary)}</span><span class="dp-sp"></span>${acts}</div>`
      + (pt.detail ? `<div class="dp-gd"><pre class="notr">${esc(pt.detail)}</pre></div>` : "");
  }).join("");
  const held = canaryBlocking(a, st.canaryWaivers);
  const verdict = `<div class="dp-verdict ${a.verdict === "healthy" ? "ok" : "bad"}">${t("canaryRunning")} · ${t(VERDICT[a.verdict] ?? "vUnknown")}${a.found.length ? ` · ${esc(pct(a.found.reduce((n, f) => n + f.ready, 0) / Math.max(1, a.found.reduce((n, f) => n + f.desired, 0))))}` : ""}</div>`;
  return verdict + rows + points + (held.length ? `<div class="dp-dim">${esc(t("canaryHeld", { l: held.join(", ") }))}</div>` : "");
}

const PHASE: Record<string, DeployKey> = { waiting: "phWaiting", live: "phLive", mixed: "phMixed" };

/** What the green side would be — or, when the cluster already has one, where to look. */
function greenPlanView(t: T, st: DeployState): string {
  const s = st.greenState, g = st.green;
  if (s && s.found.length) return `<div class="dp-verdict ok">${t(PHASE[s.phase] ?? "phMixed")}</div>`;
  if (!g) return st.error ? "" : `<div class="dp-dim">${t("canaryPlanning")}</div>`;
  if (g.blocked) return `<div class="dp-verdict bad">${esc(t("greenBlocked", { why: g.blocked }))}</div>` + refusals(t, g.refusals);
  return g.workloads.map((w) => `<div class="dp-kv"><span class="notr">${esc(w.deployment)}</span><span class="notr">${esc(greenWorkloadLine(w))}</span></div>`).join("")
    + refusals(t, g.refusals)
    + (g.notIncluded.length ? `<div class="dp-dim notr">${esc(t("greenNotIncluded", { l: g.notIncluded.join(", ") }))}</div>` : "")
    + `<pre class="dp-cmds notr">${esc(g.commands.join("\n"))}</pre>`;
}

/** The next steps, by where the traffic is. */
function greenBar(t: T, st: DeployState, p: DeployPlan, blocked: boolean): string {
  const s = st.greenState, can = greenCan(s, p.version), idle = st.busy === null;
  if (!s || !s.found.length) {
    const ok = !!s && !!st.green && !st.green.blocked && !blocked && idle && !st.record;
    return btn("green-start", st.busy === "green" ? t("greenPreparing") : t("greenStart"), "", "btn", !ok);
  }
  const strong = p.env === "production" ? "btn danger" : "btn";
  return (s.phase !== "live" ? btn("green-switch", t("greenSwitch"), "", strong, !can.switch || blocked || !idle)
      : btn("green-finish", st.busy === "rollout" ? t("deploying") : t("greenFinish"), "", strong, !can.finish || blocked || !idle || !!st.record))
    + (can.back ? btn("green-back", t("greenBack"), "", "btn ghost", !idle) : "")
    + (can.discard ? btn("green-discard", t("greenDiscard"), "", "btn ghost", !idle) : "")
    + btn("green-refresh", t("canaryRefresh"), "", "btn ghost", !idle);
}

const pointRow = (t: T, pt: CanaryPoint): string =>
  `<div class="dp-gate g-${pt.status === "ok" ? "ok" : pt.status === "failed" ? "blocked" : "warn"}"><span class="dp-st">${t(ST[pt.status])}</span><b class="notr">${esc(pt.id)}</b><span class="dp-dim notr">${esc(pt.summary)}</span></div>`
  + (pt.detail ? `<div class="dp-gd"><pre class="notr">${esc(pt.detail)}</pre></div>` : "");

/** The green side, in the Rollout step: where the traffic is, its pods and what the metrics say. */
function greenView(t: T, p: DeployPlan, s: GreenState): string {
  const other = greenOther(s, p.version);
  return `<div class="dp-verdict ${s.ready && !other ? "ok" : "bad"}">${t(PHASE[s.phase] ?? "phMixed")}</div>`
    + (other ? `<div class="dp-verdict bad">${esc(t("greenOtherVersion", { v: other }))}</div>` : "")
    + s.found.map((f) => `<div class="dp-kv"><span class="notr">${esc(f.deployment)}</span><span class="notr">${esc(greenFoundLine(f))}</span></div>`).join("")
    + s.points.map((pt) => pointRow(t, pt)).join("");
}

function recRow(t: T, r: DeployRecord): string {
  return `<div class="dp-rec ${r.ok ? "ok" : "bad"}"><b>${r.ok ? t("recOk") : esc(t("recFailed", { step: r.failedStep ?? "?" }))}</b><span class="notr">${esc(r.env)} · ${esc(r.context)}/${esc(r.namespace)} · <code>${esc(short(r.version))}</code>${r.issue ? ` · ${esc(r.issue)}` : ""}</span><span class="dp-dim">${esc(t("recBy", { who: r.actor }))}${r.approver ? ` · ${esc(t("recApprover", { who: r.approver }))}` : ""} · ${esc(new Date(r.at).toLocaleString())}</span></div>`;
}

export function renderDeploy(t: T, st: DeployState, desktop: boolean): string {
  if (!desktop) return `<div class="dp"><div class="sec-empty">${t("needDesktop")}</div></div>`;
  const head = `<div class="dp-top"><b>${t("title")}</b><span class="dp-dim">${t("sub")}</span></div><div class="dp-bar"><span class="dp-dim">${t("choose")}</span>${btn("plan", t("toStaging"), "staging", st.env === "staging" ? "btn" : "btn ghost", st.busy !== null)}${btn("plan", t("toProduction"), "production", st.env === "production" ? "btn" : "btn ghost", st.busy !== null)}${st.env ? btn("plan", st.busy === "plan" ? t("planning") : t("replan"), st.env, "btn ghost", st.busy !== null) : ""}</div>`;
  const err = st.error ? `<pre class="dp-err notr">${esc(st.error)}</pre>` : "";
  const p = st.plan;
  const steps = p ? STEPS.map((s) => {
    const tone = s === "rollout" ? (st.busy === "rollout" ? "warn" : st.record ? (st.record.ok ? "ok" : "blocked") : "todo") : s === "record" ? (st.record ? (st.record.ok ? "ok" : "blocked") : "todo") : stepTone(p, s, st.waivers);
    const body = stepBody(t, s, st, p);
    return `<section class="dp-step s-${tone}"><h3>${t(s)}</h3>${body}</section>`;
  }).join("") : "";
  const hist = `<section class="dp-step"><h3>${t("history")}</h3>${st.recent.length ? st.recent.slice(0, 10).map((r) => recRow(t, r)).join("") : `<div class="sec-empty">${t("noHistory")}</div>`}</section>`;
  return `<div class="dp">${head}${err}${steps}${hist}</div>`;
}
