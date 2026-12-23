/* Sessões — a vista: o markup do `#pane-sessions` (projecto → checkout → conversa/agente) e o contador da barra de
   actividade. Os cliques vão pelo despachante partilhado (`sessions:*`, `data-on`). Sem window (regra A8). */

import { openFolderButton } from "../../../app/open-folder";
import { esc } from "../../../core";
import type { Checkout, Group, Item } from "../domain/tree";
import type { SessionsView } from "../application/sessions-service";
import { svg } from "../../../core";

export type T = (key: string, params?: Record<string, string | number>) => string;

const DOT: Record<Item["status"], string> = { idle: "idle", working: "live", waiting: "warn", quiet: "quiet", queued: "idle", done: "done", failed: "error" };

const chev = (open: boolean): string => `<span class="sx-chev${open ? " on" : ""}">${svg("chev")}</span>`;

/** Uma sessão em duas linhas: o que é, e em que estado está (por palavras, não só pela cor do ponto). */
function itemHtml(i: Item, project: string, t: T): string {
  /* «DX-12 (apps/web)» dentro do grupo apps/web: o projecto já está no título do grupo */
  const own = (s: string): string => s.split(` (${project})`).join("");
  const state = i.status === "queued" ? t("queued", { keys: own(i.detail) }) : t(i.status);
  const tip = [i.title, i.kind === "queued" ? "" : i.detail, state, i.unread ? t("unread") : ""].filter(Boolean).join(" · ");
  const model = i.kind === "queued" ? "" : `<span class="sx-d notr">${esc(i.detail)}</span>`;
  const click = i.kind === "queued" ? "" : ` data-action="sessions:open" data-on="${esc(i.id)}"`;
  return `<div class="sx-item k-${i.kind} st-${i.status}${i.selected ? " sel" : ""}${i.unread ? " unread" : ""}"${click} title="${esc(tip)}"><span class="sx-dot ${DOT[i.status]}"></span><span class="sx-b"><span class="sx-t notr">${esc(own(i.title))}</span><span class="sx-m"><span class="sx-s">${esc(state)}</span>${model}</span></span>${
    i.age && i.kind !== "queued" ? `<span class="sx-a">${esc(i.age)}</span>` : ""}</div>`;
}

function checkoutHtml(g: Group, c: Checkout, v: SessionsView, t: T): string {
  const key = `${g.path}|${c.id}`;
  const open = v.checkoutOpen(key);
  const tag = c.kind === "primary" ? t("primary") : c.kind === "codev" ? t("codevWt") : t("agentWt");
  const state = c.gone ? t("gone") : c.dirty ? t("dirty", { n: c.dirty }) : c.leftover ? t("leftover") : "";
  const tip = [c.branch || t("noGit"), tag, c.path, state].filter(Boolean).join(" · ");
  const items = open ? (c.items.length ? c.items.map((i) => itemHtml(i, g.path, t)).join("") : c.kind === "primary" ? `<div class="sx-empty">${esc(t("empty"))}</div>` : "") : "";
  return `<div class="sx-co k-${c.kind}${c.leftover ? " leftover" : ""}"><div class="sx-co-h" data-action="sessions:checkout" data-on="${esc(key)}" title="${esc(tip)}">${chev(open)}<span class="sx-i">${svg("graph")}</span><span class="sx-br notr">${esc(c.branch || t("noGit"))}</span>${c.kind === "primary" ? `<span class="sx-tag">${esc(tag)}</span>` : ""}${state ? `<span class="sx-st">${esc(state)}</span>` : ""}${!open && c.items.length ? `<span class="sx-n">${c.items.length}</span>` : ""}</div>${items}</div>`;
}

function groupHtml(g: Group, v: SessionsView, t: T): string {
  const open = v.groupOpen(g.path);
  const tip = g.current ? `${g.name} · ${t("current")}` : `${g.name} · ${t("pickProject")}`;
  const body = open ? g.checkouts.map((c) => checkoutHtml(g, c, v, t)).join("") : "";
  return `<div class="sx-grp${g.current ? " cur" : ""}"><div class="sx-grp-h" data-action="sessions:project" data-on="${esc(g.path)}" title="${esc(tip)}">${chev(open)}<span class="sx-pn notr">${esc(g.name)}</span>${g.path !== "." ? `<span class="sx-pp notr">${esc(g.path)}</span>` : ""}${g.active ? `<span class="sx-n live" title="${esc(t("activeN", { n: g.active }))}">${g.active}</span>` : ""}</div>${body}</div>`;
}

/** O conteúdo do painel. `header` é o `hd(título, acções)` partilhado (vem por argumento: está no núcleo). */
export function renderSessions(v: SessionsView | null, t: T, header: (title: string, acts: string) => string): string {
  const acts =
    (v?.canStartAgent ? `<button title="${esc(t("startAgent"))}" data-action="sessions:startAgent">${svg("plus")}</button>` : "") +
    (v ? `<button class="${v.activeOnly ? "on" : ""}" aria-pressed="${v.activeOnly}" title="${esc(v.activeOnly ? t("allItems") : t("activeOnly"))}" data-action="sessions:filter">${svg("filter")}</button>` : "");
  const head = header(esc(t("title")), acts);
  if (!v || !v.groups.length) return head + `<div class="sections"><div class="sec-empty">${esc(t("noFolder"))}</div>${openFolderButton()}</div>`;
  return head + `<div class="sections sx-tree">${v.groups.map((g) => groupHtml(g, v, t)).join("")}</div>`;
}

/** O contador da barra de actividade: quantos esperam pela pessoa. */
export function paintBadge(n: number): void {
  const b = document.querySelector<HTMLElement>('.act[data-pane="sessions"] .badge');
  if (!b) return;
  b.textContent = n ? String(n) : "";
  b.style.display = n ? "grid" : "none";
}
