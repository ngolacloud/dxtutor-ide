/* ═════════ dxtutor IDE — feature: Source Control + motor git (resíduo + composição) ═════════
   Feature-folha DONA de todo o motor git/scm (padrão da sessão Debug: inversão de
   direcção — o par render+motor, antes espalhado por `app.ts`, vive inteiro aqui).

   ADR-0002 (Clean Architecture). Estado actual:
   - Fase 1 — `window.*` confinado a `features/scm/infrastructure/legacy-bridge.ts`;
     este ficheiro deixou de ser `@ts-nocheck`.
   - Fase 2 — domínio puro em `features/scm/domain/` (graph/status/gitflow/author).
   - Fase 3 — a orquestração (gitInit/commit/commitV2/checkout/gitMerge/gfStart/
     gfFinish/stage/discard) saiu para `features/scm/application/scm-engine.ts`, com
     deps injectadas por porta (`application/ports.ts`). Este ficheiro deixou de a
     conter: COMPÕE o motor com os adaptadores do bridge, é DONO do DOM (gfGuide/
     gfPrompt/pickBranch/drawTimeline/renderScmPane/openGraph) e RE-PUBLICA a
     superfície no `window`.

   ADR-0006, R1d — sem git simulado: saíram o histórico semeado do `gitInit`, a lista
   fixa de ramos `BRANCHES` (main/develop/feat/learning-paths) e os três commits fixos de
   `COMMITS`. Sem repositório git real aberto, o pane diz isso (no desktop com pasta, com
   um botão `git init`) e o motor recusa mudar o git; com repo, o `bridge.ts` liga tudo ao
   git real.

   Fronteira: a feature DETÉM o estado (GIT/LANE/STAGED/BRANCH/COMMIT_MSG/COMMITS/
   AUTHOR/GSEL). Os CONSUMIDORES do motor ficam no monólito e lêem por
   global: `VIEW.graph` (grafo), `XC.git`/`git()` (terminal), `checkpoint`/`restoreCkpt`,
   `gfAsk` (co-dev), e `bridge.ts`/`pair.ts`.

   Mecânica: esta feature avalia ANTES de `app.ts` (ordem do index.html). Publica no
   eval o estado (via `publish`) e, no fim, as funções — os nomes livres do monólito
   resolvem no escopo GLOBAL em runtime. Nada é lido ansiosamente no eval (FS/AGENTS/…
   só são tocados DENTRO das funções, pelo bridge, depois do arranque). Os primitivos
   BRANCH/COMMIT_MSG/GSEL/AUTHOR são window-backed (o resíduo também os ESCREVE).

   GOTCHA-commit preservado: o BOTÃO «Commit» usa o `commit` exportado (v2, só FS+COMMITS; era
   `window.commit`). O onkeydown Ctrl+Enter e os auto-commits do monólito (co-dev,
   terminal, agentes) usam o commit v4 git-aware → exportado como `commitGit` (U7p16a; era `window.commitGit`). */

import { $, hd, svg, esc } from "../core";
import { RP } from "../app/store/registry";
import type { Status, GraphLayout, Author, FlowKind } from "./scm/domain/types";
import { computeGraphLayout } from "./scm/domain/graph";
import { statusOf, listChanges } from "./scm/domain/status";
import { resolveAuthor } from "./scm/domain/author";
import { isFlow } from "./scm/domain/gitflow";
import { makeScmEngine } from "./scm/application/scm-engine";
import { SCM_ENGINE_MESSAGES } from "./scm/application/messages";
import { finishBranch } from "./scm/application/gitflow-finish";
import { tauriScmAudit } from "./scm/infrastructure/tauri";
import { requestApproval } from "../app/approval";
import type { CommitResult, MergeResult } from "./scm/application/ports";
import { desktopPorts } from "../app/desktop";
import { pairState } from "../app/pair-state";
import { bindActions, type ActionTable } from "./scm/ui/actions";
import { translator } from "../app/i18n";
import { SCM_MESSAGES } from "./scm/ui/messages";
import { GIT_MESSAGES } from "./scm/ui/git-messages";
import { messageRows } from "./scm/domain/git-ai";
import { GIT_ACTIONS, sideSections, hunkButton, hunkBox, discardWithUndo, commitBox, commitFailureCard, sync } from "./scm/extras";
import { lineDelta } from "./scm/domain/status";
import { ago as agoText } from "./scm/ui/git-views";
import { renderPane, avatarOf, type PaneVm, type PaneFile, type PaneBranch, type PaneCommit, type PaneRef, type PaneTrack } from "./scm/ui/pane-view";

