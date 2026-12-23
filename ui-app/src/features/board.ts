/* ═════════ dxtutor IDE — feature: backlog, sprints e kanban (resíduo + composição) ═════════
   Feature DONA do seu estado (BL/STAGES) e do corpo da vista (renderBoardView); COMPÕE o
   motor dos casos de uso (runner/CRUD/produtor) com os adaptadores do bridge.

   ADR-0002 (Clean Architecture). Estado actual:
   - Fase 1 — `window.*` confinado a `features/board/infrastructure/legacy-bridge.ts`;
     este ficheiro deixou de ser `@ts-nocheck`.
   - Fase 2 — domínio puro em `features/board/domain/` (slug/issue/kanban).
   - Fase 3 — a orquestração (mkIssue/setStage/autoTest/runIssue/delegate/runSprint/
     approveIssue/rejectIssue/dropIssue/newIssue/openBoard/genBacklog/genBacklogIssues)
     saiu para `features/board/application/board-engine.ts`, com deps injectadas por porta
     (`application/ports.ts`). Este ficheiro COMPÕE o motor com os adaptadores do bridge, é
     DONO do DOM (renderBoardView) e do estado (BL/STAGES). A superfície das funções saiu do
     window na U7p15; só BL/STAGES continuam publicados.

   Fronteira (decisão do dono «geradores FICAM»): os GERADORES de projecto (composeYaml/
   appFiles/k8sYaml/cloudMap/k8sInfra) e o catálogo do Studio (TECH/KIND/CLOUD/isApp/sl/
   appDir) FICAM donos do monólito e são lidos por global (através do bridge). As
   POLÍTICAS que decoravam o runner a partir do app.ts/v5/v6 (sincronizar o Studio,
   revisão e explicação antes de validar, «o código é teu», dono humano, custo medido,
   duplo-clique/custo nos cartões) são compostas aqui desde a U4g3 do ADR-0004.

   Mecânica: avalia ANTES de `app.ts` (ordem do index.html). Publica o estado (via `publish`);
   as FUNÇÕES saíram do window na U7p15 do ADR-0004 — são exports deste módulo e o registo
   `services.board` para quem avalia antes.
   Nada é lido ansiosamente no eval (FS/AGENTS/… só são tocados DENTRO das funções, pelo
   bridge, depois do arranque). BL/STAGES são window-backed (o resíduo é dono).

   GOTCHA-decoração: runIssue/delegate/runSprint/approveIssue EXPORTAM-SE já compostos com as
   políticas (abaixo) e as arestas internas (a porta `orchestration`, a tabela de acções, o
   `dx` do terminal) chamam essas versões compostas — era a versão do window no acto, pelos
   `decoratedX` da ponte, que saíram na U7p15 porque mais ninguém as decorava. O VIEW.board regista-se aqui, composto;
   `renderBoardView` (publicado) é o corpo base, que os goldens caracterizam. */

import { $, esc, nfmt } from "../core";
import { bus } from "../app/bus";
import { registerActions } from "../app/actions";
import { projectInbox } from "../app/project-inbox";
import { VIEW } from "../app/store/registry";
import { services } from "../app/services";
import type { Backlog, Issue } from "./board/domain/types";
import { STAGES } from "./board/domain/issue";
import { inView, points, autoSprint } from "./board/domain/kanban";
import { makeBoardEngine } from "./board/application/board-engine";
import { toBacklogDto, fromBacklogDto } from "./board/domain/persist";
import { studioBacklogRequest, studioComponents } from "./board/domain/backlog-context";
import { workspaceProjects } from "../app/workspace-projects";
import { isDesktop } from "../platform/tauri/core";
import { tauriBoard } from "./board/infrastructure/tauri";
import { bindActions, type ActionTable } from "./board/ui/actions";
import {
  backlog, design, saveDesign, agents, provs, taskProfiles,
  run, setAuthor, branch, setAgent, pane, mode, panes, root, stopSignal,
  git, staged, gfStart, gfFinish, commitGit, checkout, stOf,
  validateDesign, tech, kindTable, cloudTable, isApp, nodeSlug, appDir,
  card, tl, ask, beat, sleep, user, note, runLabel, runState, focusAgent, agentPill, handlePrompt, scrollMsgs,
  echo, echoCmd, newInput, setPanelTab, getVar, projectTests, changes, settle, boardRoot,
  openTab, openStudio, palette, refresh,
  toast, log, rerender,
  harness, reviewIssue, codeGuard, openIssue, studioNodes, saveSD, dlg, usage, commitNotes,
  agentAvailable, agentStory,
} from "./board/infrastructure/legacy-bridge";
import { currentLocale, translator } from "../app/i18n";
import { BOARD_ENGINE_MESSAGES, type BoardEngineKey } from "./board/application/messages";
import { BOARD_DESKTOP_MESSAGES, type BoardDesktopKey } from "./board/application/desktop-messages";

