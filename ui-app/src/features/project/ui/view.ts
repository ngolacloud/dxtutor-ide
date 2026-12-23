/* ═════════ feature `project` — the Project tab (PROJ-01/03/04) ═════════
   Owns the markup of the Project tab: header with the sprint (or flow) summary, the views
   nav, the board (swimlanes × the method's five columns, WIP per column, cards you drag one
   step) and the backlog with the inbox. The issue panel is in `issue-view.ts`, the other views in `panels.ts`.
   Everything shown comes from the store; with nothing there the view says so. Buttons carry
   `data-action` (+ `data-on`); the effects live in the composition root's table. */

import { tabHostLive } from "../../../app/tab-host";
import { translator } from "../../../app/i18n";
import { PROJECT_VIEW_MESSAGES } from "./view-messages";
import { PROJECT_METHOD_MESSAGES } from "./method-messages";
import { PROJECT_BOARD_MESSAGES } from "./board-messages";
const mt = translator(PROJECT_METHOD_MESSAGES);
const vt = translator(PROJECT_VIEW_MESSAGES);
const bt = translator(PROJECT_BOARD_MESSAGES);
import { esc } from "../../../core";
import type { ProjectService, ProjectState } from "../application/project-service";
import {
  METHOD_INFO,
  backlog,
  boardIssues,
  daysIn,
  doneProgress,
  lanes,
  summary,
  viewsFor,
  type Swim,
  wipOf,
  type Progress,
  type View,
} from "../domain/board";
import { STATES, type Issue, type Project, type State } from "../domain/types";
import { renderPanel } from "./panels";
import { specView } from "./spec-view";
import { dailyView, teamView } from "./team-view";
import { KIND_MARK, avatar } from "./format";
import { issuePanel } from "./issue-view";
import { iterates, lb, methodDesc, stateLabels, viewLabel } from "./labels";
import { applyDrawnStyles } from "../../../app/drawn-styles";

/** Só o que foge ao normal leva marca: uma prioridade média em todos os cartões não diz nada. */
const PRI_MARK: Record<string, string> = { high: "↑", low: "↓" };

function card(i: Issue, p: Project, now: number, open: boolean, testing: boolean): string {
  const dp = doneProgress(i, p);
  const count = (x: Progress, label: string, title: string): string =>
    x.total ? `<span class="pj-meta${x.done === x.total ? " ok" : ""}" title="${esc(title)}">${label} ${x.done}/${x.total}</span>` : "";
  const days = daysIn(i, now);
  const commits = i.links.filter((l) => l.kind === "commit").length;
  return `<div class="pj-card k-${i.kind}${i.blocked ? " blocked" : ""}${i.cos === "expedite" ? " expedite" : ""}${open ? " sel" : ""}" draggable="true" data-action="pj-card" data-on="${esc(i.key)}">
    <div class="pj-card-top"><span class="pj-kind k-${i.kind}" title="${esc(i.kind)}">${KIND_MARK[i.kind]}</span><span class="pj-key">${esc(i.key)}</span>${
      i.cos === "expedite" ? `<span class="pj-flag exp" title="${esc(mt("expediteTitle"))}"><span>⚡ ${esc(mt("expedite"))}</span></span>` : ""
    }${testing ? `<span class="pj-flag exp"><span>${esc(mt("testing"))}</span></span>` : ""}${
      i.blocked ? `<span class="pj-flag bad" title="${esc(i.blocked)}"><span>${esc(lb("blocked"))}</span></span>` : !i.ready && i.state === "todo" && p.method !== "kanban" ? `<span class="pj-flag"><span>${esc(lb("notReady"))}</span></span>` : ""
    }</div>
    <div class="pj-title">${esc(i.title)}</div>
    <div class="pj-card-foot">${PRI_MARK[i.priority] ? `<span class="pj-pri p-${i.priority}" title="${esc(i.priority)}">${PRI_MARK[i.priority]}</span>` : ""}${
      i.points !== null ? `<span class="pj-pts">${i.points}</span>` : ""
    }${days ? `<span class="pj-age" title="${esc(bt("daysHere"))}">${days}d</span>` : ""}${commits ? `<span class="pj-meta" title="${esc(lb("commits"))}">⎇ ${commits}</span>` : ""}${
      i.changeSets ? `<span class="pj-meta" title="${esc(lb("changeSets"))}">✦ ${i.changeSets}</span>` : ""
    }${count(dp.criteria, "✓", vt("acceptance"))}${count(dp.dod, "DoD", "Definition of Done")}<span class="sp"></span>${avatar(i.assignee)}${avatar(i.pair)}</div>
  </div>`;
}