/* os textos do motor do git na língua da interface (i18n dos motores) */
const tse = translator(SCM_ENGINE_MESSAGES);
import {
  toast, log, rerender,
  files, agents, fIcon, short,
  openTab, palette, refresh, termRefreshPrompt, panes,
  branch, setBranch, commitMsg, setCommitMsg, setGraphSel, author,
  openDiff, openPath,
  repo, gitRoot, desktopFolder, gitInitFolder, decoratedCheckout, decoratedMerge, projectName,
} from "./scm/infrastructure/legacy-bridge";
import { services } from "../app/services";
import { GIT, STAGED, COMMITS } from "../app/store/git";

/* ───── estado git/scm: do `app/store/git` (U7p25) ───── */
const LANE = ["#e08a5b", "#6ea8ff", "#5cc9a7", "#c678dd", "#e0b64a", "#5fcad6", "#f1707a"];

/* ───── wrappers de domínio: mantêm as assinaturas window que o golden e o monólito
   chamam, injectando o `FS`/`AGENTS`/`GIT` vivos ───── */
const stOf = (p: string): Status => statusOf(files()[p], p);
const changes = (): string[] => listChanges(files());
const authorOf = (a: string): Author => resolveAuthor(a, agents());
const graphLayout = (): GraphLayout => computeGraphLayout(GIT);

/* mini-timeline (DOM): dono do resíduo; injectada no motor como `view.drawTimeline` */
function drawTimeline(): void {
  const o = $("#timeline"); if (!o) return;
  o.innerHTML = GIT.order.slice(0, 6).map((h) => `<div class="s-hit sc-tl" data-action="open-graph-sel" data-on="${esc(h)}"><span class="sc-tl-h">${h}</span><span>${esc(GIT.c[h].m)}</span></div>`).join("");
}

/* ───── raiz de composição: liga os adaptadores do bridge (infra) às portas do motor
   (application). O motor fica puro; o `window`/DOM ficam deste lado. A etiqueta de
   ramo (#st-branch-l) actualiza-se no adaptador `store.setBranch`. ───── */
const { gitInit, commit, commitV2, checkout, gitMerge, gfStart, gfFinish, stage, discard } = makeScmEngine({
  copy: tse,
  workspace: { files: () => files() },
  store: {
    repo: () => repo(),
    git: () => GIT,
    staged: () => STAGED,
    commits: () => COMMITS,
    branch: () => branch(),
    setBranch: (b) => { setBranch(b); const l = $("#st-branch-l"); if (l) l.textContent = b; },
    commitMsg: () => commitMsg(),
    setCommitMsg: (m) => setCommitMsg(m),
    author: () => author(),
  },
  flow: { checkout: (b, c) => decoratedCheckout(b, c), merge: (s, a) => decoratedMerge(s, a) },
  notifier: { toast: (m) => toast(m) },
  logger: { log: (s, m) => log(s, m) },
  view: {
    refresh: (...a: [boolean?, boolean?]) => { refresh(...a); },
    rerender: (kind) => rerender(kind),
    rerenderPane: () => panes().scm(),
    drawTimeline: () => drawTimeline(),
    focusCommitInput: () => { services.shell!.goPane("scm"); const i = $("#scm-msg"); if (i) i.focus(); },
  },
  terminal: { refreshPrompt: () => termRefreshPrompt() },
  clock: { now: () => Date.now() },
  ids: { next: () => Math.random().toString(16).slice(2, 9) },
});