/* o motor recebe uma só porta `copy`: os textos migrados (pares do motor) e os novos (desktop) */
const tbe = translator(BOARD_ENGINE_MESSAGES), tbd = translator(BOARD_DESKTOP_MESSAGES);
import { BOARD_MESSAGES } from "./board/ui/messages";
import { XC as XCImport } from "./terminal";
/** Os textos deste módulo vêm do catálogo (ADR-0004, U6c). */
const txt = translator(BOARD_MESSAGES);

/* estado — a feature é dona. Era window-backed (publicado pela ponte, porque os onclick inline resolviam
   `window.BL` no escopo global); desde a U7p18 do ADR-0004 o `BL` é um objecto do módulo e quem o lê recebe a MESMA
   referência: por import quem avalia depois do quadro (o shell, o auto-teste e os testes), pelo `services.board`
   quem avalia antes (as tarefas, a equipa e a ponte do Co-Dev). O `STAGES` vem do domínio puro. */
const BL: Backlog = { issues: [], seq: 11, mig: 3, adr: 4, view: -1 };

/* ───── o backlog por pasta (ADR-0006, R3b) ─────
   No desktop com pasta aberta, o quadro vem do backend (`board_load`, um backlog por pasta,
   num SQLite da app) quando a pasta abre, e grava-se (`board_save`) quando muda: depois de cada
   interacção no IDE (clique/alteração/largar) e de cada passo do runner, uma verificação com
   debounce compara o backlog serializado com o último gravado e só grava se mudou — as
   mutações vivem em vários sítios (motor, políticas, Tasks, revisão), por isso detecta-se a
   mudança em vez de a perseguir. Nunca se grava o quadro de uma pasta sobre outra: só depois de
   carregar a pasta actual. No browser o quadro fica em memória. */
let boardLoadedFor: string | null = null, boardSaved = "", boardSaveT: ReturnType<typeof setTimeout> | undefined;
async function loadBoardForFolder(): Promise<void> {
  const r = boardRoot();
  boardLoadedFor = null;
  BL.issues.length = 0; BL.seq = 11;
  if (!r) { rerender("board"); return; }
  try {
    const dto = await tauriBoard().load(r);
    if (boardRoot() !== r) return; // a pasta mudou entretanto
    if (dto) { const got = fromBacklogDto(dto); BL.issues.push(...got.issues); BL.seq = got.seq; }
    boardSaved = JSON.stringify(toBacklogDto(BL));
    boardLoadedFor = r;
  } catch (e) { log("board", tbd("readFail", { error: e instanceof Error ? e.message : String(e) })); }
  redrawBoard();
  void moveOldBoard();
}
function redrawBoard(): void {
  rerender("board");
  if (pane() === "tasks" && panes().tasks) panes().tasks();
}
/* ADR-0014 P4b3: the issues of the folder's old board move to its Project, once, when the folder opens. The backend reads
   them from disk, checks the copy and marks the folder; `tasks.sqlite3` stays as it was. It waits for the folder's projects
   (H2: the Project is the current project's) and does not start while an issue runs. While it lasts nothing is saved; if it
   fails, the old board stays as it is and it tries again the next time the folder opens. */
