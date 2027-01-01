/* ═════════ dxtutor IDE — feature: separadores do editor (ADR-0004, U4b) ═════════
   Dona da barra de separadores e da navegação entre eles: abrir (`openTab`/`openPath`/
   `openFile`), mostrar (`show` — escolhe o renderer do tipo em `VIEW`), fechar
   (`closeTab`), percorrer (`stepTab`), desenhar a barra (`drawTabs`) e o ícone de cada
   tipo (`tabIc`). Vivia no app.ts (@ts-nocheck); aqui é tipada. A lista de separadores
   tem dono — `editorStore.tabs` (global `TB`) — e o separador activo também
   (`editorStore.currentTabId`, que emite `editor:tab` no bus).

   As funções já não vão ao window (ADR-0011, U7p21): quem avalia depois importa-as; quem avalia antes (as pontes das
   features, a equipa, o Learning Track) lê o `services.tabs` no acto. O `show` que se exporta e se regista é o composto
   com a barra de acções (fim do ficheiro).
   O registo dos renderers por tipo (`VIEW`) vem de app/store/registry.ts. O que ainda
   vive no monólito (`hydrate`, `drawOutline`, `markActive`,
   `ctxPill`, `setVar`, `short`, `fIcon`, `gotoLine`, `stLang`) lê-se em runtime pela
   fachada `G` — nunca no eval do módulo. */

import { tabMarks } from "../app/tab-marks";
import { $, esc, svg, toast } from "../core";
import { editorStore, type Tab } from "../app/store/editor";
import { bus } from "../app/bus";
import { VIEW } from "../app/store/registry";
import { translator } from "../app/i18n";
import { isStateFile } from "./protect/domain/report";
import { TABS_MESSAGES } from "./tabs.messages";
import { EDITOR_BAR_MESSAGES, type EditorBarKey } from "./tabs-bar.messages";
import { PROTECT_MESSAGES } from "./protect/ui/messages";
import { registerActions } from "../app/actions";
import { services } from "../app/services";
import { ctxPill } from "./codev";
import { stLang } from "./editor";
import { explainCmd, reviewCmd, hoodCmd } from "./codereview";
import { startDebug } from "./debug";
import { runProject } from "../app/run-keys";
import { workspaceStore } from "../app/store/workspace";


const TB = (): Tab[] => editorStore.tabs;

const tabOf = (id: string | null): Tab | undefined => TB().find((o) => o.id === id);

/** Abre o separador, ou completa e mostra o que já existe com esse `id` (por isso o resto pode vir em falta). */
function openTab(t: { id: string; title?: string; kind?: string; path?: string } | (Partial<Tab> & { id: string }), act?: boolean): void {
  const x = tabOf(t.id);
  if (x) Object.assign(x, t);
  else TB().push(t as Tab);
  if (act === false) drawTabs();
  else services.tabs!.show(t.id);
}

const tp = translator(PROTECT_MESSAGES);

function openPath(p: string, line?: number): void {
  /* r23 F4b (P05): um ficheiro de estado nunca se abre no editor */
  if (isStateFile(p)) {
    toast(tp("stateFile", { file: p.split("/").pop() as string }));
    return;
  }
  if (!workspaceStore.files[p]) {
    toast("Ficheiro não existe: " + services.workspace!.short(p));
    return;
  }
  openTab({ id: p, title: p.split("/").pop() as string, kind: "file", path: p });
  if (line) services.editor!.gotoLine(line);
}

function openFile(name: string): void {
  const p = Object.keys(workspaceStore.files).find((k) => k.endsWith("/" + name));
  if (p) openPath(p);
}

function setActive(id: string): void {
  if (tabOf(id)) services.tabs!.show(id);
}

function tabIc(t: Tab): string {
  if (t.kind === "file") return services.explorer!.fIcon(t.title);
  if (t.kind === "lt") return `<span class="ic acc">${svg("book")}</span>`;
  const m: Record<string, string> = {
    agent: "sparkle",
    welcome: "sparkle",
    diff: "scm",
    settings: "settings",
    manager: "graph",
    analysis: "book",
    graph: "scm",
    team: "account",
    studio: "cube",
    board: "kanban",
    project: "kanban",
    issue: "tasks",
    ops: "cloud",
    platform: "pulse",
    observe: "pulse",
    vault: "lock",
    deploy: "rocket",
    envs: "container",
    arch: "layers",
    hood: "eye",
    "hood-real": "eye",
    "exec-trace": "eye",
    "agent-costs": "pulse",
    workflow: "layers",
    help: "book",
    review: "review",
    creview: "review",
    extd: "ext",
    walk: "book",
    "codebase-deps": "ext",
    "codebase-map": "book",
    "codev-run": "sparkle",
    "codev-new": "sparkle",
    "codev-wt": "scm",
    xagent: "runcircle",
    preview: "network",
  };
  return `<span class="ic acc">${svg(m[t.kind] || (t.kind.startsWith("git-") ? "scm" : "file"))}</span>`;
}

