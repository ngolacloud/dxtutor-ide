/* ═════════ dxtutor IDE — feature: Learning Track / Tutor (pane lateral) ═════════
   Feature-folha da reestruturação por funcionalidade. Consome o `core` tipado por
   import real e detém o render do pane «Learning Track» que vivia no monólito
   `app.ts` como `RP.tutor` (a última definição, v4 — a que ganhava).

   O curso e o progresso (`LTS`, `course`, `ltSeq`, `ltUnits`, `ltDone`, `ltPts`,
   `stars`) continuam donos do monólito e são lidos por fachada tipada no
   core; captura-se em locais no topo para manter o corpo quase-verbatim. Do core
   importa-se só o que é dono de lá (`$`, `hd`, `svg`, `esc`). Os `onclick="…"` inline
   resolvem os nomes livres (ltOnboard/ltOpen/saveLT/RP.tutor) no `window` ao clicar.

   Regista `RP.tutor = renderTutorPane` e exporta-o (desde a U7k do ADR-0004 já não vai ao window). */

import { $, hd, svg, esc } from "../core";
import { RP } from "../app/store/registry";
import { registerActions } from "../app/actions";
import { translator } from "../app/i18n";
import { TUTOR_MESSAGES } from "./tutor.messages";
import { TUTOR_STEP_MESSAGES } from "./tutor.step-messages";
import { services } from "../app/services";
import { applyDrawnStyles } from "../app/drawn-styles";
/** Os textos deste módulo vêm do catálogo (ADR-0004, U6c). */
const txt = translator(TUTOR_MESSAGES);
const step = translator(TUTOR_STEP_MESSAGES);
const level = (l: string): string => (l === "basic" || l === "intermediate" || l === "advanced" ? step(l) : l);
/** «Challenge 2/5»: o que as estrelas dizem, por palavras, para a dica (as estrelas ocupavam o lugar do nome). */
const effort = (stars: string): string => /title="([^"]+)"/.exec(stars)?.[1] ?? "";

/** Renderiza o pane «Learning Track»: onboarding se não houver língua escolhida,
 *  senão o curso com progresso, unidades expansíveis e passos. */
export function renderTutorPane(): void {
  const { LTS, course, ltSeq, ltPts, ltUnits, ltDone, stars } = services.learn!;
  const el = $("#pane-tutor");
  if (!el) return;
  if (LTS.lang && !course()) {
    // Língua escolhida mas sem curso carregado: plugin ainda a carregar (desktop) ou removido.
    el.innerHTML = hd("Learning Track") + `<div class="sections"><div class="sec-empty">The ${esc(LTS.lang)} course is loading or is no longer installed.</div><button class="btn" data-action="lt-onboard">${txt("chooseWhatToLearn")}</button></div>`;
    return;
  }
  if (!LTS.lang) {
    el.innerHTML = hd("Learning Track") + `<div class="sections"><div class="sec-empty">${txt("pickALanguageAnd")}</div><button class="btn" data-action="tutor:onboard">${txt("chooseWhatToLearn")}</button></div>`;
    return;
  }
  const c = course(), seq = ltSeq(), tot = seq.reduce((a: number, s) => a + s.points, 0);
  let lvl = "";
  el.innerHTML = hd("Learning Track", `<button title="${txt("changeLanguageOrLevel")}" data-action="tutor:onboard">${svg("settings")}</button>`) + `<div class="sections"><div class="lt-course notr">${esc(c.title)}</div><div class="lt-tot"><span class="lp-bar u-grow u-m0"><i data-sty-w="${tot ? ltPts() / tot * 100 : 0}%"></i></span><span>${ltPts()} / ${tot} pts</span></div>
   ${ltUnits().map((u) => { const open = !!LTS.open[u.id], dn = u.steps.filter((s) => ltDone(s.id)).length, h = u.level !== lvl ? `<div class="lt-lvl notr">${esc(level(u.level))}</div>` : ""; lvl = u.level;
     return h + `<div class="lt-unit${open ? " open" : ""}" data-action="tutor:unit" data-on="${esc(u.id)}" title="${esc([u.title, effort(stars(u.difficulty))].filter(Boolean).join(" · "))}"><span class="chev">${svg("chev")}</span><span class="nm notr">${esc(u.title)}</span><span class="cnt">${dn}/${u.steps.length}</span></div>` + (open ? u.steps.map((s, i: number) => { const done = ltDone(s.id), lock = i > 0 && !ltDone(u.steps[i - 1].id);
       const tip = [s.title, effort(stars(s.difficulty, s.kind)) || step(s.kind), step("points", { n: s.points }), done ? step("done") : lock ? step("locked") : ""].filter(Boolean).join(" · ");
       return `<div class="lt-step${LTS.cur === s.id ? " cur" : ""}${lock ? " lock" : ""}" data-action="tutor:open" data-on="${esc(s.id)}" title="${esc(tip)}"><span class="st${done ? " ok" : ""}">${done ? svg("check") : lock ? svg("lock") : `<i></i>`}</span><span class="nm notr">${esc(s.title)}</span><span class="pt">+${s.points}</span></div>`; }).join("") : ""); }).join("")}</div>`;
  applyDrawnStyles(el);
}

/* registo da vista pela própria feature (ADR-0004, U4j2 — era um shim no app.ts) */
RP.tutor = renderTutorPane;

/* acções do pane (ADR-0004, U5b): eram `onclick="…"` inline, que resolviam os nomes no window ao clicar; as acções chamam o mesmo, no acto. */
const UA = window as unknown as { LTS: { open: Record<string, boolean> }; RP: Record<string, () => void> };
registerActions({
  "tutor:onboard": { click: () => void services.learn!.ltOnboard(1) },
  "tutor:unit": { click: (c) => { UA.LTS.open[c.on] = !UA.LTS.open[c.on]; services.learn!.saveLT(); UA.RP.tutor(); } },
  "tutor:open": { click: (c) => void services.learn!.ltOpen(c.on) },
});