/* ───── a parte desktop (ADR-0004, U4h2) ─────
   As versões PUBLICADAS do commit (o v2 do botão e o v4 `commitGit`), checkout, gitMerge,
   gfStart e gfFinish consultam a porta desktop (`desktopPorts.scm`, injectada por
   platform/desktop/git.ts na app Tauri) — antes o desktop reatribuía-as no `window`.
   A0.5 (docs/v2/UI-AUDIT.md): as acções do pane, a paleta de ramos, o prompt de gitflow e o
   Ctrl+Enter passam a usar estas versões, por isso no desktop vão ao git real (era o bug
   aberto desde f07dbc1). Dentro do motor, gfStart/gfFinish chamam o checkout/merge locais;
   no desktop a porta refaz a operação com as versões publicadas (as exportadas). Desde o ADR-0006 (R1d, «git
   só real») o motor encadeia esse checkout/merge pela porta `flow`, ligada às versões
   publicadas, e sem repositório recusa em vez de inventar commits. */
/* PairCode: o convidado trabalha no repositório do anfitrião, por isso estas operações param aqui e dizem-no. Antes
   era o `pair.ts` a trocá-las no `window`: os botões do pane, a paleta e o gitflow, que as chamam por dentro, nunca lá
   passavam, e o `gitMerge` deixou de passar quando saiu do `window` (U7p3). */
const atHost = (): boolean => { const peer = pairState.gitAt(); if (peer === null) return false; toast(tse("gitAtHost", { peer })); return true; };
const commitPublished = (msg?: string, author?: string): CommitResult | null => { if (atHost()) return null; const d = desktopPorts.scm; return d ? d.commit(msg, author, commitV2) : commitV2(msg); };
/* o commit v4 git-aware (board, terminal, agentes) passa pela MESMA porta que o botão: no
   desktop com repo, commit real (antes ficava só no espelho em memória — ADR-0006, R1d). */
const commitGitPublished = (msg?: string, author?: string): CommitResult | null => { if (atHost()) return null; const d = desktopPorts.scm; return d ? d.commit(msg, author, commit) : commit(msg, author); };
const checkoutPublished = (b: string, create?: boolean): boolean => { if (atHost()) return false; const d = desktopPorts.scm; return d ? d.checkout(b, create, checkout) : checkout(b, create); };
const gitMergePublished = (src: string, author?: string): MergeResult | null => { if (atHost()) return null; const d = desktopPorts.scm; return d ? d.gitMerge(src, author, gitMerge) : gitMerge(src, author); };
const gfStartPublished = (kind: string, name: string): string => { if (atHost()) return ""; const d = desktopPorts.scm; return d ? d.gfStart(kind, name, gfStart) : gfStart(kind, name); };
const gfFinishPublished = (b?: string, author?: string): MergeResult | null => { if (atHost()) return null; const d = desktopPorts.scm; return d ? d.gfFinish(b, author, gfFinish) : gfFinish(b, author); };

/** Acabar o ramo de gitflow actual, pedido por uma pessoa (paleta, menu, painel, grafo): aprovação, git, resultado. */
async function finishFlow(): Promise<boolean> {
  if (atHost()) return false;
  if (!repo()) { toast(tse("noRepo")); return false; }
  return finishBranch({
    root: () => gitRoot(), branch: () => branch(), exists: (b) => !!GIT.refs[b], finish: (b) => services.scm!.gfFinish(b),
    approve: (r) => requestApproval(r), audit: tauriScmAudit(), toast, copy: tse,
  });
}

