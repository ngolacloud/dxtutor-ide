/* ═════════ feature `project` — Planning, Releases, Reports, Retro and Settings (PROJ-02/05) ═════════
   Reports are drawn only from the store's history (`project_reports`): with too little of
   it, each chart says what it needs instead of showing invented numbers. The sprint charts and
   the manager's insights are drawn by `reports-view.ts` (Board A). */

import { esc } from "../../../core";
import type { ProjectState } from "../application/project-service";
import { METHOD_INFO, sprintLoad } from "../domain/board";
import { METHODS, STATES, type FieldChange, type Method, type MethodChange, type Project, type Reports, type State } from "../domain/types";
import { iterates, lb, methodDesc, stateLabels } from "./labels";
import { translator } from "../../../app/i18n";
import { PROJECT_VIEW_MESSAGES } from "./view-messages";
import { PROJECT_METHOD_MESSAGES } from "./method-messages";

const mt = translator(PROJECT_METHOD_MESSAGES);
const vt = translator(PROJECT_VIEW_MESSAGES);
const RULES: Record<Method, "rulesKanban" | "rulesScrum" | "rulesXp" | "rulesScrumxp"> = {
  kanban: "rulesKanban",
  scrum: "rulesScrum",
  xp: "rulesXp",
  scrumxp: "rulesScrumxp",
};
import { planBlock, planControls } from "./plan-view";
import { Hc, W, bars, burndownBody, burnupBody, burnupEmpty, burnupTitle, chartCard, insightsPanel, legendRow, line, velocityBody } from "./reports-view";
import { checksText, effectiveChecks } from "../domain/gate";
import { PROJECT_GATE_MESSAGES } from "./gate-messages";
import { PROJECT_BOARD_MESSAGES } from "./board-messages";
import { BOARD_FILE_MESSAGES } from "./board-file-messages";
const gt = translator(PROJECT_GATE_MESSAGES);
const bt = translator(PROJECT_BOARD_MESSAGES);
const fileT = translator(BOARD_FILE_MESSAGES);

const DAY = 86_400_000;
const fmt = (ms: number): string => new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