function header(st: ProjectState, p: Project, now: number): string {
  const s = summary(p, now);
  const m = METHOD_INFO[p.method];
  return `<div class="pj-head">
    <div class="pj-head-l"><div class="pj-h1"><span>${esc(s.title ?? lb(!m.box ? "flow" : iterates(p.method) ? "noIteration" : "noSprint"))}</span>${s.daysLeft !== null ? ` · <span class="pj-dim">${esc(lb("daysLeft", { n: s.daysLeft }))}</span>` : ""}</div>
      ${s.goal ? `<div class="pj-goal">${esc(s.goal)}</div>` : ""}
      ${p.issues.length ? `<div class="pj-dim"><span>${esc(lb("pointsDone", { done: s.donePoints, total: s.points }))}</span> · <span>${esc(lb("issues", { n: p.issues.length }))}</span></div>` : ""}</div>
    <span class="pj-method" title="${esc(methodDesc(p.method))}">${esc(m.name)}</span>
  </div>
  <div class="pj-nav">${viewsFor(p.method)
    .map((v) => `<button class="pj-tab${st.view === v ? " on" : ""}" data-action="pj-view" data-on="${v}"><span>${esc(viewLabel(v))}</span>${v === "backlog" && p.inbox.length ? ` <span class="pj-count">${p.inbox.length}</span>` : ""}</button>`)
    .join("")}</div>`;
}

function board(st: ProjectState, p: Project, now: number): string {
  const issues = boardIssues(p, st.filters);
  const ls = lanes(issues, st.swim, p.method);
  const labels = stateLabels(p.method);
  const chip = (action: string, on: string, label: string, active: boolean) =>
    `<button class="pj-chip${active ? " on" : ""}" aria-pressed="${active}" data-action="${action}" data-on="${on}"><span>${label}</span></button>`;
  if (!p.issues.length) {
    /* sem issues não há o que procurar, filtrar ou agrupar: só o passo seguinte */
    return `<div class="pj-empty"><b>${vt("noIssues")}</b><p>${vt("noIssuesHint")}</p>${newIssue(null)}</div>`;
  }
  const swims: [Swim, string][] = [
    ["epic", bt("byEpic")],
    ["assignee", bt("byAssignee")],
    ["none", bt("byNone")],
  ];
  const tools = `<div class="pj-tools">
    <input class="pj-search" placeholder="${vt("searchIssues")}" value="${esc(st.filters.q)}" data-action="pj-search">
    <span class="pj-group">${chip("pj-quick", "mine", vt("onlyMine"), st.filters.quick.includes("mine"))}${chip("pj-quick", "bugs", bt("bugs"), st.filters.quick.includes("bugs"))}${chip("pj-quick", "blocked", bt("blocked"), st.filters.quick.includes("blocked"))}</span>
    <span class="sp"></span><span class="pj-group"><span class="pj-dim">${bt("groupBy")}</span><span class="pj-seg">${swims.map(([id, label]) => chip("pj-swim", id, label, st.swim === id)).join("")}</span></span>
    <button class="pj-btn quiet" data-action="pj-sync" title="${vt("syncCommitsTitle")}"><span>${vt("syncCommits")}</span></button>
  </div>`;
  const cols = STATES.map((s) => {
    const w = wipOf(p, issues, s);
    return `<div class="pj-colhead${w.over ? " over" : ""}"><span>${esc(labels[s])}</span><span class="pj-wip">${w.count}${w.limit !== null ? " / " + w.limit : ""}</span></div>`;
  }).join("");
  const body = ls
    .map(
      (l) => `${st.swim !== "none" ? `<div class="pj-lane"><span class="pj-dot"></span><b>${esc(l.name || (st.swim === "epic" ? bt("noEpic") : bt("unassigned")))}</b> <span class="pj-dim">${l.count}</span></div>` : ""}
      <div class="pj-cols">${STATES.map((s) => `<div class="pj-col" data-label="${esc(labels[s])}" data-action="pj-col" data-on="${s}">${l.columns[s].map((i) => card(i, p, now, i.key === st.selected, !!st.testing?.includes(i.key))).join("")}</div>`).join("")}</div>`,
    )
    .join("");
  return tools + `<div class="pj-board"><div class="pj-cols pj-heads">${cols}</div>${body}</div>${newIssue(null)}`;
}