/* ───── UI que abre a paleta (prompts gitflow / mudar de ramo) — chama o motor ───── */
function gfPrompt(kind: FlowKind): void {
  palette("", { ph: kind === "release" ? tg("versionPh") : tg("namePh", { kind }), verb: tg("startKind", { kind }), text: (q: string) => { if (!q.trim()) return; if (!gfStartPublished(kind, q.trim())) return; toast(tg("branchCreated", { name: branch() })); rerender("graph"); } });
}
function pickBranch(): void {
  if (!repo()) { toast(tse("noRepo")); return; }
  palette("", { ph: t("switchBranch"), items: Object.keys(GIT.refs).map((b) => ({ l: b, d: b === branch() ? t("current") : GIT.c[GIT.refs[b]].m, run: () => { checkoutPublished(b); toast(tg("branchIs", { name: b })); rerender("graph"); } })) });
}
function gfGuide(): string {
  const b = branch(), n = changes().length, step = (ok: number | boolean, text: string): string => `<div class="gf-s${ok ? " ok" : ""}"><span>${ok ? "✓" : "○"}</span><div>${text}</div></div>`;
  if (/^(feature|fix)\//.test(b)) { const ahead = GIT.c[GIT.refs[b]].b === b; return step(1, `${t("branchWord")} <b>${esc(b)}</b> ${t("createdFrom")}`) + step(ahead && !n, ahead ? (n ? tg("toCommit", { n }) : tg("committed")) : t("firstCommit")) + step(0, t("finishMerge")) + `<button class="btn" data-action="gf-finish-feature">${tg("finishKind", { kind: esc(b.split("/")[0]) })}</button>`; }
  if (/^(release|hotfix)\//.test(b)) return step(1, `${t("branchWord")} <b>${esc(b)}</b>`) + step(0, t("finishRelease")) + `<button class="btn" data-action="gf-finish-release">${tg("finishKind", { kind: esc(b.split("/")[0]) })}</button>`;
  if (b === "develop") return `<div class="sec-empty">${t("onWord")} <b>develop</b>${t("ownBranch")}</div><button class="btn ghost" data-action="gf-prompt" data-on="feature">${t("startFeature")}</button><button class="btn ghost" data-action="gf-prompt" data-on="fix">${t("startFix")}</button><button class="btn ghost" data-action="gf-prompt" data-on="release">${t("startRelease")}</button>`;
  return `<div class="sec-empty"><b>main</b> ${t("onlyReceives")}</div><button class="btn ghost" data-action="checkout" data-on="develop">${t("goDevelop")}</button><button class="btn ghost" data-action="gf-prompt" data-on="hotfix">${t("startHotfix")}</button>`;
}
function openGraph(sel?: string): void { if (sel) setGraphSel(sel); openTab({ id: "graph", title: t("graph"), kind: "graph" }); }

/** Renderiza o pane «Source Control»: mensagem de commit, staged/alterações,
 *  próximo passo gitflow, ramos e commits recentes. */
/** Os textos do pane vêm do catálogo (ADR-0004, U6b — o piloto dos textos por chave). */
const t = translator(SCM_MESSAGES);
const tg = translator(GIT_MESSAGES);
/* ───── o pane à GitLens (2026-12-22, ui/pane-view.ts): este lado só monta o modelo da vista ───── */
/** As secções recolhidas pela pessoa (sobrevivem aos redesenhos do pane, não ao arranque). */
const FOLDED = new Set<string>();
/** O ramo actual face ao upstream: vem das refs do Commit Graph (graph-screen.ts liga-o), só no desktop com repositório. */
let paneTrack: () => PaneTrack | null = () => null;
export const setPaneTrack = (f: () => PaneTrack | null): void => { paneTrack = f; };
const ago = (ms: number): string => agoText(tg, ms / 1000, Date.now());
function paneFile(p: string): PaneFile {
  const parts = short(p).split("/"), d = lineDelta(files()[p]), st = stOf(p);
  return { key: p, name: p.split("/").pop() ?? p, dir: parts.slice(0, -1).join("/"), st: st === "U" ? "U" : "M", add: d.add, del: d.del, icon: fIcon(p), hunkBtn: hunkButton(p), hunkBox: hunkBox(p) };
}
function paneModel(): PaneVm {
  const ch = changes(), lay = graphLayout(), b = branch();
  const colOf = (h: string): number => { const r = lay.rows.find((x) => x.h === h); return r ? r.col : 0; };
  const refsAt = (h: string): PaneRef[] => [
    ...Object.keys(GIT.refs).filter((rb) => GIT.refs[rb] === h).map((rb): PaneRef => ({ kind: rb === b ? "head" : "branch", name: rb })).sort((x) => (x.kind === "head" ? -1 : 0)),
    ...(GIT.tags[h] ? [{ kind: "tag" as const, name: GIT.tags[h] }] : []),
  ];
  const commits = GIT.order.slice(0, 7).map((h): PaneCommit => {
    const c = GIT.c[h], a = authorOf(c.a);
    return { h, m: c.m, author: a.n, av: avatarOf(a.n), when: ago(c.t), lane: colOf(h), merge: c.p.length > 1, refs: refsAt(h) };
  });
  const branches = Object.keys(GIT.refs).map((rb): PaneBranch => { const c = GIT.c[GIT.refs[rb]]; return { name: rb, lane: colOf(GIT.refs[rb]), head: rb === b, subject: c ? c.m : "", when: c ? ago(c.t) : "" }; });
  return {
    project: desktopFolder() ? projectName() : "dxtutor", branch: b,
    staged: ch.filter((p) => STAGED.has(p)).map(paneFile), changes: ch.filter((p) => !STAGED.has(p)).map(paneFile),
    branches, commits, total: GIT.order.length, folded: FOLDED,
    commitBox: commitBox(commitMsg(), t("message")), message: commitMsg(), failure: commitFailureCard(),
    flow: gfGuide(), side: sideSections(), track: paneTrack(),
  };
}
function renderScmPane(): void {
  const el = $("#pane-scm");
  if (!el) return;
  if (!repo()) {
    const folder = desktopFolder();
    el.innerHTML = hd(t("title"), "") + `<div class="sections"><div class="sec-empty">${tg(folder ? "notARepo" : "noRepo")}</div>${folder ? '<button class="btn" data-action="git-init">git init</button>' : ""}</div>`;
    return;
  }
  el.innerHTML = hd(t("title"), `<button title="${t("graph")}" data-action="open-graph">${svg("graph")}</button><button title="${t("refresh")}" data-action="refresh">${svg("refresh")}</button>`) + renderPane(t, tg, paneModel());
  const i = $("#scm-msg") as HTMLInputElement | HTMLTextAreaElement | null;
  if (i) { i.oninput = () => { setCommitMsg(i.value); if (i instanceof HTMLTextAreaElement) i.rows = messageRows(i.value); }; i.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) commitGitPublished(); }; }
}

