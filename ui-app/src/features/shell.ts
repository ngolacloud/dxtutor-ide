/* ═════════ dxtutor IDE — feature: a «shell» da janela (ADR-0004, U4d1) ═════════
   Dona do layout: a barra de actividade (`buildActivity`, o «…» das vistas que não
   cabem `fitActivity`/`openOverflow`, os contadores `badges`), os painéis laterais (`setPane`/`goPane` — o
   registo de renderers `RP` vem de app/store/registry.ts —, o cabeçalho `hd`), a barra lateral e o painel inferior
   (`toggleSide`, `togglePanel`, `setPanelTab`, `sideOpen`; a altura e o maximizar em `panel-size.ts`) e os separadores
   redimensionáveis (`mkRz`). Vivia repartida entre o app.ts e o boot.ts (@ts-nocheck);
   aqui é tipada. O painel activo tem dono (`layoutStore.pane`).

   Não publica nada no window (U7p20): lê-se por import ou pelo `services.shell`. */

import { $, $$, svg, esc, hhmm } from "../core";
import { agentStore } from "../app/store/agent";
import { layoutStore } from "../app/store/layout";
import { RP } from "../app/store/registry";
import { scrollTerm } from "./terminal";
import { services } from "../app/services";
import { openSettings } from "./codev";
import { ACTS } from "../boot";
import { BL } from "./board";
import { bindPanelHandle, maximizePanel, panelHeight, panelMaximized } from "./panel-size";
import { bus } from "../app/bus";
/* U7p16a: o contador do Source Control vinha de `window.changes()`; o scm avalia antes do shell */
import { changes } from "./scm";
import { translator } from "../app/i18n";
import { SHELL_MESSAGES, type ShellKey } from "./shell.messages";
import { LABELS_MESSAGES } from "../app/labels-messages";

const shellText = translator(SHELL_MESSAGES);
const moreLabel = translator(LABELS_MESSAGES);

interface Act {
  ic: string;
  title: string;
  pane?: string;
  run?: () => void;
  menu?: (btn: HTMLElement) => void;
  spacer?: boolean;
  acc?: boolean;
}
/* ───── variáveis CSS do layout, ícones por data-ic e o canal Output (ADR-0004, U4j3 — eram do app.ts) ───── */
const setVar = (k: string, v: string): void => document.body.style.setProperty(k, v);
const getVar = (k: string): string => getComputedStyle(document.body).getPropertyValue(k).trim();
/** Insere o ícone de cada `[data-ic]` ainda por preencher (marca-o com `data-done`). */
function hydrate(): void { $$('[data-ic]').forEach(el=>{if(el.dataset.done)return;el.insertAdjacentHTML('afterbegin',svg(el.dataset.ic as string));(el.dataset as unknown as Record<string, unknown>).done=1;}); }
/** Uma linha no canal Output do painel inferior: `[hh:mm] origem mensagem`. */
function log(src: string, msg: string): void { const o=$('#pc-output')!;o.insertAdjacentHTML('beforeend',`<div>[${hhmm()}] <span class="r">${esc(src)}</span> ${esc(msg)}</div>`);o.scrollTop=o.scrollHeight; }


const sideOpen = (): boolean => getVar("--side-w") !== "0px";

/** Os contadores da barra de actividade: alterações por commitar e execução do Co-Dev. */
function badges(): void {
  const set = (p: string, v: string | number): void => {
    const b = $(`.act[data-pane="${p}"] .badge`) as HTMLElement | null;
    if (b) {
      b.textContent = String(v);
      b.style.display = v ? "grid" : "none";
    }
  };
  set("scm", changes().length || "");
  set("codev", agentStore.run && agentStore.run.active ? "●" : "");
  /* Tasks: issues à espera de validação. Era a decoração do v6.ts (ADR-0004, U4g5) — o badges
     não tem chamadas internas, por isso dobra-se aqui. (O contador do Debug contava os
     lançadores de crash dos ambientes simulados; saiu com eles, ADR-0006 R1c2.) */
  const b = $('.act[data-pane="tasks"] .badge') as HTMLElement | null;
  if (b) { const n = BL.issues.filter((i) => i.stage === "func").length + (services.project?.tasks?.()?.waiting.length ?? 0); b.textContent = String(n || ""); b.style.display = n ? "grid" : "none"; }
}