const newIssue = (sprint: string | null): string =>
  `<div class="pj-new"><input class="pj-input" placeholder="${vt("newIssue")}" data-action="pj-new" data-on="${esc(sprint ?? "")}"></div>`;

const planned = (capacity: number | null, issues: readonly Issue[]): string => {
  const n = issues.reduce((sum, i) => sum + (i.points ?? 0), 0);
  return capacity ? lb("ptsOf", { n, total: capacity }) : lb("pts", { n });
};

function backlogView(p: Project): string {
  const b = backlog(p);
  const labels = stateLabels(p.method);
  const sprintOpts = (i: Issue) =>
    p.method === "kanban"
      ? ""
      : `<select class="pj-select" data-action="pj-plan" data-on="${esc(i.key)}"><option value="">${esc(lb("v_backlog"))}</option>${p.sprints
          .filter((s) => s.state !== "closed")
          .map((s) => `<option value="${esc(s.id)}"${i.sprint === s.id ? " selected" : ""}>${esc(s.name)}</option>`)
          .join("")}</select>`;
  const row = (i: Issue, k: number, list: Issue[]) => `<div class="pj-row" data-action="pj-open" data-on="${esc(i.key)}">
      <span class="pj-kind k-${i.kind}">${KIND_MARK[i.kind]}</span><span class="pj-key">${esc(i.key)}</span><span class="pj-row-t">${esc(i.title)}</span>
      ${i.ready && i.state === "todo" ? `<span class="pj-flag ok"><span>${esc(lb("ready"))}</span></span>` : ""}<span class="pj-pts">${i.points ?? "–"}</span>
      <span class="pj-state">${esc(labels[i.state])}</span>${sprintOpts(i)}
      <button class="pj-icon" title="${esc(lb("moveUp"))}" data-action="pj-up" data-on="${esc(i.key)}|${esc(list[k - 1]?.key ?? "")}"${k === 0 ? " disabled" : ""}>↑</button>
      <button class="pj-icon" title="${esc(lb("moveDown"))}" data-action="pj-down" data-on="${esc(i.key)}|${esc(list[k + 2]?.key ?? "")}"${k === list.length - 1 ? " disabled" : ""}>↓</button>
    </div>`;
  const inbox = p.inbox.length
    ? `<div class="pj-card-box pj-inbox"><div class="pj-sec"><span>${esc(lb("inbox"))}</span> <span class="pj-dim">${vt("inboxHint")}</span></div>${p.inbox
        .map(
          (x) => `<div class="pj-row"><span class="pj-kind k-${x.kind}">${KIND_MARK[x.kind]}</span><span class="pj-row-t">${esc(x.title)}</span><span class="pj-dim">${esc(x.source)}</span><span class="pj-pts">${x.points ?? "–"}</span>
          <button class="pj-btn pri" data-action="pj-accept" data-on="${x.id}"><span>${esc(lb("accept"))}</span></button><button class="pj-btn" data-action="pj-dismiss" data-on="${x.id}"><span>${esc(lb("dismiss"))}</span></button></div>`,
        )
        .join("")}</div>`
    : "";
  const sections = b.bySprint
    .map(
      ({ sprint, issues }) => `<div class="pj-sec"><span>${esc(sprint.name)}</span> <span class="pj-dim">${esc(lb(`st_${sprint.state}`))} · ${esc(planned(sprint.capacity, issues))}</span></div>${issues.map((i, k) => row(i, k, issues)).join("") || `<div class="pj-dim pj-pad">${vt("nothingPlanned")}</div>`}`,
    )
    .join("");
  return `${inbox}${sections}<div class="pj-sec"><span>${esc(lb("v_backlog"))}</span> <span class="pj-dim">${esc(lb("issuesRanked", { n: b.unplanned.length }))}</span></div>${
    b.unplanned.map((i, k) => row(i, k, b.unplanned)).join("") || `<div class="pj-dim pj-pad">${vt("backlogEmpty")}</div>`
  }${newIssue(null)}`;
}