function planning(st: ProjectState, p: Project, now: number): string {
  const iter = iterates(p.method);
  const box = lb(iter ? "boxIteration" : "boxSprint");
  const ready = p.issues.filter((i) => !i.sprint && i.state !== "done");
  const sprints = p.sprints.filter((s) => s.state !== "closed");
  const nextStart = Math.max(now, ...p.sprints.map((s) => s.end));
  const form = `<div class="pj-card-box"><div class="pj-sec"><span>${esc(lb(iter ? "newIteration" : "newSprint"))}</span></div>
    <div class="pj-form" data-action="pj-form" data-on="sprint">
      <input class="pj-input" name="name" placeholder="${esc(box)} ${p.sprints.length + 1}" value="${esc(box)} ${p.sprints.length + 1}">
      <input class="pj-input" name="goal" placeholder="${esc(lb("goalSentence"))}">
      <label><span>${esc(bt("starts"))}</span><input class="pj-input" type="date" name="start" value="${iso(nextStart)}"></label><label><span>${esc(bt("ends"))}</span><input class="pj-input" type="date" name="end" value="${iso(nextStart + p.iterDays * DAY)}"></label>
      <input class="pj-input" type="number" min="0" name="capacity" placeholder="${esc(lb("capacity"))}">
      <button class="pj-btn pri" data-action="pj-submit" data-on="sprint"><span>${esc(lb("create"))}</span></button></div></div>`;
  const list = sprints
    .map((s) => {
      const items = p.issues.filter((i) => i.sprint === s.id);
      const load = sprintLoad(p, s);
      const pts = load.points;
      const over = load.left !== null && load.left < 0;
      // Board B: the capacity is a rule (planning past it needs a reason), so say what is left
      const left = load.left === null ? "" : ` · ${esc(load.left >= 0 ? mt("capacityLeft", { left: load.left }) : mt("capacityOver"))}`;
      return `<div class="pj-card-box"><div class="pj-sec"><span>${esc(s.name)}</span> <span class="pj-dim">${fmt(s.start)} – ${fmt(s.end)} · ${esc(lb(`st_${s.state}`))}</span><span class="sp"></span>${
        s.state === "planned" ? `<button class="pj-btn pri" data-action="pj-sprint-start" data-on="${esc(s.id)}"><span>${esc(lb("start"))}</span></button>` : `<button class="pj-btn" data-action="pj-sprint-close" data-on="${esc(s.id)}"><span>${esc(lb("close"))}</span></button>`
      }</div>${s.goal ? `<div class="pj-goal">${esc(s.goal)}</div>` : ""}
      <div class="pj-dim${over ? " bad" : ""}"><span>${esc(s.capacity !== null ? lb("pointsPlannedOf", { n: pts, total: s.capacity }) : lb("pointsPlanned", { n: pts }))}</span>${left}</div>
      <div class="pj-sprint-ctl pj-dim${s.budgetUsd !== null && s.spentUsd >= s.budgetUsd ? " bad" : ""}"><span>${esc(s.budgetUsd !== null ? lb("spentOf", { n: s.spentUsd.toFixed(2), total: s.budgetUsd.toFixed(2) }) : lb("spent", { n: s.spentUsd.toFixed(2) }))}</span> <input class="pj-input pj-budget" type="number" min="0" step="1" title="${esc(lb("budgetTitle"))}" data-action="pj-sprint-budget" data-on="${esc(s.id)}" value="${s.budgetUsd ?? ""}" placeholder="${esc(lb("budget"))}"> ${planControls(s)}</div>
      ${items.map((i) => `<div class="pj-row" data-action="pj-open" data-on="${esc(i.key)}"><span class="pj-key">${esc(i.key)}</span><span class="pj-row-t">${esc(i.title)}</span><span class="pj-pts">${i.points ?? "–"}</span><button class="pj-icon" title="${esc(lb("backToBacklog"))}" data-action="pj-unplan" data-on="${esc(i.key)}">✕</button></div>`).join("")}${planBlock(st, p, s.id)}</div>`;
    })
    .join("");
  const target = sprints.find((s) => s.state === "planned") ?? sprints[0];
  const cands = target
    ? `<div class="pj-sec"><span>${esc(lb("candidates"))}</span> <span class="pj-dim">${esc(lb("candidatesHint"))}</span></div>${ready
        .map(
          (i) => `<div class="pj-row"><span class="pj-key">${esc(i.key)}</span><span class="pj-row-t">${esc(i.title)}</span>${i.ready ? `<span class="pj-flag ok"><span>${esc(lb("ready"))}</span></span>` : `<span class="pj-flag"><span>${esc(lb("notReady"))}</span></span>`}<span class="pj-pts">${i.points ?? "–"}</span>
          <button class="pj-btn" data-action="pj-plan-to" data-on="${esc(i.key)}|${esc(target.id)}"><span>${esc(lb("addTo", { name: target.name }))}</span></button></div>`,
        )
        .join("") || `<div class="pj-dim pj-pad">${esc(lb("noOpen"))}</div>`}`
    : "";
  return form + list + cands;
}

function releases(p: Project): string {
  const rows = p.releases
    .map((r) => {
      const items = r.epic ? p.issues.filter((i) => i.epic === r.epic) : [];
      const done = items.filter((i) => i.state === "done").length;
      const pct = items.length ? Math.round((done / items.length) * 100) : 0;
      return `<div class="pj-rel"><div><b>v${esc(r.version.replace(/^v/, ""))}</b><div class="pj-dim">${fmt(r.date)}</div></div>
        <div class="pj-relbar"><div class="pj-relfill" data-sty-w="${pct}%"></div></div>
        <div><span>${esc(r.goal)}</span><div class="pj-dim">${esc(r.epic ? lb("epicDone", { epic: r.epic, done, total: items.length }) : lb("noEpicLinked"))}</div></div>
        <button class="pj-icon" title="${esc(lb("delete"))}" data-action="pj-rel-del" data-on="${esc(r.version)}">✕</button></div>`;
    })
    .join("");
  return `<div class="pj-card-box"><div class="pj-sec"><span>${vt("newRelease")}</span></div><div class="pj-form" data-action="pj-form" data-on="release">
    <input class="pj-input" name="version" placeholder="${esc(lb("version"))}"><label><span>${esc(bt("releaseDate"))}</span><input class="pj-input" type="date" name="date"></label>
    <input class="pj-input" name="goal" placeholder="${esc(lb("goal"))}"><input class="pj-input" name="epic" placeholder="${esc(lb("epicOptional"))}">
    <button class="pj-btn pri" data-action="pj-submit" data-on="release"><span>${esc(lb("create"))}</span></button></div></div>${
    rows || `<div class="pj-empty pj-dim">${vt("noReleases")}</div>`
  }`;
}