/** Abre o painel lateral `p`; com `tgl === true`, clicar no activo recolhe a barra. */
function setPane(p: string, tgl?: boolean): void {
  if (p === "settings") {
    openSettings();
    return;
  }
  if (tgl === true && layoutStore.pane === p && sideOpen()) {
    toggleSide();
    return;
  }
  if (!sideOpen()) toggleSide();
  layoutStore.pane = p;
  $$(".act").forEach((a) => a.classList.toggle("on", !!p && (a as HTMLElement).dataset.pane === p));
  fitActivity();
  $$(".pane").forEach((x) => x.classList.remove("show"));
  const pe = $("#pane-" + p);
  if (pe) pe.classList.add("show");
  if (RP[p]) RP[p]();
  hydrate();
}

const goPane = (p: string): void => setPane(p);

function toggleSide(): void {
  const o = sideOpen();
  setVar("--side-w", o ? "0px" : "250px");
  ($("#tgl-side") as HTMLElement).classList.toggle("on", !o);
}

function togglePanel(): void {
  const o = getVar("--panel-h") !== "0px";
  if (o) maximizePanel(false);
  setVar("--panel-h", o ? "0px" : `${panelHeight()}px`);
  ($("#tgl-panel") as HTMLElement).classList.toggle("on", !o);
}

/** O painel ocupa o espaço do editor, ou volta à altura que tinha (fechado, abre-se maximizado). */
function togglePanelMax(): void {
  if (getVar("--panel-h") === "0px") togglePanel();
  maximizePanel(!panelMaximized());
}
{
  const rz = $("#rsz-panel");
  if (rz) {
    rz.setAttribute("aria-label", shellText("panelHandle"));
    rz.title = shellText("panelHandleTip");
    bindPanelHandle(rz, togglePanel);
    setVar("--panel-h", `${panelHeight()}px`);
    /* a janela encolheu: o painel não tapa o editor (a altura escolhida fica guardada) */
    addEventListener("resize", () => { if (getVar("--panel-h") !== "0px") setVar("--panel-h", `${panelHeight()}px`); });
    /* quem abre um ficheiro quer vê-lo */
    bus.on("editor:tab", () => maximizePanel(false));
    $("#tabs")?.addEventListener("pointerdown", () => maximizePanel(false));
  }
}

/** Mostra o separador `pt` do painel inferior (abre o painel se estiver fechado). */
function setPanelTab(pt: string, nofocus?: boolean): void {
  if (getVar("--panel-h") === "0px") togglePanel();
  $$(".ptab").forEach((b) => b.classList.toggle("on", (b as HTMLElement).dataset.pt === pt));
  /* painel estreito: o separador escolhido entra todo à vista (o jsdom não tem scrollIntoView) */
  $(".ptab.on")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  $$(".pcontent").forEach((c) => c.classList.remove("show"));
  const el = $("#pc-" + pt);
  if (el) el.classList.add("show");
  if (pt === "terminal") {
    scrollTerm();
    if (!nofocus) {
      const c = $("#cmd") as HTMLElement | null;
      if (c) c.focus({ preventScroll: true });
    }
  }
}

/** O nome da vista na língua da interface; o atalho entre parênteses é o que quem a registou pôs. */
function viewTitle(a: Act): string {
  const k = `view_${a.pane ?? ""}` as ShellKey;
  return k in SHELL_MESSAGES.en ? shellText(k) + (a.title.match(/ \([^)]*\)$/)?.[0] ?? "") : a.title;
}

function buildActivity(): void {
  const bar = $("#activity") as HTMLElement;
  bar.innerHTML = "";
  (ACTS as unknown as Act[]).forEach((a) => {
    const el = document.createElement("button");
    el.className = "act" + (a.spacer ? " spacer" : "");
    el.title = viewTitle(a);
    el.dataset.pane = a.pane || "";
    el.innerHTML = svg(a.ic) + `<span class="badge${a.acc ? " acc" : ""}"></span>`;
    el.querySelector<HTMLElement>(".badge")!.style.display = "none";
    el.onclick = (e) => {
      e.stopPropagation();
      services.menus!.closeMenus();
      if (a.menu) a.menu(el);
      else if (a.run) a.run();
      else setPane(a.pane as string, true);
    };
    bar.appendChild(el);
  });
  fitActivity();
  if (!fitWatch && typeof ResizeObserver !== "undefined") { fitWatch = new ResizeObserver(() => fitActivity()); fitWatch.observe(bar); }
}

