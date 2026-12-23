/* ═════════ feature `quota` — ui: o item da barra de estado e o popover ═════════
   `#st-quota` (antes do `ctx` da conversa): a janela mais gasta do provedor activo do Co-Dev e quanto falta para
   repor; escondido enquanto nenhuma fonte disse nada. Um clique abre `#quota-pop` com cada fonte, cada janela, de
   onde se leu e há quanto tempo. Só DOM; os números vêm do caso de uso. */
import { esc } from "../../../core";
import { elapsed, headline, ordered, untilReset, usedNow, windowKind, type QuotaSnapshot, type QuotaWindow } from "../domain/quota";
import type { QuotaService } from "../application/quota-service";
import { QUOTA_MESSAGES, type QuotaKey } from "./messages";
import { applyDrawnStyles } from "../../../app/drawn-styles";

type T = (key: QuotaKey, params?: Record<string, string | number>) => string;

const GAUGE =
  '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M2.5 11.5a5.5 5.5 0 1 1 11 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M8 11.5l2.6-3.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';

const pct = (n: number): string => (Math.round(n * 10) / 10).toString();

export function makeQuotaView(svc: QuotaService, t: T, active: () => string) {
  const sourceName = (s: string): string => {
    const k = `src${s.charAt(0).toUpperCase()}${s.slice(1)}`;
    return k in QUOTA_MESSAGES.en ? t(k as QuotaKey) : s;
  };
  const windowName = (w: QuotaWindow): string => {
    const k = windowKind(w);
    if (k === "hours") return t("whours", { n: Math.round((w.minutes ?? 0) / 60) });
    if (k === "days") return t("wdays", { n: Math.round((w.minutes ?? 0) / 1440) });
    return t(`w${k}` as QuotaKey, { id: w.id });
  };
  const clock = (sec: number, now: number): string => {
    const d = new Date(sec * 1000);
    return sec - now > 20 * 3600
      ? d.toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })
      : d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  };

  const button = (): HTMLElement | null => {
    let el = document.getElementById("st-quota");
    if (el) return el;
    const anchor = document.getElementById("st-ctx");
    if (!anchor) return null;
    el = document.createElement("button");
    el.id = "st-quota";
    el.className = "si opt";
    el.setAttribute("data-action", "quota:toggle");
    anchor.insertAdjacentElement("beforebegin", el);
    return el;
  };

  function drawStatus(): void {
    const el = button();
    if (!el) return;
    const now = svc.now();
    const h = headline(svc.snapshots(), active(), now);
    el.style.display = h ? "" : "none";
    if (!h) {
      el.innerHTML = "";
      el.title = "";
      return;
    }
    const until = untilReset(h.span.resetsAt, now);
    const text = h.limited
      ? until ? t("statusLimited", { until }) : t("statusLimitedNoTime")
      : until ? t("statusReset", { pct: pct(h.used), until }) : t("status", { pct: pct(h.used) });
    el.innerHTML = `${GAUGE} ${esc(text)}`;
    el.classList.toggle("qt-warn", !h.limited && h.used >= 80);
    el.classList.toggle("qt-hot", h.limited);
    const src = sourceName(h.source);
    const tip = h.limited
      ? t("tipLimited", { source: src })
      : until && h.span.resetsAt !== null
        ? t("tipReset", { source: src, span: windowName(h.span), pct: pct(h.used), until, clock: clock(h.span.resetsAt, now) })
        : t("tip", { source: src, span: windowName(h.span), pct: pct(h.used) });
    el.title = `${tip}\n${t("tipMore")}`;
  }

  const windowRow = (w: QuotaWindow, now: number): string => {
    const u = usedNow(w, now);
    const bits: string[] = [];
    if (u.used !== null) bits.push(t("used", { pct: pct(u.used) }));
    if (!u.reset && w.remaining !== null) bits.push(w.limit !== null ? t("left", { remaining: w.remaining, limit: w.limit }) : t("leftOnly", { remaining: w.remaining }));
    const until = untilReset(w.resetsAt, now);
    bits.push(u.reset ? t("wasReset") : until && w.resetsAt !== null ? t("resets", { until, clock: clock(w.resetsAt, now) }) : t("noReset"));
    const bar = u.used !== null ? `<span class="qt-bar"><span data-sty-w="${Math.min(100, Math.max(0, u.used))}%"></span></span>` : "";
    return `<div class="qt-win"><div class="qt-wname">${esc(windowName(w))}</div>${bar}<div class="qt-wdet">${esc(bits.join(" · "))}</div></div>`;
  };

  const sourceBlock = (s: QuotaSnapshot, now: number): string => {
    const head = `${esc(sourceName(s.source))}${s.plan ? ` <span class="qt-plan">${esc(t("plan", { plan: s.plan }))}</span>` : ""}`;
    const read = t(s.origin === "session" ? "readSession" : "readHeaders", { ago: elapsed(s.readAt, now) });
    return `<section class="qt-src${s.source === active() ? " qt-active" : ""}"><h4>${head}</h4>${s.limited ? `<p class="qt-limited">${esc(t("limited"))}</p>` : ""}${s.windows.map((w) => windowRow(w, now)).join("")}<p class="qt-read">${esc(read)}</p></section>`;
  };

  let pop: HTMLElement | null = null;

  function drawPop(): void {
    if (!pop) return;
    const now = svc.now();
    const snaps = ordered(svc.snapshots(), active());
    pop.innerHTML = `<div class="qt-head"><b>${esc(t("title"))}</b><button class="mini" data-action="quota:close" title="${esc(t("close"))}">✕</button></div>${snaps.map((s) => sourceBlock(s, now)).join("")}<p class="qt-note">${esc(t("notReported"))}</p>`;
    applyDrawnStyles(pop);
    const b = document.getElementById("st-quota");
    if (b) {
      const r = b.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      pop.style.bottom = `${Math.max(0, vh - r.top + 4)}px`;
      pop.style.right = `${Math.max(4, vw - r.right)}px`;
    }
  }

  function open(): void {
    if (pop) return;
    pop = document.createElement("div");
    pop.id = "quota-pop";
    pop.className = "qt-pop";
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
    close,
    isOpen: (): boolean => pop !== null,
  };
}