/* ───── tabela de acções (ADR-0002, Fase 4) ─────
   Liga o nome de acção (emitido como `data-action` pelo markup de renderScmPane/
   gfGuide/drawTimeline) ao efeito. Fica aqui — no resíduo de composição, fora da
   subárvore governada por A7/A8 — porque só este ficheiro tem à mão o motor e o
   bridge. Todos os handlers são `click`. O payload viaja SÓ em `data-on` (o golden
   strippa data-action/data-on; um `data-*` à medida vazava). Os caminhos/ramos/hashes
   escapam-se com `esc` à saída (eram interpolados crus em literais JS dentro do
   `onclick` — o vector de injecção que o ADR apontou); nos dados actuais (caminhos de
   ficheiro, ramos gitflow, hashes hex) `esc` é no-op, logo a saída visível não muda.
     • open-graph / open-graph-sel — abre o grafo (sel = hash no data-on)
     • refresh / commit            — actualizar / commit v2
     • open-diff/open-path/discard/stage — acções por ficheiro (data-on = caminho)
     • checkout                    — mudar de ramo (data-on = ramo)
     • gf-prompt                   — prompt gitflow (data-on = feature|fix|release|hotfix)
     • gf-finish-feature/-release  — finalizar o ramo, com aprovação
     • git-init                    — `git init` na pasta aberta (desktop, sem repo)
   `gf-finish-*` pede a aprovação com os comandos exactos e só diz o resultado quando o git acabou (`finishFlow`). */
