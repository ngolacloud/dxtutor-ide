/* ═════════ feature `inbox` — ui: o contador da barra de estado e a lista ═════════
   `#st-inbox` (antes do `ctx` da conversa): o sino e quantas coisas esperam pela pessoa, escondido quando nada
   espera; a cor de aviso quando alguma não deixa nada andar (uma decisão, uma revisão, uma worktree, a autonomia).
   Um clique abre `#inbox-pop`: cada item com a razão, há quanto tempo, a acção do dono e «tirar da lista» quando
   pode sair sem nada se fazer; no fim, a preferência da notificação. Só DOM; a lista vem do caso de uso. */
import { esc } from "../../../core";
import { blocking, since, type InboxItem } from "../domain/inbox";
import type { Inbox } from "../application/inbox-service";
import type { InboxKey } from "./messages";

type T = (key: InboxKey, params?: Record<string, string | number>) => string;

const BELL =
  '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1 1H3z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.5 13.5a1.5 1.5 0 0 0 3 0" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';

/** A frase da espécie, ou a razão que o dono deu. */
export const reasonOf = (t: T, i: InboxItem): string => (i.kind === "worktree" || i.kind === "autonomy") && i.detail ? `${t(`k_${i.kind}`)}: ${i.detail}` : t(`k_${i.kind}`);

export function makeInboxView(svc: Inbox, t: T, now: () => number) {
  const button = (): HTMLElement | null => {
    let el = document.getElementById("st-inbox");
    if (el) return el;
    const anchor = document.getElementById("st-ctx");
    if (!anchor) return null;
    el = document.createElement("button");
    el.id = "st-inbox";
    el.className = "si opt";
    el.setAttribute("data-action", "inbox:toggle");
    anchor.insertAdjacentElement("beforebegin", el);
    return el;
  };

  function drawStatus(): void {
    const el = button();
    if (!el) return;
    const items = svc.items();
    el.style.display = items.length ? "" : "none";
    el.innerHTML = items.length ? `${BELL} ${esc(t("status", { n: items.length }))}` : "";
    el.classList.toggle("ib-hot", items.some((i) => blocking(i.kind)));
    el.title = items.length === 1 ? t("statusTipOne") : items.length ? t("statusTip", { n: items.length }) : "";
  }

  const actionFor = (i: InboxItem): string => {
    const on = esc(i.id);
    if (i.kind === "worktree")
      return `<button class="mini" data-action="inbox:retry" data-on="${on}">${esc(t("act_retry"))}</button><button class="mini" data-action="inbox:cancel" data-on="${on}">${esc(t("act_cancel"))}</button><button class="mini" data-action="inbox:open" data-on="${on}">${esc(t("act_card"))}</button>`;
    const label = i.kind === "decision" ? t("act_decision") : i.kind === "review" ? t("act_review") : t("act_open");
    return `<button class="mini${blocking(i.kind) ? " pri" : ""}" data-action="inbox:open" data-on="${on}">${esc(label)}</button>`;
  };

  const row = (i: InboxItem, at: number): string => {
    const ago = since(svc.firstAt(i.id), at);
    const x = i.dismissable ? `<button class="mini ib-x" data-action="inbox:dismiss" data-on="${esc(i.id)}" title="${esc(t("dismiss"))}">✕</button>` : "";
    return `<li class="ib-row ib-${i.kind}"><span class="ib-dot"></span><div class="ib-main"><div class="ib-title notr">${esc(i.title)}</div><div class="ib-why">${esc(reasonOf(t, i))}${ago ? ` · ${esc(t("ago", { ago }))}` : ""}</div></div><div class="ib-acts">${actionFor(i)}${x}</div></li>`;
  };

  let pop: HTMLElement | null = null;

  function drawPop(): void {
    if (!pop) return;
    const items = svc.items();
    const at = now();
    const read = items.some((i) => i.dismissable && !blocking(i.kind));
    const list = items.length ? `<ul class="ib-list">${items.map((i) => row(i, at)).join("")}</ul>` : `<p class="ib-empty">${esc(t("empty"))}</p>`;
    pop.innerHTML =
      `<div class="ib-head"><b>${esc(t("title"))}</b><span>${read ? `<button class="mini" data-action="inbox:clear">${esc(t("clearRead"))}</button>` : ""}<button class="mini" data-action="inbox:close" title="${esc(t("close"))}">✕</button></span></div>` +
      list +
      `<label class="ib-pref"><input type="checkbox" data-action="inbox:notify"${svc.notifyOn() ? " checked" : ""}> ${esc(t("notify"))}</label>`;
    const b = document.getElementById("st-inbox");
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    if (b && b.style.display !== "none") {
      const r = b.getBoundingClientRect();
      pop.style.bottom = `${Math.max(0, vh - r.top + 4)}px`;
      pop.style.right = `${Math.max(4, vw - r.right)}px`;
    } else {
      pop.style.bottom = "28px";
      pop.style.right = "12px";
    }
  }

  function open(): void {
    if (pop) return;
    pop = document.createElement("div");
    pop.id = "inbox-pop";
    pop.className = "ib-pop";
    pop.setAttribute("role", "dialog");
    document.body.appendChild(pop);
    drawPop();
  }
  function close(): void {
    pop?.remove();
    pop = null;
  }

  return {
    draw(): void {
      drawStatus();
      drawPop();
    },
    open,
    toggle(): void {
      if (pop) close();
      else open();
    },
    close,
    isOpen: (): boolean => pop !== null,
  };
}
