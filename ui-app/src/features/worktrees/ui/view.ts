/* ═════════ feature `worktrees` — ui: o editor do setup ═════════
   Um modal (`#wt-setup`, criado à primeira abertura: fora dos goldens) com as duas listas (ligar, copiar) e o que
   uma worktree nova receberia agora, com o motivo do que fica de fora. Só DOM. */
import { esc } from "../../../core";
import { visibleSteps, type SetupState } from "../domain/setup";
import type { WorktreesKey } from "./messages";

type T = (key: WorktreesKey, params?: Record<string, string | number>) => string;

const REASON: Record<string, WorktreesKey> = {
  missing: "skipMissing", not_ignored: "skipNotIgnored", not_a_file: "skipNotFile", too_big: "skipTooBig", no_links: "skipNoLinks",
};

export function renderSetup(s: SetupState, t: T, error = ""): string {
  const steps = visibleSteps(s);
  const now = [
    ...steps.map((x) => `<li>${esc(t(x.kind === "link" ? "link" : "copy", { path: x.path }))}</li>`),
    ...s.skipped.map((x) => `<li class="wt-skip">${esc(t("skipped", { path: x.path, why: t(REASON[x.reason] ?? "skipMissing") }))}</li>`),
  ];
  return `<div class="dlg-box wt-box" role="dialog" aria-labelledby="wt-title"><h2 id="wt-title">${esc(t("title"))}</h2>
<p class="wt-dim">${esc(t("intro"))}</p><p class="wt-dim wt-repo">${esc(t("repo", { top: s.top }))}</p>
<label class="wt-l">${esc(t("linkLabel"))}<textarea id="wt-link" rows="3" spellcheck="false" placeholder="${esc(t("linkPh"))}">${esc(s.setup.link.join("\n"))}</textarea></label>
<label class="wt-l">${esc(t("copyLabel"))}<textarea id="wt-copy" rows="3" spellcheck="false" placeholder="${esc(t("copyPh"))}">${esc(s.setup.copy.join("\n"))}</textarea></label>
<p class="wt-dim">${esc(t("hint"))}</p>
<h3>${esc(t("now"))}</h3><ul class="wt-now">${now.length ? now.join("") : `<li class="wt-dim">${esc(t("nothing"))}</li>`}</ul>
<div class="dlg-err" id="wt-err">${esc(error)}</div>
<div class="dlg-f"><button class="mini" data-action="worktrees:close">${esc(t("close"))}</button><button class="mini pri" data-action="worktrees:save">${esc(t("save"))}</button></div></div>`;
}

/** O modal, criado à primeira abertura. */
export function setupHost(onBackdrop: () => void): HTMLElement {
  let o = document.getElementById("wt-setup");
  if (!o) {
    o = document.createElement("div");
    o.id = "wt-setup";
    document.body.appendChild(o);
    o.addEventListener("click", (e) => {
      if (e.target === o) onBackdrop();
    });
  }
  return o;
}