const ACTIONS: ActionTable = {
  "open-graph": { on: "click", run: () => openGraph() },
  "open-graph-sel": { on: "click", run: (e) => openGraph(e.on) },
  refresh: { on: "click", run: () => refresh() },
  commit: { on: "click", run: () => commitPublished() },
  "open-diff": { on: "click", run: (e) => openDiff(e.on) },
  "open-path": { on: "click", run: (e) => openPath(e.on) },
  discard: { on: "click", run: (e) => discardWithUndo(e.on, discard) },
  stage: { on: "click", run: (e) => stage(e.on) },
  checkout: { on: "click", run: (e) => checkoutPublished(e.on) },
  "gf-prompt": { on: "click", run: (e) => gfPrompt(e.on as FlowKind) },
  "gf-finish-feature": { on: "click", run: () => void finishFlow() },
  "gf-finish-release": { on: "click", run: () => void finishFlow() },
  "git-init": { on: "click", run: () => gitInitFolder() },
  /* o pane à GitLens: recolher uma secção, tudo para o stage ou fora dele, e o sync do upstream (o mesmo do grafo) */
  "scm-sec": { on: "click", run: (e) => { if (FOLDED.has(e.on)) FOLDED.delete(e.on); else FOLDED.add(e.on); renderScmPane(); } },
  "scm-stage-all": { on: "click", run: () => { changes().filter((p) => !STAGED.has(p)).forEach((p) => stage(p)); } },
  "scm-unstage-all": { on: "click", run: () => { changes().filter((p) => STAGED.has(p)).forEach((p) => stage(p)); } },
  "scm-sync": { on: "click", run: (e) => { void sync.run(e.on as "fetch" | "pull" | "push"); } },
};
/* A4 (docs/v2/UI-AUDIT.md item 9): as acções `gx-*` do trabalho git novo (features/scm/extras.ts) */
bindActions({ ...ACTIONS, ...GIT_ACTIONS });

/* As funções já não vão ao window (U7p3, U7p16a, U7p16b): lê-se por import, ou pelo `services.scm` no acto. Ficam lá só o
   estado (GIT, STAGED, COMMITS, BRANCH, AUTHOR, no topo). `commit` v2 (botão) e `commitGit` v4 git-aware ficam distintos
   (GOTCHA-commit). */
/* lidos por import desde a U7p3 do ADR-0004 (a ponte do scm, que avalia antes, usa o registo): o gitMerge exportado é o
   publicado de antes (a porta desktop), o gitflow encadeia-o pela porta flow; o COMMIT_MSG e o GSEL são da ponte.
   U7p16a: mais o gitInit, o changes, o commitGit (a versão PUBLICADA, com a porta desktop) e o renderScmPane */
export { gitMergePublished as gitMerge, authorOf, isFlow, gfPrompt, gfGuide, pickBranch, drawTimeline, graphLayout, stage, discard, LANE };
export { commitGitPublished as commitGit, gitInit, changes, renderScmPane };
export { commitMsg, setCommitMsg, graphSel, setGraphSel } from "./scm/infrastructure/legacy-bridge";
/* U7p16b: o resto da superfície. São as versões PUBLICADAS (o guarda do PairCode e a porta desktop), nunca as do motor */
export { commitPublished as commit, checkoutPublished as checkout, gfStartPublished as gfStart, gfFinishPublished as gfFinish, finishFlow, stOf, openGraph };
/* lido no acto: a ponte do scm (que avalia antes) encadeia por aqui o checkout e o merge do gitflow, e as acções do grafo
   e do quadro e a ponte do Project também — é aqui que os testes trocam a API */
services.scm = { gitMerge: gitMergePublished, discard, LANE, changes, checkout: checkoutPublished, gfFinish: gfFinishPublished, finishFlow, openGraph };

/* registo da vista pela própria feature (ADR-0004, U4j2 — era um shim no app.ts) */
RP.scm = renderScmPane;