/** As vistas que não cabem na altura da janela passam para um botão «…», de baixo para cima; a vista aberta e o grupo
 *  do fundo (a conta e a engrenagem) ficam sempre à mão. Sem isto uma janela baixa cortava a engrenagem. */
function fitActivity(): void {
  const bar = $("#activity") as HTMLElement;
  bar.querySelector(".act-more")?.remove();
  const acts = [...bar.querySelectorAll<HTMLElement>(".act")];
  acts.forEach((a) => a.classList.remove("over"));
  if (bar.scrollHeight <= bar.clientHeight) return;
  const end = acts.findIndex((a) => a.classList.contains("spacer")), top = end < 0 ? acts : acts.slice(0, end);
  const more = document.createElement("button");
  more.className = "act act-more";
  more.title = moreLabel("moreViews");
  more.innerHTML = svg("dots");
  more.onclick = (e) => { e.stopPropagation(); openOverflow(more); };
  bar.insertBefore(more, end < 0 ? null : acts[end]);
  for (let i = top.length - 1; i > 0 && bar.scrollHeight > bar.clientHeight; i--) if (!top[i].classList.contains("on")) top[i].classList.add("over");
}
let fitWatch: ResizeObserver | null = null;

/** O menu do «…»: as vistas que ficaram de fora, com o que cada botão faz. */
function openOverflow(btn: HTMLElement): void {
  const r = btn.getBoundingClientRect();
  services.menus!.closeMenus();
  services.menus!.renderPop($$("#activity .act.over").map((a) => ({ l: a.title, act: () => a.click() })), r.right + 4, r.top);
}

/** Torna `el` um separador arrastável que ajusta a variável CSS `v` entre `min` e `max`. `panel` é o painel que a
 *  variável dimensiona: numa janela pequena o CSS desenha-o mais estreito do que o pedido (`--side-x`/`--agent-x` no
 *  shell.css), e o arrasto parte da largura À VISTA — senão os primeiros píxeis do arrasto não mexiam nada. */
function mkRz(el: HTMLElement, v: string, base: number, min: number, max: number, inv?: boolean | (() => boolean), panel?: string): void {
  el.onmousedown = (e) => {
    e.preventDefault();
    el.classList.add("drag");
    const asked = parseInt(getComputedStyle(document.body).getPropertyValue(v)) || base;
    const shown = panel ? document.querySelector<HTMLElement>(panel)?.getBoundingClientRect().width : undefined;
    const sx = e.clientX,
      start = shown ? Math.min(asked, Math.round(shown)) : asked;
    const mv = (ev: MouseEvent): void => {
      let d = ev.clientX - sx;
      /* lido NO ACTO: com a barra lateral primária à direita (features/layout) o arrasto inverte-se */
      if (typeof inv === "function" ? inv() : inv) d = -d;
      document.body.style.setProperty(v, Math.min(max, Math.max(min, start + d)) + "px");
    };
    const up = (): void => {
      el.classList.remove("drag");
      removeEventListener("mousemove", mv);
      removeEventListener("mouseup", up);
    };
    addEventListener("mousemove", mv);
    addEventListener("mouseup", up);
  };
}

/* nada vai ao window: a navegação de painéis saiu na U7p17 e o `log` (o canal Output) na U7p20. Quem avalia depois do
   shell importa; quem avalia antes (as features e as pontes até ao `board`) lê pelo `services.shell`, e o despachante
   partilhado (`app/chrome-actions.ts`) também — é lá que os testes trocam a API. O `log` chega a todos pelo `core.ts`. */
export { RP, setVar, getVar, hydrate, log, badges, sideOpen, setPane, goPane, toggleSide, togglePanel, togglePanelMax, setPanelTab, buildActivity, fitActivity, mkRz };
/* o que o boot, os separadores e a ponte do Co-Dev lêem — avaliam antes (ADR-0004, U7h); a navegação de painéis
   junta-se-lhes na U7p17 (o `goPane`, o `toggleSide`, o `togglePanel` e o `setPanelTab`) */
services.shell = { hydrate, setVar, badges, getVar, goPane, toggleSide, togglePanel, setPanelTab, log };
