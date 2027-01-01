/* ═════════ feature `workflow` — vista do separador (só markup) ═════════ */
import { esc } from "../../../core";
import type { WorkflowState } from "../application/workflow-service";
import { BOX, hasCount, hasReturns, ISSUE_KINDS, layout, mainPath, MAX_RETURNS, maxCount, STEP_KINDS, type Simulation, type Step, type Workflow, type WorkflowFile } from "../domain/workflow";
import type { WorkflowKey } from "./messages";

type T = (k: WorkflowKey, p?: Record<string, string | number>) => string;
const btn = (action: string, label: string, cls = "mini", off = false): string => `<button class="${cls}" data-action="workflow:${action}"${off ? " disabled" : ""}>${label}</button>`;

export function renderWorkflow(t: T, s: Readonly<WorkflowState>, desktop: boolean, request = ""): string {
  const f = s.proposal?.file ?? s.draft;
  const note = (m: string): string => `<p class="wf-note">${m}</p>`;
  const fail = s.error ? `<p class="wf-note wf-bad" role="alert">${t("failed", { e: esc(s.error) })}</p>` : "";
  const body = !desktop ? note(t("needDesktop")) : !s.folder ? note(t("noFolder")) : !f || !s.loaded ? fail || note(t("loading")) : s.loaded.error && !s.proposal ? fail : fail + page(t, s, f);
  return `<div class="wf"><header class="wf-top"><h1>${t("title")}</h1></header><p class="wf-sub">${t("sub")}</p>${desktop && s.folder ? `<div class="wf-ask"><input type="text" value="${esc(request)}" placeholder="${t("askPh")}" aria-label="${t("ask")}" data-action="workflow:request">${btn("ask", t("ask"))}</div>` : ""}${body}</div>`;
}

function page(t: T, s: Readonly<WorkflowState>, f: WorkflowFile): string {
  const w = f.workflows.find((x) => x.id === s.at) ?? f.workflows[0];
  const l = s.loaded!;
  const edits = !s.proposal;
  const bar = s.proposal
    ? `<div class="wf-bar wf-prop" role="status"><span>${t("proposed")}${s.dirty ? ` ${t("replaces")}` : ""}</span>${btn("accept", t("accept"), "mini pri", s.busy)}${btn("discard", t("discard"), "mini", s.busy)}</div>`
    : `<div class="wf-bar${l.on && !s.dirty ? " wf-on" : ""}" role="status"><span>${l.on && !s.dirty ? t("on") : l.hash ? t(s.dirty ? "off" : "offChanged") : t("none")}</span>${
        s.dirty
          ? `${btn("activate", t("saveOn"), "mini pri", s.busy)}${btn("save", t("save"), "mini", s.busy)}${btn("revert", t("revert"), "mini", s.busy)}`
          : l.on ? btn("off", t("deactivate"), "mini", s.busy) : btn("activate", t("activate"), "mini pri", s.busy)
      }</div>`;
  const tabs = `<div class="wf-tabs" role="group">${f.workflows.map((x) => `<button class="${x === w ? "on" : ""}" aria-pressed="${x === w}" data-action="workflow:choose" data-on="${esc(x.id)}">${esc(x.name)}${x.id === f.default ? ` <i>${t("usual")}</i>` : ""}</button>`).join("")}</div>`;
  const kinds = `<div class="wf-kinds"><span>${t("forKinds")}</span>${ISSUE_KINDS.map((k) => `<label><input type="checkbox" data-action="workflow:kind" data-on="${k}"${w.kinds?.includes(k) ? " checked" : ""}${edits ? "" : " disabled"}> ${t(`k_${k}`)}</label>`).join("")}${
    edits && w.id !== f.default ? `<button class="mini" data-action="workflow:usual" title="${t("usualTip")}">${t("makeUsual")}</button>` : ""}</div>`;
  // a simulation is of what the backend read: a draft not saved has none
  const sims = s.proposal ? s.proposal.simulations : s.dirty ? [] : l.simulations;
  const sim = sims.find((x) => x.id === w.id);
  return `${bar}${tabs}${w.description ? `<p class="wf-sub">${esc(w.description)}</p>` : ""}${draw(t, w)}${kinds}${sim ? simulation(t, w, sim) : ""}${steps(t, w, edits)}<p class="wf-foot">${t("honest")}</p>`;
}

const cut = (x: string, n: number): string => (x.length > n ? `${x.slice(0, n - 1)}…` : x);

