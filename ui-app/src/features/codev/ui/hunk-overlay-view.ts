/* ═══════════ Co-Dev — UI: live hunks drawn over the editor (docs/v2/RF-CODEV-STREAM.md §8) ═══════════
   The DOM side of the overlay. The editor paints the lines (with the `hk-old`/`hk-new`/
   `hk-writing` classes, from the view); this module adds, on top of the editor:
   - a bar per hunk: Pause/Faster/Stop while Co-Dev types, Accept/Reject while it waits
     for the human, the outcome once chosen;
   - «Back to Co-Dev» when the human scrolled away from the hunk being written;
   - Space pauses/resumes and Esc stops (only when the focus is not in a text field).
   Buttons carry `data-action` (+ `data-on`); the effects live in the action table. */

import { esc } from "../../../core";
import type { HunkReview } from "../application/hunk-review";
import { activeHunk, blockedReview, undecided, type HunkState, type OverlayState, type VView } from "../domain/hunk-overlay";
import { translator } from "../../../app/i18n";
import { CODEV_CHAT_MESSAGES } from "./chat-messages";
import { CODEV_STREAM_MESSAGES } from "./stream-messages";
import { HUNK_BAR_MESSAGES, HUNK_STATE_MESSAGES } from "./hunk-bar-messages";

const tc = translator(CODEV_CHAT_MESSAGES);
const ts = translator(CODEV_STREAM_MESSAGES);
const tb = translator(HUNK_BAR_MESSAGES);
const th = translator(HUNK_STATE_MESSAGES);

const LINE_PX = 22;

function bar(h: HunkState, typing: boolean, paused: boolean, s?: OverlayState): string {
  const btn = (action: string, label: string, pri = false) =>
    `<button class="hk-btn${pri ? " pri" : ""}" data-action="${action}" data-on="${esc(h.id)}"><span>${label}</span></button>`;
  if (typing) {
    return (
      `<span class="hk-tag">Co-Dev</span><span class="hk-state">${th(paused ? "paused" : "writing")}</span>` +
      btn("hunk-pause", th(paused ? "resume" : "pause")) +
      btn("hunk-faster", th("faster")) +
      btn("hunk-stop", th("stop"))
    );
  }
  if (h.status === "review") {
    /* the change goes to the agent only once all its blocks are decided: say how many are left, and take the
       person to them (or decide them all at once) */
    const left = s ? undecided(s, h.id) : [];
    if (h.choice) {
      const state = tc(h.choice === "accept" ? "hunkAccepted" : "hunkRejected");
      if (!left.length) return `<span class="hk-tag">Co-Dev</span><span class="hk-state">${tc("hunkWaiting", { state })}</span>`;
      return (
        `<span class="hk-tag">Co-Dev</span><span class="hk-state">${esc(tb(left.length === 1 ? "leftOne" : "leftMany", { state, n: left.length }))}</span>` +
        btn("hunk-next", tb("next"), true) +
        // a block left may be impossible to show (its lines changed under it): the change must still be decidable here
        btn("hunk-accept-rest", esc(tb("acceptRest", { n: left.length }))) +
        btn("hunk-reject-rest", esc(tb("rejectRest")))
      );
    }
    const all =
      left.length > 1
        ? `<button class="hk-btn" data-action="hunk-accept-all" data-on="${esc(h.call)}"><span>${esc(tb("acceptAll", { n: left.length }))}</span></button>` +
          `<button class="hk-btn" data-action="hunk-reject-all" data-on="${esc(h.call)}"><span>${esc(tb("rejectAll"))}</span></button>`
        : "";
    // RF-A03/A04: breaks the architect's rules — red, «accept» off until the architect's override
    const blocked = s ? blockedReview(s, h.id) : null;
    if (blocked) {
      const why = esc((blocked.violations ?? []).map((v) => v.message).join("; "));
      return (
        `<span class="hk-tag hk-tag-bad" title="${why}">${ts("violatesRules")}</span>` +
        `<button class="hk-btn" disabled title="${esc(ts("acceptNeedsOverride"))}"><span>${th("accept")}</span></button>` +
        btn("hunk-reject", th("reject")) + btn("hunk-override", ts("overrideAdr")) + btn("hunk-explain", th("explain"))
      );
    }
    // W3: why the block, in the model's words (the human decides knowing what AND why)
    const why = s?.reviews.find((r) => r.hunks.includes(h.id))?.why;
    const whyTag = why ? `<span class="hk-why notr" title="${esc(why)}">${esc(why)}</span>` : "";
    return `<span class="hk-tag">Co-Dev</span>` + whyTag + btn("hunk-accept", th("accept"), true) + btn("hunk-reject", th("reject")) + all + btn("hunk-explain", th("explain"));
  }
  return `<span class="hk-tag">Co-Dev</span><span class="hk-state">${th("waiting")}</span>` + btn("hunk-explain", th("explain"));
}