async function moveOldBoard(): Promise<void> {
  const r = boardRoot();
  if (!r || r !== boardLoadedFor || !BL.issues.length || !workspaceProjects.ready(r) || run().active) return;
  if (JSON.stringify(toBacklogDto(BL)) !== boardSaved) return; // a change is still to be saved: the disk does not have it
  boardLoadedFor = null;
  try {
    const moved = await tauriBoard().move(r, workspaceProjects.currentDir() ?? r, currentLocale() === "ptAO" ? "pt" : "en");
    if (boardRoot() !== r) return;
    BL.issues.length = 0;
    boardSaved = JSON.stringify(toBacklogDto(BL));
    if (moved) {
      const n = moved.created.length + moved.present.length, present = moved.present.length;
      toast(present ? tbd("oldBoardMovedPresent", { n, present }) : tbd("oldBoardMoved", { n }));
    }
    services.project?.refresh();
    redrawBoard();
  } catch (e) {
    if (boardRoot() !== r) return;
    const error = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String(e.message) : String(e);
    toast(tbd("moveFail", { error })); log("board", tbd("moveFail", { error }));
  }
  boardLoadedFor = r;
}
function saveBoardSoon(): void {
  clearTimeout(boardSaveT);
  boardSaveT = setTimeout(() => {
    const r = boardRoot();
    if (!r || r !== boardLoadedFor) return;
    const dto = toBacklogDto(BL), json = JSON.stringify(dto);
    if (json === boardSaved) return;
    boardSaved = json;
    tauriBoard().save(r, dto).catch((e) => { boardSaved = ""; log("board", tbd("saveFail", { error: e instanceof Error ? e.message : String(e) })); });
  }, 400);
}
document.addEventListener("dx:workspace", () => { void loadBoardForFolder(); });
workspaceProjects.onChange(() => { void moveOldBoard(); });
for (const ev of ["click", "change", "drop"]) document.addEventListener(ev, saveBoardSoon, true);

/* ───── raiz de composição: liga os adaptadores do bridge (infra) às portas do motor
   (application). O motor fica puro (sem window/DOM); o `window`/DOM ficam deste lado. O
   estado BL é a MESMA referência que `backlog()` do bridge devolve (window.BL). ───── */
const engine = makeBoardEngine({
  copy: (k, p) => (k in BOARD_DESKTOP_MESSAGES.en ? tbd(k as BoardDesktopKey, p) : tbe(k as BoardEngineKey, p)),
  store: { backlog: () => backlog(), design: () => design(), saveDesign: () => saveDesign(), project: () => boardRoot() },
  catalog: { tech: () => tech(), kind: () => kindTable(), cloud: () => cloudTable(), isApp: (n) => isApp(n), nodeSlug: (n) => nodeSlug(n), appDir: (n) => appDir(n), root: () => root() },
  generators: { validateDesign: () => validateDesign() },
  directory: { agents: () => agents(), provs: () => provs(), taskProfiles: () => taskProfiles() },
  scm: { gfStart: (k, n) => gfStart(k, n), gfFinish: (b, a) => gfFinish(b, a), commit: (m, a) => commitGit(m, a), checkout: (b) => checkout(b), branch: () => branch(), staged: () => staged(), statusOf: (p) => stOf(p), refs: () => git().refs, changes: () => changes(), settle: () => settle() },
  runctl: { active: () => run().active, setActive: (on, label) => runState(on, label), label: (text) => { run().label = text; runLabel(); }, setAuthor: (a) => setAuthor(a), setAgent: (a) => setAgent(a), mode: () => mode(), stop: () => stopSignal() },
  chat: {
    card: (label, html) => card(label, html),
    tl: (host, name, arg) => tl(host as HTMLElement, name, arg),
    toolResult: (row, html) => { (row as HTMLElement).querySelector(".tr")!.innerHTML = html; },
    cardAppend: (bd, html) => { (bd as HTMLElement).insertAdjacentHTML("beforeend", html); },
    cardSet: (bd, html) => { (bd as HTMLElement).innerHTML = html; },
    ask: (host, btns) => ask(host as HTMLElement, btns),
    beat: (ms) => beat(ms), sleep: (ms) => sleep(ms), user: (t) => user(t),
    focusAgent: (nf) => focusAgent(nf), agentPill: () => agentPill(), handlePrompt: (q) => handlePrompt(q), scrollMsgs: () => scrollMsgs(),
  },
  agent: { available: () => agentAvailable(), story: (st) => agentStory(st) },
  terminal: { echo: (h) => echo(h), echoCmd: (c) => echoCmd(c), newInput: (nf) => newInput(nf), setPanelTab: (t, nf) => setPanelTab(t, nf), getVar: (k) => getVar(k), projectTests: () => projectTests() },
  view: { rerender: (k) => { rerender(k); if (k === "board") saveBoardSoon(); }, refresh: () => refresh(), rerenderCodev: () => { if (pane() === "codev" && panes().codev) panes().codev(); } },
  notifier: { toast: (m) => toast(m), note: (m) => note(m), log: (s, m) => log(s, m) },
  nav: { openTab: (t) => openTab(t), palette: (pre, cfg) => palette(pre, cfg) },
  orchestration: { runIssue: (it) => runIssueCosted(it), approveIssue: (id) => approveExplained(id) },
  project: {
    available: () => projectAvailable(),
    create: (title, kind) => services.project!.createIssue(title, kind),
    propose: (items) => projectInbox.propose(
      items.map((i) => ({
        title: i.title,
        kind: i.type === "fix" ? "bug" : i.infra ? "task" : "story",
        points: i.pts,
        source: "studio",
        // the design's context (component, technology, folder, links): it becomes the issue's description
        detail: i.note || `Proposed by the Studio's «Generate backlog» (${i.agent}).`,
      })),
    ),
    openInbox: () => services.project!.openProject("backlog"),
  },
});
/* ADR-0014 P4b2: the desktop app with a folder open — the issues of that folder live in its Project */
function projectAvailable(): boolean { return isDesktop() && !!boardRoot() && !!services.project; }
const { mkIssue, setStage, autoTest, runIssue, delegate, runSprint, approveIssue, rejectIssue, dropIssue, newIssue, openBoard: openLegacyBoard, genBacklog: genBacklogBase, genBacklogIssues } = engine;