function reports(p: Project, r: Reports | null): string {
  if (!r) return `<div class="pj-dim pj-pad">${vt("computing")}</div>`;
  const cycle = chartCard(
    vt("cycleTime"),
    r.cycle.length
      ? `<div class="pj-dim"><span>${esc(lb("cycleLine", { median: r.cycleMedian ?? "–", p85: r.cycleP85 ?? "–" }))}</span></div>${bars(r.cycle.slice(-20).map((c) => c.days), r.cycle.slice(-20).map((c) => c.key), "pj-bar")}`
      : "",
    vt("cycleEmpty"),
  );
  const thr = chartCard(
    vt("throughput"),
    r.throughput.length ? bars(r.throughput.map((w) => w.done), r.throughput.map((w) => fmt(w.start)), "pj-bar alt") : "",
    vt("throughputEmpty"),
  );
  const labels = stateLabels(p.method);
  const cfd = chartCard(
    vt("cumulativeFlow"),
    r.cfd.length >= 2
      ? (() => {
          const totals = r.cfd.map((d) => d.counts.reduce((a, b) => a + b, 0));
          const max = Math.max(1, ...totals);
          // stacked from Done (bottom) to To Do (top)
          let acc = r.cfd.map(() => 0);
          const layers = [4, 3, 2, 1, 0].map((s) => {
            acc = acc.map((a, k) => a + (r.cfd[k].counts[s] ?? 0));
            return line(acc, max, `pj-cfd s-${STATES[s]}`);
          });
          return `<svg class="pj-chart" viewBox="0 0 ${W} ${Hc}">${layers.join("")}</svg>${legendRow(STATES.map((s) => [`s-${s}`, labels[s]]))}`;
        })()
      : "",
    vt("cfdEmpty"),
  );
  const box = METHOD_INFO[p.method].box;
  const bd = chartCard(lb("burndown"), r.burndown ? burndownBody(p, r.burndown, r.historySince) : "", box ? lb(iterates(p.method) ? "startIterationToSee" : "startSprintToSee") : "");
  const bu = chartCard(burnupTitle(), r.burndown ? burnupBody(r.burndown) : "", burnupEmpty());
  const vel = chartCard(lb("velocity"), velocityBody(r.velocity), vt("velocityEmpty"));
  const ins = insightsPanel(p, r.insights, r.withheld);
  const order = p.method === "kanban" ? [ins, cfd, cycle, thr] : [ins, bd, bu, vel, cfd, cycle, thr];
  return `<div class="pj-reports">${order.join("")}</div>`;
}

function retro(p: Project): string {
  const col = (kind: "good" | "improve" | "action", title: string) => `<div class="pj-card-box"><div class="pj-sec r-${kind}"><span>${title}</span></div>${p.retro
    .filter((n) => n.kind === kind)
    .map((n) => `<div class="pj-check"><span>${esc(n.text)}</span><button class="pj-icon" title="${esc(lb("remove"))}" data-action="pj-retro-del" data-on="${n.id}">✕</button></div>`)
    .join("")}<input class="pj-input" placeholder="${vt("retroAdd")}" data-action="pj-retro-add" data-on="${kind}"></div>`;
  const actions = p.retro.filter((n) => n.kind === "action").length;
  return `<div class="pj-retro">${col("good", vt("wentWell"))}${col("improve", vt("toImprove"))}${col("action", esc(lb("actions")))}</div>${
    actions ? `<button class="pj-btn" data-action="pj-retro-backlog"><span>${vt("retroToInbox")}</span></button>` : ""
  }`;
}

/** A setting's value as people read it (Board B preview). */
function shown(field: string, v: unknown): string {
  if (field === "dor" || field === "dod") {
    const l = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    return l.length ? l.map((x) => `«${x}»`).join(", ") : mt("emptyList");
  }
  if (field.startsWith("wip.")) return typeof v === "number" ? String(v) : mt("noLimit");
  return typeof v === "number" ? String(v) : "—";
}

function fieldName(p: Project, field: string): string {
  if (field === "iter_days") return mt("fieldIter");
  if (field === "dor") return mt("fieldDor");
  if (field === "dod") return mt("fieldDod");
  const s = field.replace(/^wip\./, "") as State;
  return mt("fieldWip", { state: stateLabels(p.method)[s] ?? s });
}

