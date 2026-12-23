/* ═════════ feature `update` — ui: o item da barra de estado e o popover ═════════
   `#st-update` (antes do `ctx` da conversa) só aparece com uma versão nova à vista ou durante a instalação. Um clique
   abre `#update-pop` com a versão, as notas da release (como texto), «Instalar e reiniciar» e «Mais tarde». Só DOM;
   o estado vem do caso de uso. */
import { esc } from "../../../core";
import { percent, shortNotes } from "../domain/update";
import type { UpdateService } from "../application/update-service";
import type { UpdateKey } from "./messages";

type T = (key: UpdateKey, params?: Record<string, string | number>) => string;

const ARROW =
  '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 13V3M4 7l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function makeUpdateView(svc: UpdateService, t: T) {
  const button = (): HTMLElement | null => {
    let el = document.getElementById("st-update");
    if (el) return el;
    const anchor = document.getElementById("st-ctx");
    if (!anchor) return null;
    el = document.createElement("button");
    el.id = "st-update";
    el.className = "si opt";
    el.setAttribute("data-action", "update:toggle");
    anchor.insertAdjacentElement("beforebegin", el);
    return el;
  };

  function drawStatus(): void {
    const el = button();
    if (!el) return;
    const st = svc.status();
    const a = st?.available ?? null;
    const installing = svc.phase() === "installing";
    const show = installing || (!!a && !!st?.configured);
    el.style.display = show ? "" : "none";
    if (!show || !st) {
      el.innerHTML = "";
      el.title = "";
      return;
    }
    const pct = percent(svc.progress());
    const text = installing
      ? pct === null ? t("statusInstallingNoSize") : t("statusInstalling", { pct })
      : t("status", { version: a?.version ?? "" });
    el.innerHTML = `${ARROW} ${esc(text)}`;
    el.title = a ? t("tip", { version: a.version, current: st.current }) : "";
  }

  let pop: HTMLElement | null = null;

  function drawPop(): void {
    if (!pop) return;
    const st = svc.status();
    const a = st?.available;
    if (!st || !a) {
      close();
      return;
    }
    const installing = svc.phase() === "installing";
    const pct = percent(svc.progress());
    const notes = shortNotes(a.notes);
    const date = a.date ? new Date(a.date) : null;
    const err = svc.error();
    const errText = err === "check" ? t("errCheck") : err === "install" ? t("errInstall") : err && err !== "none" ? t("errOther") : "";
    const foot = installing
      ? `<p class="up-busy">${esc(pct === null ? t("installingNoSize") : t("installing", { pct }))}</p>`
      : st.installable
        ? `<div class="up-acts"><button class="mini" data-action="update:close">${esc(t("later"))}</button><button class="mini up-go" data-action="update:install">${esc(t("install"))}</button></div>`
        : `<p class="up-note">${esc(t("notInstallable"))}</p>`;
    pop.innerHTML =
      `<div class="up-head"><b>${esc(t("title", { version: a.version }))}</b><button class="mini" data-action="update:close" title="${esc(t("close"))}">✕</button></div>` +
      `<p class="up-meta">${esc(t("from", { current: a.current }))}${date && !Number.isNaN(date.getTime()) ? ` ${esc(t("published", { date: date.toLocaleDateString() }))}` : ""}</p>` +
      `<pre class="up-notes">${esc(notes || t("noNotes"))}</pre>` +
      (errText ? `<p class="up-err">${esc(errText)}</p>` : "") +
      foot;
    const b = document.getElementById("st-update");
    if (b) {
      const r = b.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      pop.style.bottom = `${Math.max(0, vh - r.top + 4)}px`;
      pop.style.right = `${Math.max(4, vw - r.right)}px`;
    }
  }

  function open(): void {
    if (pop || !svc.status()?.available) return;
    pop = document.createElement("div");
    pop.id = "update-pop";
    pop.className = "up-pop";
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
    toggle(): void {
      if (pop) close();
      else open();
    },
    open,
    close,
    isOpen: (): boolean => pop !== null,
  };
}