/* One board: with the agent (desktop, a folder open) the folder's board is the Project's — the one `/backlog` and
   `/project` fill. This «Quadro» keeps its own store and never saw those issues: opening it there showed an empty
   board after the backlog was created (2026-12-22). Without the agent the desktop app opens the Project too, unless the old
   board has issues: this is the only place to work on them until they move there (ADR-0014 P4b3). In the browser it stays. */
function openBoard(): void {
  if (services.project && (agentAvailable() || (projectAvailable() && !BL.issues.length))) return services.project.openProject("board");
  openLegacyBoard();
}

/* A5 (PROJ-01) and ADR-0014 P4b2: what the Studio generates goes, as proposals, to the inbox of the folder's Project
   (desktop), where a human accepts or dismisses each one. Only in the browser do the issues stay on the board above. */
async function genBacklog(): Promise<void> {
  // with the agent (desktop, a folder open): Co-Dev drafts the backlog from the folder and the design, for the
  // folder's Project (`/backlog`, then `/project`) — each issue scoped to real files, worked by «Work on it with Co-Dev»
  if (agentAvailable()) {
    // a design with errors (or none: «no application to build») is no reason to stop — the backlog comes from the
    // folder alone then, as `/backlog` does; only a sound design adds its components (2026-12-22)
    const D = design();
    const sound = !validateDesign().some((f) => f[0] === "e");
    handlePrompt(studioBacklogRequest(sound ? studioComponents(D, (k) => (tech()[k] || { n: k }).n, (n) => appDir(n)) : []));
    return;
  }
  await genBacklogBase(); // with a Project the engine sends the issues to its inbox (the `project` port)
}

/* corpo da vista — era `VIEW.board=(t,host)=>{…}` eager; aqui como função + shim em app.ts.
   DOM puro sobre BL/STAGES + selectores do domínio + catálogo de agentes/provedores. */