/** Board B: what choosing the method changes and what stays (the store's preview), with Apply / Cancel. */
export function methodPreviewBox(p: Project, ch: MethodChange): string {
  const row = (c: FieldChange, kept: boolean) =>
    `<div class="pj-li${kept ? " pj-dim" : ""}"><b>${esc(fieldName(p, c.field))}</b>: ${kept ? esc(shown(c.field, c.from)) : `${esc(shown(c.field, c.from))} → ${esc(shown(c.field, c.to))}`}</div>`;
  const changes = ch.changes.length ? `<div class="pj-dim">${esc(mt("previewChanges"))}</div>${ch.changes.map((c) => row(c, false)).join("")}` : `<div class="pj-dim">${esc(mt("previewNothing"))}</div>`;
  const kept = ch.kept.length ? `<div class="pj-dim">${esc(mt("previewKept"))}</div>${ch.kept.map((c) => row(c, true)).join("")}` : "";
  return `<div class="pj-card-box pj-method-preview"><div class="pj-sec"><span>${esc(mt("previewTitle", { method: METHOD_INFO[ch.to].name }))}</span></div>
    <div class="pj-dim">${esc(mt(RULES[ch.to]))}</div>${changes}${kept}<div class="pj-dim">${esc(mt("previewNote"))}</div>
    <button class="pj-btn pri" data-action="pj-method-apply"><span>${esc(mt("previewApply"))}</span></button> <button class="pj-btn" data-action="pj-method-cancel"><span>${esc(mt("previewCancel"))}</span></button></div>`;
}

function settings(st: ProjectState, p: Project): string {
  const testCommand = st.testCommand;
  const eff = effectiveChecks(p.checks, testCommand);
  const checksNote = eff.detected ? (eff.checks.length ? gt("checksDefault", { cmd: eff.checks[0].command }) : gt("checksNone")) : "";
  return `<div class="pj-card-box"><div class="pj-sec"><span>${esc(lb("method"))}</span></div><div class="pj-methods">${METHODS.map(
    (m) => `<button class="pj-methodcard${p.method === m ? " on" : ""}" data-action="pj-method" data-on="${m}"><b>${esc(METHOD_INFO[m].name)}</b><span class="pj-dim">${esc(methodDesc(m))}</span><span class="pj-dim pj-rules">${esc(mt(RULES[m]))}</span></button>`,
  ).join("")}</div>${st.methodPreview ? methodPreviewBox(p, st.methodPreview) : ""}</div>
  <div class="pj-card-box"><div class="pj-form" data-action="pj-form" data-on="settings">
    <label><span>${vt("keyPrefix")}</span><input class="pj-input" name="key_prefix" value="${esc(p.keyPrefix)}"></label>
    <label><span>${esc(lb("iterDays"))}</span><input class="pj-input" type="number" min="1" max="60" name="iter_days" value="${p.iterDays}"></label>
    ${STATES.filter((s) => s !== "todo" && s !== "done")
      .map((s) => `<label><span>${esc(lb("wipLimit", { state: stateLabels(p.method)[s] }))}</span><input class="pj-input" type="number" min="0" name="wip_${s}" value="${p.wip[s] ?? ""}" placeholder="${esc(lb("noLimit"))}"></label>`)
      .join("")}
    <label class="wide"><span>${vt("dorField")}</span><textarea class="pj-input" name="dor" rows="4">${esc(p.dor.join("\n"))}</textarea></label>
    <label class="wide"><span>${vt("dodField")}</span><textarea class="pj-input" name="dod" rows="4">${esc(p.dod.join("\n"))}</textarea></label>
    <label class="wide"><span>${esc(gt("checksLabel"))}</span><textarea class="pj-input notr" name="checks" rows="3" placeholder="${esc(testCommand ? `tests: ${testCommand}` : "tests: cargo test")}">${esc(checksText(p.checks))}</textarea><span class="pj-dim">${esc(gt("checksHint"))}${checksNote ? ` ${esc(checksNote)}` : ""}</span></label>
    <label class="wide pj-check"><span><input type="checkbox" name="guided"${p.guided ? " checked" : ""}> ${esc(gt("guidedLabel"))}</span><span class="pj-dim">${esc(gt("guidedHint"))}</span></label>
    <button class="pj-btn pri" data-action="pj-submit" data-on="settings"><span>${esc(lb("save"))}</span></button></div></div>
  <div class="pj-card-box"><div class="pj-sec"><span>${esc(fileT("boardFile"))}</span></div><div class="pj-dim">${esc(fileT("boardFileHint"))}</div>
    <button class="pj-btn" data-action="pj-board-export"><span>${esc(fileT("boardExport"))}</span></button> <button class="pj-btn" data-action="pj-board-import"><span>${esc(fileT("boardImport"))}</span></button></div>`;
}

export function renderPanel(v: "planning" | "releases" | "reports" | "retro" | "settings", st: ProjectState, p: Project, now: number): string {
  switch (v) {
    case "planning":
      return planning(st, p, now);
    case "releases":
      return releases(p);
    case "reports":
      return reports(p, st.reports);
    case "retro":
      return retro(p);
    case "settings":
      return settings(st, p);
  }
}