/** The whole tab for the current state. */
export function renderProject(st: ProjectState, now: number): string {
  if (st.status === "unavailable") {
    return `<div class="pj"><div class="pj-empty"><b>${esc(lb("project"))}</b><p>${vt("browserOnly")}</p></div></div>`;
  }
  if (st.status === "error") return `<div class="pj"><div class="pj-empty"><b>${vt("openFailed")}</b><p>${esc(st.error ?? "")}</p><button class="pj-btn" data-action="pj-reload"><span>${esc(lb("tryAgain"))}</span></button></div></div>`;
  const p = st.project;
  if (!p) return `<div class="pj"><div class="pj-empty pj-dim">${vt("opening")}</div></div>`;
  const panel = issuePanel(st, p, now);
  const body: Record<View, () => string> = {
    board: () => board(st, p, now),
    daily: () => dailyView(st, p, now),
    team: () => teamView(st),
    backlog: () => backlogView(p),
    planning: () => renderPanel("planning", st, p, now),
    releases: () => renderPanel("releases", st, p, now),
    reports: () => renderPanel("reports", st, p, now),
    spec: () => specView(st, p),
    retro: () => renderPanel("retro", st, p, now),
    settings: () => renderPanel("settings", st, p, now),
  };
  return `<div class="pj${panel ? " with-issue" : ""}"><div class="pj-main">${header(st, p, now)}<div class="pj-body">${body[st.view]()}</div></div>${panel}</div>`;
}

/** Mounts the tab and repaints it whenever the service changes (while it is on screen). */
export function makeProjectView(service: ProjectService, now: () => number) {
  let host: HTMLElement | null = null;
  let sections: { key: string | undefined; open: Map<string | undefined, boolean> } = { key: undefined, open: new Map() };
  const paint = (): void => {
    if (!tabHostLive(host, "project")) return;
    // keep the focus and caret of a field being typed in (repaints follow each operation)
    const a = document.activeElement as HTMLInputElement | null;
    const keep = a && host.contains(a) && a.dataset.action ? { action: a.dataset.action, on: a.dataset.on ?? "", pos: a.selectionStart } : null;
    const scroll = host.querySelector(".pj-body")?.scrollTop ?? 0;
    // the same issue keeps its scroll and its sections: what the person opened or closed, and what was already open
    // (a section never folds under the field being filled because the last missing item was just written)
    const was = host.querySelector<HTMLElement>(".pj-issue");
    if (was?.dataset.key !== sections.key) sections = { key: was?.dataset.key, open: new Map() };
    was?.querySelectorAll<HTMLDetailsElement>("details[data-sec]").forEach((d) => {
      if (d.open !== (d.dataset.was === "1")) sections.open.set(d.dataset.sec, d.open);
    });
    const panelScroll = was?.scrollTop ?? 0;
    host.innerHTML = renderProject(service.state(), now());
    applyDrawnStyles(host);
    const body = host.querySelector(".pj-body");
    if (body) body.scrollTop = scroll;
    const is = host.querySelector<HTMLElement>(".pj-issue");
    const same = !!is && is.dataset.key === sections.key;
    if (!same) sections = { key: is?.dataset.key, open: new Map() };
    is?.querySelectorAll<HTMLDetailsElement>("details[data-sec]").forEach((d) => {
      d.open = sections.open.get(d.dataset.sec) ?? d.open;
      d.dataset.was = d.open ? "1" : "";
      if (d.open) sections.open.set(d.dataset.sec, true);
    });
    if (is && same) is.scrollTop = panelScroll;
    if (keep) {
      const el = host.querySelector<HTMLInputElement>(`[data-action="${keep.action}"][data-on="${keep.on.replace(/["\\]/g, "\\$&")}"]`) ?? host.querySelector<HTMLInputElement>(`[data-action="${keep.action}"]`);
      if (el) {
        el.focus();
        if (keep.pos !== null && "setSelectionRange" in el && el.type !== "number") el.setSelectionRange(keep.pos, keep.pos);
      }
    }
  };
  service.onChange(paint);
  return {
    mount(h: HTMLElement): void {
      host = h;
      paint();
      if (service.state().status === "idle") void service.open();
    },
    paint,
  };
}

export type { State };