function renderBoardView(_t: unknown, host: HTMLElement): void {
  const v = BL.view, list = inView(BL.issues, v), { total: pts, done } = points(list);
  const agentOn = agentAvailable();
  const cardH = (i: typeof BL.issues[number]): string => { const a = agents()[i.agent], tr = i.res ? `<span class="${i.res.every((r) => r.ok) ? "okc" : "bad"}">${i.res.every((r) => r.ok) ? "✓" : "✖"} ${i.res.filter((r) => r.ok).length}/${i.res.length} testes</span>` : "";
    return `<div class="kc" draggable="true" data-action="board:card" data-on="${esc(i.id)}"><div class="kc-h"><span class="kc-id">${i.id}</span><span class="tag ${i.type === "fix" ? "bad" : ""}">${i.type}</span><span class="kc-p">${i.pts}</span></div><div class="kc-t">${esc(i.title)}</div><div class="kc-m"><span class="av" style="background:${a.col}">${a.n.charAt(0)}</span>${a.n}${i.model ? ` · ${provs()[i.model].name}` : ""}<span class="tag" style="margin-left:auto">S${i.sprint + 1}</span></div>${i.branch && i.stage !== "done" ? `<div class="kc-b">⎇ ${esc(i.branch)}</div>` : ""}${i.merged ? `<div class="kc-b">merge ${i.merged} em develop</div>` : ""}${tr || i.note ? `<div class="kc-n">${tr}${i.note ? `<span>${esc(i.note)}</span>` : ""}</div>` : ""}
     ${agentOn && ["backlog", "todo", "dev"].includes(i.stage) ? `<button class="mini pri" data-action="agent-story" data-on="${esc(i.id)}" title="O agente investiga, propõe um plano para aprovares e implementa">⚡ Agente</button>` : ""}${i.stage === "backlog" || i.stage === "todo" ? `<button class="mini" data-action="delegate" data-on="${esc(i.id)}">▶ Delegar a ${a.n}</button>` : i.stage === "dev" && !run().active ? `<button class="mini" data-action="delegate" data-on="${esc(i.id)}">${txt("resume")}</button>` : i.stage === "func" ? `<div class="kc-a"><button class="mini pri" data-action="approve" data-on="${esc(i.id)}">${txt("validate")}</button><button class="mini" data-action="reject" data-on="${esc(i.id)}">${txt("reject")}</button></div>` : ""}</div>`; };
  host.innerHTML = `<div class="kb"><div class="kb-bar"><b style="font-size:15px">${txt("board")}</b>${[-1, 0, 1].map((s) => `<button class="mini${v === s ? " pri" : ""}" data-action="view" data-on="${s}">${s < 0 ? "Tudo" : "Sprint " + (s + 1)}</button>`).join("")}<span class="kb-prog"><i style="width:${pts ? done / pts * 100 : 0}%"></i></span><span style="color:var(--fg-muted);font-size:11.5px">${done}/${pts} pts</span><span class="sp"></span><button class="mini" data-action="new-issue">+ Issue</button><button class="mini" data-action="open-studio">Studio</button><button class="mini pri" data-action="run-sprint" data-on="${v < 0 ? autoSprint(BL.issues) : v}">${txt("runSprint")}</button></div>
   ${BL.issues.length ? `<div class="kb-cols">${STAGES.map(([k, l]) => { const xs = list.filter((i) => i.stage === k); return `<div class="kcol" data-action="board:col" data-on="${esc(k)}"><div class="kcol-h">${l}<span class="cnt">${xs.length}</span></div>${k === "test" ? `<div class="kcol-d">${txt("testsRunByThemselves")}</div>` : k === "func" ? `<div class="kcol-d">${txt("onlyWhatPassedThe")}</div>` : ""}${xs.map(cardH).join("")}</div>`; }).join("")}</div>`
   : `<div class="empty" style="height:60%"><div><b style="color:var(--fg-dim);font-size:14px">${txt("emptyBacklog")}</b><br>${txt("designTheArchitectureIn")}<br><button class="mini pri" style="margin-top:10px" data-action="open-studio">${txt("openTheStudio")}</button> <button class="mini" data-action="gen-backlog">${txt("generateFromTheCurrent")}</button></div></div>`}</div>`;
}