/** The overlay's `decorate`, the scroll and key handling, bound to one HunkReview. */
export function makeHunkOverlayView(review: HunkReview) {
  /** Where our own scrolling left the editor: a scroll event there is not the human's. */
  let expected = -1;
  let drawnOn: HTMLElement | null = null;
  /** The block the human was taken to, pointed at until it is decided; it pulses until `pulse`. */
  let here = "";
  let pulse = 0;
  let boundBody: HTMLElement | null = null;

  const onScroll = (): void => {
    const b = boundBody;
    // ours, or the text got shorter and the browser pulled the scroll back to its end
    if (b && (Math.abs(b.scrollTop - expected) <= 1 || (expected > b.scrollTop && b.scrollTop >= b.scrollHeight - b.clientHeight - 1 && b.clientHeight > 0))) return;
    review.stopFollowing();
  };

  /** `only`: draw the bars of this overlay (a tab with one session's blocks — W3), not the editor's; it is
   *  not typed at a pace, so it has no Pause/Faster/Stop. */
  function decorate(_path: string, host: { wrap: HTMLElement; hl: HTMLElement; gut: HTMLElement }, view: VView | null, only?: OverlayState): void {
    host.wrap.querySelectorAll(".hk-bar").forEach((n) => n.remove());
    if (!view) { backButton(); return; }
    const s = only ?? review.state();
    const active = only ? null : activeHunk(s);
    for (const b of view.blocks) {
      const h = s.hunks.find((x) => x.id === b.hunk);
      if (!h) continue;
      const widest = Math.max(0, ...view.lines.slice(b.from, b.to).map((l) => l.text.length));
      const el = document.createElement("div");
      el.className = "hk-bar" + (h.id === here && h.choice === null ? (Date.now() < pulse ? " hk-here hk-pulse" : " hk-here") : "");
      el.dataset.hunk = h.id;
      el.style.top = `${b.from * LINE_PX}px`;
      el.style.left = `${widest + 4}ch`;
      el.innerHTML = bar(h, !!active && active.id === h.id, s.paused, s);
      host.wrap.appendChild(el);
    }
    const body = host.wrap.closest<HTMLElement>("#ebody");
    /* the editor was built again (a file opened, or read back from disk after a block was applied): it starts at the
       top, and that scroll is not the human's — taking it as theirs stopped the following (2026-12-26) */
    if (body && host.wrap !== drawnOn) {
      const wrap = (drawnOn = host.wrap);
      expected = body.scrollTop;
      // whoever built it again may put the scroll back where it was, right after
      queueMicrotask(() => {
        if (drawnOn === wrap) expected = body.scrollTop;
      });
    }
    /* a barra vai depois da linha mais larga do bloco; num editor estreito (o painel Explain / Code review
       aberto ao lado) isso caía fora da vista: prende-se à margem direita do que se vê */
    if (body) {
      const right = body.scrollLeft + body.clientWidth - host.wrap.offsetLeft - 10;
      host.wrap.querySelectorAll<HTMLElement>(".hk-bar").forEach((el) => {
        if (el.offsetLeft + el.offsetWidth > right) el.style.left = `${Math.max(0, right - el.offsetWidth)}px`;
      });
    }
    if (body && body !== boundBody) {
      boundBody?.removeEventListener("scroll", onScroll);
      body.addEventListener("scroll", onScroll, { passive: true });
      boundBody = body;
    }
    backButton();
  }

  /** «Back to Co-Dev», shown while Co-Dev writes and the human looks elsewhere. */
  function backButton(): void {
    const want = !review.following() && !!activeHunk(review.state());
    let el = document.getElementById("hk-back");
    if (want && !el) {
      el = document.createElement("button");
      el.id = "hk-back";
      el.className = "hk-back";
      el.dataset.action = "hunk-back";
      el.innerHTML = `<span>${th("back")}</span>`;
      document.body.appendChild(el);
    } else if (!want && el) el.remove();
  }

  /** Scrolls the editor so view line `line` is in sight (Co-Dev's writing line). */
  function reveal(line: number): void {
    const body = document.getElementById("ebody");
    if (!body) return;
    const y = line * LINE_PX;
    if (y < body.scrollTop + 2 * LINE_PX || y > body.scrollTop + body.clientHeight - 3 * LINE_PX) {
      const top = Math.max(0, y - Math.floor(body.clientHeight / 2));
      if (Math.abs(body.scrollTop - top) > 1) body.scrollTop = top;
    }
    // read back: the browser stops at the end of the text
    expected = body.scrollTop;
  }

  /** Points at the block `id` (the bar on it), now and in the next paints. */
  function mark(id: string): void {
    here = id;
    pulse = Date.now() + 1200;
    document.querySelectorAll<HTMLElement>(".hk-bar").forEach((el) => {
      const it = el.dataset.hunk === id;
      el.classList.remove("hk-pulse");
      if (it) void el.offsetWidth; // the pulse starts again on a second click
      el.classList.toggle("hk-here", it);
      el.classList.toggle("hk-pulse", it);
    });
  }

  /** Space pauses/resumes, Esc stops — while Co-Dev types, outside text fields. */
  function onKey(e: KeyboardEvent): void {
    if (!activeHunk(review.state())) return;
    const t = e.target as HTMLElement | null;
    const typing = !!t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable);
    if (e.key === "Escape" && !typing) {
      e.preventDefault();
      review.stop();
    } else if (e.key === " " && !typing) {
      e.preventDefault();
      review.togglePause();
    }
  }

  const KEY = "__codevHunkKeys__";
  const doc = document as Document & { [KEY]?: (e: KeyboardEvent) => void };
  if (doc[KEY]) document.removeEventListener("keydown", doc[KEY]!);
  doc[KEY] = onKey;
  document.addEventListener("keydown", onKey);
  review.onChange(backButton);

  return { decorate, reveal, mark };
}