function drawTabs(): void {
  const host = $("#tabs") as HTMLElement;
  host.innerHTML = "";
  const cur = editorStore.currentTabId;
  TB().forEach((t) => {
    const el = document.createElement("div");
    el.className = "tab" + (t.id === cur ? " active" : "");
    el.title = t.path ? services.workspace!.short(t.path) : t.title;
    const dup = t.path && TB().some((o) => o !== t && o.kind === "file" && o.title === t.title);
    el.innerHTML = `${tabIc(t)}<span class="nm">${esc(t.title)}${
      dup ? ` <span class="u-muted">${esc((t.path as string).split("/").slice(-3, -2)[0] || "")}</span>` : ""
    }</span><button class="x">${svg("close")}</button>`;
    el.onclick = (e) => {
      if ((e.target as Element).closest(".x")) {
        e.stopPropagation();
        closeTab(t.id);
        return;
      }
      services.tabs!.show(t.id);
    };
    el.onauxclick = (e) => {
      if (e.button === 1) closeTab(t.id);
    };
    tabMarks.decorate(t, el);
    host.appendChild(el);
  });
  tabMarks.after(host);
  revealActive();
  /* outra vez no frame seguinte: as teclas do macOS e o tipo de letra mudam a largura dos títulos depois de
     desenhados, e o separador activo ficava com o × fora da barra */
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(revealActive);
}
function revealActive(): void {
  const a = document.querySelector("#tabs .active");
  if (a && a.scrollIntoView) a.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** O painel do Co-Dev volta à doca lateral (quando a vista central o largou). */
function parkAgent(): void {
  const b = $("#ag-body") as HTMLElement;
  if ((b.parentElement as HTMLElement).id !== "agent") ($("#agent") as HTMLElement).appendChild(b);
}

function miniOff(): void {
  ($("#minimap") as HTMLElement).classList.add("hidden");
  ($("#ebody") as HTMLElement).classList.remove("with-mm");
}

/** Mostra o separador `id` (`null` = nenhum: o ecrã vazio com os atalhos). */
const tt = translator(TABS_MESSAGES);
/** Os atalhos do editor vazio, por ordem de uso. */
const START_KEYS = [["goFile", "Ctrl+P"], ["commands", "Ctrl+Shift+P"], ["codev", "Ctrl+L"], ["terminal", "Ctrl+`"]] as const;

function show(id: string | null): void {
  const t = tabOf(id),
    host = $("#ebody") as HTMLElement;
  parkAgent();
  host.innerHTML = "";
  host.scrollTop = 0;
  host.scrollLeft = 0;
  /* o painel Explain/Code review fala de um ficheiro: ao lado de um separador sem ficheiro sai do caminho (codereview/styles.css) */
  host.classList.toggle("no-file", !t?.path);
  /* a linha do caminho existe para o que tem caminho ou acções de editor (ficheiro, diff) */
  host.closest(".mid")?.classList.toggle("no-crumbs", !t || (!t.path && !["file", "diff"].includes(t.kind)));
  if (!t) {
    editorStore.currentTabId = null;
    drawTabs();
    miniOff();
    ($("#breadcrumbs") as HTMLElement).innerHTML = "";
    host.innerHTML = `<div class="empty"><div class="ed-start"><b>dxtutor IDE</b>${START_KEYS.map(([k, keys]) => `<span>${tt(k)}</span><kbd>${keys}</kbd>`).join("")}</div></div>`;
    services.explorer!.drawOutline();
    stLang();
    return;
  }
  editorStore.currentTabId = id;
  drawTabs();
  ($("#breadcrumbs") as HTMLElement).innerHTML = (t.path ? t.path.split("/") : [])
    .map((s, i, a) => `<span class="crumb${i === a.length - 1 ? " cur" : ""}">${esc(s)}</span>`)
    .join('<span class="sep">›</span>');
  if (t.kind !== "file") miniOff();
  VIEW[t.kind](t, host);
  services.shell!.hydrate();
  services.explorer!.drawOutline();
  services.explorer!.markActive();
  stLang();
  ctxPill();
}

function closeTab(id: string): void {
  const i = TB().findIndex((t) => t.id === id);
  if (i < 0) return;
  const t = TB()[i];
  TB().splice(i, 1);
  bus.emit("editor:tab-closed", { id, path: t.kind === "file" && typeof t.path === "string" ? t.path : null });
  if (t.kind === "agent") {
    parkAgent();
    services.shell!.setVar("--agent-w", "380px");
    ($("#tgl-agent") as HTMLElement).classList.add("on");
  }
  if (editorStore.currentTabId === id) services.tabs!.show(TB().length ? TB()[Math.max(0, i - 1)].id : null);
  else drawTabs();
}

/** Ctrl+W: fecha o separador à vista; sem nenhum aberto, a janela da app (menos com a tecla presa: `held`). O texto de um
 *  ficheiro não se perde: é do workspace, que o Auto Save grava, e a janela só fecha depois disso (`services.frame`). */
function closeCurrent(held = false): void {
  const id = editorStore.currentTabId ?? TB().slice(-1)[0]?.id;
  if (id) closeTab(id);
  else if (!held) void services.frame?.close();
}

/** Ctrl+Tab / Ctrl+Shift+Tab: o separador seguinte/anterior, em ciclo. */
function stepTab(d: number): void {
  if (!TB().length) return;
  const i = TB().findIndex((t) => t.id === editorStore.currentTabId);
  services.tabs!.show(TB()[(i + d + TB().length) % TB().length].id);
}

/* ───── a barra de acções do editor (ADR-0004, U4g5 — era a decoração do v6.ts) ─────
   Nos separadores de ficheiro e de diff, os breadcrumbs ganham Explain / Code review /
   Debug / RUN / Under the hood (o visualizer acrescenta «Visualize» ao `EACT` no boot7). O
   `show` exportado e o do `services.tabs` são este, e as chamadas internas acima passam pelo registo; o `show` de cima
   é só o desenho e não se exporta. Antes da U4b passavam pelo `window.show` — a U4b tinha-as tornado
   locais e a barra deixara de aparecer ao abrir um ficheiro (regressão corrigida aqui). */
const EACT: [string, string, string, string][] = [['bulb', 'Explain', 'Ctrl+K E', 'explainCmd'], ['review', 'Code review', 'Ctrl+K R', 'reviewCmd'], ['bug', 'Debug', 'Ctrl+K D', 'startDebug'], ['run', 'RUN', 'Ctrl+F5', 'dxRun'], ['eye', 'Under the hood', 'Ctrl+K U', 'hoodCmd']];
const barText = translator(EDITOR_BAR_MESSAGES);
const barName = (a: [string, string, string, string]): string => (a[3] in EDITOR_BAR_MESSAGES.en ? barText(a[3] as EditorBarKey) : a[1]);
/* os botões da barra de acções do editor chamam a função importada (ADR-0004, U5a; o último, o hoodCmd, na U7p25) */
const EACT_LOCAL: Record<string, () => unknown> = { explainCmd: () => explainCmd(), reviewCmd: () => reviewCmd(), startDebug: () => startDebug(), dxRun: () => runProject(), hoodCmd: () => hoodCmd() };
registerActions(Object.fromEntries(EACT.map((a) => [`tabs:${a[3]}`, { click: () => void EACT_LOCAL[a[3]]() }])));
function showWithActions(id: string | null): void {
  show(id);
  const t = tabOf(editorStore.currentTabId), b = $("#breadcrumbs");
  if (!b || !t || !["file", "diff"].includes(t.kind)) return;
  b.insertAdjacentHTML("beforeend", `<span class="ed-acts">${EACT.map((a) => `<button title="${barName(a)} (${a[2]})" data-action="tabs:${a[3]}">${svg(a[0])}<span>${barName(a)}</span></button>`).join("")}</span>`);
}

/** Volta a desenhar o separador activo se for do tipo `kind`, mantendo o scroll (era do app.ts,
 *  ADR-0004 U4j3; como lá, usa o `show` publicado — o da barra de acções). */
function rerender(kind: string): void { const t=tabOf(editorStore.currentTabId);if(t&&t.kind===kind){const top=$('#ebody')!.scrollTop;services.tabs!.show(editorStore.currentTabId);$('#ebody')!.scrollTop=top;} }

export { EACT, rerender, tabOf, openTab, openPath, openFile, setActive, tabIc, drawTabs, parkAgent, miniOff, showWithActions as show, closeTab, closeCurrent, stepTab };
/* o que as pontes, a equipa e o Learning Track lêem no acto — avaliam antes (ADR-0004, U7h; ADR-0011, U7p21). As chamadas
   deste módulo ao `show` passam também por aqui, e é aqui que os testes o trocam */
services.tabs = { miniOff, closeTab, rerender, EACT, tabOf, openTab, openPath, show: showWithActions };