/* ───── tabela de acções (ADR-0002, Fase 4) ─────
   Liga o nome de acção (emitido como `data-action` por renderBoardView) ao efeito,
   servido pelo listener delegado de `ui/actions.ts`. Fica aqui — no resíduo, fora da
   subárvore governada por A7/A8 — porque só este ficheiro tem à mão o motor e o bridge.
   Todos os handlers são `click`. O payload viaja SÓ em `data-on` (o golden strippa
   data-action/data-on; um `data-*` à medida vazava); os ids escapam-se com `esc` à saída
   (eram crus em literais JS dentro do `onclick`) — nos dados actuais (DX-N) `esc` é no-op.
   GOTCHA-decoração: delegate/run-sprint/approve chamam a versão DECORADA por window
   (decoratedDelegate/decoratedRunSprint/decoratedApproveIssue), como os onclick antigos
   resolviam `window.X` ao clicar; reject/new-issue/gen-backlog/view não são decoradas. */
const ACTIONS: ActionTable = {
  view: { on: "click", run: (e) => { BL.view = +e.on; rerender("board"); } },
  delegate: { on: "click", run: (e) => delegateOwned(e.on) },
  /* opção 2 do ADR-0003: o «⚡ Agente» é o mesmo que «Delegar» desde a R3a (ADR-0006) — o
     runner corre a issue com o agente real, commita e corre os testes */
  "agent-story": { on: "click", run: (e) => delegateOwned(e.on) },
  approve: { on: "click", run: (e) => approveExplained(e.on) },
  reject: { on: "click", run: (e) => rejectIssue(e.on) },
  "new-issue": { on: "click", run: () => newIssue() },
  "open-studio": { on: "click", run: () => openStudio() },
  "run-sprint": { on: "click", run: (e) => runSprintGuarded(+e.on) },
  "gen-backlog": { on: "click", run: () => genBacklog() },
};
bindActions(ACTIONS);
/* `dx test <ISSUE>` e `dx sprint <n>` no terminal (ADR-0004, U4j4a — eram do app.ts): chamam o dropIssue e o
   runSprint DESTE módulo (o runSprint com as guardas), que eram os publicados (U7p15). */
const XCB=XCImport as Record<string, (a: string[], v?: string) => unknown>;
const _dx=XCB.dx;XCB.dx=(a: string[])=>{if(a[0]==='test'&&a[1]){const it=BL.issues.find(i=>i.id.toLowerCase()===a[1].toLowerCase());if(!it){echo('<span class="er">issue desconhecida</span>');return;}dropIssue(it.id,'test');return;}if(a[0]==='sprint'){runSprintGuarded((+a[1]||1)-1);return;}return _dx(a);};
/* redesenha o quadro aberto quando o workspace muda (ADR-0004, U4j4a — era um subscritor do app.ts) */
bus.on('workspace:changed',({fromEditor:a})=>{if(!a){const t=services.tabs!.tabOf((window as unknown as { cur: string | null }).cur);if(t&&t.kind==='board'){const top=$('#ebody')!.scrollTop;services.tabs!.show((window as unknown as { cur: string | null }).cur);$('#ebody')!.scrollTop=top;}}});

/* ═══════════ políticas que decoram o runner e o quadro (ADR-0004, U4g3) ═══════════
   Viviam como decorações no app.ts, v5.ts e v6.ts, por esta ordem (de dentro para fora);
   compõem-se aqui pela mesma ordem e publicam-se já compostas. Nada entre o board.ts e
   essas camadas lia estes nomes por valor no eval (só chamadas tardias), por isso o que o
   resto do IDE vê em runtime é o mesmo. */
const issueOf = (id: string): Issue | undefined => BL.issues.find((i) => i.id === id);