function draw(t: T, w: Workflow): string {
  const d = layout(w);
  const kinds = [...new Set(d.arrows.map((a) => a.on))];
  const name = t("drawing", { name: esc(w.name), steps: mainPath(w).map((s) => esc(s.title)).join(", ") });
  return `<div class="wf-draw"><svg width="${d.width}" height="${d.height}" viewBox="0 0 ${d.width} ${d.height}" role="img" aria-label="${name}"><defs>${kinds
    .map((k) => `<marker id="wf-m-${k}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path class="wf-h-${k}" d="M0 0L8 4L0 8z"/></marker>`)
    .join("")}</defs>${d.arrows.map((a) => `<path class="wf-a wf-a-${a.on}" d="${a.d}" marker-end="url(#wf-m-${a.on})"/>`).join("")}${d.boxes
    .map(({ step, x, y }) => `<g class="wf-b wf-k-${step.kind}"><title>${esc(step.title)}</title><rect x="${x}" y="${y}" width="${BOX.w}" height="${BOX.h}" rx="8"/><text class="wf-kind" x="${x + 12}" y="${y + 22}">${t(`s_${step.kind}`)}${step.count ? ` · ${step.count}` : ""}</text><text x="${x + 12}" y="${y + 42}">${esc(cut(step.title, 20))}</text></g>`)
    .join("")}</svg></div><div class="wf-legend">${kinds.map((k) => `<span class="wf-l-${k}">${t(`lg_${k}`)}</span>`).join("")}</div>`;
}

function simulation(t: T, w: Workflow, s: Simulation): string {
  const titles = s.stops.map((id) => esc(w.steps.find((x) => x.id === id)?.title ?? id));
  const some = s.enters.slice(0, 8).map(esc).join(", ") + (s.enters.length > 8 ? "…" : "");
  return `<p class="wf-sim"><b>${t("now")}</b> ${s.enters.length ? `${t("enters", { n: s.enters.length, keys: some })}.` : t("entersNone")}${s.waits ? ` ${t("waits", { n: s.waits })}` : ""}${titles.length ? ` ${t("stops", { steps: titles.join(", ") })}` : ""}</p>`;
}

function steps(t: T, w: Workflow, edits: boolean): string {
  const ordered = [...mainPath(w), ...w.steps.filter((s) => !mainPath(w).includes(s))];
  const off = edits ? "" : " disabled";
  const limit = (s: Step): string => {
    const id = esc(s.id);
    const box = (field: string, value: number | undefined, min: number, max: number, unit: string): string =>
      `<label class="wf-num"><input type="number" min="${min}" max="${max}" value="${value ?? ""}" data-action="workflow:${field}" data-on="${id}"${off}> ${unit}</label>`;
    if (hasCount(s.kind)) return box("count", s.count, 1, maxCount(s.kind), t(s.kind === "code" ? "agents" : "issues"));
    return hasReturns(s.kind) ? box("returns", s.returns ?? MAX_RETURNS, 0, MAX_RETURNS, t("returnsN")) : "—";
  };
  const row = (s: Step): string => {
    const id = esc(s.id), title = esc(s.title);
    const tools = edits && s.kind !== "end"
      ? `<select data-action="workflow:add" data-on="${id}" aria-label="${t("addTo", { step: title })}"><option value="">${t("add")}</option>${STEP_KINDS.filter((k) => k !== "end").map((k) => `<option value="${k}">${t(`s_${k}`)}</option>`).join("")}</select><button class="mini" data-action="workflow:remove" data-on="${id}" aria-label="${t("remove", { step: title })}" title="${t("remove", { step: title })}">×</button>`
      : "";
    return `<tr><td>${t(`s_${s.kind}`)}</td><td><input type="text" maxlength="120" value="${title}" aria-label="${t("what")}" data-action="workflow:title" data-on="${id}"${off}></td><td><textarea rows="2" maxlength="600" aria-label="${t("note")}: ${title}" data-action="workflow:note" data-on="${id}"${off}>${esc(s.note ?? "")}</textarea></td><td>${limit(s)}</td><td class="wf-tools">${tools}</td></tr>`;
  };
  return `<div class="wf-scroll"><table class="tbl wf-tbl"><thead><tr><th scope="col">${t("step")}</th><th scope="col">${t("what")}</th><th scope="col">${t("note")}</th><th scope="col">${t("limit")}</th><th></th></tr></thead><tbody>${ordered.map(row).join("")}</tbody></table></div>`;
}
