/* ═════════ feature `comments` — vista: comentar linhas de um diff (fase 8) ═════════
   As duas vistas de diff marcam o que é delas: o contentor diz o ficheiro e o diff (`data-dc-path`,
   `data-dc-src`) e cada linha de código diz o tipo e os números (`data-dc="add|antiga|nova"`), com o código na
   célula `.td-code` (painel do turno) ou `.dc-code` (separador de diferenças). Aqui lê-se isso e desenha-se: o
   botão que segue a linha sob o ponteiro (fixo no ecrã, por cima da linha), as linhas escolhidas (`.dc-sel`) e
   a caixa, inserida no fluxo logo a seguir à última linha escolhida (uma linha de tabela no painel). */

import { esc } from "../../../core";
import { parseMark, type DiffLine } from "../domain/diff-comment";
import type { DiffView, OpenDiffComment } from "../application/diff-comments";
import type { CommentKey } from "./messages";
import { ICON_COMMENT, ICON_TRASH } from "./view";

type T = (k: CommentKey, p?: Record<string, string | number>) => string;

const CONTAINER = "[data-dc-path]";

/** O contentor de diff e a linha de código sob o elemento, se for uma. */
export function rowAt(el: Element | null): { box: HTMLElement; row: HTMLElement } | null {
  const row = el?.closest?.("[data-dc]") as HTMLElement | null;
  const box = row?.closest(CONTAINER) as HTMLElement | null;
  return row && box ? { box, row } : null;
}

const codeOf = (row: HTMLElement): string => {
  const c = row.querySelector(".td-code, .dc-code");
  const s = c?.textContent ?? "";
  return s === " " ? "" : s; // uma linha vazia desenha-se com um espaço
};

/** As linhas de código do contentor (pela ordem) e os seus elementos. */
export function readView(box: HTMLElement, relative: (key: string) => string): { view: DiffView; els: HTMLElement[] } {
  const els: HTMLElement[] = [];
  const rows: DiffLine[] = [];
  for (const el of Array.from(box.querySelectorAll<HTMLElement>("[data-dc]"))) {
    if (el.closest(CONTAINER) !== box) continue;
    const line = parseMark(el.dataset.dc, codeOf(el));
    if (!line) continue;
    els.push(el);
    rows.push(line);
  }
  return { view: { path: relative(box.dataset.dcPath ?? ""), src: box.dataset.dcSrc ?? "", rows }, els };
}

/* ── o botão ── */

export function showDiffButton(row: HTMLElement, index: number, t: T): void {
  let el = document.getElementById("dc-btn");
  if (!el) {
    el = document.createElement("div");
    el.id = "dc-btn";
    el.className = "dc-gutter notr";
    document.body.appendChild(el);
  }
  const r = row.getBoundingClientRect();
  el.style.top = `${r.top}px`;
  el.style.left = `${r.left}px`;
  el.style.height = `${Math.max(16, r.height)}px`;
  if (el.dataset.index !== String(index)) {
    el.dataset.index = String(index);
    const title = t("diffComment");
    el.innerHTML = `<button class="cmt-btn" type="button" title="${esc(title)}" aria-label="${esc(title)}" data-action="comments:diff-open" data-on="${index}">${ICON_COMMENT}</button>`;
  }
  el.hidden = false;
}

export function hideDiffButton(): void {
  const el = document.getElementById("dc-btn");
  if (el) {
    el.hidden = true;
    delete el.dataset.index;
  }
}

/* ── a caixa ── */

export const diffBoxOpen = (): boolean => !!document.getElementById("dc-box")?.isConnected;
export const diffBoxText = (): string => document.querySelector<HTMLTextAreaElement>("#dc-box .cmt-input")?.value ?? "";

function mark(els: HTMLElement[], c: OpenDiffComment): void {
  els.forEach((el, i) => el.classList.toggle("dc-sel", i >= c.from && i <= c.to));
}

/** A caixa por baixo da última linha escolhida; move-a (com o que já se escreveu) quando o intervalo muda. */
export function openDiffBox(els: HTMLElement[], c: OpenDiffComment, t: T): HTMLTextAreaElement | null {
  const last = els[c.to];
  if (!last) return null;
  mark(els, c);
  const where = t("diffWhere", { label: c.label });
  let holder = document.getElementById("dc-box")?.closest(".dc-box-row") as HTMLElement | null;
  const fresh = !holder;
  if (!holder) {
    const box = document.createElement("div");
    box.id = "dc-box";
    box.className = "cmt-box dc-box notr";
    box.setAttribute("role", "dialog");
    box.innerHTML = `<div class="cmt-head"><span class="cmt-title">${esc(t("title"))}</span><span class="cmt-where"></span><button class="cmt-del" type="button" title="${esc(t("discard"))}" aria-label="${esc(t("discard"))}" data-action="comments:diff-discard">${ICON_TRASH}</button></div>
<textarea class="cmt-input" rows="4" spellcheck="true" placeholder="${esc(t("placeholder"))}"></textarea>
<div class="cmt-foot"><span class="cmt-hint">${esc(t("diffHint"))}</span><button class="mini pri cmt-add" type="button" disabled data-action="comments:diff-add">${esc(t("add"))}</button></div>`;
    if (last.tagName === "TR") {
      holder = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = Math.max(1, (last as HTMLTableRowElement).cells.length);
      td.appendChild(box);
      holder.appendChild(td);
    } else {
      holder = document.createElement("div");
      holder.appendChild(box);
    }
    holder.className = "dc-box-row";
  }
  last.after(holder);
  const box = document.getElementById("dc-box")!;
  box.setAttribute("aria-label", where);
  const w = box.querySelector(".cmt-where") as HTMLElement | null;
  if (w) {
    w.textContent = c.label;
    w.title = where;
  }
  hideDiffButton();
  const input = box.querySelector<HTMLTextAreaElement>(".cmt-input");
  if (fresh) input?.focus({ preventScroll: true });
  box.scrollIntoView?.({ block: "nearest" });
  return fresh ? input : null;
}

export function closeDiffBox(): void {
  document.getElementById("dc-box")?.closest(".dc-box-row")?.remove();
  for (const el of Array.from(document.querySelectorAll(".dc-sel"))) el.classList.remove("dc-sel");
}

export function syncDiffAddButton(): void {
  const add = document.querySelector<HTMLButtonElement>("#dc-box .cmt-add");
  if (add) add.disabled = diffBoxText().trim() === "";
}