/** (app.ts) Validar uma issue de infra fecha os componentes do Studio sem issue própria. */
function approveSyncStudio(id: string): void {
  approveIssue(id);
  if (BL.issues.some((i) => i.infra && i.stage === "done")) {
    studioNodes().forEach((n) => { if (!BL.issues.some((i) => i.node === n.id) && n.st !== "ok") n.st = "ok"; });
    saveSD();
  }
  rerender("board");
}
/** (v5) Com o harness «review the diff», validar sem rever abre a revisão em vez disso. */
function approveReviewed(id: string): void {
  const it = issueOf(id);
  if (it && it.stage === "func" && harness().review && !it.reviewed) { toast("Review the diff before validating"); reviewIssue(id); return; }
  approveSyncStudio(id);
}
/** (v6) Com o harness «explain», validar pede primeiro a explicação, que fica no commit. */
function approveExplained(id: string): void {
  const it = issueOf(id), H = harness();
  if (it && it.stage === "func" && H.explain && !it.explain && (!H.review || it.reviewed)) {
    dlg({
      title: `Explain ${it.id} before validating`,
      body: `<p>This project asks you to say, in your own words, what the change does and why it is safe to merge. It is saved with the issue and the merge commit.</p><p style="color:var(--fg-muted)">${esc(it.title)}</p>`,
      input: "e.g. Adds the orders table with an index on created_at so the list query does not scan the table…",
      ok: "Validate and merge",
      validate: (v) => (v.split(/\s+/).filter(Boolean).length < 8 ? "Write at least one full sentence (8 words or more)." : ""),
      onOk: (v) => { it.explain = v; approveExplained(id); },
    });
    return;
  }
  approveReviewed(id);
  if (it && it.merged && it.explain && commitNotes()[it.merged]) commitNotes()[it.merged].note = it.explain;
  if (pane() === "tasks") panes().tasks();
}

/** (v5) Com «writing code is yours» no harness, o Co-Dev não delega nem corre sprints. */
function delegateGuarded(id: string): ReturnType<typeof delegate> | undefined {
  if (codeGuard("Delegate " + id + ".")) return;
  return delegate(id);
}
/** (v6) Uma issue cujo dono és tu não se delega: abre-a. */
function delegateOwned(id: string): ReturnType<typeof delegate> | undefined {
  const i = issueOf(id);
  if (i && i.owner === "you") { toast(`${id} is yours — move it to Test when your code is ready`); openIssue(id); return; }
  return delegateGuarded(id);
}
function runSprintGuarded(s: number): ReturnType<typeof runSprint> | undefined {
  if (codeGuard("Run Sprint " + (s + 1) + ".")) return;
  return runSprint(s);
}
/* (a porta desktop do runSprint — ADR-0004 U4h5, «com pasta real a corrida é uma demo» — saiu: o
   Sprint corre com o agente real também com pasta aberta; ADR-0006, R3a) */

/** (v6) Mede cada corrida do runner: tokens por provedor e tempo (os dólares de uma taxa fixa
 *  saíram — F4.9; o custo real está no painel da issue do Project). */
async function runIssueCosted(it: Issue): Promise<void> {
  const snap = Object.fromEntries(Object.keys(usage()).map((k) => [k, usage()[k].tok])), t0 = Date.now();
  try { await runIssue(it); } finally {
    const c = (it.cost = it.cost || { tok: 0, usd: 0, sec: 0, runs: 0, by: {} });
    Object.keys(usage()).forEach((k) => { const d = usage()[k].tok - snap[k]; if (d > 0) { c.tok += d; c.by[k] = (c.by[k] || 0) + d; } });
    c.sec += (Date.now() - t0) / 1000; c.runs++;
    if (pane() === "tasks") panes().tasks();
  }
}

/** O quadro: o corpo base + (v5) o botão «Review diff» + (v6) duplo-clique, dono e custo.
 *  BUGs PRÉ-EXISTENTES, preservados (reportam-se, não se corrigem no refactor): desde que o
 *  quadro emite `data-action` (Fase 4 da extracção), (v5) já não há `approveIssue('…')` no
 *  HTML para trocar pelo «Review diff», e (v6) já não há `delegate` no `onclick` para tirar
 *  o «Delegar» das issues tuas — as duas trocas não acontecem (os gates em approveIssue/
 *  delegate continuam a proteger o clique). */
