/* ═════════ feature `project` — ui: the Daily and «Team & pairs» (ADR-0018 G5a) ═════════
   Drawn from `project_team`: what each one finished and moved, what they have now, what comes next; who shares issues
   with whom. Every key opens the issue. Markup only. */

import { esc } from "../../../core";
import { translator } from "../../../app/i18n";
import type { ProjectState } from "../application/project-service";
import { METHOD_INFO } from "../domain/board";
import { SPANS, type Person, type Team, type TeamItem } from "../domain/team";
import type { Project } from "../domain/types";
import { avatar, fmtDate } from "./format";
import { PROJECT_TEAM_MESSAGES } from "./team-messages";

const t = translator(PROJECT_TEAM_MESSAGES);
const DAY = 86_400_000;

function row(p: Project, i: TeamItem, now: number, live: boolean): string {
  const name = METHOD_INFO[p.method].labels;
  const days = Math.max(0, Math.floor((now - i.entered) / DAY));
  const meta = [
    i.from ? `${esc(name[i.from])} → ${esc(name[i.state])}` : live && i.state !== "todo" ? esc(name[i.state]) : "",
    i.commits && !live ? esc(t("commits", { n: i.commits })) : "",
    live && days > 0 && i.state !== "todo" ? esc(t("days", { n: days })) : "",
    i.with ? esc(t("with", { n: i.with })) : "",
  ].filter(Boolean).join(" · ");
  return `<div class="pj-row" data-action="pj-open" data-on="${esc(i.key)}"><span class="pj-key">${esc(i.key)}</span><span class="pj-row-t">${esc(i.title)}</span><span class="pj-dim">${meta}</span></div>${
    i.blocked && live ? `<div class="pj-tm-blocked">${esc(t("blocked", { b: i.blocked }))}</div>` : ""}`;
}

/** The view while there is nothing to draw, or `null`. */
function pending(st: ProjectState): string | null {
  const x = st.team;
  if (x?.data) return null;
  if (x?.error) return `<div class="pj-empty"><b>${esc(t("failed"))}</b><p>${esc(x.error)}</p><button class="pj-btn" data-action="pj-team-reload"><span>${esc(t("retry"))}</span></button></div>`;
  return `<div class="pj-empty pj-dim">${esc(t("loading"))}</div>`;
}

function day(p: Project, x: Person, now: number): string {
  const part = (label: string, list: TeamItem[], live: boolean, none: string): string =>
    list.length ? `<div class="pj-sec"><span>${esc(label)}</span></div>${list.map((i) => row(p, i, now, live)).join("")}` : none ? `<div class="pj-sec"><span>${esc(label)}</span> <span class="pj-dim">${esc(none)}</span></div>` : "";
  const moved = part(t("movedOn"), x.moved, false, "");
  const free = !x.name;
  return `<div class="pj-card-box pj-tm-day"><div class="pj-tm-who">${avatar(x.name)}<b>${esc(x.name || t("noOwner"))}</b></div>
    ${part(t("did"), x.done, false, moved || free ? "" : t("nothing"))}${moved}${part(t("nowOn"), x.now, true, free ? "" : t("noNow"))}${part(free ? t("nextFree") : t("next"), x.next, true, "")}</div>`;
}

export function dailyView(st: ProjectState, p: Project, now: number): string {
  const wait = pending(st);
  const team = st.team?.data;
  const span = st.team?.span ?? "day";
  const tools = `<div class="pj-tools">${SPANS.map((s) => `<button class="pj-chip${s === span ? " on" : ""}" data-action="pj-team-span" data-on="${s}"><span>${esc(t(`span_${s}`))}</span></button>`).join("")}${team ? `<span class="pj-dim">${esc(t("since", { d: fmtDate(team.since) }))}</span>` : ""}</div>`;
  if (wait || !team) return tools + (wait ?? "");
  if (!team.people.length) return `${tools}<div class="pj-empty pj-dim">${esc(t("dailyEmpty"))}</div>`;
  // each blocked issue once, though its pair has it too
  const seen = new Set<string>();
  const stuck = team.people.flatMap((x) => [...x.now, ...x.next]).filter((i) => i.blocked && !seen.has(i.key) && !!seen.add(i.key));
  const blockers = stuck.length ? `<div class="pj-card-box pj-tm-stuck"><div class="pj-sec"><span>${esc(t("blockers"))}</span></div>${stuck.map((i) => row(p, i, now, true)).join("")}</div>` : "";
  return `${tools}${blockers}<div class="pj-tm-grid">${team.people.map((x) => day(p, x, now)).join("")}</div>`;
}

function peopleTable(team: Team): string {
  const keys = (l: TeamItem[]): string => l.map((i) => `<button class="pj-tm-key${i.blocked ? " bad" : ""}" data-action="pj-open" data-on="${esc(i.key)}" title="${esc(i.blocked ? t("blocked", { b: i.blocked }) : i.title)}">${esc(i.key)}</button>`).join(" ");
  return `<table class="pj-tm-table"><thead><tr><th>${esc(t("person"))}</th><th>${esc(t("inProgress"))}</th><th>${esc(t("sprintPoints"))}</th></tr></thead><tbody>${team.people
    .map((x) => `<tr><td><span class="pj-tm-who">${avatar(x.name)}${esc(x.name || t("noOwner"))}</span></td><td>${keys(x.now) || "–"}</td><td>${x.points ? `${x.donePoints} / ${x.points}` : "–"}</td></tr>`)
    .join("")}</tbody></table>`;
}

export function teamView(st: ProjectState): string {
  const wait = pending(st);
  const team = st.team?.data;
  if (wait || !team) return wait ?? "";
  if (!team.people.length) return `<div class="pj-empty pj-dim">${esc(t("teamEmpty"))}</div>`;
  const pairs = team.pairs.length
    ? team.pairs.map((x) => `<div class="pj-tm-pair"><span class="pj-tm-who">${avatar(x.a)}${avatar(x.b)}<b>${esc(x.a)} + ${esc(x.b)}</b></span>${x.active ? `<span class="pj-flag ok"><span>${esc(t("working"))}</span></span>` : ""}<span class="sp"></span>${x.keys.map((k) => `<button class="pj-tm-key" data-action="pj-open" data-on="${esc(k)}">${esc(k)}</button>`).join(" ")}</div>`).join("")
    : `<div class="pj-dim pj-pad">${esc(t("noPairs"))}</div>`;
  const apart = team.pairs.length && team.apart.length
    ? `<div class="pj-sec"><span>${esc(t("apart"))}</span></div><div class="pj-dim pj-pad">${team.apart.map(([a, b]) => `${esc(a)} + ${esc(b)}`).join(" · ")}</div>` : "";
  return `<div class="pj-card-box"><div class="pj-sec"><span>${esc(t("people"))}</span></div>${peopleTable(team)}</div>
    <div class="pj-card-box"><div class="pj-sec"><span>${esc(t("pairs"))}</span> <span class="pj-dim">${esc(t("pairsHint", { n: team.pairDays }))}</span></div>${pairs}${apart}<div class="pj-dim pj-pad">${esc(t("pairNote"))}</div></div>`;
}
