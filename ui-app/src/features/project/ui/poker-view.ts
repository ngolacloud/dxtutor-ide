/* ═════════ feature `project` — ui: planning poker (ADR-0018 G5b) ═════════
   A modal of its own (`#pj-poker`, created the first time): the guest of a PairCode session votes in it without having
   the Project open. The other person's card is only drawn once both have voted. */
import { esc } from "../../../core";
import { translator } from "../../../app/i18n";
import { DECK, canVote, estimate, revealed, type Round } from "../domain/poker";
import type { Issue } from "../domain/types";
import { PROJECT_POKER_MESSAGES } from "./poker-messages";

export const pokerText = translator(PROJECT_POKER_MESSAGES);
const t = pokerText;

function status(r: Round): string {
  if (r.left !== null) return t("left", { n: r.left });
  if (r.peer === null) return t("alone");
  if (revealed(r)) {
    if (r.mine === "?" || r.theirs === "?") return t("unsure");
    return t(r.mine === r.theirs ? "agree" : "differ");
  }
  if (r.mine === null) return t(r.peerVoted ? "peerIn" : "vote", { n: r.peer });
  return r.peerVoted ? t("revealing") : t("waiting", { c: r.mine, n: r.peer });
}

function votes(r: Round): string {
  if (r.peer === null) return "";
  const one = (who: string, card: string | null, note: string): string =>
    `<div class="pj-pk-vote"><span>${esc(who)}</span>${card !== null ? `<b>${esc(card)}</b>` : `<span class="pj-dim">${esc(note)}</span>`}</div>`;
  return `<div class="pj-pk-votes">${one(t("you"), r.mine, t("notYet"))}${one(r.peer, revealed(r) ? r.theirs : null, t(r.peerVoted ? "hidden" : "notYet"))}</div>`;
}

function history(like: readonly Issue[]): string {
  return `<h3>${esc(t("similar"))}</h3>${
    like.length
      ? `<p class="pj-dim">${esc(t("similarHint"))}</p>${like.map((i) => `<div class="pj-pk-like"><span class="pj-key">${esc(i.key)}</span><span class="pj-row-t">${esc(i.title)}</span><span class="pj-pts">${i.points}</span></div>`).join("")}`
      : `<p class="pj-dim">${esc(t("noSimilar"))}</p>`
  }`;
}

export function renderPoker(r: Round, like: readonly Issue[]): string {
  const open = revealed(r);
  const host = r.role === "host";
  const on = open ? r.final : r.mine;
  const locked = open ? !host : !canVote(r);
  const points = estimate(r);
  const cards = DECK.map((c) => `<button class="pj-pk-card${c === on ? " on" : ""}" data-action="pj-poker-card" data-on="${c}" aria-pressed="${c === on}"${locked ? " disabled" : ""}>${c}</button>`).join("");
  // before the reveal the history would sway one of the two: alone it helps from the start
  const hist = host && (r.peer === null || open) ? history(like) : "";
  const foot = host
    ? `<button class="mini" data-action="pj-poker-close">${esc(t("cancel"))}</button>${open ? `<button class="mini" data-action="pj-poker-again">${esc(t("again"))}</button>` : ""}<button class="mini pri" data-action="pj-poker-save"${points === null ? " disabled" : ""}>${esc(points === null ? t("saveNone") : t("save", { p: points }))}</button>`
    : `<button class="mini" data-action="pj-poker-close">${esc(t("leave"))}</button>`;
  return `<div class="dlg-box pj-pk" role="dialog" aria-modal="true" aria-labelledby="pj-pk-t" tabindex="-1"><h2 id="pj-pk-t">${esc(t("title"))}</h2>
<p><span class="pj-key">${esc(r.topic.key)}</span> <b>${esc(r.topic.title)}</b></p>
${r.topic.description.trim() ? `<p class="pj-pk-desc">${esc(r.topic.description)}</p>` : ""}
${r.topic.criteria.length ? `<h3>${esc(t("criteria"))}</h3><ul class="pj-pk-crit">${r.topic.criteria.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
${votes(r)}
<div class="pj-pk-cards" role="group" aria-label="${esc(t("cards"))}">${cards}</div>
<p class="pj-pk-st" role="status">${esc(status(r))}${open && !host && r.peer !== null ? ` ${esc(t("hostSaves", { n: r.peer }))}` : ""}</p>
${host && r.peer !== null && !open ? `<p class="pj-dim">${esc(t("shared", { n: r.peer }))}</p>` : ""}
${hist}
<div class="dlg-f">${foot}</div></div>`;
}

/** Draws the round (or hides the modal). The focus stays on the control the person was on. */
export function drawPoker(r: Round | null, like: readonly Issue[], onClose: () => void): void {
  let o = document.getElementById("pj-poker");
  if (!r) {
    o?.classList.remove("show");
    o?.replaceChildren();
    return;
  }
  if (!o) {
    o = document.createElement("div");
    o.id = "pj-poker";
    o.className = "notr"; // every text is already in the interface language, and the rest is the person's own
    document.body.appendChild(o);
    o.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    });
  }
  const f = o.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  const was = f?.dataset.action ? `[data-action="${f.dataset.action}"]${f.dataset.on ? `[data-on="${f.dataset.on}"]` : ""}:not(:disabled)` : "";
  o.innerHTML = renderPoker(r, like);
  o.classList.add("show");
  ((was && o.querySelector<HTMLElement>(was)) || o.querySelector<HTMLElement>(".pj-pk"))?.focus();
}