function boardView(t: unknown, host: HTMLElement): void {
  renderBoardView(t, host);
  if (harness().review) {
    host.querySelectorAll(".kc-a").forEach((a) => {
      const m = (a.innerHTML.match(/approveIssue\('([^']+)'\)/) || [])[1], it = BL.issues.find((i) => i.id === m);
      if (it && !it.reviewed) a.innerHTML = `<button class="mini pri" data-action="board:reviewIssue" data-on="${esc(it.id)}">${txt("reviewDiff")}</button>`;
    });
  }
  host.querySelectorAll(".kc").forEach((k) => {
    const id = (k.querySelector(".kc-id") || ({} as { textContent?: string })).textContent as string, i = BL.issues.find((x) => x.id === id);
    if (!i) return;
    (k as HTMLElement).ondblclick = () => openIssue(id);
    if (i.owner === "you") {
      const m = k.querySelector(".kc-m");
      if (m) m.innerHTML = `<span class="av" style="background:#8a8f9c">Y</span>You<span class="tag" style="margin-left:auto">S${i.sprint + 1}</span>`;
      k.querySelectorAll(".mini").forEach((b) => { if (/delegate/.test(b.getAttribute("onclick") || "")) b.remove(); });
    }
    if (i.cost) (k.querySelector(".kc-m") as HTMLElement).insertAdjacentHTML("beforeend", `<span class="tk-c" title="${nfmt(i.cost.tok)} tokens">${nfmt(i.cost.tok)}</span>`);
  });
}
VIEW.board = boardView;

/* ── a API do quadro (U7p15: era a superfície `publish({ … })` no window) ──
   Os nomes saem por EXPORT, com runIssue/delegate/runSprint/approveIssue já compostos com as políticas acima
   (eram as versões publicadas, que o bridge resolvia no acto por `decoratedX`). Quem avalia DEPOIS importa-os
   (`app/commands.ts`, `app/boot-steps.ts`, a ponte das boas-vindas, o auto-teste); quem avalia ANTES — as tarefas,
   a equipa, o Studio e a ponte do Co-Dev — lê-os no acto pelo registo `services.board`. Desde a U7p18 o ESTADO
   (`BL`/`STAGES`) sai pelos mesmos dois caminhos: o `BL` exportado é a MESMA referência que o módulo muta, por isso
   quem o importa vê sempre o backlog a sério. ── */
export {
  mkIssue, openBoard, setStage, autoTest, rejectIssue, dropIssue, newIssue, genBacklog, genBacklogIssues, renderBoardView,
  runIssueCosted as runIssue, delegateOwned as delegate, runSprintGuarded as runSprint, approveExplained as approveIssue,
  BL, STAGES,
};
services.board = {
  mkIssue, openBoard, rejectIssue, dropIssue, newIssue, genBacklog,
  runIssue: runIssueCosted, delegate: delegateOwned, runSprint: runSprintGuarded, approveIssue: approveExplained,
  BL, STAGES,
};

/* o «Review diff» dos cartões e os botões dos cartões do Co-Dev que o motor emite (abrir o quadro/o grafo,
   correr o sprint) chamam a API do quadro, no acto (eram `onclick` inline — ADR-0004, U5c). Vão pelo
   despachante partilhado, não pela tabela do board.
   U7p15: estes são os pontos de entrada do markup de OUTRAS features, por isso continuam a resolver a API NO
   ACTO — agora pelo registo `services.board` em vez do window (é lá que o harness a troca). */
registerActions({
  "board:openGraph": { click: () => services.scm!.openGraph() },
  "board:openBoard": { click: () => services.board!.openBoard() },
  "board:runSprint": { click: (c) => services.board!.runSprint(Number(c.on)) },
  "board:reviewIssue": { click: (c) => reviewIssue(c.on) },
});

/* arrastar os cartões entre colunas (ADR-0004, U5d): eram `ondragstart`/`ondragover`/`ondragleave`/`ondrop`
   inline; o cartão põe o id no dataTransfer e a coluna marca-se ao passar e chama o dropIssue publicado. */
const drag = (c: { ev: Event }): DataTransfer => (c.ev as DragEvent).dataTransfer!;
registerActions({
  "board:card": { dragstart: (c) => drag(c).setData("text/plain", c.on) },
  "board:col": {
    dragover: (c) => { c.ev.preventDefault(); c.el.classList.add("over"); },
    dragleave: (c) => c.el.classList.remove("over"),
    drop: (c) => { c.ev.preventDefault(); c.el.classList.remove("over"); services.board!.dropIssue(drag(c).getData("text/plain"), c.on); },
  },
});
