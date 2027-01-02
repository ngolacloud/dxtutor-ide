/* ═════════ dxtutor IDE — desktop: o auto-teste (ADR-0004, U4h1) ═════════
   O auto-teste da app real (`DXTUTOR_SELFTEST`, Xvfb): percorre o terminal, o PTY do painel,
   os modelos, a config dos providers, a pasta aberta, autosave, commit, gitflow, checkpoint,
   grafo, changelog, scm, infra (contentores, dev container, ambientes), termgit, codereview, a
   delegação isolada e o editor ligado ao servidor de linguagem (Java e Kotlin: diagnósticos,
   hover e F12), e grava o relatório. Era a função `selftest` do bridge.ts, verbatim (os passos
   `lsp-*` e os do ADR-0006 vieram depois). */

import { metricsOf } from "../../features/lsp/ui/editor-hooks";
import { pointOfOffset } from "../../features/lsp/domain/positions";
import { framesWithoutPaint } from "./frames";
import { baseImage } from "./base-image";
import { writeFile } from "../../features/workspace";
import { openPath, show, closeTab } from "../../features/tabs";
import type { DesktopContext } from "./context";
import { desktopPorts } from "../../app/desktop";
import { RP, VIEW } from "../../app/store/registry";
import { projectClient } from "../tauri/project";
import { auditClient } from "../tauri/audit";
import { services } from "../../app/services";
import { log, toast } from "../../core";
import { gitClient } from "../tauri/git";
import { gitExtras } from "../../features/scm/extras";
import { git as projectGit, dialog as projectDialog } from "../../features/project/infrastructure/legacy-bridge";
import { tauriGitExtras } from "../../features/scm/infrastructure/tauri";
import { tauriHood } from "../../features/hood/infrastructure/tauri";
import { hood, openTrace } from "../../features/hood";
import { tauriOps } from "../../features/ops/infrastructure/tauri";
import { listen, invoke } from "../tauri/core";
import { codevAsk } from "../../app/codev-ask";
import { tauriLspConfig } from "../../features/lsp/infrastructure/tauri";
import { tauriVault } from "../../features/vault/infrastructure/tauri";
import { openArch } from "../../features/arch";
import { ARCH_MESSAGES } from "../../features/arch/ui/messages";
import { tauriRulesGateway } from "../../features/arch/infrastructure/tauri";
import { gfAsk } from "../../features/checkpoint";
import { sdAdd } from "../../features/studio";
import { saveTeam, pickAgent, openTeam } from "../../features/team";
import { goPane, toggleSide, togglePanel, setPanelTab, getVar, setVar, sideOpen } from "../../features/shell";
/* U7p19: a paleta saiu do window — o auto-teste importa-a, como quem avalia depois dela */
import { palette, closePal } from "../../features/palette";
/* ADR-0011 C2d: os rótulos da barra de menus vêm de um catálogo por chave — o auto-teste reconstrói-os nas duas línguas */
import { buildMenus } from "../../app/commands";
import { MENUS_MESSAGES } from "../../app/menus-messages";
import { LABELS_MESSAGES } from "../../app/labels-messages";
import { REVIEW_TAB_MESSAGES } from "../../features/codereview/ui/tab-messages";
import { ANALYZER_MESSAGES } from "../../features/codereview/ui/analyzer-messages";
import { CODEREVIEW_MESSAGES } from "../../features/codereview/ui/messages";
import { PROJECT_LABEL_MESSAGES } from "../../features/project/ui/label-messages";
import { FRAME_MESSAGES } from "../../app/frame-messages";
import { CODEV_ENGINE_MESSAGES } from "../../features/codev/application/messages";
import { TABS_MESSAGES } from "../../features/tabs.messages";
import { TEAM_MESSAGES, TEAM_NEW_MESSAGES } from "../../features/team.messages";
import { CODEV_ROLE_MESSAGES } from "../../features/codev/ui/settings-messages";
import { openSettings, renderCodevPane } from "../../features/codev";
import { VZ, VZS, vizClose, vizOpen, vzGo } from "../../features/visualizer";
import { providerErrorHtml } from "../../features/codev/ui/chat-view";
import { CODEV_RUN_MESSAGES, CODEV_RUN_NEW_MESSAGES } from "../../features/codev/ui/run-messages";
import { openCodevRun } from "../../features/codev/index";
import { currentLocale } from "../../app/i18n";
/* U7p15: o quadro deixou de publicar as suas funções; o auto-teste chama as exportadas (as COMPOSTAS com as
   políticas, que eram as publicadas) */
import { mkIssue, renderBoardView, delegate, runSprint, BL } from "../../features/board";
import { BOARD_ENGINE_MESSAGES } from "../../features/board/application/messages";
import { BOARD_MESSAGES } from "../../features/board/ui/messages";
import { badges } from "../../features/shell";
import { checkpoint, restoreCkpt } from "../../features/checkpoint";
import { STOP, newChat, provState } from "../../features/codev";
import { SLASH_ACTIONS, commandName } from "../../features/codev/domain/composer";
import { composerText } from "../../features/codev/ui/composer-messages";
import { agentStore, editorStore } from "../../app/store";
import { LS } from "../../app/store/storage";
import { renderRemotePane } from "../../features/remote";
import { renderRunPane } from "../../features/run";
import { renderSearchPane } from "../../features/search";
import { renderAccountPane } from "../../features/account";
import { renderGraphView, graphScreen } from "../../features/scm/graph-screen";
import { rtConnect, k8sConnect, dxDeploy, drawRemote, dcAttach, dcDetach, OBS, openObserve, ENVX, envState, devc, pDc, KCTX, hydrateEnvs, ENVS } from "../../features/infra";
import { stage, gitMerge, changes, commit, checkout, gfStart, gfFinish } from "../../features/scm";
import { hunks, undo, bisect, merge3, sync, launchpad, composer } from "../../features/scm/extras";
import { setLanes } from "../../features/scm/infrastructure/legacy-bridge";
import { clLog, clShow } from "../../features/changelog";
import { gitCmd } from "../../features/termgit";
import { startDebug, dbgStep, dbgCurrent, toggleBp, dbgBreaks, dbgTest, dbgRunToCursor, dbgAgentAct, dbgStop, dbgRecordTest, dbgStepBack, dbgOrigin, dbgChanges, dbgTravel, dbgReplayState } from "../../features/debug";
import { reviewFindings, explainCmd, renderCreviewView, renderHoodView } from "../../features/codereview";
import { dxRun, dxStop, stackState } from "../../features/stack";
import { diagnostics } from "../../features/diagnostics";
import { providersClient } from "../tauri/providers";
import { renderTestPane } from "../../features/testing/index";
import { EXS, extInstall, extRemove, renderExtd, renderExtPane } from "../../features/ext";
import { COMMITS, GIT, STAGED, gitStore } from "../../app/store/git";
import { designStore } from "../../app/store/design";
import { MENUS, CMD, setCommand } from "../../app/store/commands";
import { loadCfg, save as saveConfig } from "../../app/store/config";
import { workspaceStore } from "../../app/store/workspace";
import { layoutStore } from "../../app/store/layout";
import { pair as openPair } from "../../features/welcome/infrastructure/legacy-bridge";

/* r23 F2: the cache of the brief's acceptance test, with its bug (eviction takes the newest end) */
const LRU_SRC = `use std::collections::{HashMap, VecDeque};

pub struct Lru<V> {
    cap: usize,
    map: HashMap<String, V>,
    order: VecDeque<String>,
}

impl<V: Clone> Lru<V> {
    pub fn new(cap: usize) -> Self {
        Self { cap, map: HashMap::new(), order: VecDeque::new() }
    }

    pub fn get(&mut self, key: &str) -> Option<V> {
        let v = self.map.get(key)?.clone();
        self.touch(key);
        Some(v)
    }

    pub fn put(&mut self, key: &str, value: V) {
        if self.map.len() == self.cap {
            let old = self.order.pop_back().unwrap();
            self.map.remove(&old);
        }
        self.map.insert(key.to_string(), value);
        self.touch(key);
    }

    fn touch(&mut self, key: &str) {
        self.order.retain(|k| k != key);
        self.order.push_back(key.to_string());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evicts_least_recently_used() {
        let mut c = Lru::new(2);
        c.put("a", 1);
        c.put("b", 2);
        c.get("a");
        c.put("c", 3);
        assert_eq!(c.get("a"), Some(1));
        assert_eq!(c.get("b"), None);
    }

    #[test]
    fn get_missing_returns_none() {
        let mut c: Lru<i32> = Lru::new(1);
        assert_eq!(c.get("x"), None);
    }
}
`;

export async function selftest(ctx: DesktopContext): Promise<void> {
const { R, sh, stream, gitc, providers, tasks, app, idle } = ctx;
framesWithoutPaint(window);
/* the self-test checks what the app did to the repository with git itself, an independent reader: the backend lets
   `exec` run git only here (`DXTUTOR_SELFTEST`; ADR-0012 B3) */
const git = (...args: string[]) => sh("git", args);
const flushSave = () => ctx.flushSave();
const realTerm = (raw: string) => ctx.realTerm(raw);
const desktopSample: DesktopContext["desktopSample"] = (i, o) => ctx.desktopSample(i, o);
  const rep: { tauri: boolean; version?: string; os?: string; errors: string[]; steps: Record<string, unknown>; stepErrors: Record<string, string[]> } =
    { tauri: true, version: R.info.version, os: R.info.os, errors: R.errors, steps: {}, stepErrors: {} };
  /* U5e do ADR-0004: o script-src já não tem 'unsafe-inline' — regista qualquer violação do CSP durante o
     auto-teste (um handler inline que tenha escapado à migração seria bloqueado aqui). */
  const cspViolations: string[] = [];
  document.addEventListener("securitypolicyviolation", (e) => cspViolations.push(`${e.violatedDirective} ${e.blockedURI || ""} ${(e.sourceFile || "").split("/").pop()}:${e.lineNumber}:${e.columnNumber} ${(e.sample || "").slice(0, 80)}`.trim()));
  /* DXTUTOR_SELFTEST_ONLY=lsp-java,lspOverrides corre só esses passos (os outros ficam `skipped`) */
  const only = (R.info.selftestOnly ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  let editorLost = false;
  const STEP_LIMIT_MS = 10 * 60 * 1000;
  /* a real model may ask for `run_command` whatever the prompt says, and nobody is here to answer the card: it is
     denied, and what was asked is in the step's result. A model that takes too long is stopped */
  const unattended = async <V,>(f: (signal: AbortSignal) => Promise<V>): Promise<V & { denied: string[] }> => {
    const denied: string[] = [], stop = new AbortController();
    const watch = setInterval(() => {
      for (const b of document.querySelectorAll<HTMLElement>('[data-action="desktop:approve"]')) {
        const [id, allow] = JSON.parse(b.dataset.on ?? "[]") as [string, boolean];
        if (!id || allow) continue;
        denied.push(b.parentElement?.parentElement?.querySelector("pre")?.textContent?.slice(0, 120) ?? "?");
        R.approve!(id, false);
      }
    }, 200);
    const limit = setTimeout(() => stop.abort(), 3 * 60 * 1000);
    try { return { ...(await f(stop.signal)), denied }; }
    catch (e) { throw stop.signal.aborted ? new Error(`the model did not finish in 3 minutes (denied: ${JSON.stringify(denied)})`) : e; }
    finally { clearInterval(watch); clearTimeout(limit); }
  };
  const step = async (n: string, f: () => unknown) => {
    if (only.length && !only.includes(n)) { rep.steps[n] = "skipped"; return; }
    /* the step about to run, into DXTUTOR_SELFTEST_PROGRESS when it is set (outside the project: a new file in the
       tree would make the deploy's version check refuse a dirty tree): when the self-test hangs, its last line says where */
    await sh("sh", ["-c", '[ -n "$DXTUTOR_SELFTEST_PROGRESS" ] && printf "%s %s\\n" "$(date +%T)" "$1" >> "$DXTUTOR_SELFTEST_PROGRESS"; true', "_", n]).catch(() => undefined);
    const e0 = R.errors.length;
    /* a step that never ends would take the whole report with it: past the limit it fails, and the next one starts */
    let bell: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => { bell = setTimeout(() => no(new Error(`it did not end in ${STEP_LIMIT_MS / 60000} minutes`)), STEP_LIMIT_MS); });
    try { rep.steps[n] = await Promise.race([Promise.resolve().then(f), late]); } catch (e) { rep.steps[n] = "FAIL: " + ((e as Error) && (e as Error).message || e); }
    /* a view that paints its tab late wrote over the file open since (L28): say it at the step that did it, not at the
       next one that paints the editor. Said once: the tab stays broken until the next one opens */
    clearTimeout(bell);
    const tab = editorStore.tabs.find((t) => t.id === editorStore.currentTabId);
    const lost = tab?.kind === "file" && !document.getElementById("ed-hl");
    if (lost && !editorLost) R.errors.push(`the tab of ${tab.path} has no editor: another view painted over it (${document.querySelector("#ebody > *")?.className ?? "empty"})`);
    editorLost = lost;
    if (R.errors.length > e0) rep.stepErrors[n] = R.errors.slice(e0);
  };
  /* U7p19: a porta da paleta já não é o `window`. Prova os três caminhos na app real: o import (a tecla dos atalhos
     e o `palette` que este ficheiro importa), o registo de quem avalia antes dela (a equipa, pela sua função) e o
     despachante da moldura (`app/chrome-actions`, que a lê no registo de propósito), mais o Escape que a fecha. */
  await step("paletteDoor", () => {
    const shown = (): boolean => !!document.getElementById("pal")?.classList.contains("show");
    const items = (): string[] => [...document.querySelectorAll("#pal-list .pi")].map(e => (e.textContent || "").trim());
    const key = (k: string, shift = false): boolean => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, ctrlKey: true, shiftKey: shift, bubbles: true }));
    const out: Record<string, unknown> = { noGlobal: (window as unknown as { palette?: unknown }).palette === undefined };
    closePal();
    palette(">");
    out.byImport = shown() && items().length > 0;
    closePal();
    key("P", true);
    out.byShortcut = shown() && items().length > 0;
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    out.escapeCloses = !shown();
    pickAgent();
    out.byRegistry = shown() && items().length > 0;
    closePal();
    (document.querySelector(".cmd-center") as HTMLElement | null)?.click();
    out.byChrome = shown();
    closePal();
    out.closed = !shown();
    if (Object.values(out).some(v => v !== true)) throw new Error("palette door: " + JSON.stringify(out));
    return out;
  });
  /* U7p20: a porta do canal Output já não é o `window`. O `log` do core (o registo) e o `say` da camada desktop, que
     engole o erro quando o `log` falta, têm de chegar às linhas que a pessoa vê, cada um no seu canal. */
  /* U7p21: the tabs left `window`. The editor's action bar (Explain, Code review, Debug, RUN…) belongs to the composed
     `show`: with the plain one it would be gone without an error. The other two are actions that looked the names up
     on `window`: a diff's «open the file» and a problem's row. */
  await step("tabsDoor", async () => {
    const W = window as unknown as Record<string, unknown>;
    const left = ["openTab", "openPath", "tabOf", "show"].filter(n => W[n] !== undefined);
    const before = editorStore.currentTabId as string | null, key = Object.keys(workspaceStore.files)[0];
    if (!key) throw new Error("tabs door: the project has no file to open");
    const press = (action: string, on: string) => { const b = document.createElement("button"); b.dataset.action = action; b.dataset.on = on; document.body.appendChild(b); b.click(); b.remove(); };
    const bar = () => document.querySelectorAll("#breadcrumbs .ed-acts button").length;
    openPath(key);
    const byImport = editorStore.currentTabId === key && bar() >= 5;
    services.tabs!.openTab({ id: "tabs-door", title: "door", kind: "welcome" });
    const away = editorStore.currentTabId === "tabs-door";
    press("diff:open", key);
    const fromDiff = editorStore.currentTabId === key && bar() >= 5;
    show("tabs-door");
    press("diagnostics:open", JSON.stringify([key, 1]));
    const fromProblem = editorStore.currentTabId === key;
    closeTab("tabs-door"); show(before);
    const out = { noGlobals: !left.length, byImport, away, fromDiff, fromProblem, back: editorStore.currentTabId === before };
    if (Object.values(out).some(v => !v)) throw new Error("tabs door: " + JSON.stringify({ ...out, left }));
    return out;
  });
  /* 2026-12-27: criar o repositório a partir do cartão do chat, com o git real numa pasta vazia: o cartão mostra o comando e a
     resposta, o botão sai, e a barra de estado diz `main` (não «(detached)») antes do primeiro commit */
  await step("repoCard", async () => {
    const back = R.root!, dir = R.info.home + "/repo-card-" + Date.now().toString(36);
    const find = () => document.querySelector<HTMLElement>('#ag-msgs [data-action="desktop:gitInit"]');
    await sh("mkdir", ["-p", dir], { cwd: R.info.home });
    try {
      if (!(await R.open!(dir))) throw new Error("repo card: the folder did not open: " + R.openError);
      const btn = find(), bd = btn?.closest<HTMLElement>(".bd");
      if (!btn || !bd) throw new Error("repo card: no offer in the chat");
      btn.click();
      const during = bd.textContent ?? "";
      for (let i = 0; i < 100 && !(R.git && gitStore.branch === "main"); i++) await new Promise(r => setTimeout(r, 100));
      const said = bd.textContent ?? "", real = (await sh("git", ["symbolic-ref", "--short", "HEAD"], { cwd: dir })).stdout.trim();
      const out = { during: during.includes("git init -b main"), answered: said.includes(".git"), noButton: !find(), branch: gitStore.branch === "main", bar: document.getElementById("st-branch-l")?.textContent === "main", real: real === "main" };
      if (Object.values(out).some(v => !v)) throw new Error("repo card: " + JSON.stringify({ ...out, said, shown: gitStore.branch }));
      return out;
    } finally {
      await R.open!(back);
      // this step's folder leaves the recent ones: «webStore» checks that the run started with an empty store
      LS.set("dx-recent", LS.get<string[]>("dx-recent", []).filter((p) => !/\/repo-card-[^/]*$/.test(p)));
    }
  });
  /* U7p22 do ADR-0011: o `writeFile`, o `refresh`, o `extOf` e o `short` saíram do window. Na app real, um ficheiro escrito
     pelo import aparece no explorador, e o botão «refresh» da moldura (pelo registo) volta a desenhá-lo. */
  await step("workspaceDoor", async () => {
    const W = window as unknown as Record<string, unknown>, WS = services.workspace!;
    const left = ["writeFile", "refresh", "extOf", "short"].filter(n => W[n] !== undefined);
    const key = (workspaceStore.root as string) + "workspace-door.md";
    const shown = () => (document.getElementById("pane-explorer")?.textContent ?? "").includes("workspace-door.md");
    writeFile(key, "# door\n");
    const byImport = workspaceStore.files[key]?.content === "# door\n" && shown();
    delete workspaceStore.files[key];
    const btn = document.querySelector<HTMLElement>('#pane-explorer [data-ic="refresh"]');
    btn?.click();
    let byButton = false;
    for (let i = 0; i < 30 && !byButton; i++) { byButton = !!btn && !shown(); if (!byButton) await new Promise(r => setTimeout(r, 100)); }
    if (workspaceStore.files[key]) delete workspaceStore.files[key];
    WS.refresh(false, true);
    const out = { noGlobals: !left.length, byImport, byButton, extOf: WS.extOf(key) === "md", short: WS.short(key) === "workspace-door.md", clean: !shown() };
    if (Object.values(out).some(v => !v)) throw new Error("workspace door: " + JSON.stringify({ ...out, left }));
    return out;
  });
  await step("outputDoor", async () => {
    const closed = getVar("--panel-h") === "0px";
    const mark = "output-door-" + Date.now();
    setPanelTab("output");
    log("selftest", mark);
    ctx.say(mark);
    const shows = async (channel: string): Promise<boolean> => {
      for (let i = 0; i < 30; i++) {
        const sel = document.querySelector<HTMLSelectElement>("#op-channel");
        if (sel && [...sel.options].some(o => o.text === channel)) {
          sel.value = channel;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          if ((document.querySelector("#pc-output .op")?.textContent ?? "").includes(mark)) return true;
        }
        await new Promise(r => setTimeout(r, 100));
      }
      return false;
    };
    const out = { noGlobal: (window as unknown as { log?: unknown }).log === undefined, byCore: await shows("Selftest"), bySay: await shows("dxtutor") };
    if (closed) togglePanel();
    if (Object.values(out).some(v => v !== true)) throw new Error("output door: " + JSON.stringify(out));
    return out;
  });
  await step("ui", () => ({ files: Object.keys(workspaceStore.files).length, menus: MENUS.map(m => m.t), sample: typeof agentStore.sampler, provState: Object.keys(agentStore.providers).map(provState) }));
  /* U7p17 do ADR-0004: a navegação de painéis saiu do `window`. Prova na app real que os três caminhos continuam a
     levar ao mesmo sítio: o import (a função chamada directamente), o despachante partilhado da moldura pelo registo
     (`#tgl-side`, `#tgl-panel`, `#st-prob` → `services.shell`) e os atalhos globais, que eram leitores de uma SEGUNDA
     fachada do window no mesmo ficheiro (lição L20) — o Ctrl+Shift+A fora do editor é precisamente o que partiu. */
  await step("paneNav", () => {
    const side0 = sideOpen(), panel0 = getVar("--panel-h"), pane0 = layoutStore.pane ?? "explorer";
    const shows = (id: string) => !!document.getElementById(id)?.classList.contains("show");
    const key = (k: string, shift = false) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, ctrlKey: true, shiftKey: shift, bubbles: true }));
    const click = (sel: string) => { const el = document.querySelector(sel); if (!el) throw new Error("falta " + sel); el.dispatchEvent(new MouseEvent("click", { bubbles: true })); };
    const out: Record<string, unknown> = {};
    try {
      if (!sideOpen()) toggleSide();
      goPane("scm");
      out.byImport = shows("pane-scm") && !!document.querySelector('.act.on[data-pane="scm"]');
      key("G", true); out.shortcutScm = shows("pane-scm");
      key("A", true); out.shortcutCodev = shows("pane-codev");          /* o que a lição L20 apanhou */
      click("#tgl-side"); out.chromeSideCloses = !sideOpen();
      click("#tgl-side"); out.chromeSideOpens = sideOpen();
      setVar("--panel-h", "0px");
      click("#st-prob"); out.chromePanelTab = shows("pc-problems") && getVar("--panel-h") !== "0px";
      togglePanel(); out.panelCloses = getVar("--panel-h") === "0px";
      setPanelTab("terminal"); out.byImportPanelTab = shows("pc-terminal") && getVar("--panel-h") !== "0px";
      key("j"); out.shortcutPanel = getVar("--panel-h") === "0px";
    } finally {
      setVar("--panel-h", panel0);
      if (sideOpen() !== side0) toggleSide();
      goPane(pane0);
    }
    return out;
  });
  /* ADR-0011 C2d: a barra de menus já não depende do motor de tradução — os rótulos vêm do catálogo
     `app/menus-messages.ts`. Aqui prova-se que o `buildMenus` desenha a língua ACTUAL da interface (sem tocar no
     `LOCALE`: mudar de língua recarrega a app, e uma escrita no window fazia subir a métrica das globais) e que a
     barra do desktop, que é outra, fica reposta. O pt-AO prova-se no `locale.e2e.ts`, que recarrega a app. */
  await step("menuTexts", () => {
    const loc = currentLocale();
    const menusBefore = MENUS.slice(), titlesBefore = menusBefore.map(m => m.t);
    buildMenus();
    /* os rótulos incluem os dos submenus (Preferências › Definições/Tema) */
    type MItem = { l?: string; sub?: MItem[] };
    const flat = (items: MItem[]): string[] => items.flatMap(i => [i.l ?? "", ...(i.sub ? flat(i.sub) : [])]);
    services.menus?.buildMenubar();
    /* os títulos lêem-se da barra desenhada: o «Run» do menu é também o nome por que os módulos o procuram */
    const labels = [...MENUS.flatMap(m => flat(m.items as MItem[])), ...Array.from(document.querySelectorAll("#menubar .menu-top"), b => b.textContent ?? "")];
    /* o desktop tem a SUA barra (Project, Pair): repõe-se a de antes, não a do `buildMenus` */
    MENUS.length = 0; MENUS.push(...menusBefore); services.menus?.buildMenubar();
    const keys = Object.keys(MENUS_MESSAGES[loc]) as Array<keyof typeof MENUS_MESSAGES["en"]>;
    const missing = keys.filter(k => !labels.includes(MENUS_MESSAGES[loc][k]));
    const out = {
      locale: loc,
      keys: keys.length,
      fromCatalog: missing.length === 0,
      missing,
      /* um rótulo igual nas duas línguas continua literal */
      sameInBoth: labels.includes("Explorer"),
      restored: MENUS.map(m => m.t).join("|") === titlesBefore.join("|"),
      count: labels.length,
    };
    if (!out.fromCatalog || !out.sameInBoth || !out.restored || out.keys < 40 || out.count < 40) throw new Error("menu texts: " + JSON.stringify(out));
    return out;
  });
  /* ADR-0011 C2e: os comandos da paleta vêm do catálogo `app/labels-messages.ts`. Prova que, depois do arranque inteiro,
     cada rótulo do catálogo com «Área: …» está na paleta na língua ACTUAL, que se encontra pelo texto que se vê (antes a
     procura era feita no texto em português, mesmo com a interface em inglês), que os dois comandos que o arranque
     encontrava pelo rótulo continuam certos (a tecla do RUN; «Run and Debug» uma só vez) e que o Ctrl+Shift+F abre a
     pesquisa sem passar pelo rótulo. */
  await step("paletteTexts", () => {
    const loc = currentLocale(), M = LABELS_MESSAGES[loc], names = CMD.map(c => c[0]);
    const want = Object.values(M).filter(v => /^[^:]+: /.test(v)).map(v => v.replace("{n}", "1"));
    const missing = want.filter(v => !names.includes(v));
    const pane0 = layoutStore.pane, side0 = sideOpen();
    let found: string, search: boolean;
    try {
      palette(">" + M.gitSwitchBranch);
      found = document.querySelector("#pal-list .pi span")?.textContent ?? "";
      closePal();
      goPane("explorer");
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "F", ctrlKey: true, shiftKey: true, bubbles: true }));
      search = !!document.getElementById("pane-search")?.classList.contains("show");
    } finally { closePal(); goPane(pane0); if (sideOpen() !== side0) toggleSide(); }
    const out = {
      locale: loc, commands: names.length, fromCatalog: want.length, missing, found, search,
      runKey: CMD.find(c => c[0] === M.projectRunWholeStack)?.[1],
      runAndDebug: names.filter(n => n === M.viewRunAndDebug).length,
    };
    if (missing.length || want.length < 46 || found !== M.gitSwitchBranch || !search || out.runKey !== "Ctrl+F5" || out.runAndDebug !== 1) throw new Error("palette texts: " + JSON.stringify(out));
    return out;
  });
  /* ADR-0023: um erro que nasce no Rust chega na língua da interface (uma sessão que não existe: nada muda) */
  await step("backendLanguage", async () => {
    const said = await invoke("codev_agent_rewind", { sessionId: "selftest-none", checkpoint: 1, conversation: false }).then(() => "no error", String);
    const want = currentLocale() === "ptAO" ? "sessão desconhecida: selftest-none" : "unknown session: selftest-none";
    if (said !== want) throw new Error(`the backend said «${said}» (wanted «${want}»)`);
    return { locale: currentLocale(), said };
  });
  /* ADR-0011 C2f: o compositor do Co-Dev nasce com os textos do catálogo na língua guardada (monta-se quando o módulo
     avalia, antes do arranque), e o «/» filtra pelo texto que se vê. Abre e fecha o menu; não envia nada. */
  await step("composerTexts", () => {
    const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
    const labels = () => Array.from(document.querySelectorAll('#cc-pop [data-action="cc-do"] .cc-it-t > span')).map((e) => e.textContent ?? "");
    const want = SLASH_ACTIONS.filter((a) => a.id !== "effort").map((a) => composerText(`act_${a.id}`));
    const box = q<HTMLTextAreaElement>("#ag-input")!, kept = box.value;
    const type = (v: string) => { box.value = v; box.dispatchEvent(new Event("input", { bubbles: true })); };
    const press = (key: string) => box.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    let shown: string[], filtered: string[], walked: boolean, tag: string | null | undefined, untagged: boolean | undefined;
    try {
      type("");
      type("/");
      shown = labels();
      /* as setas: cada linha fica realçada, por ordem e à vista */
      const rows = () => [...document.querySelectorAll<HTMLElement>("#cc-pop .cc-it")];
      const n = rows().length;
      walked = n > 10;
      for (let i = 0; i < n; i++, press("ArrowDown")) {
        const r = rows(), at = r.findIndex((x) => x.classList.contains("sel")), a = r[at]?.getBoundingClientRect(), l = q("#cc-pop .cc-list")!.getBoundingClientRect();
        if (at !== i || !a || a.top < l.top - 1 || a.bottom > l.bottom + 1) walked = false;
      }
      const word = composerText("act_rewind").split(" ")[0].toLowerCase();
      type("/" + word);
      filtered = labels();
      /* Enter põe o comando na caixa como etiqueta (não corre nada); Backspace tira-a */
      press("Enter");
      tag = q("#cc-tag b")?.textContent;
      box.setSelectionRange(0, 0);
      press("Backspace");
      untagged = q("#cc-tag")?.hidden === true;
    } finally {
      if (!q("#cc-pop")?.hidden) press("Escape");
      type(kept);
    }
    const out = { locale: currentLocale(), plus: q("#cc-plus")?.title, shown: shown.length, missing: want.filter((w) => !shown.includes(w)), walked, filtered, tag, untagged, closed: q("#cc-pop")?.hidden };
    if (out.plus !== composerText("plusTitle") || out.missing.length || !walked || !filtered.includes(composerText("act_rewind")) || tag !== commandName("rewind", currentLocale()) || !untagged || !out.closed) throw new Error("composer texts: " + JSON.stringify(out));
    return out;
  });
  /* ADR-0011 C2g1: o separador Team & harness desenha os templates, os direitos e o router com os textos do catálogo, na
     língua guardada. Só abre e fecha o separador; não aplica nada. */
  // ADR-0011 C2h: the translation engine is gone — a text on the page stays as it was written (these had a pair in it), the
  // old board, which leaned on it, says its columns, buttons and refusals in the interface's language, and on macOS the
  // keys of any text or tooltip still read «⌘P» (not inside code)
  await step("noEngine", async () => {
    const loc = currentLocale(), M = BOARD_ENGINE_MESSAGES[loc], B = BOARD_MESSAGES[loc], mac = R.info.os === "macos";
    const probe = document.createElement("div");
    probe.innerHTML = '<b>Tarefas</b><i>Tasks</i><u title="Actualizar (Ctrl+P)">Ctrl+Shift+F</u><code>Ctrl+P</code>';
    document.body.appendChild(probe);
    await new Promise((r) => setTimeout(r, 50)); // the observer's turn
    const u = probe.querySelector("u")!, got = [probe.querySelector("b")!, probe.querySelector("i")!, u, probe.querySelector("code")!].map((x) => x.textContent).concat(u.title);
    probe.remove();
    const want = ["Tarefas", "Tasks", mac ? "⇧⌘F" : "Ctrl+Shift+F", "Ctrl+P", mac ? "Actualizar (⌘P)" : "Actualizar (Ctrl+P)"];
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error("a text changed after it was drawn: " + JSON.stringify({ got, want }));
    const host = document.createElement("div"), it = mkIssue({ title: "Selftest", agent: "be", sprint: 0, stage: "todo" });
    let board = "";
    try { renderBoardView(null, host); board = host.textContent ?? ""; } finally { BL.issues.splice(BL.issues.indexOf(it), 1); }
    const words = [M.stage_todo, M.stage_dev, M.stage_test, M.stage_func, M.stage_done, B.all, B.runSprint, B.delegateTo.replace("{name}", "Backend")];
    const missing = words.filter((x) => !board.includes(x));
    if (missing.length) throw new Error("old board texts: " + JSON.stringify({ loc, missing }));
    return { loc, untouched: got.length, board: words.length, keys: got[2] };
  });
  await step("featureTexts", () => {
    const loc = currentLocale(), M = { ...TEAM_MESSAGES[loc], ...TEAM_NEW_MESSAGES[loc] };
    let text = "", letters: string;
    try { openTeam(); text = document.querySelector(".page")?.textContent ?? ""; letters = [...document.querySelectorAll(".tm-agents .av")].map((x) => x.textContent).join(""); } finally { closeTab("team"); }
    const want = [M.teamOfAssistants, M.tpl_pair, M.tplD_critical, M.right_code, M.youDecide, M.harnessIntro, M.explainFirst, M.task_db, M.cap_reason, M.agent_arq, M.agentD_db, M.agentD_be, M.agentD_ops];
    const missing = want.filter((x) => !text.includes(x));
    if (missing.length || letters !== (loc === "en" ? "CABDFQPT" : "CABBFQPT")) throw new Error("feature texts: " + JSON.stringify({ loc, missing, letters }));
    /* C2g2: o separador «Co-Dev run» (as secções aparecem sempre; o conteúdo depende da conversa) */
    const R2 = { ...CODEV_RUN_MESSAGES[loc], ...CODEV_RUN_NEW_MESSAGES[loc] };
    let run = "";
    try { openCodevRun(); run = document.querySelector(".hx-run")?.textContent ?? ""; } finally { closeTab("codev-run"); }
    const wantRun = run.includes(R2.needsDesktop) ? [R2.run] : [R2.run, R2.lastTurn, R2.permissions, R2.mcpHooks, R2.refresh];
    const missingRun = wantRun.filter((x) => !run.includes(x));
    if (missingRun.length) throw new Error("run texts: " + JSON.stringify({ loc, missingRun }));
    /* C2g3: o Studio de arquitectura, vazio ou com o desenho guardado desta pasta */
    const A = ARCH_MESSAGES[loc];
    let arch = "";
    try { openArch(); arch = document.querySelector(".arch-studio")?.textContent ?? ""; } finally { closeTab("arch"); }
    const wantArch = ["⤳ " + A.connect, "＋ " + A.group, A.system, A.events, A.design, A.validation, A.target];
    const missingArch = wantArch.filter((x) => !arch.includes(x));
    if (missingArch.length) throw new Error("architecture texts: " + JSON.stringify({ loc, missingArch }));
    /* C2g4b: a moldura (o index.html traz o inglês; o arranque escreve a língua guardada) */
    const F = FRAME_MESSAGES[loc];
    const frame: readonly (readonly [string, string])[] = [["#tgl-side", F.toggleSidebar], ["#tgl-agent", F.codevPanel], ["#ag-model", F.chooseModel], ["#st-pos", F.goToLine], ["#st-bell", F.notifications]];
    const badFrame = frame.filter(([sel, t]) => document.querySelector(sel)?.getAttribute("title") !== t).map(([sel]) => sel);
    if (!document.querySelector(".cmd-center")?.textContent?.includes(F.commandCentre)) badFrame.push(".cmd-center");
    if (badFrame.length) throw new Error("frame texts: " + JSON.stringify({ loc, badFrame }));
    /* C2g4e: a barra de acções do editor e o cabeçalho do percurso */
    const B = TABS_MESSAGES[loc], file = Object.keys(workspaceStore.files)[0];
    let acts = "";
    if (file) { openPath(file); acts = document.querySelector("#breadcrumbs .ed-acts")?.textContent ?? ""; }
    const badActs = file ? [B.explain, B.hood].filter((x) => !acts.includes(x)) : [];
    if (badActs.length) throw new Error("editor action texts: " + JSON.stringify({ loc, badActs, acts }));
    /* C2g4g: os papéis nas Definições — o texto e o `aria-label`, que o motor de tradução nunca tocava */
    const roles: string[] = Object.values(CODEV_ROLE_MESSAGES[loc]);
    let labels: (string | null)[], rolesText: string;
    try {
      openSettings("models");
      const selects = [...document.querySelectorAll('.set [data-action="set-route"]')];
      labels = selects.map((x) => x.getAttribute("aria-label"));
      rolesText = document.querySelector(".page.set")?.textContent ?? "";
    } finally { closeTab("settings"); }
    if (labels.join() !== roles.join() || !roles.every((r) => rolesText.includes(r))) throw new Error("role texts: " + JSON.stringify({ loc, labels }));
    return { locale: loc, checked: want.length + wantRun.length + wantArch.length + frame.length + 1 + (file ? 2 : 0) + roles.length, roles: labels, letters };
  });
  /* ADR-0012 B6h: what the Co-Dev draws has no style attribute in its markup — each provider and assistant keeps its colour,
     the names in the pane are not cut, and a provider's original error wraps */
  await step("codevStyles", () => {
    const css = (el: Element | null | undefined, k: string) => (el ? getComputedStyle(el).getPropertyValue(k) : "missing");
    const none = "rgba(0, 0, 0, 0)";
    const colours = (root: Element | null) => [...(root?.querySelectorAll(".pdot:not(.off)[data-sty-bg]") ?? [])].map((d) => css(d, "background-color"));
    let settings: string[];
    try { openSettings("models"); settings = colours(document.querySelector(".page.set")); } finally { closeTab("settings"); }
    renderCodevPane();
    const pane = colours(document.querySelector("#pane-codev"));
    const err = document.createElement("div"); document.body.appendChild(err);
    err.innerHTML = providerErrorHtml("HTTP 401 invalid x-api-key", "claude");
    const error = { wrap: css(err.querySelector(".cd-raw"), "white-space-collapse"), gap: css(err.querySelector("details"), "margin-top"), inline: err.querySelectorAll("[style]").length };
    err.remove();
    const out = { settings: settings.length, pane: pane.length, distinct: new Set(pane).size, error };
    if (!settings.length || !pane.length || [...settings, ...pane].some((c) => c === none || c === "missing") || out.distinct < 3 || error.wrap !== "preserve" || error.gap !== "8px" || error.inline) throw new Error("codevStyles: " + JSON.stringify({ ...out, colours: [settings, pane] }));
    return out;
  });
  /* ADR-0012 B6i: the visualizer draws no style attribute in its markup — at the last step the progress bar is full, its marks
     are spread along it, and the line that ran most has the longest bar */
  await step("visualizerStyles", () => {
    vizOpen(VZS.grow[1], VZS.grow[0]);
    try {
      const px = (sel: string, k: "width" | "left") => [...document.querySelectorAll("#viz " + sel)].map((e) => e.getBoundingClientRect()[k]);
      const start = px(".vz-prog>i", "width")[0];
      vzGo(VZ.res!.steps.length - 1);
      const whole = px(".vz-prog", "width")[0], done = px(".vz-prog>i", "width")[0], marks = px(".vz-prog b", "left"), hits = px(".vh i", "width");
      const bare = [...document.querySelectorAll("#viz [style]")].filter((e) => ![...e.attributes].some((a) => a.name.startsWith("data-sty-"))).length;
      const out = { start, whole, done, marks: new Set(marks.map(Math.round)).size, hits: [Math.min(...hits), Math.max(...hits)], bare };
      if (start !== 0 || !(whole > 50) || Math.abs(whole - done) > 1 || out.marks < 2 || !(out.hits[1] > out.hits[0]) || bare) throw new Error("visualizerStyles: " + JSON.stringify(out));
      return out;
    } finally { vizClose(); }
  });
  await step("exec", async () => (await sh("sh", ["-c", "echo ok"], { cwd: R.info.home })).stdout.trim());
  // Painel inferior real (features/panel): tarefa num PTY com código de saída e UTF-8,
  // shell interactiva num pseudo-terminal (/dev/pts), integração de shell (cwd + comando
  // falhado) e o scan do Problems sobre a pasta aberta.
  if (R.term) await step("panel", async () => {
    const I = () => R.term!.inspect();
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const taskExit = await R.term!.runTask("printf 'pty-ok \\303\\247\\303\\251\\n'; exit 3", { label: "selftest-task" });
    const task = I().terminals.find(t => t.label === "selftest-task");
    // o xterm processa as escritas de forma assíncrona: espera que o texto chegue ao buffer
    if (task) await wait(() => I().text(task.id).includes("finished"), 5000);
    const taskText = task ? I().text(task.id) : "";
    const id = I().create(R.info.home);
    const prompt = await wait(() => /[$#%>] ?$/m.test(I().text(id)), 10000);
    I().write(id, "cd /tmp && false\r");
    const failure = await wait(() => I().failures.some(f => f.command.includes("false")), 10000);
    const cwd = await wait(() => I().terminals.find(t => t.id === id)?.cwd === "/tmp", 5000);
    I().write(id, "printf 'tty:%s\\n' \"$(tty)\"\r");
    const pts = await wait(() => /tty:\/dev\/pts\//.test(I().text(id)), 10000);
    const meta = I().terminals.find(t => t.id === id);
    I().kill(id);
    const scanned = R.root ? await wait(() => I().scanned && !I().scanning, 240000) : false;
    return { taskExit, taskUtf8: taskText.includes("pty-ok çé"), taskText: taskText.split("\n").slice(0, 4), prompt, ttyIsPts: pts, failureRecorded: failure, cwdTracked: cwd, shell: meta?.shell, scanned, problems: I().problems, diagnostics: diagnostics().map(d => `${d.sev} ${d.p}:${d.line} ${d.msg}`).slice(0, 6) };
  });
  /* ADR-0012 B7: the terminal keeps its colours with `style-src 'self'` — a cell's own RGB (xterm writes it as a style
     attribute), a colour of the theme and the scroll bar's (xterm makes `<style>` elements for them) */
  if (R.term) await step("terminalStyles", async () => {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    await R.term!.runTask("printf '\\033[38;2;10;200;30mRGBCELL\\033[0m \\033[31mREDCELL\\033[0m\\n'", { label: "selftest-colours" });
    const id = R.term!.inspect().terminals.find((t) => t.label === "selftest-colours")?.id;
    const pane = () => document.querySelector<HTMLElement>(`.xt-pane[data-id="${id}"]`);
    const cell = (text: string) => [...(pane()?.querySelectorAll<HTMLElement>(".xterm-rows span") ?? [])].find((e) => e.textContent?.includes(text) && !e.textContent.includes("printf"));
    await wait(() => !!cell("RGBCELL") && !!cell("REDCELL"), 8000);
    const css = (e: Element | null | undefined, k: string) => (e ? getComputedStyle(e).getPropertyValue(k) : "missing");
    const out = { rgb: css(cell("RGBCELL"), "color"), red: css(cell("REDCELL"), "color"), rows: css(pane()?.querySelector(".xterm-rows"), "color"), cell: css(cell("RGBCELL"), "display"),
      slider: css(pane()?.querySelector(".xterm-scrollable-element > .scrollbar > .slider"), "background-color"), blocks: pane()?.querySelectorAll("style").length,
      /* the last column stays inside the pane, beside the list of terminals too */
      over: Math.max(...[...document.querySelectorAll<HTMLElement>(".xt-pane:not(.xt-hide)")].map((p) => p.querySelector(".xterm-screen")!.getBoundingClientRect().right - p.getBoundingClientRect().right)) };
    const none = ["missing", "rgba(0, 0, 0, 0)"];
    if (out.rgb !== "rgb(10, 200, 30)" || none.includes(out.red) || out.red === out.rows || out.cell !== "inline-block" || none.includes(out.slider) || out.blocks || !(out.over <= 0)) throw new Error("terminalStyles: " + JSON.stringify(out));
    return out;
  });
  /* the optional «VS Code escuro» theme reaches a terminal that is already open, and leaving it puts the colours back */
  if (R.term) await step("themeVscode", async () => {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const { setTheme, THEMES } = await import("../../features/theme");
    const before = layoutStore.theme;
    await R.term!.runTask("printf '\\033[31mVRED\\033[0m \\033[32mVGREEN\\033[0m \\033[34mVBLUE\\033[0m \\033[33mVYELLOW\\033[0m\\n'", { label: "selftest-theme" });
    const id = R.term!.inspect().terminals.find((t) => t.label === "selftest-theme")?.id;
    const cells = (): Record<string, string> => Object.fromEntries([...document.querySelectorAll<HTMLElement>(`.xt-pane[data-id="${id}"] .xterm-rows span`)].filter((e) => /^V[A-Z]+$/.test(e.textContent ?? "")).map((e) => [e.textContent!, getComputedStyle(e).color]));
    await wait(() => Object.keys(cells()).length === 4, 8000);
    const own = cells(), t = THEMES["VS Code escuro"], rgb = (h: string) => `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(", ")})`;
    const want = { VRED: rgb(t["--red"]), VGREEN: rgb(t["--green"]), VBLUE: rgb(t["--blue"]), VYELLOW: rgb(t["--yellow"]) };
    const is = (c: Record<string, string>) => Object.entries(c).every(([k, v]) => cells()[k] === v);
    try {
      setTheme("VS Code escuro");
      const applied = await wait(() => is(want), 5000), got = cells();
      const ground = getComputedStyle(document.querySelector(`.xt-pane[data-id="${id}"] .xterm-scrollable-element`)!).backgroundColor;
      setTheme(before);
      const back = Object.keys(own).length === 4 && await wait(() => is(own), 5000);
      if (!applied || !back || ground !== rgb(t["--bg-panel"])) throw new Error("themeVscode: " + JSON.stringify({ applied, back, ground, want, got, own }));
      return { applied, back, ground, got };
    } finally { setTheme(before); }
  });
  // Caminho de streaming real (sem ferramentas): confirma entrega incremental de tokens via
  // assistant_chat_stream. Sem pasta aberta corre em mode="study" (exercita a política de tutor).
  await step("llmStream", async () => {
    const lens: number[] = [];
    let last = "";
    const r = await desktopSample("Responde apenas com: streaming ok.", { onText: ({ text }) => { lens.push(text.length); last = text; } });
    const grew = lens.length > 1 && lens[lens.length - 1] > lens[0];
    return { provider: r.provider, mode: R.root ? "project" : "study", chunks: lens.length, incremental: grew, finalLen: (r.text || last).length };
  }).then(() => { if (String(rep.steps.llmStream).startsWith("FAIL")) rep.steps.llmStream = "skipped — no model reachable: " + String(rep.steps.llmStream).slice(6, 120); });
  // Cancelamento a meio: aborta ao primeiro token e confirma que assistant_cancel interrompe.
  await step("llmCancel", async () => {
    const ac = new AbortController();
    let chunks = 0;
    try {
      await desktopSample("Escreve um parágrafo longo sobre Scrum e XP.", { signal: ac.signal, onText: () => { chunks++; if (chunks === 1) ac.abort(); } });
      return { cancelled: false, chunks };
    } catch (e) { return { cancelled: e === STOP || /abort|stop|cancel/i.test(String((e as Error) && (e as Error).message || e)), chunks }; }
  }).then(() => { if (String(rep.steps.llmCancel).startsWith("FAIL")) rep.steps.llmCancel = "skipped — no model reachable: " + String(rep.steps.llmCancel).slice(6, 120); });
  // Config real de providers: flags honestas (list_providers) + round-trip de get/save_providers_config.
  // A ESCRITA aqui grava uma chave-sonda descartável — este passo só deve correr com HOME apontado a um
  // dir temporário (DXTUTOR_SELFTEST headless), nunca no providers.json real do utilizador.
  await step("providers", async () => {
    const caps = ctx.provCaps().map(c => ({ id: c.id, available: c.available, streaming: c.streaming, cancel: c.cancel }));
    const before = await providers.getConfig();
    // As chaves vêm mascaradas (nunca atravessam o IPC). Com uma chave OpenAI real já guardada não
    // há como a repor depois da sonda — não se escreve; o passo só corre a sério com HOME temporário.
    const leak = [before.anthropicKey, before.openaiKey, before.geminiKey].some(k => k && !/^•+$/.test(k));
    if (before.openaiKey) return { caps, skipped: "openai key already saved", masked: !leak };
    await providers.saveConfig({ ...before, openaiKey: "sk-selftest-probe" });
    const after = await providers.getConfig();
    const saved = !!after.openaiKey && after.openaiKey !== "sk-selftest-probe", keptOthers = after.anthropicKey === before.anthropicKey;
    // Restaura a config original (openaiKey vazia) — o passo é net-zero: nunca deixa a sonda gravada.
    await providers.saveConfig(before);
    const restored = await providers.getConfig();
    return { caps, saved, masked: !leak, keptOthers, restored: !restored.openaiKey };
  });
  if (R.root) {
    await step("open", () => ({ root: R.root, git: R.git, branch: gitStore.branch, commits: GIT.order.length, files: Object.keys(R.disk).length }));
    /* the self-test never touches the person's own dev app (2026-12-22): every unbundled `target/debug` run shared one
       WebKit store, and a run left its temporary folder as the folder to reopen. This window's store is in memory only,
       and it starts empty: the recent folders are this run's alone. `scripts/selftest.sh` reads the person's stores
       before and after the run (`selftest-store.py`) and fails this step when a watched value changed */
    await step("webStore", () => {
      const recent = LS.get<string[]>("dx-recent", []);
      if (R.info.webStore !== "ephemeral") throw new Error(`the web store is ${R.info.webStore ?? "unknown"}, not ephemeral: this run writes the dev app's localStorage`);
      if (recent.length !== 1 || recent[0] !== R.root) throw new Error(`the store did not start empty: dx-recent has ${recent.length} folder(s) ${JSON.stringify(recent.slice(0, 3))}`);
      if (LS.get("dx-last-folder", "") !== R.root) throw new Error("dx-last-folder is not this run's folder");
      return { webStore: R.info.webStore, recent: recent.length };
    });
    /* the same for the Project base and the other local data (worktrees, plans, builds): the run has its own folder
       (`DXTUTOR_DATA_DIR`, set by `scripts/selftest.sh`), so it never migrates the person's base to a newer schema nor
       fills it with its temporary projects (2026-12-22: a newer branch's run left it at a schema an older app refuses).
       `selftest-store.py` checks the person's base from outside, before and after */
    /* the settings too (the model policy, the language-server overrides and trust, the agent's settings): the run's own
       folder (`DXTUTOR_CONFIG_DIR`); `selftest-store.py` checks the person's config files from outside */
    await step("configDir", () => {
      const dir = R.info.configDir ?? "";
      if (!R.info.configDirFromEnv || !dir) throw new Error(`the config folder is the app's default (${dir || "unknown"}): this run writes the person's settings`);
      if (dir === R.info.dataDir) throw new Error("the config folder is the data folder");
      return { own: true };
    });
    /* the OS keychain too: the run's own service (`DXTUTOR_KEYCHAIN_SERVICE`, emptied by `selftest.sh` at the end) and its
       own providers.json (`DXTUTOR_PROVIDERS_CONFIG`: a key in the person's file would otherwise move into the run's
       service and be lost with it). The person's model keys are not seen: a model step reaches only a local model */
    await step("keychain", async () => {
      const svc = R.info.keychainService ?? "";
      if (!svc.startsWith("dxtutor-selftest")) throw new Error(`the keychain service is «${svc || "unknown"}», not the run's own: this run reads and writes the person's keys`);
      if (!R.info.providersConfigFromEnv) throw new Error("providers.json is the person's: a key there would move into the run's keychain service");
      // a key saved in the settings is still there on the next read (on macOS it went to a store that kept nothing)
      const pc = providersClient();
      const before = await pc.getConfig();
      await pc.saveConfig({ ...before, geminiKey: "selftest-not-a-key" });
      const kept = (await pc.getConfig()).geminiKey !== "";
      await pc.saveConfig({ ...before, geminiKey: "" });
      const gone = (await pc.getConfig()).geminiKey === "";
      if (!kept || !gone) throw new Error("model key: " + JSON.stringify({ kept, gone }));
      return { own: true, kept, gone };
    });
    /* o HOME da corrida (scripts/selftest.sh): o ~/.config/dxtutor (sessões, confiança, MCP, permissões, plugins), a cache
       da integração da shell e o que as ferramentas guardam no HOME são os da corrida, não os da pessoa; as ferramentas
       (cargo, go, nvm, ~/.local/bin) continuam a ver-se por ligações, e o keychain pelo Library/Keychains ligado */
    await step("home", async () => {
      if (!R.info.homeFromEnv) throw new Error("the app's HOME is the person's: this run writes ~/.config/dxtutor and the other files there");
      const out = (await sh("sh", ["-c", 'printf "%s\\n%s\\n%s" "$HOME" "$(git config --global user.email)" "$(command -v cargo >/dev/null && echo cargo)"'])).stdout.split("\n");
      const [home, email, cargo] = out;
      if (!home || home !== R.info.home) throw new Error(`a command run by the app sees HOME=${home}, not the run's (${R.info.home})`);
      if (!email) throw new Error("no git identity in the run's HOME: the steps that commit would fail");
      return { own: true, gitIdentity: email, cargo: cargo === "cargo" };
    });
    await step("dataDir", async () => {
      const dir = R.info.dataDir ?? "";
      if (!R.info.dataDirFromEnv || !dir) throw new Error(`the local data folder is the app's default (${dir || "unknown"}): this run writes the person's Project base`);
      await projectClient().load(R.root as string);
      const base = (await sh("sh", ["-c", 'test -f "$1/board.sqlite3" && echo yes || echo no', "_", dir])).stdout.trim();
      if (base !== "yes") throw new Error(`the Project base is not in ${dir}`);
      return { own: true, base: "board.sqlite3" };
    });
    await step("autosave", async () => { writeFile(workspaceStore.root + "notes/selftest.txt", "written by the IDE\n"); flushSave(); await idle(); return (await sh("cat", ["notes/selftest.txt"])).stdout.trim(); });
    await step("commit", async () => { const c = commit("test: commit from the desktop IDE"); await idle(); await idle(); return { virtual: !!c, head: (await git("log", "-1", "--format=%s")).stdout.trim(), graph: GIT.order.length }; });
    await step("gitflow", async () => {
      const b = gfStart("feature", "selftest-flow"); await idle();
      writeFile(workspaceStore.root + "notes/flow.txt", "x\n"); flushSave(); commit("feat: flow"); await idle();
      gfFinish(b); await idle(); await idle();
      // ADR-0012: the checkouts, the tag and the branch deletion go through git_* — a release proves the tag
      const rel = gfStart("release", "9.9.9"); await idle();
      writeFile(workspaceStore.root + "notes/release.txt", "r\n"); flushSave(); commit("chore: release 9.9.9"); await idle();
      gfFinish(rel); await idle(); await idle(); await idle();
      const branch = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim();
      const branches = (await git("branch", "--format=%(refname:short)")).stdout.trim().split("\n");
      const relTag = "v" + rel.split("/")[1]; // the gitflow slug: release/9-9-9 → v9-9-9
      const tag = (await git("cat-file", "-t", relTag)).stdout.trim();
      if (branch !== "develop") throw new Error(`gitflow ended on ${branch}, not develop`);
      if (branches.includes(b) || branches.includes(rel)) throw new Error(`a finished gitflow branch stayed: ${branches.join(", ")}`);
      if (tag !== "tag") throw new Error(`the release tag ${relTag} is not an annotated tag (${tag || "missing"})`);
      return { branch, branches, tag: relTag, flowFile: !!workspaceStore.files[workspaceStore.root + "notes/flow.txt"] };
    });
    // feature `checkpoint` (migrada de app.ts para features/checkpoint.ts nesta sessão):
    // checkpoint/restoreCkpt tiram e repõem uma fotografia de FS+GIT+BRANCH; gfAsk propõe
    // (ou recusa propor) fechar um ramo gitflow dependendo de haver alterações por commitar.
    // Testa os dois ramos de gfAsk via MODE="auto" (bypassa o diálogo interactivo ask()).
    await step("checkpoint", async () => {
      const errBefore = R.errors.length;
      const key = workspaceStore.root + "notes/ckpt-probe.txt";
      const filesBefore = Object.keys(workspaceStore.files).length, branchBefore = gitStore.branch;
      const id = checkpoint("probe");
      writeFile(key, "mutated after checkpoint\n"); flushSave(); await idle();
      const mutated = !!workspaceStore.files[key];
      restoreCkpt(id, true);
      const restored = !workspaceStore.files[key] && Object.keys(workspaceStore.files).length === filesBefore && gitStore.branch === branchBefore;

      gfStart("feature", "ckpt-ask-finish"); await idle();
      // `commit` (v2, real-git-aware via bridge) — não `commitGit` (v4, só simula o DAG em
      // memória): gfFinish faz merge/checkout REAIS, por isso o commit que o antecede tem
      // de ser real também, senão o ramo "finalizado" nunca existiu de facto no git.
      writeFile(workspaceStore.root + "notes/ckpt-ask-finish.txt", "y\n"); flushSave(); commit("feat: ckpt ask finish"); await idle(); await idle();
      const modeBefore = agentStore.mode; agentStore.mode = "auto";
      const hostFinish = document.createElement("div");
      await gfAsk(hostFinish, { files: new Set() });
      await idle(); await idle();
      const finishedViaAsk = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim() === "develop" && /develop/.test(hostFinish.innerHTML);
      agentStore.mode = modeBefore;

      gfStart("feature", "ckpt-ask-open"); await idle();
      writeFile(workspaceStore.root + "notes/ckpt-ask-open.txt", "z\n"); flushSave(); await idle();
      const hostOpen = document.createElement("div");
      await gfAsk(hostOpen, { files: new Set([workspaceStore.root + "notes/ckpt-ask-open.txt"]) });
      const stayedOpen = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim() === "feature/ckpt-ask-open" && /fica aberto/.test(hostOpen.innerHTML);
      checkout("develop"); await idle();

      return { id, mutated, restored, finishedViaAsk, stayedOpen, errBefore, errAfter: R.errors.length };
    });
    // feature `graph` (migrada de app.ts para features/graph.ts nesta sessão): o renderer
    // puro da tab `graph` (VIEW.graph) desenha um nó por commit do grafo real.
    // r23 F3 (UI-SCM-10): staging de parte de um ficheiro contra o git real — dois hunks, só um entra no stage pelo
    // pane, e o commit do IDE leva só esse (o índice manda); o outro fica por commitar.
    await step("hunks", async () => {
      const rel = "notes/hunks.txt", key = workspaceStore.root + rel, body = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n") + "\n";
      writeFile(key, body); flushSave(); await idle();
      commit("test: hunks base"); await idle(); await idle();
      writeFile(key, body.replace("line 2\n", "line two\n").replace("line 28\n", "line twenty-eight\n")); flushSave(); await idle();
      await hunks.toggle(rel);
      const e = hunks.entry(rel);
      const before = e?.unstaged?.hunks.length ?? -1;
      const first = e?.unstaged?.hunks[0]?.id;
      if (first) await hunks.stage(rel, first);
      const staged = hunks.entry(rel)?.staged?.hunks.length ?? -1, left = hunks.entry(rel)?.unstaged?.hunks.length ?? -1;
      commit("fix: only line two"); await idle(); await idle();
      const head = (await git("show", "HEAD:" + (R.prefix || "") + rel)).stdout;
      const still = (await git("diff", "--name-only")).stdout.includes(rel);
      await hunks.toggle(rel);
      return { before, staged, left, committedOnlyThatHunk: head.includes("line two\n") && head.includes("line 28\n"), otherHunkStillUncommitted: still };
    });
    // r23 F3 (UI-SCM-12): o undo contra o git real — um commit pelo IDE tira a fotografia antes; desfazê-lo passa pelo
    // diálogo de aprovação (com os comandos exactos), repõe o HEAD e fica no registo de auditoria.
    /* ADR-0018 G4: o commit que partiu um teste. Um ramo com quatro commits (o terceiro parte o teste) e a procura pela
       janela: o formulário, a aprovação com os comandos exactos, a resposta e a auditoria. A pasta aberta fica igual e
       não sobra nenhuma worktree. */
    await step("bisect", async () => {
      const root = R.root as string, branch = "selftest-bisect", dir = "bisect-self";
      const run = async (s: string) => { const r = await sh("sh", ["-c", s], { cwd: root }); if (r.code) throw new Error(r.stderr || s); return r.stdout.trim(); };
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 50)); return f(); };
      const files = `mkdir -p ${dir}/tests && : > ${dir}/tests/__init__.py && : > ${dir}/requirements.txt && printf 'import unittest\nfrom n import N\n\n\nclass T(unittest.TestCase):\n    def test_n(self):\n        self.assertLess(N, 2)\n' > ${dir}/test_n.py`;
      const list = async () => (await git("worktree", "list")).stdout.trim().split("\n").length;
      const trees = await list();
      try {
        await run(`W=$(mktemp -d) && git worktree add -q -b ${branch} "$W/w" && (cd "$W/w" && ${files} && for i in 0 1 2 3; do echo "N = $i" > ${dir}/n.py; git add ${dir} && git -c user.name=Selftest -c user.email=selftest@example.com commit -q -m "n $i" || exit 1; done) && git worktree remove "$W/w"`);
        await run(`${files} && echo 'N = 3' > ${dir}/n.py`);
        const before = await run("git status --porcelain=v2 --branch");
        await bisect.open();
        const host = () => document.querySelector(".bs") as HTMLElement | null;
        const put = (id: string, v: string) => { const el = document.getElementById(id) as HTMLInputElement; el.value = v; el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); };
        const form = await wait(() => !!host()?.querySelector(`#bs-runner option[value="unittest:${dir}"]`), 15000);
        put("bs-good", `${branch}~3`); put("bs-bad", branch); put("bs-runner", `unittest:${dir}`);
        (host()?.querySelector('[data-action="gx-bs-run"]') as HTMLElement | null)?.click();
        const dialog = await wait(() => !!document.querySelector("#approval .appr-cmd"), 10000);
        const shown = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
        (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
        await wait(() => bisect.state().busy === null, 60000);
        const s = bisect.state(), want = await run(`git rev-parse ${branch}~1`);
        const rows = await projectClient().audit(root, null) as Array<{ tool: string | null; call: string | null; outcome: string | null }>;
        const out = {
          form, dialog, command: shown.includes("git bisect start ") && shown.includes("git worktree add --detach"),
          found: s.search?.outcome?.commits[0]?.sha === want, tested: s.search?.tried.length ?? 0, error: s.error,
          answer: host()?.querySelector(".bs-found .gx-subj")?.textContent ?? "",
          audited: rows.filter(r => r.tool === "scm" && r.call === "git.bisect").map(r => r.outcome),
          untouched: before === await run("git status --porcelain=v2 --branch"), worktrees: await list() - trees,
        };
        closeTab("git-bisect");
        if (!out.form || !out.dialog || !out.command || !out.found || out.answer !== "n 2" || !out.audited.includes("ok") || !out.untouched || out.worktrees !== 0) throw new Error("bisect: " + JSON.stringify(out));
        return out;
      } finally { await sh("sh", ["-c", `rm -r ${dir}; git branch -D ${branch}`], { cwd: root }); }
    });
    await step("undo", async () => {
      const key = workspaceStore.root + "notes/undo.txt";
      const headBefore = (await git("rev-parse", "HEAD")).stdout.trim();
      writeFile(key, "undo me\n"); flushSave(); await idle();
      commit("test: to be undone"); await idle(); await idle();
      await undo.refresh();
      const snap = undo.entries()[0];
      const headAfterCommit = (await git("rev-parse", "HEAD")).stdout.trim();
      /* ADR-0013 S6.3: um ficheiro NÃO seguido (escrito à mão no disco, fora do editor) antes do undo — a fotografia que
         o undo tira antes de repor guarda-o, e o plano dessa fotografia repõe-no com um `git restore` */
      const loose = "notes/untracked-s63.txt";
      await sh("sh", ["-c", `mkdir -p notes && printf 'my work, never added\\n' > '${loose}'`], { cwd: R.root as string });
      const p = undo.undo(snap?.id ?? -1);
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 50)); return f(); };
      const dialog = await wait(() => !!document.querySelector("#approval .appr-cmd"), 5000);
      const shown = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      const ok = await p; await idle();
      const headNow = (await git("rev-parse", "HEAD")).stdout.trim();
      const rows = await projectClient().audit(R.root as string, null) as Array<{ origin: string; tool: string | null; call: string | null; outcome: string | null }>;
      const audited = rows.filter((r) => r.origin === "ide" && r.tool === "scm" && r.call === "git.undo").map((r) => r.outcome);
      await undo.refresh();
      const kept = undo.entries()[0];
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<{ display: string }>;
      const keptPlan = kept ? await inv("git_undo_plan", { root: R.root, id: kept.id }) : null;
      const stillThere = (await sh("sh", ["-c", `cat '${loose}' 2>/dev/null; true`], { cwd: R.root as string })).stdout;
      await sh("rm", ["-f", loose], { cwd: R.root as string });
      delete workspaceStore.files[key]; flushSave(); await idle();
      const untracked = { kept: kept?.untrackedFiles ?? null, stillThere: stillThere.includes("my work"), restoresIt: !!keptPlan?.display.includes(`git restore --source=`) && !!keptPlan?.display.includes(loose) };
      if (!untracked.kept?.includes(loose) || !untracked.stillThere || !untracked.restoresIt) throw new Error("undo (untracked, S6.3): " + JSON.stringify(untracked));
      return { snapLabel: snap?.label ?? null, committed: headAfterCommit !== headBefore, dialog, showsCommands: /git (symbolic-ref|update-ref|read-tree)/.test(shown), ok, headRestored: headNow === headBefore, audited, untracked };
    });
    // r23 F3 (UI-SCM-13): um merge com conflito pelo IDE já não é abortado — abre o separador do merge a três com a
    // base, a nossa e a deles; resolver escreve e faz stage; concluir corre a verificação do projecto e, aprovado no
    // diálogo, faz o commit do merge (auditado).
    await step("merge3", async () => {
      const start = gitStore.branch, rel = "notes/merge3.txt", key = workspaceStore.root + rel;
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 50)); return f(); };
      writeFile(key, "one\ntwo\nthree\n"); flushSave(); await idle(); commit("test: merge3 base"); await idle(); await idle();
      checkout("selftest/merge3", true); await idle();
      writeFile(key, "one\nTWO from the branch\nthree\n"); flushSave(); await idle(); commit("test: merge3 branch"); await idle(); await idle();
      checkout(start); await idle();
      writeFile(key, "one\ntwo on " + start + "\nthree\n"); flushSave(); await idle(); commit("test: merge3 here"); await idle(); await idle();
      gitMerge("selftest/merge3"); await idle();
      const opened = await wait(() => !!merge3.state().merge?.merging && !!merge3.state().stages[rel], 8000);
      const s3 = merge3.state().stages[rel];
      merge3.take(rel, "both");
      await merge3.resolve(rel);
      const resolved = merge3.state().merge?.conflicts.length === 0;
      const p = merge3.complete();
      const dialog = await wait(() => !!document.querySelector("#approval .appr-cmd"), 120000);
      const cmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      const done = await p; await idle();
      const parents = (await git("log", "-1", "--format=%P")).stdout.trim().split(" ").length;
      const content = (await git("show", "HEAD:" + (R.prefix || "") + rel)).stdout;
      await git("branch", "-D", "selftest/merge3"); delete workspaceStore.files[key]; flushSave(); await idle();
      return { opened, threeSides: !!(s3?.base && s3?.ours && s3?.theirs), resolved, dialog, cmd, done, mergeCommit: parents === 2, bothKept: /TWO from the branch/.test(content) && content.includes("two on " + start), check: merge3.state().check };
    });
    // ADR-0018 G3: a branch label dropped on the current branch merges it, and the current one dropped on a branch that
    // went on is rebased onto it — each only after its command is approved, and audited
    await step("branchDrop", async () => {
      const wait = async (f: () => boolean, ms = 10000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 50)); return f(); };
      const start = gitStore.branch, side = "selftest/drop", mine = "selftest/drop-mine", names = ["notes/drop-a.txt", "notes/drop-b.txt", "notes/drop-c.txt"];
      const save = async (rel: string, m: string) => { writeFile(workspaceStore.root + rel, rel + "\n"); flushSave(); await idle(); commit(m); await idle(); await idle(); };
      const host = document.createElement("div");
      document.body.appendChild(host);
      const drop = async (from: string, to: string, pick: number) => {
        renderGraphView(null, host); await graphScreen.load();
        const at = (b: string) => host.querySelector(`.gl-side [data-action="graph:branch"][data-on="${b}"]`);
        if (!(await wait(() => !!at(from) && !!at(to)))) throw new Error(`no labels for ${from} and ${to}`);
        const data = new Map<string, string>(), dt = { get types() { return [...data.keys()]; }, setData: (k: string, v: string) => data.set(k, v), getData: (k: string) => data.get(k) ?? "" };
        const fire = (el: Element, type: string) => el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: dt }));
        fire(at(from)!, "dragstart"); fire(at(to)!, "dragover"); fire(at(to)!, "drop");
        await wait(() => document.querySelectorAll("#pal-list .pi").length === 2);
        const row = document.querySelectorAll<HTMLElement>("#pal-list .pi")[pick], label = row?.querySelector("span")?.textContent ?? "";
        row?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); row?.click();
        return label;
      };
      const approve = async () => {
        await wait(() => !!document.querySelector("#approval .appr-cmd"));
        const cmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
        document.querySelector<HTMLElement>("#approval #appr-ok")?.click();
        return cmd;
      };
      const head = async (...a: string[]) => (await git("log", "-1", ...a)).stdout.trim();
      try {
        // a rebase refuses uncommitted changes, and the steps before leave some (`merge3` deletes its file)
        await git("commit", "-qam", "test: what the steps before left"); await ctx.reloadDisk(); await idle();
        checkout(side, true); await idle(); await save(names[0], "test: drop side");
        checkout(start); await idle();
        const mergeRow = await drop(side, start, 0), mergeCmd = await approve();
        const merged = await wait(() => !gitExtras.busy() && GIT.order.some((h) => GIT.c[h].m.startsWith(`Merge ${side} into`)));
        const parents = (await head("--format=%P")).split(" ").length;
        // the branch of the rebase: one commit of its own, and a base that went on
        checkout(mine, true); await idle(); await save(names[1], "test: drop mine");
        checkout(start); await idle(); await save(names[2], "test: drop base went on");
        checkout(mine); await idle();
        const rebaseRow = await drop(mine, start, 0);
        await wait(() => !!gitExtras.state().rebase?.plan);
        const behind = gitExtras.state().rebase?.plan?.behind, run = gitExtras.runRebase(), rebaseCmd = await approve();
        await run; await idle();
        const below = (await git("rev-parse", "HEAD~1")).stdout.trim() === (await git("rev-parse", start)).stdout.trim();
        const rows = await projectClient().audit(R.root as string, null) as Array<{ tool: string | null; call: string | null; outcome: string | null }>;
        const audited = rows.filter((r) => r.tool === "scm" && (r.call === "git.merge" || r.call === "git.rebase")).map((r) => `${r.call}:${r.outcome}`);
        const out = { mergeRow, mergeCmd, merged, parents, rebaseRow, behind, rebaseCmd, below, top: await head("--format=%s"), audited };
        if (!merged || parents !== 2 || !below || behind !== 1 || !audited.includes("git.merge:ok") || !audited.includes("git.rebase:ok")) throw new Error("branch drop: " + JSON.stringify(out));
        return out;
      } finally {
        host.remove();
        checkout(start); await idle();
        await git("branch", "-D", side, mine);
        names.forEach((n) => delete workspaceStore.files[workspaceStore.root + n]); flushSave(); await idle();
      }
    });
    // r23 F3: push para um remoto local (bare) pelo diálogo de aprovação — o comando exacto, o ramo chega lá, auditado.
    await step("sync", async () => {
      const remoteDir = (await sh("mktemp", ["-d"], { cwd: R.info.home })).stdout.trim() + "/remote.git";
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 50)); return f(); };
      await sh("git", ["init", "-q", "--bare", remoteDir], { cwd: R.info.home });
      await git("remote", "add", "selftest-origin", remoteDir);
      try {
        const p = sync.run("push");
        const dialog = await wait(() => !!document.querySelector("#approval .appr-cmd"), 10000);
        const cmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
        (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
        const ok = await p;
        const there = (await sh("git", ["--git-dir", remoteDir, "rev-parse", "--verify", "refs/heads/" + gitStore.branch], { cwd: R.info.home })).stdout.trim();
        const here = (await git("rev-parse", "HEAD")).stdout.trim();
        const rows = await projectClient().audit(R.root as string, null) as Array<{ origin: string; tool: string | null; call: string | null; outcome: string | null }>;
        return { dialog, cmd, ok, arrived: there === here, audited: rows.filter((r) => r.tool === "scm" && r.call === "git.push").map((r) => r.outcome) };
      } finally {
        await git("branch", "--unset-upstream").catch(() => undefined);
        await git("remote", "remove", "selftest-origin");
        await sh("rm", ["-rf", remoteDir.replace(/\/remote\.git$/, "")], { cwd: R.info.home });
      }
    });
    // r23 F3 (UI-SCM-14): o Launchpad sobre o gh real (com o HOME do auto-teste não há sessão): diz-o e não lista PRs.
    await step("launchpad", async () => {
      await launchpad.load();
      const st = launchpad.state();
      return { installed: st.status?.installed ?? null, signedIn: st.status?.signedIn ?? null, listed: st.review === null ? "nothing" : st.review.length, error: st.error };
    });
    // r23 F3 (UI-SCM-09): o ciclo de vida do commit — um resultado de testes gravado no HEAD real (o backend decide o
    // commit), lido de volta no grafo; o gh sem sessão diz-o; os ambientes «não ligados». Nada inventado.
    await step("lifecycle", async () => {
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const recorded = await inv("test_results_record", { root: R.root, run: { runner: "selftest", command: "true", passed: 3, failed: 0, ignored: 1 } });
      const head = (await git("rev-parse", "--short=7", "HEAD")).stdout.trim();
      await graphScreen.lifecycleOf(head);
      const e = graphScreen.state().lifecycle[head];
      const back = await inv("test_results_for", { root: R.root, shas: [head] }) as Array<{ runner: string; passed: number }>;
      return { recorded, readBack: back.some((r) => r.runner === "selftest" && r.passed === 3), testsInGraph: !!e?.tests?.some((t) => t.runner === "selftest"), gh: e?.ghMissing ?? "ok" };
    });
    // r23 F3 (UI-SCM-14/11): o Commit Composer contra o git real — dois temas viram dois commits só com os seus
    // ficheiros; com as lanes ligadas (experimental), um rascunho vai para o develop sem checkout e o HEAD fica.
    await step("composer", async () => {
      const head0 = (await git("rev-parse", "HEAD")).stdout.trim(), br = gitStore.branch;
      writeFile(workspaceStore.root + "src/cp_mod.rs", "pub fn cp() {}\n"); writeFile(workspaceStore.root + "docs/cp.md", "# cp\n"); flushSave(); await idle();
      await composer.load();
      const drafts = composer.state().drafts;
      drafts.forEach((d) => composer.setMessage(d.id, d.files.some((f) => f.endsWith(".md")) ? "docs: composer selftest" : "feat(src): composer selftest"));
      const made = await composer.commitAll(); await idle();
      const subjects = (await git("log", "-2", "--format=%s")).stdout.trim().split("\n");
      const files = (await git("show", "--name-only", "--format=", "HEAD")).stdout.trim();
      setLanes(true);
      let lane = "skipped", headStayed = false;
      try {
        const target = Object.keys(GIT.refs).find((b) => b !== br);
        if (target) {
          writeFile(workspaceStore.root + "src/cp_lane.rs", "pub fn lane() {}\n"); flushSave(); await idle();
          await composer.load();
          const d = composer.state().drafts.find((x) => x.files.some((f) => f.endsWith("cp_lane.rs")));
          if (d) { composer.setMessage(d.id, "feat(src): on the lane"); composer.setLane(d.id, target); }
          const headBefore = (await git("rev-parse", "HEAD")).stdout.trim();
          await composer.commitAll(); await idle();
          lane = (await git("log", "-1", "--format=%s", target)).stdout.trim();
          headStayed = (await git("rev-parse", "HEAD")).stdout.trim() === headBefore;
          delete workspaceStore.files[workspaceStore.root + "src/cp_lane.rs"]; flushSave(); await idle();
        }
      } finally { setLanes(false); }
      return { drafts: drafts.length, made, subjects, lastHasOnlyItsFile: files.split("\n").length === 1, moved: head0 !== (await git("rev-parse", "HEAD")).stdout.trim(), lane, headStayed };
    });
    // r23 F3: o Commit Graph com a barra lateral lida do `git_refs` real (ramos, tags, worktrees, contribuidores).
    await step("graph", async () => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      renderGraphView(null, host);
      await graphScreen.load();
      const rows = host.querySelectorAll(".gl-row:not(.gl-wip)").length, refs = graphScreen.state().refs;
      /* ADR-0012 B6j: the values that used to be style attributes — the width of the drawing's column and the bars' height */
      const scroll = host.querySelector(".gl-scroll"), bars = [...host.querySelectorAll<HTMLElement>(".gl-mbar>span")].map((e) => parseInt(e.style.height, 10));
      const drawn = { gw: scroll ? getComputedStyle(scroll).getPropertyValue("--gw").trim() : "", tallest: Math.max(0, ...bars) };
      if (!/^[1-9]\d*px$/.test(drawn.gw) || drawn.tallest !== 100) throw new Error("graph styles: " + JSON.stringify({ ...drawn, bars: bars.length }));
      const out = { rows, drawn, matchesCommits: rows === GIT.order.length, dots: host.querySelectorAll(".gl-svg circle").length, hasBranchBar: /gl-bar/.test(host.innerHTML),
        sidebar: host.querySelectorAll(".gl-side .gl-sec").length, head: refs?.head ?? null, headMatches: refs?.head === gitStore.branch, branches: refs?.branches.length ?? 0,
        contributors: refs?.contributors.length ?? 0, refsError: graphScreen.state().error,
        predicted: Object.keys(graphScreen.state().predictions).length, predictErrors: Object.values(graphScreen.state().predictions).filter((p) => p.error).map((p) => p.error) };
      host.remove();
      return out;
    });
    // feature `changelog` (harvest ui-next): observa o caminho desktop-REAL — clLog→git_log
    // e clShow→git_show sobre o repo git do próprio selftest (acabou de ganhar commits acima).
    await step("changelog", async () => {
      const log = await clLog();
      const first = log[0];
      const diff = first ? await clShow(first.hash) : "";
      // dxtutor's own commits (undo snapshots, reviewed merges, checkpoints) are not the person's history
      const own = await git("rev-list", "--glob=refs/dxtutor/*", "--not", "--branches", "--remotes", "--tags", "HEAD");
      if (own.code !== 0) throw new Error("git rev-list: " + own.stderr);
      const internal = new Set(own.stdout.split("\n").filter(Boolean));
      const leaked = log.filter((c) => internal.has(c.hash)).map((c) => c.subject.slice(0, 80));
      if (!first) throw new Error("the changelog is empty in a repository with commits");
      if (leaked.length) throw new Error(`the changelog shows ${leaked.length} internal commit(s) of refs/dxtutor: ${leaked.join(" | ")}`);
      return { internal: internal.size, commits: log.length, realGitLog: log.length > 0 && typeof first?.subject === "string",
        firstSubject: first ? first.subject : "", diffLen: diff.length, diffIsGitShow: /^commit\s+[0-9a-f]/i.test(diff) };
    });
    // feature `scm` (Source Control): prova que o PANE opera sobre git REAL em desktop,
    // paralelo ao passo `changelog`. Cria uma alteração e confirma que a lista do pane
    // (changes()) E o comando dedicado git_changes a vêem; faz stage+commit pelo caminho
    // do pane (stage()/commit() = wrapper real do bridge) e verifica com `git` e git_log;
    // depois um checkout real (-b e de volta). No browser, features/scm.ts fica em simulação.
    await step("scm", async () => {
      const errBefore = R.errors.length;
      const rel = "notes/scm-probe.txt", key = workspaceStore.root + rel, msg = "test: scm pane real git";
      writeFile(key, "scm pane drives real git\n"); flushSave(); await idle();
      const listedChange = changes().includes(key);
      const seen = async () => (await gitc.changes(R.root!)).some(c => c.path === rel);
      const backendSeesNew = await seen();
      stage(key);
      const staged = STAGED.has(key);
      commit(msg); await idle(); await idle();
      const head = (await git("log", "-1", "--format=%s")).stdout.trim();
      const logTop = (await gitc.log(R.root!, 1))[0];
      const cleanAfter = !changes().includes(key), backendClean = !(await seen());
      const before = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim();
      checkout("feature/scm-probe", true); await idle();
      const onNew = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim();
      checkout(before); await idle();
      const back = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim();
      const backendLog = !!logTop && logTop.subject === msg;
      const checks = { listedChange, backendSeesNew, staged, committed: head === msg, backendLog, cleanAfter, backendClean,
        checkoutCreated: onNew === "feature/scm-probe", checkedBack: back === before };
      const errors = R.errors.slice(errBefore);
      const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
      if (failed.length || errors.length) throw new Error(`scm: ${failed.join(", ") || "page errors"} — ${JSON.stringify({ head, logTop: logTop?.subject.slice(0, 80) ?? null, before, onNew, back, errors })}`);
      return { ...checks, errBefore, errAfter: R.errors.length };
    });
    // A0.5 (docs/v2/UI-AUDIT.md): the pane's OWN buttons must reach real git (before, only the
    // published globals did). Clicks the real Commit button and a branch row, and starts a
    // gitflow branch through the exported gfStart, then checks git itself. One file the pane lists is gone by then (made
    // and removed outside the editor, as in a terminal): git add refused that path and the whole commit was lost.
    await step("scmPaneButtons", async () => {
      const errBefore = R.errors.length, click = (el: Element | null) => { if (!el) throw new Error("button not found"); el.dispatchEvent(new MouseEvent("click", { bubbles: true })); };
      const rel = "notes/pane-button.txt", gone = "notes/pane-gone.txt", msg = "test: commit from the Source Control button";
      await sh("sh", ["-c", `mkdir -p notes && printf 'gone\\n' > '${gone}'`]); await ctx.reloadDisk();
      await sh("rm", ["-f", gone]);
      const staleListed = changes().includes(workspaceStore.root + gone);
      writeFile(workspaceStore.root + rel, "pane button\n"); flushSave(); await idle();
      RP.scm();
      const input = document.getElementById("scm-msg") as HTMLInputElement; input.value = msg; input.dispatchEvent(new Event("input"));
      click(document.querySelector('#pane-scm [data-action="commit"]')); await idle(); await idle();
      const head = (await git("log", "-1", "--format=%s")).stdout.trim(), committed = head === msg;
      const inCommit = (await git("show", "--name-only", "--format=", "HEAD")).stdout.split("\n").includes((R.prefix || "") + rel);
      const refused = document.querySelector("#pane-scm .scm-fail-pre")?.textContent ?? "";
      if (!staleListed || !committed || !inCommit) throw new Error("scm pane commit: " + JSON.stringify({ staleListed, committed, inCommit, head, refused }));
      const start = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim();
      const flow = gfStart("fix", "pane-probe"); await idle(); await idle();
      const flowInGit = (await git("branch", "--list", flow)).stdout.trim() !== "";
      RP.scm();
      click([...document.querySelectorAll('#pane-scm [data-action="checkout"]')].find(e => e.getAttribute("data-on") === start) || null); await idle(); await idle();
      const backViaRow = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim() === start;
      await git("branch", "-D", flow); await ctx.syncGit();
      if (!flowInGit || !backViaRow) throw new Error("scm pane branches: " + JSON.stringify({ flowInGit, backViaRow }));
      return { staleListed, committed, inCommit, flowInGit, backViaRow, errBefore, errAfter: R.errors.length };
    });
    /* A commit a hook refuses: the pane keeps the message, the change and what was staged, the index is as it was, and
       the commit goes through once the hook lets it — with the text fixed since. */
    await step("scmRefused", async () => {
      const rel = "notes/refused.txt", key = workspaceStore.root + rel, msg = "test: refused, then fixed", hook = ".git/hooks/pre-commit";
      const press = async () => { document.querySelector('#pane-scm [data-action="commit"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true })); await idle(); await idle(); };
      const subject = async () => (await git("log", "-1", "--format=%s")).stdout.trim(), before = await subject();
      const had = (await sh("sh", ["-c", `test -e ${hook} && echo yes || echo no`])).stdout.trim() === "yes";
      if (had) throw new Error("scm refused: the throwaway repository already has a pre-commit hook");
      await sh("sh", ["-c", `mkdir -p .git/hooks && printf '#!/bin/sh\\necho lint failed >&2\\nexit 1\\n' > ${hook} && chmod +x ${hook}`]);
      try {
        writeFile(key, "bad\n"); flushSave(); await idle();
        stage(key); RP.scm();
        const input = document.getElementById("scm-msg") as HTMLTextAreaElement; input.value = msg; input.dispatchEvent(new Event("input"));
        await press();
        const box = (document.getElementById("scm-msg") as HTMLTextAreaElement).value;
        const kept = { notCommitted: await subject() === before, message: box === msg, listed: changes().includes(key), staged: STAGED.has(key),
          says: /lint failed/.test(document.querySelector("#pane-scm .scm-fail-pre")?.textContent ?? ""), index: (await git("diff", "--cached", "--name-only")).stdout.trim() === "" };
        await sh("rm", ["-f", hook]);
        writeFile(key, "good\n"); flushSave(); await idle();
        await press();
        const out = { ...kept, committed: await subject() === msg, fixedText: (await git("show", "HEAD:" + (R.prefix || "") + rel)).stdout === "good\n", clean: !changes().includes(key) };
        if (Object.values(out).some(v => !v)) throw new Error("scm refused: " + JSON.stringify(out));
        return out;
      } finally { await sh("rm", ["-f", hook]); }
    });
    /* U7p16b: the scm functions left `window`. Four callers looked them up there by name and would have gone silent: the
       graph's «To develop» and «Finish», the graph button of the board's cards, and the Project's «create branch». */
    await step("scmDoor", async () => {
      const head = async () => (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim(), start = await head();
      const press = (action: string) => { const b = document.createElement("button"); b.dataset.action = action; b.dataset.on = ""; document.body.appendChild(b); b.click(); b.remove(); };
      const W = window as unknown as Record<string, unknown>;
      const left = ["commit", "checkout", "gfStart", "gfFinish", "stOf", "openGraph"].filter(n => W[n] !== undefined);
      const flow = gfStart("fix", "scm-door"); await idle(); await idle();
      press("graph:toDevelop"); await idle(); await idle();
      const toDevelop = await head() === "develop";
      checkout(flow); await idle();
      writeFile(workspaceStore.root + "notes/scm-door.txt", "d\n"); flushSave(); commit("fix: scm door"); await idle(); await idle();
      press("graph:gfFinish"); document.querySelector<HTMLElement>("#appr-ok")?.click(); await new Promise(r => setTimeout(r, 0)); await idle(); await idle(); await idle();
      const finished = await head() === "develop" && (await git("branch", "--list", flow)).stdout.trim() === "" && (await git("cat-file", "-e", "HEAD:notes/scm-door.txt")).code === 0;
      await projectGit.branch("feature/scm-door-project"); await idle(); await idle();
      const projectBranch = await head() === "feature/scm-door-project";
      checkout(start); await idle(); await idle();
      await git("branch", "-D", "feature/scm-door-project"); await ctx.syncGit();
      press("board:openGraph");
      const graph = editorStore.currentTabId === "graph";
      const out = { noGlobals: !left.length, toDevelop, finished, projectBranch, graph, back: await head() === start };
      if (Object.values(out).some(v => !v)) throw new Error("scm door: " + JSON.stringify({ ...out, left }));
      return out;
    });
    // A4: git beyond the basics against the real repository (features/scm/extras): the blame of a
    // committed line (author, summary), that file's history and one commit's diff, a stash pushed,
    // listed and popped back, the worktree list, an interactive-rebase plan, and the pane's sections.
    await step("gitExtras", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const gx = tauriGitExtras(), root = R.root as string, file = "notes/flow.txt"; // tracked on develop (the gitflow step merged it)
      gitExtras.invalidate();
      gitExtras.lineBlame(file, 1);
      const blamed = await wait(() => !!gitExtras.lineBlame(file, 1), 10000);
      const b = gitExtras.lineBlame(file, 1);
      await gitExtras.openHistory(file, null);
      const histOk = await wait(() => /^\+x$/m.test(gitExtras.state().history?.diff || ""), 10000);
      /* ADR-0012 B6j: each author's bar has its share, and each block of the blame its age */
      await wait(() => !!document.querySelector(".gx-blk"), 10000);
      const share = gitExtras.state().history?.blame?.authors[0]?.share, meter = document.querySelector<HTMLElement>(".gx-meter>div"), blk = document.querySelector(".gx-blk");
      const styles = { share, bar: meter?.style.width, fills: meter ? Math.round((100 * meter.getBoundingClientRect().width) / (meter.parentElement!.getBoundingClientRect().width || 1)) : null, heat: blk ? getComputedStyle(blk).getPropertyValue("--gx-heat").trim() : "" };
      if (share === undefined || styles.bar !== `${share}%` || Math.abs((styles.fills ?? -99) - share) > 2 || !/^[01]\.\d\d$/.test(styles.heat)) throw new Error("history styles: " + JSON.stringify(styles));
      writeFile(workspaceStore.root + file, "x\nstash me\n"); flushSave(); await idle();
      const pushed = await gx.stash(root, { op: "push", message: "selftest stash", untracked: false });
      const cleanAfterPush = (await git("status", "--porcelain", "--", file)).stdout.trim() === "";
      const popped = await gx.stash(root, { op: "apply", index: 0, pop: true });
      const back = (await sh("cat", [file])).stdout.includes("stash me");
      await git("checkout", "--", file); await ctx.reloadDisk();
      const wts = await gx.worktree(root, { op: "list" });
      const plan = await gx.rebase(root, { op: "plan", onto: "HEAD~1" });
      RP.scm();
      const paneOk = await wait(() => /Stashes/.test(document.getElementById("pane-scm")?.textContent || ""), 5000);
      return { blamed, styles, author: b?.author, summary: b?.summary, histOk, pushed: pushed.stashes.length === 1, cleanAfterPush, popped: popped.stashes.length === 0, back, worktrees: wts.length, current: wts.some(w => w.current), planCommits: plan.commits.length, dirty: plan.dirty, paneOk };
    });
    // A0.5: the Testing pane lists the project's REAL tests (list_tests) on the desktop — a Rust
    // probe (descoberta pelo syn), redescoberta pelo «Refresh» do pane (features/testing, ADR-0006 R2a).
    await step("testsPane", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const key = workspaceStore.root + "probe_tests.rs";
      writeFile(key, "#[cfg(test)]\nmod tests {\n    #[test]\n    fn probe_passes() {}\n}\n"); flushSave(); await idle();
      layoutStore.pane = "test"; renderTestPane();
      document.querySelector<HTMLElement>('#pane-test [data-action="refresh"]')?.click();
      const inPane = await wait(() => (document.getElementById("pane-test")?.textContent || "").includes("probe_passes"), 20000);
      delete workspaceStore.files[key]; flushSave(); await idle();
      return { inPane };
    });
    // A6: the Testing pane's real runners (features/testing): a cargo crate in a sub-folder is
    // detected (test_runners), «Run all» of that runner gives per-test results (one pass, one
    // fail — test_run), «Run this test» re-runs one, and the history card shows the kept runs
    // (test_history, SQLite). The probe files are removed at the end.
    await step("testRuns", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const toml = workspaceStore.root + "probe_crate/Cargo.toml", lib = workspaceStore.root + "probe_crate/src/lib.rs";
      writeFile(toml, "[package]\nname = \"probe_crate\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[workspace]\n");
      const k6 = workspaceStore.root + "probe_load.js";
      writeFile(k6, "import http from 'k6/http';\nexport default function () { http.get('http://localhost:9/x'); }\n");
      writeFile(lib, "#[cfg(test)]\nmod tests {\n    #[test]\n    fn probe_ok() {}\n    #[test]\n    fn probe_bad() { assert_eq!(1, 2, \"probe\"); }\n}\n");
      const pw = workspaceStore.root + "probe_e2e/playwright.config.ts", spec = workspaceStore.root + "probe_e2e/a.spec.ts";
      writeFile(pw, "export default {};\n"); writeFile(spec, "import { test } from \"@playwright/test\";\ntest(\"probe @slow\", async () => {});\n");
      flushSave(); await idle();
      const el = () => document.getElementById("pane-test");
      const q = <T extends Element>(sel: string) => el()?.querySelector<T>(sel) ?? null;
      try {
        layoutStore.pane = "test"; renderTestPane();
        q<HTMLElement>('[data-action="refresh"]')?.click();
        const detected = await wait(() => !!q('[data-action="runner-all"][data-on="cargo:probe_crate"]'), 20000);
        q<HTMLElement>('[data-action="runner-all"][data-on="cargo:probe_crate"]')?.click();
        const ran = await wait(() => (el()?.querySelectorAll(".tr-case").length || 0) >= 2, 120000);
        const row = (n: string) => [...(el()?.querySelectorAll(".tr-case") || [])].find(r => (r.textContent || "").includes(n));
        const ok = !!row("tests::probe_ok")?.classList.contains("passed"), bad = !!row("tests::probe_bad")?.classList.contains("failed");
        const idOk = 'cargo:probe_crate|cargo:' ;
        const one = [...(el()?.querySelectorAll<HTMLElement>('[data-action="case-run"]') || [])].find(b => (b.dataset.on || "").startsWith(idOk) && (b.dataset.on || "").endsWith("::tests::probe_ok"));
        one?.click();
        const single = await wait(() => !q('[data-action="case-run"][disabled]') && !q('[data-action="runner-all"][disabled]'), 60000);
        const kept = await wait(() => /Pass rate/.test(q(".tr-cards")?.textContent || "") || /Taxa de sucesso/.test(q(".tr-cards")?.textContent || ""), 10000);
        // ADR-0018 G6: with cargo-llvm-cov the coverage is measured; without it the button says what is missing
        const cov = q<HTMLButtonElement>('[data-action="runner-coverage"][data-on="cargo:probe_crate"]');
        let coverage: boolean | string = cov?.disabled ? /cargo-llvm-cov/.test(cov.title) && "not installed" : false;
        if (cov && !cov.disabled) { cov.click(); coverage = await wait(() => !!q(".tr-cov-row"), 120000); }
        if (!coverage) throw new Error("coverage: " + (cov ? cov.title : "no button"));
        // ADR-0018 G8: a k6 script is a runner that only offers the load test (or says k6 is missing); it is not run here
        const load = [...(el()?.querySelectorAll(".tr-runner") || [])].find(r => (r.textContent || "").includes("probe_load.js"));
        const loadBtns = [...(load?.querySelectorAll<HTMLElement>(".tr-btns button") || [])].map(b => b.dataset.action);
        if (!load || !(loadBtns.length ? loadBtns.join() === "runner-bench" : /k6 is not installed/.test(load.textContent || ""))) throw new Error("k6: " + (load ? load.textContent : "not listed"));
        // ADR-0018 G7: Playwright is a runner; without its node_modules it says so. The picture command refuses what is not one
        const e2e = [...(el()?.querySelectorAll(".tr-runner") || [])].find(r => (r.textContent || "").includes("probe_e2e"));
        if (!/playwright is not installed/.test(e2e?.textContent || "")) throw new Error("playwright: " + (e2e ? e2e.textContent : "not listed"));
        const refused = await invoke("test_artifact", { root: R.root, path: "probe_e2e/a.spec.ts" }).then(() => "", (e) => String(e));
        if (!/not a PNG/.test(refused)) throw new Error("test_artifact: " + refused);
        // ADR-0018 G7: a file written by another program is told while «Watch» is on
        const seen: string[] = [];
        const stop = await listen("tests://changed", (p) => { seen.push(...((p as { files?: string[] }).files ?? [])); });
        await invoke("test_watch", { root: R.root, on: true });
        await invoke("exec", { program: "cp", args: [`${R.root}/probe_e2e/a.spec.ts`, `${R.root}/probe_e2e/b.spec.ts`], cwd: null, env: null, stdin: null, timeoutMs: 10000 });
        const told = await wait(() => seen.includes("probe_e2e/b.spec.ts"), 10000);
        await invoke("test_watch", { root: R.root, on: false }); stop();
        await invoke("exec", { program: "rm", args: [`${R.root}/probe_e2e/b.spec.ts`], cwd: null, env: null, stdin: null, timeoutMs: 10000 });
        if (!told) throw new Error("test_watch: " + JSON.stringify(seen));
        return { detected, ran, ok, bad, single: single && !!one, kept, coverage };
      } finally {
        delete workspaceStore.files[toml]; delete workspaceStore.files[lib]; delete workspaceStore.files[k6]; delete workspaceStore.files[pw]; delete workspaceStore.files[spec]; flushSave(); await idle();
      }
    });
    // A5: the Project store through the real Tauri commands and SQLite — create, move one
    // step, a skipped step refused by the Rust rules (code `step`, overridable), and the
    // issue's activity. The issue is deleted at the end (the temp folder's project stays empty).
    await step("project", async () => {
      const pc = projectClient();
      const root = R.root as string;
      const p0 = (await pc.load(root)) as { issues: unknown[] };
      const p1 = (await pc.apply(root, { op: "create_issue", title: "selftest issue" })) as { issues: Array<{ key: string; title: string }> };
      const key = p1.issues.find((i) => i.title === "selftest issue")!.key;
      const p2 = (await pc.apply(root, { op: "move", key, to: "progress" })) as { issues: Array<{ key: string; state: string }> };
      let refused: { code?: string; overridable?: boolean; message?: string } = {};
      try { await pc.apply(root, { op: "move", key, to: "done" }); } catch (e) { refused = e as typeof refused; }
      await pc.apply(root, { op: "update_issue", key, points: 3 });
      const detail = (await pc.issue(root, key)) as { activity: Array<{ kind: string; note: string }>; usage?: { turns: number } };
      // ADR-0023 T4: what a rule refuses, and the activity (kept as codes), in the interface's language
      const pt = currentLocale() === "ptAO", edited = detail.activity.find((a) => a.kind === "edited")?.note;
      const said = [refused.message, edited], want = pt ? [`${key} só anda um passo de cada vez (progress → done)`, "estimativa – → 3"] : [`${key} only moves one step at a time (progress → done)`, "estimate – → 3"];
      if (said.join("|") !== want.join("|")) throw new Error("the project's language: " + JSON.stringify({ said, want }));
      // RF-B04 (bloco 4): o prompt traz o texto do template, de onde «Edit template» parte
      // ADR-0014 P4a: the Studio component is a column of the issue, and the prompt names it
      const p3 = (await pc.apply(root, { op: "update_issue", key, component: "orders-api" })) as { issues: Array<{ key: string; component?: string }> };
      const component = p3.issues.find((i) => i.key === key)?.component;
      const prompt = (await pc.issuePrompt(root, key)) as { source?: string; template?: string; text?: string };
      // RF-E08/B08 (bloco 1 dos RF restantes): the change sets since the last commit (none in a fresh
      // folder) and the issue's Co-Dev usage (no turns yet), through the real commands
      const sets = await tauriGitExtras().changeSets(root);
      await pc.apply(root, { op: "delete_issue", key });
      const out = { empty: p0.issues.length === 0, moved: p2.issues.find((i) => i.key === key)?.state, refused: refused.code, overridable: refused.overridable, activity: detail.activity.map((a) => a.kind), usageTurns: detail.usage?.turns, changeSets: sets.length, template: prompt.source === "builtin" && !!prompt.template?.includes("{{id}}"), component, inPrompt: /^(Component|Componente): orders-api$/m.test(prompt.text ?? "") };
      // ADR-0011 C2g4c: the tab itself, with the views and the columns named in the interface's language
      const L = PROJECT_LABEL_MESSAGES[currentLocale()];
      services.project!.openProject("board"); await new Promise((r) => setTimeout(r, 300));
      const nav = [...document.querySelectorAll(".pj-nav .pj-tab > span:first-child")].map((x) => x.textContent);
      const names = [L.v_board, L.v_backlog, L.v_reports, L.v_settings].every((x) => nav.includes(x));
      closeTab("project");
      Object.assign(out, { nav });
      if (!names) throw new Error("project labels: " + JSON.stringify({ nav, want: L.v_reports }));
      if (out.component !== "orders-api" || !out.inPrompt || out.moved !== "progress" || out.refused !== "step" || out.overridable !== true || !out.activity.includes("moved") || out.usageTurns !== 0 || out.changeSets !== 0 || !out.template) throw new Error("project store: " + JSON.stringify(out));
      return out;
    });
    // ADR-0014 P5: the Project goes to .dxtutor/board.json and comes back equal, through the real commands: an issue
    // made after the export is what the import takes away, and the copy that is kept is said
    await step("projectBoardFile", async () => {
      const pc = projectClient();
      const root = R.root as string;
      const none = await pc.importPreview(root);
      const a = (await pc.apply(root, { op: "create_issue", title: "selftest exported" })) as { issues: Array<{ key: string; title: string }> };
      const exported = (await pc.exportBoard(root)) as { path: string; issues: number };
      const same = (await pc.importPreview(root)) as { same: boolean; hash: string };
      const b = (await pc.apply(root, { op: "create_issue", title: "selftest only here" })) as { issues: Array<{ key: string; title: string }> };
      const lost = b.issues.find((i) => i.title === "selftest only here")!.key;
      const seen = (await pc.importPreview(root)) as { removed: string[]; hash: string };
      let stale = "";
      try { await pc.importBoard(root, "0000"); } catch (e) { stale = (e as { code?: string }).code ?? ""; }
      const back = (await pc.importBoard(root, seen.hash)) as { project: { issues: Array<{ key: string; title: string }> }; backup: string | null };
      const out = { none: none === null, path: exported.path, issues: exported.issues, same: same.same, removed: seen.removed, stale, back: back.project.issues.map((i) => i.title), backup: !!back.backup };
      for (const i of a.issues) if (i.title === "selftest exported") await pc.apply(root, { op: "delete_issue", key: i.key });
      if (!out.none || out.path !== ".dxtutor/board.json" || out.issues !== a.issues.length || !out.same || out.removed.join() !== lost || out.stale !== "stale" || out.back.length !== a.issues.length || !out.back.includes("selftest exported") || !out.backup) throw new Error("board file: " + JSON.stringify(out));
      return out;
    });
    /* ADR-0018 G5a: a sprint a decorrer na barra de estado, e o Daily e a «Team & pairs» desenhados do que a base real
       gravou. Acaba com o método que havia, sem a sprint a decorrer nem a issue. */
    await step("projectTeam", async () => {
      const pc = projectClient(), root = R.root as string;
      const { projectService, refreshSprint } = await import("../../features/project");
      type P = { method: string; issues: Array<{ key: string; title: string }>; sprints: Array<{ id: string; name: string; state: string }> };
      const op = async (o: Record<string, unknown>) => (await pc.apply(root, o)) as P;
      const wait = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); return f(); };
      const bar = () => document.getElementById("st-sprint")?.textContent ?? "";
      const method = ((await pc.load(root)) as P).method, day = 86_400_000, now = Date.now();
      await op({ op: "settings", method: "scrum" });
      const sprint = (await op({ op: "create_sprint", name: "Selftest sprint", goal: "g", start: now, end: now + 5 * day, capacity: null })).sprints.find((s) => s.name === "Selftest sprint")!.id;
      await op({ op: "start_sprint", id: sprint });
      const key = (await op({ op: "create_issue", title: "selftest team", points: 5, sprint, reason: "selftest" })).issues.find((i) => i.title === "selftest team")!.key;
      await op({ op: "update_issue", key, assignee: "Ana", pair: "Rui" });
      await op({ op: "move", key, to: "progress", reason: "selftest" });
      try {
        await projectService.open();
        await wait(() => bar().includes("0/5"));
        const before = bar();
        (document.getElementById("st-sprint") as HTMLElement | null)?.click();
        const opened = await wait(() => !!document.querySelector('.pj-tab.on[data-on="board"]'));
        const go = (v: string) => (document.querySelector(`.pj-tab[data-on="${v}"]`) as HTMLElement | null)?.click();
        go("daily");
        const daily = await wait(() => document.querySelectorAll(`.pj-tm-day .pj-row[data-on="${key}"]`).length >= 2);
        const people = [...document.querySelectorAll(".pj-tm-day .pj-tm-who b")].map((x) => x.textContent);
        go("team");
        const pair = await wait(() => !!document.querySelector(`.pj-tm-pair .pj-tm-key[data-on="${key}"]`));
        const pairText = document.querySelector(".pj-tm-pair b")?.textContent ?? "";
        for (const to of ["review", "accept", "done"]) await op({ op: "move", key, to, reason: "selftest" });
        await projectService.open();
        const done = await wait(() => bar().includes("5/5"));
        const out = { before, opened, daily, people, pair, pairText, after: bar(), done };
        if (!opened || !daily || !pair || !done || !people.includes("Ana") || !people.includes("Rui") || pairText !== "Ana + Rui") throw new Error("projectTeam: " + JSON.stringify(out));
        return out;
      } finally {
        await op({ op: "delete_issue", key });
        await op({ op: "close_sprint", id: sprint, carry_to: null });
        await op({ op: "settings", method });
        projectService.setView("board");
        await projectService.open(); await refreshSprint();
        closeTab("project");
      }
    });
    // ADR-0014 P7b: the one way an issue goes to Co-Dev — the panel's button, only when it is Ready, with the prompt the
    // backend assembled from the project's template. The Co-Dev is a recorder here: no model turn runs
    await step("projectWork", async () => {
      const pc = projectClient(), root = R.root as string;
      const { projectService, openProject } = await import("../../features/project");
      const { codevIssue } = await import("../../app/codev-issue");
      const { codevEngine } = await import("../../features/codev/index");
      type I = { key: string; title: string; missing: Array<{ code: string; text: string }> };
      const op = async (o: Record<string, unknown>) => (await pc.apply(root, o)) as { issues: I[] };
      const wait = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); return f(); };
      const button = () => document.querySelector<HTMLButtonElement>('.pj-issue [data-action="pj-work"]');
      const codev = services.codev! as { -readonly [K in "agentAvailable"]: NonNullable<typeof services.codev>[K] }, prevA = codev.agentAvailable;
      const sent: Array<{ key: string; text: string; scope: string[]; template: string }> = [];
      const made = (await op({ op: "create_issue", title: "selftest work", reason: "selftest", acceptance: ["Dado um ficheiro, quando o abro, então vejo-o"] })).issues.find((i) => i.title === "selftest work")!;
      const key = made.key;
      // ADR-0023 T5: what is missing comes as a code, with its sentence in the interface's language
      const scopeText = made.missing.find((m) => m.code === "scope")?.text;
      if (scopeText !== (currentLocale() === "en" ? "file scope" : "âmbito de ficheiros") || !made.missing.some((m) => m.code === "approval")) throw new Error("projectWork: the missing items " + JSON.stringify(made.missing));
      codev.agentAvailable = () => true;
      codevIssue.register((r) => { sent.push(r); return Promise.resolve(true); });
      try {
        openProject("board");
        await projectService.open();
        await projectService.select(key);
        const offWhenNotReady = await wait(() => button()?.disabled === true);
        await projectService.work(key); // the rule, not only the button
        const heldBack = sent.length === 0;
        const dor = ((await pc.load(root)) as { dor?: string[] }).dor ?? [];
        const ready = (await op({ op: "update_issue", key, story_as: "programador", story_want: "abrir o ficheiro", story_so: "o ler", scope: ["src/**"], points: 1, dor_done: dor.map(() => true), ready: true })).issues.find((i) => i.key === key)!;
        await projectService.open();
        await projectService.select(key);
        const on = await wait(() => button()?.disabled === false);
        button()?.click();
        const got = await wait(() => sent.length === 1);
        const r = sent[0];
        const out = { offWhenNotReady, heldBack, missing: ready.missing, on, got, key: r?.key === key, title: !!r?.text.includes("selftest work"), criterion: !!r?.text.includes("então vejo-o"), scope: r?.scope, template: !!r?.template, oneWay: !("agentStory" in services.codev!) };
        if (!offWhenNotReady || !heldBack || !on || !got || !out.key || !out.title || !out.criterion || r.scope.join() !== "src/**" || !out.template || !out.oneWay) throw new Error("projectWork: " + JSON.stringify(out));
        return out;
      } finally {
        codev.agentAvailable = prevA;
        codevIssue.register((r) => codevEngine.agentIssue(r));
        await op({ op: "delete_issue", key });
        await projectService.select(null);
        await projectService.open();
        closeTab("project");
      }
    });
    // ADR-0018 G5b: alone, the card chosen in the dialog is the estimate the real Project records, and a finished issue of
    // the same component shows as a reference (two real instances voting: scripts/pairtest.sh)
    await step("projectPoker", async () => {
      const pc = projectClient(), root = R.root as string;
      const { projectService, openProject } = await import("../../features/project");
      type I = { key: string; title: string; points: number | null };
      const op = async (o: Record<string, unknown>) => (await pc.apply(root, o)) as { issues: I[] };
      const wait = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); return f(); };
      const make = async (title: string, more: Record<string, unknown> = {}) => (await op({ op: "create_issue", title, reason: "selftest", ...more })).issues.find((i) => i.title === title)!.key;
      const old = await make("selftest poker finished", { points: 3 }), key = await make("selftest poker");
      const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
      try {
        for (const k of [old, key]) await op({ op: "update_issue", key: k, component: "selftest-poker" });
        for (const to of ["progress", "review", "accept", "done"]) await op({ op: "move", key: old, to, reason: "selftest" });
        openProject("board");
        await projectService.open();
        projectService.select(key);
        const button = await wait(() => !!q('.pj-issue [data-action="pj-poker"]'));
        q('.pj-issue [data-action="pj-poker"]')?.click();
        const dialog = await wait(() => !!q("#pj-poker.show .pj-pk"));
        const like = [...document.querySelectorAll("#pj-poker .pj-pk-like .pj-key")].map((x) => x.textContent);
        const saveOff = q<HTMLButtonElement>('#pj-poker [data-action="pj-poker-save"]')?.disabled ?? null;
        q('#pj-poker [data-action="pj-poker-card"][data-on="8"]')?.click();
        q('#pj-poker [data-action="pj-poker-save"]')?.click();
        const closed = await wait(() => !q("#pj-poker.show"));
        const points = ((await pc.load(root)) as { issues: I[] }).issues.find((i) => i.key === key)?.points ?? null;
        const out = { button, dialog, like, saveOff, closed, points };
        if (!button || !dialog || !like.includes(old) || saveOff !== true || !closed || points !== 8) throw new Error("projectPoker: " + JSON.stringify(out));
        return out;
      } finally {
        q('#pj-poker [data-action="pj-poker-close"]')?.click();
        for (const k of [key, old]) await op({ op: "delete_issue", key: k });
        projectService.select(null);
        await projectService.open();
        closeTab("project");
      }
    });
    // An issue that enters Testing has its tests run by the real command, and goes back without a green run: red, none at
    // all, and green — through the Project's own move.
    await step("projectTesting", async () => {
      const pc = projectClient();
      const root = R.root as string;
      const { projectService } = await import("../../features/project");
      type P = { issues: Array<{ key: string; title: string; state: string }>; checks?: unknown };
      const key = ((await pc.apply(root, { op: "create_issue", title: "selftest testing" })) as P).issues.find((i) => i.title === "selftest testing")!.key;
      await projectService.open();
      const run = async (command: string): Promise<string | undefined> => {
        await pc.apply(root, { op: "settings", checks: [{ name: "tests", command }] });
        for (const to of ["progress", "review"]) await pc.apply(root, { op: "move", key, to, reason: "selftest" }).catch(() => undefined);
        await projectService.open();
        const svc = projectService.state();
        if (svc.project?.issues.find((i) => i.key === key)?.state !== "review") throw new Error("not in review");
        if (!(await projectService.move(key, "accept"))) throw new Error("move refused");
        for (let i = 0; i < 200 && projectService.state().testing?.length; i++) await new Promise((r) => setTimeout(r, 100));
        return ((await pc.load(root)) as P).issues.find((i) => i.key === key)?.state;
      };
      const out = { red: await run("echo 'sum: 3 != 4'; exit 1"), green: await run("echo running 2 tests"), none: "" as string | undefined };
      await pc.apply(root, { op: "move", key, to: "review", reason: "selftest" });
      out.none = await run("echo running 0 tests");
      await pc.apply(root, { op: "settings", checks: [] });
      await pc.apply(root, { op: "delete_issue", key });
      if (out.red !== "progress" || out.green !== "accept" || out.none !== "progress") throw new Error("project testing: " + JSON.stringify(out));
      return out;
    });
    // ADR-0018 G1: «@» in the composer — the menu follows what is typed, a commit of the folder becomes a chip with its
    // diff, and the symbols, the tests and an open terminal are read from the real backend
    await step("codevMentions", async () => {
      const { makeMentions } = await import("../../features/codev/application/mentions");
      const { mentionSources } = await import("../../features/codev/infrastructure/mention-sources");
      const { _composerState } = await import("../../features/codev/ui/composer");
      const wait = async <T>(f: () => T | null | undefined | false, ms = 5000): Promise<T | null> => {
        for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 50))) { const v = f(); if (v) return v; }
        return null;
      };
      const box = document.querySelector<HTMLTextAreaElement>("#ag-input")!;
      const before = _composerState().attachments.length;
      box.value = "vê @commi";
      box.setSelectionRange(box.value.length, box.value.length);
      box.dispatchEvent(new Event("input", { bubbles: true }));
      const menu = [...document.querySelectorAll("#cc-pop .cc-it")].map((e) => (e as HTMLElement).dataset.on);
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      const row = await wait(() => [...document.querySelectorAll<HTMLElement>("#pal-list .pi")].find((e) => /initial/.test(e.textContent ?? "")));
      if (row) { row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); row.click(); }
      const chip = await wait(() => _composerState().attachments[before]);
      const left = box.value;
      const chips = document.querySelectorAll("#cc-attl .cc-att").length;
      (document.querySelector("#cc-attl .cc-att:last-child .cc-x") as HTMLElement | null)?.click();
      box.value = "";
      const m = makeMentions(mentionSources);
      const symbol = (await m.list("symbol")).find((s) => s.label === "main");
      const code = (await symbol?.load())?.text ?? "";
      const tests = (await m.list("test")).length;
      const terminals = (await m.list("terminal")).length;
      const out = { menu, row: !!row, chip: chip ? { kind: chip.context, diff: /\+fn main/.test(chip.content ?? "") } : null, left, chips, symbol: symbol?.detail, code: code.includes("fn main() {}"), tests, terminals };
      if (menu.join() !== "commit" || !row || chip?.context !== "commit" || !out.chip?.diff || left !== "vê " || !out.code) throw new Error("mentions: " + JSON.stringify(out));
      return out;
    });
    // the microphone of the composer, from the click to the text in the box, over the real backend with a fake recorder and
    // a fake whisper (scripts/selftest.sh): Enter finishes it, Esc throws it away, and pure silence says what to check
    await step("dictation", async () => {
      const { dictationStatus } = await import("../tauri/dictation");
      const st = await dictationStatus();
      if (!/\/dxtutor-fake-agent\//.test(st.binary ?? "")) return { skipped: "not the fake whisper of scripts/selftest.sh" };
      const q = (s: string) => document.querySelector<HTMLElement>(s);
      const wait = async (f: () => boolean, ms = 10000) => { for (const t0 = Date.now(); !f() && Date.now() - t0 < ms; ) await new Promise((r) => setTimeout(r, 50)); return f(); };
      const box = q("#ag-input") as HTMLTextAreaElement, rec = () => !!q("#cc-mic")?.classList.contains("rec"), busy = () => !!q("#cc-mic")?.classList.contains("busy");
      const key = (k: string) => box.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
      const record = async () => { q("#cc-mic")?.click(); const on = await wait(rec); await new Promise((r) => setTimeout(r, 500)); return on; };
      const idle = () => wait(() => !rec() && !busy());
      const silent = `${st.binary!.replace(/\/[^/]*$/, "")}/silent`;
      box.value = "say:";
      box.setSelectionRange(4, 4);
      try {
        const first = await record(), focused = document.activeElement === box;
        key("Enter");
        await idle();
        const text = box.value;
        const second = await record();
        key("Escape");
        await idle();
        for (let i = 0; i < 40 && (await dictationStatus()).recording; i++) await new Promise((r) => setTimeout(r, 100));
        const cancelled = !(await dictationStatus()).recording && box.value === text;
        await sh("touch", [silent]);
        await record();
        q("#cc-mic")?.click();
        const silence = await wait(() => !!q("#cc-note")), note = q("#cc-note p")?.textContent ?? "";
        const out = { recorder: st.recorder, ready: st.ready, first, focused, text, second, cancelled, silence, note: note.slice(0, 40) };
        if (st.recorder !== "pw-record" || !st.ready || !first || !focused || text !== "say: dictated by the self-test" || !second || !cancelled || !silence || !/silence|silêncio/.test(note)) throw new Error("dictation: " + JSON.stringify(out));
        return out;
      } finally {
        await sh("rm", ["-f", silent]);
        q('[data-action="cc-note-close"]')?.click();
        box.value = "";
      }
    });
    // ADR-0014 P4b1: the Tasks pane lists the Project's issues, from the real store; reading never creates a Project
    await step("tasksProject", async () => {
      const pc = projectClient();
      const root = R.root as string;
      let born: string | null = null;
      const none = await pc.peek(root + "/notes");
      const again = await pc.peek(root + "/notes");
      if (none !== null || again !== null) throw new Error("project_peek created a Project in a folder without one");
      const made = (await pc.apply(root, { op: "create_issue", title: "selftest tasks pane" })) as { issues: Array<{ key: string; title: string }> };
      const key = made.issues.find((i) => i.title === "selftest tasks pane")!.key;
      const row = (): HTMLElement | null => document.querySelector(`#pane-tasks .tk-row[data-action="tasks:openProjectIssue"][data-on="${key}"]`);
      try {
        goPane("tasks");
        services.project!.refresh();
        for (let i = 0; i < 50 && !row(); i++) await new Promise((r) => setTimeout(r, 100));
        if (!row()) throw new Error(`the Tasks pane does not list ${key}`);
        row()!.click();
        for (let i = 0; i < 50 && !document.querySelector(".pj-issue"); i++) await new Promise((r) => setTimeout(r, 100));
        if (!document.querySelector(".pj-issue")) throw new Error("the row did not open the issue in the Project");
        // P4b2: an issue made from the pane is born in the Project, and the old board does not get it
        const old = BL.issues.length;
        born = await services.project!.createIssue("selftest born in the Project", "bug");
        if (!born || !((await pc.peek(root)) as { issues: Array<{ key: string; kind: string }> }).issues.some((i) => i.key === born && i.kind === "bug")) throw new Error("the issue is not in the Project");
        if (BL.issues.length !== old) throw new Error("the issue also went to the old board");
      } finally {
        await pc.apply(root, { op: "delete_issue", key });
        if (born) await pc.apply(root, { op: "delete_issue", key: born });
        services.project!.refresh();
        goPane("explorer");
      }
      return { key, born };
    });
    // ADR-0014 P2: a commit the app makes on an issue's branch is linked to it by the branch's name (the subject cites
    // nothing); a folder without a Project gets nothing (`null`). Through the real commit of the pane and the real command.
    await step("projectLinkHead", async () => {
      const pc = projectClient();
      const root = R.root as string;
      const p1 = (await pc.apply(root, { op: "create_issue", title: "selftest link" })) as { issues: Array<{ key: string; title: string }> };
      const key = p1.issues.find((i) => i.title === "selftest link")!.key;
      const noProject = await pc.linkHead(root + "/notes");
      const b = gfStart("feature", `${key}-link`); await idle();
      const branch = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim();
      writeFile(workspaceStore.root + "notes/link.txt", "linked by branch\n"); flushSave(); commit("selftest: linked by its branch"); await idle(); await idle();
      const head = (await git("rev-parse", "HEAD")).stdout.trim();
      type L = { issues: Array<{ key: string; links: Array<{ kind: string; ref: string; title: string }> }> };
      let links: Array<{ kind: string; ref: string; title: string }> = [];
      for (let i = 0; i < 50 && !links.length; i++) {
        links = ((await pc.load(root)) as L).issues.find((x) => x.key === key)?.links ?? [];
        if (!links.length) await new Promise((r) => setTimeout(r, 100));
      }
      // ADR-0014 P2b: a lane commit of the Composer goes to another branch without a checkout; its tip is linked
      const laneBranch = `lane/${key.toLowerCase()}-tidy`;
      await git("branch", laneBranch);
      let laneLinked = false, laneSha = "";
      setLanes(true);
      try {
        writeFile(workspaceStore.root + "notes/lane.txt", "on the lane\n"); flushSave(); await idle();
        await composer.load();
        const d = composer.state().drafts.find((x) => x.files.some((f) => f.endsWith("notes/lane.txt")));
        if (d) { composer.setMessage(d.id, "docs: selftest on the lane"); composer.setLane(d.id, laneBranch); }
        await composer.commitAll(); await idle();
        laneSha = (await git("rev-parse", laneBranch)).stdout.trim();
        for (let i = 0; i < 50 && !laneLinked; i++) {
          laneLinked = (((await pc.load(root)) as L).issues.find((x) => x.key === key)?.links ?? []).some((l) => l.ref === laneSha);
          if (!laneLinked) await new Promise((r) => setTimeout(r, 100));
        }
        delete workspaceStore.files[workspaceStore.root + "notes/lane.txt"]; flushSave(); await idle();
      } finally { setLanes(false); }
      gfFinish(b); await idle(); await idle();
      await git("branch", "-D", laneBranch);
      await pc.apply(root, { op: "delete_issue", key });
      const out = { key, branch, noProject, links: links.map((l) => ({ kind: l.kind, ref: l.ref.slice(0, 12), title: l.title })), head: head.slice(0, 12), lane: laneSha.slice(0, 12), laneLinked };
      if (noProject !== null || links.length !== 1 || links[0].ref !== head || links[0].title !== "selftest: linked by its branch" || !branch.toLowerCase().includes(key.toLowerCase()) || !laneLinked)
        throw new Error("project link by branch: " + JSON.stringify(out));
      return out;
    });
    // feature `infra` (migrada de v5.ts nesta sessão para features/infra.ts): prova que
    // o motor de runtime/K8s/dev-container ficou correctamente ligado depois da
    // migração — rtConnect/k8sConnect (reais aqui, pela via REAL deste ficheiro) não
    // rebentam sem docker/kubectl instalados, dcAttach/dcDetach escrevem e limpam o
    // devcontainer simulado, dxDeploy respeita as guardas (sem runtime, sem cluster) e
    // drawRemote liga o indicador na status bar. Estado é sempre restaurado (net-zero).
    await step("infra", async () => {
      const errBefore = R.errors.length;
      const rtBefore = ENVS.rtOn, k8sBefore = ENVS.k8sOn;
      await rtConnect();
      const rtNoThrow = typeof ENVS.rtOn === "boolean";
      if (ENVS.rtOn !== rtBefore) await rtConnect();
      await k8sConnect();
      const k8sNoThrow = typeof ENVS.k8sOn === "boolean";
      if (ENVS.k8sOn !== k8sBefore) await k8sConnect();
      ENVS.rtOn = true;
      /* o dev-container passou a ser real e assíncrono (R5b): tem o passo `devcontainer` próprio */
      ENVS.rtOn = false; ENVS.k8sOn = false;
      const deployNoRt = dxDeploy();
      ENVS.rtOn = true;
      const deployNoK8s = dxDeploy();
      ENVS.rtOn = rtBefore; ENVS.k8sOn = k8sBefore;
      drawRemote();
      const remoteBadgeWired = !!document.querySelector(".si.remote .rl");
      return { rtNoThrow, k8sNoThrow, deployNoRt, deployNoK8s, remoteBadgeWired, errBefore, errAfter: R.errors.length };
    });
    await step("terminal", async () => { const lines: string[] = []; const code = await stream("echo hello-from-term; echo $DX_SELF", { env: { DX_SELF: "env-ok" }, line: l => lines.push(l) }); return { code, lines }; });
    /* U7p23 do ADR-0011: o `run`, o `runTask` e o `promptHTML` saíram do window. O `runTask` (os botões do Testing, do
       Codebase e do Ops) abre o painel e corre num PTY de tarefa; o Enter no terminal de linha corre na pasta aberta. */
    await step("terminalDoor", async () => {
      const W = window as unknown as Record<string, unknown>;
      const left = ["run", "runTask", "promptHTML"].filter(n => W[n] !== undefined);
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const closed = getVar("--panel-h") === "0px";
      setPanelTab("output");
      const line = "echo terminal-door-task";
      services.terminal!.runTask(line);
      const task = () => R.term?.inspect().terminals.find(t => t.label === line);
      const byRegistry = await wait(() => task()?.exited === 0, 15000);
      const panel = !!document.getElementById("pc-terminal")?.classList.contains("show");
      services.terminal!.newInput(true);
      const c = document.getElementById("cmd") as HTMLInputElement | null;
      if (c) { c.value = "echo terminal-door-line"; c.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }
      const byEnter = await wait(() => [...document.querySelectorAll("#term .line")].some(d => d.textContent === "terminal-door-line"), 10000);
      const prompt = !!R.user && [...document.querySelectorAll("#term .line")].some(d => (d.textContent ?? "").startsWith(R.user + "@") && (d.textContent ?? "").endsWith("echo terminal-door-line"));
      if (closed) togglePanel();
      const out = { noGlobals: !left.length, byRegistry, panel, byEnter, prompt };
      if (Object.values(out).some(v => !v)) throw new Error("terminal door: " + JSON.stringify({ ...out, left }));
      return out;
    });
    // ADR-0011 U7p24: the chat, its modes and its providers off the window — the person's prompt through the registry, a mode
    // changed by the real button, and the providers one object for the store and the pane
    await step("codevDoor", async () => {
      const W = window as unknown as Record<string, unknown>, codev = services.codev!;
      const left = ["user", "card", "ask", "handlePrompt", "liveChat", "focusAgent", "PROV", "updateAgentUI", "setMode", "codevAgentStory", "codevAgentAvailable"].filter(n => W[n] !== undefined);
      const mode = agentStore.mode, other = mode === "manual" ? "assist" : "manual";
      const button = (m: string) => document.querySelector<HTMLElement>(`#modebar [data-action="set-mode"][data-on="${m}"]`);
      button(other)?.click();
      const byButton = agentStore.mode === other && !!button(other)?.classList.contains("on");
      codev.setMode(mode);
      const byRegistry = agentStore.mode === mode && !!button(mode)?.classList.contains("on");
      const p = agentStore.providers[agentStore.provider], model = p.model;
      p.model = "selftest-model"; codev.updateAgentUI();
      const label = (document.getElementById("ag-model-l")?.textContent ?? "").includes("selftest-model");
      p.model = model; codev.updateAgentUI();
      codev.user("codev-door"); codev.card("co-dev", "<p>codev-door-card</p>");
      const text = document.getElementById("ag-msgs")?.textContent ?? "";
      const chat = text.includes("codev-door-card") && text.replace("codev-door-card", "").includes("codev-door");
      newChat();
      const out = { noGlobals: !left.length, byButton, byRegistry, label, chat, providers: Object.keys(agentStore.providers).length >= 4 };
      if (Object.values(out).some(v => !v)) throw new Error("codev door: " + JSON.stringify({ ...out, left }));
      return out;
    });
    // keeping the course: the mode menu says what Assisted really does (safe commands alone, each change accepted), and a
    // turn stopped for going round in circles says which tool and how many times, in the interface's language
    await step("codevCourse", async () => {
      const { outcomeNotice } = await import("../../features/codev/domain/agent-events");
      const { translator } = await import("../../app/i18n");
      const chip = document.querySelector<HTMLElement>("#cc-mode")!;
      chip.click();
      const row = document.querySelector<HTMLElement>('#cc-pop [data-action="cc-mode"][data-on="assist"]')?.textContent ?? "";
      chip.click();
      const closed = !document.querySelector('#cc-pop [data-action="cc-mode"]');
      const stuck = outcomeNotice({ type: "stuck", tool: "run_tests", times: 5 }, translator(CODEV_ENGINE_MESSAGES)) ?? "";
      // Auto fixes what it broke before undoing it: the chat's event of that moment is one the page knows
      const { parseAgentEvent } = await import("../../features/codev/domain/agent-events");
      const repairing = !!parseAgentEvent({ session: "s", event: { kind: "validation", status: "repairing", checks: [], baseline: [] } });
      // Manual and Assisted end a turn with a final check, said as such (never «provisional»)
      const finalCheck = translator(CODEV_ENGINE_MESSAGES)("checkPassed", { cmds: "npm test" });
      const out = { row, closed, stuck, repairing, finalCheck };
      if (!/editor/.test(row) || !row.includes(composerText("modeD_assist")) || !closed || !/run_tests .*5/.test(stuck) || !repairing || !finalCheck.includes("npm test")) throw new Error("codev course: " + JSON.stringify(out));
      return out;
    });
    // ADR-0011 U7p25: the git state, the environments and «Under the hood» off the window — the branch git really has is the
    // one in the status bar and in the bridges, Infra's cluster is the Ops tab's, and the editor bar's button opens the tab
    await step("stateDoor", async () => {
      const W = window as unknown as Record<string, unknown>;
      const left = ["GIT", "STAGED", "COMMITS", "BRANCH", "AUTHOR", "ENVS", "hoodCmd", "boot7"].filter(n => W[n] !== undefined);
      const head = (await sh("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: R.root! })).stdout.trim();
      const { currentBranch } = await import("../../features/sessions/infrastructure/legacy-bridge");
      const { kubeTarget } = await import("../../features/ops/infrastructure/legacy-bridge");
      const branch = !!head && gitStore.branch === head && currentBranch() === head && (document.getElementById("st-branch-l")?.textContent ?? "") === head;
      const tip = (await sh("git", ["rev-parse", "HEAD"], { cwd: R.root! })).stdout.trim();
      // the list comes from `git log --all`: its first commit may be another branch's (scmDoor leaves develop ahead)
      const commits = COMMITS.length > 0 && !!GIT.c[COMMITS[0].h] && !!GIT.refs[head] && tip.startsWith(GIT.refs[head]);
      const was = { k8sOn: ENVS.k8sOn, ctx: ENVS.ctx, ns: ENVS.ns };
      Object.assign(ENVS, { k8sOn: true, ctx: "state-door", ns: "shop" });
      const t = kubeTarget(), cluster = t?.context === "state-door" && t.namespace === "shop";
      Object.assign(ENVS, was);
      const back = editorStore.currentTabId, file = Object.keys(workspaceStore.files)[0];
      services.tabs!.openPath(file);
      document.querySelector<HTMLElement>('#breadcrumbs [data-action="tabs:hoodCmd"]')?.click();
      const opened = editorStore.currentTabId, hood = services.tabs!.tabOf(opened)?.kind === "hood";
      if (hood) services.tabs!.closeTab(opened!);
      if (back) services.tabs!.show(back);
      const out = { noGlobals: !left.length, branch, commits, cluster, hood };
      if (Object.values(out).some(v => !v)) throw new Error("state door: " + JSON.stringify({ ...out, left, head, shown: gitStore.branch }));
      return out;
    });
    // ADR-0011 U7p26a: the palette, the menus, the views, the local store, the Studio design and the live model off the
    // window — a command runs from its palette row, a setting survives in the store, and the bar has its menus
    await step("registryDoor", async () => {
      const W = window as unknown as Record<string, unknown>;
      const left = ["CMD", "MENUS", "RP", "VIEW", "LS", "SD", "SAMPLE", "use", "connected", "save", "setLocale", "trNode", "i18nBoot"].filter(n => W[n] !== undefined);
      let ran = 0;
      const label = "Selftest: registry door";
      setCommand(label, "", () => { ran++; });
      palette(">" + label);
      document.querySelector<HTMLElement>("#pal-list .pi")?.click();
      const i = CMD.findIndex(c => c[0] === label);
      if (i >= 0) CMD.splice(i, 1);
      const threshold = agentStore.threshold;
      agentStore.threshold = 91; saveConfig(); agentStore.threshold = 1; loadCfg();
      const config = agentStore.threshold === 91;
      agentStore.threshold = threshold; saveConfig();
      const calls = agentStore.usage.ollama.calls;
      agentStore.recordUsage("ollama", 0);
      const usage = agentStore.usage.ollama.calls === calls + 1;
      agentStore.usage.ollama.calls = calls;
      const menus = document.querySelectorAll("#menubar .menu-top").length >= 5 || R.info.os === "macos";
      const out = { noGlobals: !left.length, palette: ran === 1, config, usage, menus: menus && MENUS.length >= 5, views: Object.keys(VIEW).length > 10, sampler: typeof agentStore.sampler === "function" };
      if (Object.values(out).some(v => !v)) throw new Error("registry door: " + JSON.stringify({ ...out, left }));
      return out;
    });
    // ADR-0011 U7p26b: the last six states with an owner (current tab, files, root, provider, side pane, language) off the
    // window — a file opened from the store is the current tab, and a click on the activity bar moves the pane
    await step("shimsDoor", async () => {
      const W = window as unknown as Record<string, unknown>;
      const left = ["cur", "FS", "ROOT", "ACTIVE", "PANE", "LOCALE"].filter(n => W[n] !== undefined);
      const pane0 = layoutStore.pane, tab0 = editorStore.currentTabId;
      const key = Object.keys(workspaceStore.files).find(k => k.startsWith(workspaceStore.root) && !k.endsWith("/"));
      if (key) openPath(key);
      const tab = !!key && editorStore.tabs.find(t => t.id === editorStore.currentTabId)?.path === key;
      const text = !!key && document.querySelector<HTMLTextAreaElement>("#ed-ta")?.value === workspaceStore.files[key].content;
      const other = pane0 === "search" ? "scm" : "search";
      document.querySelector<HTMLElement>(`#activity .act[data-pane="${other}"]`)?.click();
      const pane = layoutStore.pane === other && !!document.querySelector(`#pane-${other}.show`);
      document.querySelector<HTMLElement>(`#activity .act[data-pane="${pane0}"]`)?.click();
      if (tab0) services.tabs!.show(tab0);
      const out = { noGlobals: !left.length, tab, text, pane, locale: currentLocale() === layoutStore.locale };
      if (Object.values(out).some(v => !v)) throw new Error("shims door: " + JSON.stringify({ ...out, left, key, pane0 }));
      return out;
    });
    // ADR-0011 U7p27: the closure — the base helpers, the boot steps and the PairCode session off the window. A notice still
    // shows, an icon still draws, and the welcome page's «Join a PairCode Session…» still opens the panel
    await step("baseDoor", async () => {
      const W = window as unknown as Record<string, unknown>;
      const left = ["$", "$$", "P", "svg", "toast", "boot", "boot3", "boot4", "boot5", "boot6", "PAIR"].filter(n => W[n] !== undefined && !(W[n] instanceof Element)); // o WebKit dá `window.toast`: é o `#toast` do DOM
      const bar = document.getElementById("toast")!;
      toast("selftest: base door");
      const notice = bar.textContent === "selftest: base door" && bar.classList.contains("show");
      const icons = [...document.querySelectorAll("#activity .act svg.ico")].every(i => i.childElementCount > 0) && !!document.querySelector("#activity .act svg.ico");
      openPair("join");
      const modal = document.getElementById("pair-modal");
      const pair = !!modal?.classList.contains("on") && !!document.getElementById("pair-in");
      services.pair?.ui?.close();
      const out = { noGlobals: !left.length, desktop: window.DXR === R, notice, icons, pair, pairClosed: !modal?.classList.contains("on") };
      if (Object.values(out).some(v => !v)) throw new Error("base door: " + JSON.stringify({ ...out, left }));
      return out;
    });
    // 2026-12-29: the activity bar and the status bar in the app's own engine — every view reachable (on the bar or behind
    // «…»), the gear in sight and its menu inside the window, no empty item, and the branch, the encoding and the counts drawn
    await step("frameBars", async () => {
      const seen = (e: Element | null): boolean => !!e && e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().bottom <= innerHeight + 1;
      const acts = [...document.querySelectorAll<HTMLElement>("#activity .act:not(.act-more)")], out: Record<string, unknown> = {};
      const over = acts.filter(a => a.classList.contains("over")).length;
      out.reachable = acts.every(a => a.classList.contains("over") || seen(a)) && (over > 0) === !!document.querySelector("#activity .act-more");
      const gear = document.querySelector<HTMLElement>('#activity .act[data-pane="settings"]');
      out.gear = seen(gear);
      gear?.click();
      const menu = document.querySelector(".menu-pop");
      out.menu = seen(menu) && menu!.querySelectorAll(".mi").length === 7;
      services.menus!.closeMenus();
      out.noEmpty = [...document.querySelectorAll<HTMLElement>(".status .si")].every(e => !e.offsetWidth || !!e.textContent?.trim() || !!e.querySelector("svg"));
      out.problems = document.querySelectorAll("#st-prob svg.ico").length === 2;
      const key = Object.keys(workspaceStore.files)[0], tab0 = editorStore.currentTabId;
      if (key) services.tabs!.openPath(key);
      out.encoding = document.getElementById("st-enc")?.textContent === "UTF-8";
      if (tab0) services.tabs!.show(tab0);
      if (Object.values(out).some(v => !v)) throw new Error("frame bars: " + JSON.stringify({ ...out, over, h: innerHeight }));
      return { ...out, over, h: innerHeight };
    });
    await step("terminalUI", async () => { await realTerm("echo ui-line"); await new Promise(r => setTimeout(r, 300)); return [...document.querySelectorAll("#term .line")].some(d => d.textContent === "ui-line"); });
    // feature `termgit` (migrada de app.ts para features/termgit.ts nesta sessão): handler
    // `git` do terminal (XC.git). Só os sub-comandos de leitura — status/log/branch/diff/push
    // não mutam estado, por isso o passo fica net-zero sem checkpoint/restore. O `push` do
    // terminal emulado já não finge um push (ADR-0006, R1d): `pushOk` tem de ser false.
    await step("termgit", () => {
      const before = document.querySelectorAll("#term .line").length;
      gitCmd(["status"], "git status");
      gitCmd(["log"], "git log");
      gitCmd(["branch"], "git branch");
      gitCmd(["diff"], "git diff");
      const push = gitCmd(["push"], "git push");
      const added = document.querySelectorAll("#term .line").length - before;
      const lastLines = [...document.querySelectorAll("#term .line")].slice(-added).map(d => d.textContent || "");
      return { linesAdded: added, branchShown: lastLines.some(t => t.includes(gitStore.branch)), pushOk: push && push.ok === true };
    });
    // feature `codereview` (migrada de app.ts para features/codereview.ts nesta sessão):
    // Explain/Code review/Under the hood. explainCmd corre com o provider Claude desligado
    // (restaurado no fim) para exercitar o caminho determinístico sem chamada real ao LLM.
    await step("codereview", () => {
      const errBefore = R.errors.length;
      // qualquer ficheiro aberto do disco serve — escolhe-se um que esteja mesmo em FS.
      const p = Object.keys(workspaceStore.files).find(k => k.startsWith(workspaceStore.root)) || "";
      const findings = reviewFindings(p);
      const claudeBefore = agentStore.providers.claude.on; agentStore.providers.claude.on = false;
      explainCmd();
      agentStore.providers.claude.on = claudeBefore;
      const hostR = document.createElement("div");
      renderCreviewView({ path: p }, hostR);
      const hostH = document.createElement("div");
      renderHoodView({ path: p }, hostH);
      return {
        file: p, findingsIsArray: Array.isArray(findings), findingsCount: findings.length,
        hasScore: /class="score/.test(hostR.innerHTML),
        hasHood: hostH.textContent!.includes(CODEREVIEW_MESSAGES[currentLocale()].underTheHood),
        // ADR-0011 C2g4d: both tabs in the interface's language
        texts: hostH.textContent!.includes(REVIEW_TAB_MESSAGES[currentLocale()].derived) && hostR.textContent!.includes(REVIEW_TAB_MESSAGES[currentLocale()].analyzers),
        errBefore, errAfter: R.errors.length,
      };
    });
    await step("llmLoop", () => unattended(async (signal) => {
      const seen: string[] = [];
      const r = await desktopSample([{ role: "user", content: "list the files" }], { tools: [{ name: "list_files", description: "Lists files", inputSchema: { type: "object", properties: {} }, execute: async () => { seen.push("list_files"); return Object.keys(R.disk); } }], signal });
      return { text: r.text, provider: r.provider, toolsRun: seen };
    })).then(() => { if (String(rep.steps.llmLoop).startsWith("FAIL")) rep.steps.llmLoop = "skipped — no model reachable: " + String(rep.steps.llmLoop).slice(6, 90); });
    // Done-when A: streaming + ferramentas na MESMA resposta. Arma uma ferramenta, pede ao
    // modelo prosa seguida de UM bloco dxaction, e confirma que `onText` cresceu de forma
    // incremental (tokens ao vivo) E que a ferramenta correu (toolsRun) na mesma volta.
    await step("llmStreamTools", () => unattended(async (signal) => {
      const seen: string[] = [];
      const lens: number[] = [];
      const r = await desktopSample(
        [{ role: "user", content: "Primeiro escreve uma frase curta a dizer que vais listar os ficheiros. Depois, numa linha nova, emite EXACTAMENTE este bloco e mais nada a seguir:\n```dxaction\n{\"tool\":\"list_files\",\"input\":{}}\n```" }],
        { tools: [{ name: "list_files", description: "Lista os caminhos dos ficheiros do workspace.", inputSchema: { type: "object", properties: {} }, execute: async () => { seen.push("list_files"); return Object.keys(R.disk); } }], onText: ({ text }) => lens.push(text.length), signal },
      );
      const incremental = lens.length > 1 && lens[lens.length - 1] >= lens[0];
      return { provider: r.provider, chunks: lens.length, incremental, toolsRun: seen, textLen: (r.text || "").length };
    })).then(() => { if (String(rep.steps.llmStreamTools).startsWith("FAIL")) rep.steps.llmStreamTools = "skipped — no model reachable: " + String(rep.steps.llmStreamTools).slice(6, 110); });
    // Done-when B: a superfície de delegação isolada (agent_task_*). submit → status(done,
    // patch não-vazio) num worktree de HEAD sem tocar na árvore de trabalho; depois
    // submit → cancel para provar o cancelamento. Corre sem modelo — é puro backend git.
    await step("agentTask", async () => {
      const res = await R.delegate!([["notes/delegated.txt", "escrito num worktree isolado pelo executor delegado\n"]]);
      const patchHasFile = res.status === "done" && /delegated\.txt/.test(res.patch);
      const untouched = !workspaceStore.files[workspaceStore.root + "notes/delegated.txt"]; // a delegação não toca na árvore real
      const id = await tasks.submit(R.root!, [["notes/cancel.txt", "x\n"]]);
      const cancelled = await R.cancelTask!(id);
      return { status: res.status, patchHasFile, patchLen: res.patch.length, untouched, cancelled };
    });
    // feature `testing` (ADR-0006, R2a): o pane Testing sobre os comandos reais. Escreve um
    // teste Python (unittest: sem projecto cargo, corre depressa) com um caso verde e um
    // vermelho, abre o pane (list_tests), carrega em «Run all» (run_all_tests) e lê o estado
    // de cada teste e a barra de estado; depois corre um só (run_test) pelo ▶ da linha.
    await step("testing", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      writeFile(workspaceStore.root + "test_dx_selftest.py", "import unittest\n\n\nclass T(unittest.TestCase):\n    def test_soma(self):\n        self.assertEqual(1 + 1, 2)\n\n    def test_falha(self):\n        self.assertEqual(1 + 1, 3)\n");
      flushSave(); await idle();
      layoutStore.pane = "test";
      renderTestPane();
      document.querySelector<HTMLElement>('#pane-test [data-action="refresh"]')?.click(); // um ficheiro de testes novo: voltar a descobrir
      const el = () => document.getElementById("pane-test");
      const listed = await wait(() => /test_falha/.test(el()?.textContent || ""), 20000);
      const runAll = el()?.querySelector<HTMLElement>('[data-action="run-all"]');
      runAll?.click();
      const st = () => document.getElementById("st-tests")?.textContent || "";
      const suiteDone = await wait(() => st() === "✓ 1 ✗ 1", 60000);
      const statusAfterSuite = st();
      const one = el()?.querySelector<HTMLElement>('[data-action="run-test"][data-on="test_dx_selftest.py::test_soma"]');
      one?.click();
      await wait(() => st() !== "⟳ testes…" && !el()?.querySelector('[data-action="run-test"][disabled]'), 30000);
      return { listed, suiteDone, statusAfterSuite, statusAfterOne: st(), suiteShown: !!el()?.querySelector("[data-suite-run]") };
    });
    // pesquisa (ADR-0006, R2b): o pane Search procura em toda a pasta pelo backend
    // (search_project) — encontra o teste que o passo `testing` gravou no disco (o
    // notes/selftest.txt do `autosave` ficou em main; o gitflow deixa o repo em develop).
    await step("search", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      renderSearchPane();
      const q = document.getElementById("s-q") as HTMLInputElement | null, res = () => document.getElementById("s-res");
      if (q) { q.value = "ASSERTEQUAL(1 + 1, 3)"; q.dispatchEvent(new Event("input")); } // sem distinguir maiúsculas
      const found = await wait(() => !!res()?.querySelector('[data-p$="test_dx_selftest.py"][data-l="9"]'), 10000);
      return { found, summary: (res()?.querySelector(".sec-empty")?.textContent || "").trim() };
    });
    // outline (ADR-0006, R2c): o Outline do Explorer pelo backend (file_outline — servidor de
    // língua se houver, senão o scanner sintáctico) para o teste Python gravado acima.
    await step("outline", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      openPath(workspaceStore.root + "test_dx_selftest.py");
      const names = () => [...document.querySelectorAll("#outline .s-hit span:last-child")].map(e => e.textContent || "");
      const got = await wait(() => names().includes("test_falha"), 20000);
      return { got, symbols: names() };
    });
    // usages (ADR-0018 G2): quantas vezes se usa cada função Rust, no fim da linha que a define, e a lista ao clicar —
    // o clique é na textarea, que está por cima da nota.
    await step("usages", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const key = workspaceStore.root + "notes/usages.rs";
      writeFile(workspaceStore.root + "notes/usages_caller.rs", "fn dx_caller() { dx_used_fn(); }\n");
      writeFile(key, "fn dx_used_fn() {}\nfn dx_alone_fn() { dx_used_fn(); }\n");
      flushSave(); await idle();
      openPath(key);
      const notes = () => [...document.querySelectorAll<HTMLElement>("#ed-hl .us-inline")];
      await wait(() => notes().length === 2, 20000);
      const texts = notes().map(n => n.textContent || "");
      const r = notes()[0]?.getBoundingClientRect(), ta = document.getElementById("ed-ta")!;
      if (r) ta.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
      await wait(() => !!document.getElementById("lsp-refs"), 10000);
      const listed = [...document.querySelectorAll("#lsp-refs .lsp-ref-w")].map(e => e.textContent || "").sort();
      document.getElementById("lsp-refs")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      const out = { texts, listed, closed: !document.getElementById("lsp-refs") };
      const want = currentLocale() === "ptAO" ? ["2 usos", "sem usos encontrados"] : ["2 uses", "no uses found"];
      if (texts[0] !== want[0] || texts[1] !== want[1] || listed.join() !== "notes/usages.rs:2,notes/usages_caller.rs:1") throw new Error("usages: " + JSON.stringify(out));
      return out;
    });
    // editing (2026-12-02): pares, aspas e a indentação do Enter na textarea real do WebKitGTK — o `insertText`
    // (o caminho do browser, que o jsdom não tem) põe o texto, o cursor fica entre o par, o ficheiro grava-se, e o
    // Ctrl+Z do editor desfaz o Enter.
    await step("editing", async () => {
      const key = workspaceStore.root + "notes/editing.rs";
      writeFile(key, "fn f() ");
      flushSave(); await idle();
      openPath(key);
      const ta = document.getElementById("ed-ta") as HTMLTextAreaElement;
      ta.focus();
      ta.setSelectionRange(7, 7);
      const press = (k: string, o: KeyboardEventInit = {}) => { const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o }); ta.dispatchEvent(e); return e.defaultPrevented; };
      const typed = [press("{"), press("Enter"), press('"')];
      const afterTyping = ta.value, caret = ta.selectionStart;
      flushSave(); await idle();
      const onDisk = (await sh("cat", ["notes/editing.rs"])).stdout;
      press("z", { ctrlKey: true });
      const afterUndo = ta.value;
      const out = { typed, afterTyping, caret, onDisk, afterUndo };
      if (typed.includes(false) || afterTyping !== 'fn f() {\n    ""\n}' || caret !== 14 || onDisk !== afterTyping || afterUndo === afterTyping) throw new Error("editing: " + JSON.stringify(out));
      return out;
    });
    // run (ADR-0006, R2d): o pane Run lista os projectos da pasta pelo backend
    // (detect_projects) e os comandos de cada um — um package.json com um script real.
    await step("run", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      writeFile(workspaceStore.root + "package.json", JSON.stringify({ name: "selftest", scripts: { hello: "echo hello-from-run" } }, null, 2) + "\n");
      flushSave(); await idle();
      layoutStore.pane = "run";
      renderRunPane();
      const el = () => document.getElementById("pane-run");
      const listed = await wait(() => !!el()?.querySelector('[data-run-cmd="npm run hello"]'), 10000);
      return { listed, kinds: [...(el()?.querySelectorAll(".scm-grp .cnt") || [])].map(e => e.textContent) };
    });
    // conta (ADR-0006, R2e1): o pane Conta mostra o utilizador e a máquina reais (whoami/
    // hostname) e a identidade git, em vez de uma identidade fixa.
    await step("account", () => {
      renderAccountPane();
      const t = document.getElementById("pane-account")?.textContent || "";
      return { user: R.user, host: R.host, git: R.gitName || null, shown: !!R.user && t.includes(R.user), noFake: !/walter|Team SYS/.test(t) || R.user === "walter" };
    });
    // code review (ADR-0006, R2e2): a tab junta às regras locais os analisadores reais do
    // projecto (review_code, âmbito file) para o teste Python gravado acima.
    await step("review", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const host = document.createElement("div");
      document.body.appendChild(host);
      renderCreviewView({ path: workspaceStore.root + "test_dx_selftest.py" }, host);
      const sec = () => host.querySelector(".cr-analyzers");
      const done = await wait(() => !!sec() && !(sec()!.textContent || "").includes(ANALYZER_MESSAGES[currentLocale()].running), 120000);
      const r = { done, analyzers: [...(sec()?.querySelectorAll(".tag") || [])].map(t => t.textContent).filter(t => t && t.includes("·")), findings: sec()?.querySelectorAll(".rv").length || 0, failed: (sec()?.textContent || "").includes(REVIEW_TAB_MESSAGES[currentLocale()].reviewFailed.split("{")[0]) };
      /* ADR-0012 B6e: the markup has no style attribute — the arc of the score, the row of analyzers and the colour of one
         that ran come from a class or are set once drawn */
      const css = (s: string, k: string) => { const el = host.querySelector(s); return el ? getComputedStyle(el).getPropertyValue(k) : "missing"; };
      const styles = { arc: css(".cr-ring", "--deg"), title: css("h1", "margin-bottom"), runs: css(".cr-runs", "display"), ran: css(".cr-analyzers .tag.live", "color"), green: "" };
      const probe = document.createElement("i"); probe.style.color = "var(--green)"; host.appendChild(probe); styles.green = getComputedStyle(probe).color;
      host.remove();
      if (!done || r.failed || !/^[\d.]+deg$/.test(styles.arc) || styles.title !== "0px" || styles.runs !== "flex" || (styles.ran !== "missing" && styles.ran !== styles.green)) // "missing": no analyzer for this file is installed here
        throw new Error("review: " + JSON.stringify({ ...r, styles }));
      return { ...r, styles };
    });
    // board (ADR-0014 P7b): o quadro antigo não corre issues, nem com o agente disponível — di-lo, a issue fica onde estava
    // e o git não muda; o sprint di-lo uma vez e acaba. Quem entrega uma issue ao Co-Dev é o Project (passo `projectWork`).
    await step("board", async () => {
      writeFile(workspaceStore.root + ".dxtutor/commands.json", JSON.stringify({ test: "python3 -m unittest -k test_soma test_dx_selftest" }) + "\n");
      commit("chore: comandos do projecto para o selftest"); await idle(); await idle();
      const codev = services.codev! as { -readonly [K in "agentAvailable"]: NonNullable<typeof services.codev>[K] }, prevA = codev.agentAvailable;
      codev.agentAvailable = () => true;
      try {
        const state = async () => (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim() + " " + (await git("for-each-ref", "--format=%(refname) %(objectname)")).stdout.trim();
        const it = mkIssue({ title: "Selftest do board", agent: "be", sprint: 0, stage: "todo" });
        const gitBefore = await state();
        await delegate(it.id);
        const sprintEnds = await Promise.race([Promise.resolve(runSprint(0)).then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 10000))]);
        await idle(); await idle();
        const gitAfter = await state(), gitSame = gitAfter === gitBefore, stage = it.stage;
        if (stage !== "todo" || it.branch || !gitSame || !sprintEnds) throw new Error("the old board ran an issue: " + JSON.stringify({ stage, branch: it.branch, gitBefore, gitAfter, sprintEnds }));
        /* U7p18 do ADR-0004: o `BL` saiu do `window`. Prova que os dois caminhos chegam ao MESMO backlog:
           o badge do Tasks é do `features/shell.ts`, que IMPORTA o `BL` (avalia depois do quadro), e o
           `features/tasks.ts` lê-o pelo registo `services.board` (avalia antes; com um Project o pane não o mostra). */
        const was = it.stage;
        it.stage = "func";
        badges();
        const badge = (document.querySelector('.act[data-pane="tasks"] .badge') as HTMLElement | null)?.textContent ?? "";
        const sameBoard = services.board!.BL === BL;
        it.stage = was;
        /* ADR-0012 B6f: the board's markup has no style attribute — the sprint tag, the points and the colours come from a
           class or are set once drawn */
        const host = document.createElement("div"); document.body.appendChild(host);
        BL.view = -1; renderBoardView({}, host);
        const css = (s: string, k: string) => { const el = host.querySelector(s); return el ? getComputedStyle(el).getPropertyValue(k) : "missing"; };
        const styles = { points: css(".kb-pts", "font-size"), avatar: css(".kc .av", "background-color"), bar: host.querySelector<HTMLElement>(".kb-prog i")?.style.width ?? "missing", tag: Math.round((host.querySelector(".kc-m")?.getBoundingClientRect().right ?? 0) - (host.querySelector(".kc-m .tag")?.getBoundingClientRect().right ?? -99)) };
        host.remove();
        if (styles.points !== "12px" || styles.avatar === "rgba(0, 0, 0, 0)" || styles.avatar === "missing" || styles.bar !== "0%" || styles.tag !== 0) throw new Error("board styles: " + JSON.stringify(styles));
        // ADR-0014 P4b4: este quadro é só memória. Ao reabrir a pasta fica vazio, e não há nada antigo a passar
        const inv = window.__TAURI__!.core.invoke as (c: string, a: Record<string, unknown>) => Promise<unknown>;
        document.dispatchEvent(new CustomEvent("dx:workspace", { detail: { root: R.root } }));
        await idle();
        if (BL.issues.length) throw new Error("the in-memory board survived reopening the folder");
        if ((await inv("board_move_to_project", { root: R.root, project: R.root, lang: "en" })) !== null) throw new Error("something moved from an old board that does not exist");
        return { stage, gitSame, sprintEnds, badgeFromImport: badge, sameBoardFromRegistry: sameBoard, styles };
      } finally { codev.agentAvailable = prevA; }
    });
    // equipa (ADR-0006, R3c): os escopos vêm da estrutura da pasta (o package.json do passo
    // `run` dá um frontend na raiz) e o .dxtutor/team.json do projecto manda; gravar a equipa
    // escreve-o no disco.
    await step("team", async () => {
      const AGENTS = services.team!.AGENTS;
      writeFile(workspaceStore.root + ".dxtutor/team.json", JSON.stringify({ agents: { qa: { paths: ["e2e/**"], cmds: ["npm run e2e"] } } }) + "\n");
      flushSave(); await idle();
      document.dispatchEvent(new CustomEvent("dx:workspace", { detail: { root: R.root } }));
      await new Promise(r => setTimeout(r, 300));
      const fe = AGENTS.fe.paths.slice(), qa = AGENTS.qa.paths.slice();
      AGENTS.db.paths = ["sql/**"]; saveTeam(); flushSave(); await idle();
      const onDisk = (await sh("cat", [".dxtutor/team.json"])).stdout;
      // ADR-0012 B6b: as cores e as larguras calculadas chegam ao elemento sem atributo `style` no markup
      services.team!.openTeam();
      await new Promise(r => setTimeout(r, 300));
      const avatars = [...document.querySelectorAll<HTMLElement>(".tm-agents .av[data-sty-bg]")];
      const painted = avatars.filter(a => !["", "rgba(0, 0, 0, 0)", "transparent"].includes(getComputedStyle(a).backgroundColor)).length;
      const keyWidth = getComputedStyle(document.querySelector(".tm-k")!).width;
      if (!avatars.length || painted !== avatars.length || keyWidth !== "120px") throw new Error(`team styles: ${painted}/${avatars.length} avatars, key ${keyWidth}`);
      return { fe, qa, savedToDisk: /"sql\/\*\*"/.test(onDisk), avatars: avatars.length, painted, keyWidth };
    });
    /* ADR-0014 P1 (Q6): the architecture design lives in the project (`.dxtutor/arch.json`), also when git ignores the
       folder; a change on the disk becomes the design, and a file that cannot be read is never written over */
    await step("archFile", async () => {
      const { archStudio } = await import("../../features/arch/index");
      const rel = ".dxtutor/arch.json", exclude = ".git/info/exclude", names = () => archStudio.state().design.components.map((c) => c.name);
      const disk = async () => (await sh("cat", [rel])).stdout, write = (to: string, text: string) => sh("sh", ["-c", "printf '%s' \"$1\" > \"$2\"", "sh", text, to]), put = async (text: string) => { await write(rel, text); await ctx.reloadDisk(); };
      const ignore = (await sh("cat", [exclude])).stdout;
      flushSave(); await idle();
      try {
        archStudio.ensureLoaded(); archStudio.syncFile();
        const before = { names: names(), file: await disk() };
        archStudio.add("service", "Orders"); flushSave(); await idle();
        const written = JSON.parse(await disk()).design.components.map((c: { name: string }) => c.name);
        await write(exclude, ignore + "\n.dxtutor/\n");
        await put((await disk()).replace('"name": "Orders"', '"name": "Billing"'));
        const fromDisk = names();
        await put("<<<<<<< HEAD\n");
        archStudio.add("service", "Lost"); flushSave(); await idle();
        const out = { before, written, fromDisk, kept: await disk(), notice: archStudio.state().notice.includes(rel) };
        if (before.names.length || before.file || written.join() !== "Orders" || fromDisk.join() !== "Billing" || out.kept !== "<<<<<<< HEAD\n" || !out.notice) throw new Error("archFile: " + JSON.stringify(out));
        return out;
      } finally {
        await sh("rm", ["-f", rel]); await write(exclude, ignore); await ctx.reloadDisk();
      }
    });
    // F5.2/F5.5 (bloco 3 dos RF restantes): as regras do arquitecto e um ADR pelos comandos reais —
    // gravar as regras (validadas no Rust), aceitar o ADR (o estado e quem aprovou ficam escritos)
    // e o commit do arquitecto só com esses dois ficheiros. O team.json do passo anterior não
    // nomeia pessoas: os papéis não se aplicam aqui (o teste do Rust cobre-os).
    await step("archRules", async () => {
      const root = R.root as string;
      writeFile(workspaceStore.root + "docs/adr/0001-queue.md", "# Use a queue\n\nStatus: proposed\n");
      flushSave(); await idle();
      const saved = await tauriRulesGateway.save(root, {
        layers: [{ name: "domain", paths: ["src/domain/**"], mayUse: [], imports: [] }],
        libraries: { forbidden: ["moment"], approved: [] },
        naming: [],
        exceptions: [{ adr: "0001", rule: "library:moment" }],
      });
      const adrs = await tauriRulesGateway.adrs(root);
      const accepted = await tauriRulesGateway.acceptAdr(root, "docs/adr/0001-queue.md");
      const hash = await tauriRulesGateway.commit(root, [".dxtutor/architecture.toml", "docs/adr/0001-queue.md"], "docs(arch): selftest rules");
      const files = (await git("show", "--name-only", "--format=", "HEAD")).stdout.trim().split("\n");
      const onDisk = (await sh("cat", ["docs/adr/0001-queue.md"])).stdout;
      // F4.4 (bloco 4): o commit próprio do template de prompt, só com esse ficheiro
      writeFile(workspaceStore.root + ".dxtutor/prompts/issue.en.md", "# Role\n{{id}} — {{titulo}}\n");
      flushSave(); await idle();
      await tauriRulesGateway.commit(root, [".dxtutor/prompts/issue.en.md"], "docs(prompt): selftest template");
      const tpl = (await git("show", "--name-only", "--format=", "HEAD")).stdout.trim();
      const out = { saved: saved.exists && saved.rules.layers.length === 1, adrs: adrs.map(a => a.id), accepted: accepted.accepted, approvedBy: /Approved by: /.test(onDisk), hash, files, template: tpl };
      if (!out.saved || !out.accepted || !out.approvedBy || !files.includes(".dxtutor/architecture.toml") || !files.includes("docs/adr/0001-queue.md") || tpl !== ".dxtutor/prompts/issue.en.md") throw new Error("arch rules: " + JSON.stringify(out));
      return out;
    });
    // depuração (ADR-0006, R4): o gdb do backend. Sem gdb no sistema, o pane di-lo (o caminho
    // honesto); com gdb, uma sessão real sobre um binário Cargo pequeno com um breakpoint:
    // pára na linha, lê as variáveis, dá um passo e corre até ao fim.
    await step("debug", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const available = !!(await inv("debug_available"));
      const pane = () => document.getElementById("pane-debug")?.textContent || "";
      if (!available) { await startDebug(); return { available, saysNoGdb: /O gdb não está instalado|gdb is not installed/.test(pane()) }; }
      // a member of the root workspace below: its own [workspace] table made cargo refuse («multiple workspace roots»)
      writeFile(workspaceStore.root + "dbgself/Cargo.toml", '[package]\nname = "dbgself"\nversion = "0.1.0"\nedition = "2021"\n');
      writeFile(workspaceStore.root + "dbgself/src/main.rs", "fn main() {\n    let answer = 40 + 2;\n    let block = vec![7u8; 48 << 20];\n    println!(\"{answer} {}\", block.len());\n}\n");
      writeFile(workspaceStore.root + "Cargo.toml", '[workspace]\nmembers = ["dbgself"]\nresolver = "2"\n');
      flushSave(); await idle();
      // the breakpoints persist (LS) across runs: toggling blindly could remove one left by an earlier run
      // line 2, not 3: a line breakpoint on `println!` resolves to several locations (the macro), so each
      // continue stops on line 3 again — real lldb behaviour; `let answer = 40 + 2;` has one location
      for (const old of [workspaceStore.root + "dbgself/src/main.rs:3"]) if (dbgBreaks.has(old)) toggleBp(workspaceStore.root + "dbgself/src/main.rs", 3);
      const bpKeyNow = workspaceStore.root + "dbgself/src/main.rs:2", breaks = dbgBreaks;
      if (!breaks.has(bpKeyNow)) toggleBp(workspaceStore.root + "dbgself/src/main.rs", 2);
      await startDebug();
      const stoppedAt = dbgCurrent();
      // A7: over DAP (lldb-dap) when it is installed — the engine, then (after the step, once `answer`
      // exists) the variables tree and the values inline
      const engine = document.querySelector("#pane-debug .dbg-engine")?.textContent || "gdb";
      await dbgStep();
      await wait(() => !dbgCurrent() || dbgCurrent()!.line !== 2, 20000);
      const after = dbgCurrent();
      const vars = /answer/.test(pane());
      const inline = [...document.querySelectorAll("#ed-hl .dv-inline")].map(e => e.textContent).join(" | ");
      /* 2026-12-22: o assistente (#pc-dbg) tem o diário da sessão real, à esquerda, e os próximos passos, à direita */
      const kinds = () => [...document.querySelectorAll("#pc-dbg .dbg-feed .df")].map((e) => e.classList[1]);
      const assist = { feed: kinds(), next: document.querySelectorAll('#pc-dbg .dbg-side .dbg-p[data-action]').length };
      /* 2026-12-22: o que o programa gastou — os recursos medidos no processo real, o custo do passo, e os 48 MB da
         linha 3 como anomalia, no pane e no diário */
      const rows = () => Object.fromEntries([...document.querySelectorAll<HTMLElement>("#pane-debug .ru[data-res]")].map((e) => [e.dataset.res ?? "", e.textContent ?? ""]));
      const usage: { rows: Record<string, string>; cost?: string; tip?: string | null } = { rows: rows() };
      if (after && engine !== "gdb") {
        await dbgStep();
        await wait(() => !!document.querySelector("#pane-debug .dbg-tip"), 20000);
        Object.assign(usage, { rows: rows(), cost: document.querySelector("#pane-debug .dbg-at .dbg-cost")?.textContent ?? "", tip: document.querySelector("#pane-debug .dbg-tip")?.textContent ?? null });
        if (!/[0-9.]+ MB/.test(usage.rows.mem ?? "") || !usage.cost?.includes("MB") || !document.querySelector('#pane-debug .dbg-tip[data-finding="memJump"]') || !kinds().includes("tip"))
          throw new Error("the debugged program is not measured: " + JSON.stringify(usage));
      }
      if (after) await startDebug(); // continuar até ao fim
      if (breaks.has(bpKeyNow)) toggleBp(workspaceStore.root + "dbgself/src/main.rs", 2); // a próxima execução começa limpa
      const assistEnd = kinds();
      if (engine !== "gdb" && (!assist.feed.includes("look") || !assist.feed.includes("stop") || assist.next < 4 || assistEnd[assistEnd.length - 1] !== "ok"))
        throw new Error("the debug assistant has no session diary: " + JSON.stringify({ assist, assistEnd }));
      /* 2026-12-22: um programa que não compila — o F5 pára na compilação e o assistente mostra o erro e o sítio
         (antes ficava igual e o F5 parecia não fazer nada) */
      writeFile(workspaceStore.root + "dbgself/src/main.rs", "fn main() {\n    let answer: u32 = \"forty\";\n    println!(\"{answer}\");\n}\n");
      flushSave(); await idle();
      await startDebug();
      await wait(() => !!document.querySelector("#pc-dbg .dbg-err"), 60000);
      const buildFail = { errors: [...document.querySelectorAll("#pc-dbg .dbg-err")].map((e) => e.getAttribute("data-on")), out: !!document.querySelector("#pc-dbg .dbg-feed pre.dbg-out"), session: !!dbgCurrent() };
      writeFile(workspaceStore.root + "dbgself/src/main.rs", "fn main() {\n    let answer = 40 + 2;\n    println!(\"{answer}\");\n}\n");
      flushSave(); await idle();
      if (!buildFail.errors.some((e) => /dbgself\/src\/main\.rs:2$/.test(e || "")) || !buildFail.out || buildFail.session)
        throw new Error("a build that fails does not show in the debug assistant: " + JSON.stringify(buildFail));
      return { available, engine, stoppedAt, vars, inline, after, usage, assist, assistEnd, buildFail, ended: /O programa terminou|The program ended/.test(pane()), pane: pane().slice(0, 400) };
    });
    // r23 F2 (aceitação do brief): o teste `evicts_least_recently_used` falha no depurador real — «Debug
    // Test…» constrói os testes, depura esse com --exact, pára no panic (Just My Code leva ao frame do
    // teste, o cartão mostra left/right), a consola avalia nesse frame e a memória de `c` lê-se; depois da
    // correcção (`pop_front`), uma segunda sessão pára num breakpoint, corre até ao cursor e o teste passa.
    // A barra flutuante mostra só o que funciona e diz porquê falta o resto (sem rr: andar para trás).
    await step("debugR23", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const host = await inv("debug_capabilities") as { available: boolean; adapter: string | null; timeTravel: { available: boolean; reason: string } };
      if (!host.available) return { host, skipped: "no DAP adapter (lldb-dap)" };
      const pane = () => document.getElementById("pane-debug")?.textContent || "";
      const lib = workspaceStore.root + "dbglru/src/lib.rs";
      writeFile(workspaceStore.root + "dbglru/Cargo.toml", '[package]\nname = "dbglru"\nversion = "0.1.0"\nedition = "2021"\n');
      writeFile(lib, LRU_SRC);
      writeFile(workspaceStore.root + "Cargo.toml", '[workspace]\nmembers = ["dbgself", "dbglru"]\nresolver = "2"\n');
      flushSave(); await idle();
      const pickTest = async (): Promise<boolean> => {
        if (!(await wait(() => [...document.querySelectorAll("#pal.show #pal-list .pi")].some(e => /evicts_least_recently_used/.test(e.textContent || "")), 240000))) return false;
        (([...document.querySelectorAll("#pal-list .pi")].find(e => /evicts_least_recently_used/.test(e.textContent || ""))) as HTMLElement).click();
        return true;
      };
      const run1 = dbgTest();
      const picked = await pickTest();
      await run1;
      const at = dbgCurrent();
      // the panic's message can reach the debugger after the stop: the card comes with it
      await wait(() => /right/.test(document.getElementById("dbg-exc")?.textContent || ""), 10000);
      const card = document.getElementById("dbg-exc")?.textContent || "";
      const toolbar = [...document.querySelectorAll("#dbg-tb button")].map(b => b.getAttribute("data-on"));
      const missing = document.querySelector("#dbg-tb .dbg-tb-miss")?.getAttribute("title") || "";
      const libRow = !!document.querySelector("#pane-debug .dbg-lib");
      // the console evaluates in the test's frame
      const con = document.getElementById("dbg-con-in") as HTMLInputElement | null;
      if (con) { con.value = "c.cap"; con.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }
      await wait(() => !!document.querySelector("#pane-debug .dbg-cl.out, #pane-debug .dbg-cl.err"), 15000);
      const conOut = document.querySelector("#pane-debug .dbg-cl.out, #pane-debug .dbg-cl.err")?.textContent || "";
      // a variable's bytes (the cache `c`)
      const mem = document.querySelector('#pane-debug [data-action="dbg-mem"]') as HTMLElement | null;
      mem?.click();
      await wait(() => !!document.querySelector("#pane-debug .dbg-hex"), 10000);
      const hexRows = document.querySelectorAll("#pane-debug .dbg-hex").length;
      await dbgStop();
      const first = { picked, at: at && `${at.path.split("/").pop()}:${at.line}`, card: card.slice(0, 200), leftRight: /left\s*None/.test(card) && /right\s*Some\(1\)/.test(card), toolbar, missing: missing.slice(0, 200), libRow, conOut, hexRows };
      // the fix (one line), then: a breakpoint on `c.get("a");`, run to the assertion, continue to the end
      writeFile(lib, LRU_SRC.replace("self.order.pop_back()", "self.order.pop_front()"));
      flushSave(); await idle();
      const lines = LRU_SRC.split("\n"), lineOf = (re: RegExp) => lines.findIndex(l => re.test(l)) + 1;
      const bpLine = lineOf(/^\s*c\.get\("a"\);/), assertLine = lineOf(/assert_eq!\(c\.get\("a"\), Some\(1\)\)/);
      const bpKeyNow = lib + ":" + bpLine;
      if (!dbgBreaks.has(bpKeyNow)) toggleBp(lib, bpLine);
      const run2 = dbgTest();
      const picked2 = await pickTest();
      await run2;
      const atBp = dbgCurrent();
      const ta = document.getElementById("ed-ta") as HTMLTextAreaElement | null;
      if (ta) { const off = ta.value.split("\n").slice(0, assertLine - 1).join("\n").length + 1; ta.selectionStart = ta.selectionEnd = off; }
      await dbgRunToCursor();
      const atCursor = dbgCurrent();
      if (dbgBreaks.has(bpKeyNow)) toggleBp(lib, bpLine);
      await startDebug(); // continue: the fixed test passes and the program ends
      await wait(() => /terminou|ended/i.test(pane()), 20000);
      const passed = /c[oó]digo 0|code 0/.test(pane());
      const out = { ...first, picked2, atBp: atBp?.line, bpLine, atCursor: atCursor?.line, assertLine, passed, timeTravel: host.timeTravel.reason };
      if (!picked || !first.leftRight || !first.at?.startsWith("lib.rs:") || toolbar.includes("back") || !missing || !/= 2|2$/.test(conOut) || !atBp || atBp.line !== bpLine || atCursor?.line !== assertLine || !passed)
        throw new Error("debugR23: " + JSON.stringify(out));
      return out;
    });
    // ADR-0020 L1: o Co-Dev conduz a sessão do F5. Os pedidos chegam como os da ferramenta `debugger`
    // (`codev-agent://debug`, aqui emitidos pela página: o lado do Rust que espera tem os testes dele) e correm pelo
    // MESMO motor do pane: o breakpoint entra no gutter, o teste da LRU (com o bug) lança-se pelo nome sem a paleta, pára
    // no breakpoint com o pane a dizer que é o Co-Dev, o `eval` aparece na consola, um passo, o `continue` pára no
    // panic, e o `stop` fecha. O comando da resposta existe e diz `false` a um pedido que já ninguém espera.
    await step("codevDebugger", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const T = window.__TAURI__ as unknown as { core: { invoke(c: string, a?: Record<string, unknown>): Promise<unknown> }; event: { emit(n: string, p: unknown): Promise<void> } };
      const host = await T.core.invoke("debug_capabilities") as { available: boolean };
      if (!host.available) return { skipped: "no DAP adapter (lldb-dap)" };
      const lib = workspaceStore.root + "dbglru/src/lib.rs";
      if (!workspaceStore.files[lib]) return { skipped: "debugR23 did not write the LRU crate" };
      if (dbgCurrent()) await dbgStop();
      writeFile(lib, LRU_SRC);
      flushSave(); await idle();
      const pane = () => document.getElementById("pane-debug")?.textContent || "";
      const conLines = () => [...document.querySelectorAll("#pane-debug .dbg-cl")].map((e) => e.textContent || "");
      let seq = 0;
      const ask = (action: string, a: Record<string, unknown> = {}) => T.event.emit("codev-agent://debug", { session: null, request: `selftest-dbg-${++seq}`, action, ...a });
      const lines = LRU_SRC.split("\n"), bpLine = lines.findIndex((l) => /^\s*c\.get\("a"\);/.test(l)) + 1;
      const nobody = await T.core.invoke("codev_agent_debug_reply", { request: "selftest-nobody", state: null, error: "x" });
      await ask("break", { file: "dbglru/src/lib.rs", line: bpLine, condition: null });
      const inGutter = await wait(() => dbgBreaks.has(lib + ":" + bpLine), 10000);
      await ask("start", { test: "evicts_least_recently_used", target: null, args: [] });
      const atBp = await wait(() => dbgCurrent()?.line === bpLine, 240000);
      const drives = await wait(() => /Co-Dev is driving|O Co-Dev conduz/.test(pane()), 10000); // drawn once the frame is read; the buttons say «Co-Dev» too
      await ask("eval", { expression: "c.cap" });
      await wait(() => conLines().some((l) => /2/.test(l) && !/^c\.cap$/.test(l)), 15000);
      const evaluated = conLines().slice(-2);
      await ask("step", { kind: "over" });
      const stepped = await wait(() => (dbgCurrent()?.line ?? 0) > bpLine, 20000);
      await ask("continue");
      await wait(() => /right/.test(document.getElementById("dbg-exc")?.textContent || ""), 60000);
      const panicCard = (document.getElementById("dbg-exc")?.textContent || "").slice(0, 160);
      const palette = !!document.querySelector("#pal.show");
      await ask("clear", { file: "dbglru/src/lib.rs", line: bpLine });
      await ask("stop");
      const stopped = await wait(() => !dbgCurrent() && !dbgBreaks.has(lib + ":" + bpLine), 20000);
      const out = { nobody, inGutter, atBp, drives, evaluated, stepped, panicCard, palette, stopped };
      if (nobody !== false || !inGutter || !atBp || !drives || !evaluated.some((l) => /2/.test(l)) || !stepped || !/right/.test(panicCard) || palette || !stopped)
        throw new Error("codevDebugger: " + JSON.stringify(out));
      return out;
    });
    // ADR-0020 L2: o ciclo inteiro, como o agente o faz — lê o valor errado, chega ao panic, corrige (com uma linha a
    // mais ACIMA do breakpoint), lança o MESMO teste sem fechar a sessão: recompila, o breakpoint segue a linha dele, o
    // valor volta ao lado do que dava antes, e a corrida que dava panic acaba com o código 0.
    await step("codevDebugCycle", async () => {
      const host = await window.__TAURI__!.core.invoke("debug_capabilities") as { available: boolean };
      if (!host.available) return { skipped: "no DAP adapter (lldb-dap)" };
      const lib = workspaceStore.root + "dbglru/src/lib.rs", file = "dbglru/src/lib.rs", expression = "c.order.head";
      if (!workspaceStore.files[lib]) return { skipped: "debugR23 did not write the LRU crate" };
      if (dbgCurrent()) await dbgStop();
      writeFile(lib, LRU_SRC);
      flushSave(); await idle();
      const act = (action: Parameters<typeof dbgAgentAct>[0]["action"], a: object = {}) => dbgAgentAct({ request: "selftest-cycle", action, ...a });
      const line = LRU_SRC.split("\n").findIndex((l) => /assert_eq!\(c\.get\("a"\), Some\(1\)\)/.test(l)) + 1;
      const start = { test: "evicts_least_recently_used" };
      // the assertion's line has more than one location in the binary: lldb can stop there again before going on
      const go = async (at: number) => { let a = await act("continue"); for (let i = 0; i < 4 && a.state.stop?.line === at && !a.state.panic; i++) a = await act("continue"); return a; };
      await act("break", { file, line });
      const one = await act("start", start), bad = await act("eval", { expression }), panic = await go(line);
      const fixed = LRU_SRC.replace("            let old = self.order.pop_back()", "            // the least recently used is at the front\n            let old = self.order.pop_front()");
      writeFile(lib, fixed);
      flushSave(); await idle();
      const two = await act("start", start), good = await act("eval", { expression });
      const pane = (document.getElementById("pane-debug")?.textContent || "").match(/Co-Dev[^.]*/)?.[0] ?? "";
      const end = await go(line + 1);
      const gutter = [...dbgBreaks].filter((b) => b.startsWith(lib));
      await act("clear", { file, line: line + 1 });
      if (dbgCurrent()) await dbgStop();
      writeFile(lib, LRU_SRC);
      flushSave(); await idle();
      const errors = [one, bad, panic, two, good, end].map((a) => a.error).filter(Boolean);
      const out = {
        errors, line, first: one.state.stop?.line, bad: bad.state.value, panic: (panic.state.panic ?? "").slice(0, 300),
        run: (two.state.run ?? 0) - (one.state.run ?? 1), second: two.state.stop?.line, moved: two.state.moved, recheck: two.state.recheck, good: good.state.value, before: good.state.valueBefore,
        pane, end: end.state.status, exit: end.state.exitCode, outcomeBefore: (end.state.outcomeBefore ?? "").slice(0, 80), gutter, left: [...dbgBreaks].filter((b) => b.startsWith(lib)),
      };
      if (errors.length || out.first !== line || !/left/.test(out.panic) || out.run !== 1 || out.second !== line + 1 || out.moved?.length !== 1 || !out.recheck?.length
        || !out.before || !out.good || out.good.endsWith(out.before.split(" ").pop()!) || out.end !== "ended" || out.exit !== 0 || !out.outcomeBefore.startsWith("panic")
        || !gutter.includes(`${lib}:${line + 1}`) || out.left.length)
        throw new Error("codevDebugCycle: " + JSON.stringify(out));
      return out;
    });
    // ADR-0020 L3: «Co-Dev, investiga daqui». A pessoa lança o teste (pela paleta) e pára no breakpoint dela; o botão
    // real entrega a sessão VIVA e abre um `/debug` (aqui um registo falso guarda o pedido: nenhum turno do modelo
    // corre). Daí o Co-Dev lê o estado, o valor errado, corrige e lança o mesmo teste sobre a sessão da pessoa.
    await step("codevInvestigate", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const host = await window.__TAURI__!.core.invoke("debug_capabilities") as { available: boolean };
      if (!host.available) return { skipped: "no DAP adapter (lldb-dap)" };
      const lib = workspaceStore.root + "dbglru/src/lib.rs", expression = "c.order.head", NAME = /evicts_least_recently_used/;
      if (!workspaceStore.files[lib]) return { skipped: "debugR23 did not write the LRU crate" };
      if (dbgCurrent()) await dbgStop();
      writeFile(lib, LRU_SRC);
      flushSave(); await idle();
      const line = LRU_SRC.split("\n").findIndex((l) => /assert_eq!\(c\.get\("a"\), Some\(1\)\)/.test(l)) + 1, key = lib + ":" + line;
      const act = (action: Parameters<typeof dbgAgentAct>[0]["action"], a: object = {}) => dbgAgentAct({ request: "selftest-investigate", action, ...a });
      const go = async () => { let a = await act("continue"); for (let i = 0; i < 4 && a.state.stop?.line === line && !a.state.panic; i++) a = await act("continue"); return a; };
      const asked: string[] = [];
      const real = codevAsk.registerInvestigator({ available: () => true, start: (q) => { asked.push(q); return Promise.resolve(true); } });
      try {
        if (!dbgBreaks.has(key)) toggleBp(lib, line);
        const run = dbgTest();
        const item = () => [...document.querySelectorAll<HTMLElement>("#pal.show #pal-list .pi")].find((e) => NAME.test(e.textContent || ""));
        if (!(await wait(() => !!item(), 240000))) throw new Error("codevInvestigate: no test to pick");
        item()!.click();
        await run;
        const mine = dbgCurrent()?.line;
        const button = document.querySelector<HTMLElement>('#pane-debug [data-action="dbg-investigate"]');
        const label = button?.textContent ?? "";
        button?.click();
        await wait(() => asked.length > 0, 30000);
        const pane = (document.getElementById("pane-debug")?.textContent || "").match(/Co-Dev[^.]*investigate from here/)?.[0] ?? "";
        const st = await act("state"), bad = await act("eval", { expression }), panic = await go();
        const cardButton = await wait(() => !!document.querySelector('#dbg-exc [data-action="dbg-investigate"]'), 10000);
        writeFile(lib, LRU_SRC.replace("self.order.pop_back()", "self.order.pop_front()"));
        flushSave(); await idle();
        const two = await act("start", { test: st.state.handed?.test ?? "" }), good = await act("eval", { expression }), end = await go();
        const errors = [st, bad, panic, two, good, end].map((a) => a.error).filter(Boolean);
        const out = {
          errors, line, mine, label, asked, pane, at: st.state.stop?.line, handed: st.state.handed, bad: bad.state.value, panic: (panic.state.panic ?? "").slice(0, 300), cardButton,
          run: two.state.run, second: two.state.stop?.line, good: good.state.value, before: good.state.valueBefore, end: end.state.status, exit: end.state.exitCode, kept: dbgBreaks.has(key),
        };
        if (errors.length || mine !== line || !label || asked.length !== 1 || !asked[0].startsWith("/debug ") || !asked[0].includes(`dbglru/src/lib.rs:${line}`) || !pane || out.at !== line
          || !NAME.test(out.handed?.test ?? "") || !/left/.test(out.panic) || !cardButton || out.run !== 2 || out.second !== line || !out.before || !out.good || out.good.endsWith(out.before.split(" ").pop()!)
          || out.end !== "ended" || out.exit !== 0 || !out.kept)
          throw new Error("codevInvestigate: " + JSON.stringify(out));
        return out;
      } finally {
        codevAsk.registerInvestigator(real);
        if (dbgBreaks.has(key)) toggleBp(lib, line);
        if (dbgCurrent()) await dbgStop();
        writeFile(lib, LRU_SRC);
        flushSave(); await idle();
      }
    });
    // ADR-0020 L4: o depurador interactivo, com o rato e os botões reais. Parado no teste da LRU: o rato sobre `c` mostra o
    // valor no editor; o ✎ muda `c.cap` e o rato mostra o novo; o código muda (a cache nasce com 3) e o Restart recompila
    // antes de lançar — na mesma linha, `c.cap` é 3 e não o 2 do binário antigo.
    await step("debugInteractive", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const host = await window.__TAURI__!.core.invoke("debug_capabilities") as { available: boolean };
      if (!host.available) return { skipped: "no DAP adapter (lldb-dap)" };
      const lib = workspaceStore.root + "dbglru/src/lib.rs", NAME = /evicts_least_recently_used/;
      if (!workspaceStore.files[lib]) return { skipped: "debugR23 did not write the LRU crate" };
      if (dbgCurrent()) await dbgStop();
      writeFile(lib, LRU_SRC);
      flushSave(); await idle();
      const line = LRU_SRC.split("\n").findIndex((l) => /assert_eq!\(c\.get\("a"\), Some\(1\)\)/.test(l)) + 1, key = lib + ":" + line;
      const card = () => { const el = document.getElementById("lsp-hover"); return el && !el.classList.contains("hidden") ? el.textContent || "" : ""; };
      const hover = async (want: RegExp): Promise<string> => {
        await new Promise((r) => setTimeout(r, 500)); // the editor scrolls to the stop: a scroll closes the card
        const ta = document.getElementById("ed-ta") as HTMLTextAreaElement;
        const m = metricsOf(ta), from = ta.value.split("\n").slice(0, line - 1).join("\n").length + 1;
        const at = pointOfOffset(ta.value, ta.value.indexOf("c.get", from), m), r = ta.getBoundingClientRect();
        ta.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: r.left + at.x + m.charWidth / 2, clientY: r.top + at.y + m.lineHeight / 2 }));
        await wait(() => want.test(card()), 15000);
        return card().slice(0, 300);
      };
      const rowOf = (name: string) => [...document.querySelectorAll<HTMLElement>("#pane-debug .dvx")].find((x) => x.querySelector(".k")?.textContent?.trim() === name);
      try {
        if (!dbgBreaks.has(key)) toggleBp(lib, line);
        const run = dbgTest();
        const item = () => [...document.querySelectorAll<HTMLElement>("#pal.show #pal-list .pi")].find((e) => NAME.test(e.textContent || ""));
        if (!(await wait(() => !!item(), 240000))) throw new Error("debugInteractive: no test to pick");
        item()!.click();
        await run;
        const at = dbgCurrent()?.line, before = await hover(/cap = 2/);
        if (!rowOf("cap")) rowOf("c")?.click();
        await wait(() => !!rowOf("cap"), 10000);
        /* ADR-0012 B6k: a field sits one level further in than the variable it belongs to */
        const pad = (n: string) => { const e = rowOf(n); return e ? parseFloat(getComputedStyle(e).paddingLeft) : NaN; };
        const indent = { c: pad("c"), cap: pad("cap") };
        if (!(indent.c > 0) || Math.abs(indent.cap - indent.c - 14) > 0.5) throw new Error("debugInteractive indent: " + JSON.stringify(indent));
        rowOf("cap")?.querySelector<HTMLElement>('[data-action="dbg-set"]')?.click();
        const input = document.querySelector<HTMLInputElement>("#pane-debug .dbg-var-in");
        if (input) { input.value = "7"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }
        await wait(() => /7/.test(rowOf("cap")?.textContent || ""), 15000);
        const row = rowOf("cap")?.textContent || "", after = await hover(/cap = 7/);
        writeFile(lib, LRU_SRC.replace("Lru::new(2)", "Lru::new(3)"));
        flushSave(); await idle();
        const stops = () => dbgCurrent()?.line === line;
        document.querySelector<HTMLElement>('#dbg-tb [data-on="restart"]')?.click();
        await wait(() => !stops(), 10000);
        const again = await wait(stops, 240000), rebuilt = await hover(/cap = 3/);
        const out = { line, at, indent, before, edited: !!input, row, after, again, rebuilt };
        if (at !== line || !/cap = 2/.test(before) || !input || !/7/.test(row) || !/cap = 7/.test(after) || !again || !/cap = 3/.test(rebuilt)) throw new Error("debugInteractive: " + JSON.stringify(out));
        return out;
      } finally {
        if (dbgBreaks.has(key)) toggleBp(lib, line);
        if (dbgCurrent()) await dbgStop();
        writeFile(lib, LRU_SRC);
        flushSave(); await idle();
      }
    });
    // ADR-0020 L5: Python (debugpy) e Go (Delve) pelo MESMO motor do F5 e da ferramenta do Co-Dev. O teste que falha
    // lança-se pelo nome, pára no breakpoint com o valor errado, falha; a correcção (com uma linha a mais ACIMA do
    // breakpoint), o mesmo teste outra vez, o valor certo ao lado do que dava, e o fim com o código 0. Antes, o programa:
    // o F5 pára onde ele falha e o cartão diz o quê. Sem o depurador da linguagem o passo diz qual falta.
    const language = async (name: string, p: { has: "python" | "go"; dir: string; files: Record<string, string>; target: string; test: string; src: string; at: RegExp; bug: string; fix: string; expression: string; wrong: RegExp; right: RegExp; card: RegExp; first: RegExp }) => {
      const host = await window.__TAURI__!.core.invoke("debug_capabilities", { root: R.root }) as { python: boolean; go: boolean };
      if (!host[p.has]) return { skipped: p.has === "go" ? "no Delve (dlv)" : "no debugpy" };
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 100)); return f(); };
      if (dbgCurrent()) await dbgStop();
      for (const [f, text] of Object.entries(p.files)) writeFile(workspaceStore.root + p.dir + "/" + f, text);
      flushSave(); await idle();
      const file = `${p.dir}/${p.src}`, src = p.files[p.src]!, line = src.split("\n").findIndex((l) => p.at.test(l)) + 1;
      const act = (action: Parameters<typeof dbgAgentAct>[0]["action"], a: object = {}) => dbgAgentAct({ request: "selftest-" + name, action, ...a });
      try {
        const listed = (await act("state")).state.targets?.map((t) => t.id) ?? [];
        const fails = await act("start", { target: p.target });
        await wait(() => p.card.test(document.getElementById("dbg-exc")?.textContent || ""), 10000);
        const card = (document.getElementById("dbg-exc")?.textContent || "").slice(0, 200);
        await act("stop");
        await act("break", { file, line });
        const one = await act("start", { test: p.test }), bad = await act("eval", { expression: p.expression });
        const locals = one.state.locals?.map((l) => l.name);
        await act("clear", { file, line }); // straight to where it fails, then the breakpoint again
        const failure = await act("continue");
        if (dbgCurrent()) await act("stop");
        await act("break", { file, line });
        writeFile(workspaceStore.root + file, src.replace(p.bug, p.fix));
        flushSave(); await idle();
        const two = await act("start", { test: p.test }), good = await act("eval", { expression: p.expression });
        await act("clear", { file, line: line + 1 });
        const end = await act("continue");
        const errors = [fails, one, bad, failure, two, good, end].map((a) => a.error).filter(Boolean);
        const out = {
          errors, listed, card, adapter: one.state.engine, line, first: one.state.stop, locals, bad: bad.state.value, failure: failure.state.panic ?? `exit ${failure.state.exitCode}`,
          second: two.state.stop?.line, moved: two.state.moved, good: good.state.value, before: good.state.valueBefore, end: end.state.status, exit: end.state.exitCode, outcomeBefore: end.state.outcomeBefore,
        };
        if (errors.length || !listed.includes(p.target) || !p.card.test(card) || one.state.stop?.line !== line || one.state.stop.file !== file || !p.wrong.test(out.bad ?? "") || !p.first.test(out.failure)
          || out.second !== line + 1 || out.moved?.length !== 1 || !p.right.test(out.good ?? "") || !p.wrong.test(out.before ?? "") || out.end !== "ended" || out.exit !== 0 || !p.first.test(out.outcomeBefore ?? ""))
          throw new Error(`${name}: ` + JSON.stringify(out));
        return out;
      } finally {
        for (const b of [...dbgBreaks].filter((b) => b.startsWith(workspaceStore.root + p.dir + "/"))) toggleBp(b.slice(0, b.lastIndexOf(":")), +b.slice(b.lastIndexOf(":") + 1));
        if (dbgCurrent()) await dbgStop();
        await sh("rm", ["-rf", p.dir]);
      }
    };
    await step("debugPython", () => language("debugPython", {
      has: "python", dir: "dbgpy", target: "python:dbgpy/lru.py", test: "test_evicts", src: "lru.py", at: /append\(k\)/,
      files: {
        "requirements.txt": "",
        "lru.py": "class Lru:\n    def __init__(self, cap):\n        self.cap = cap\n        self.order = []\n\n    def put(self, k):\n        if len(self.order) == self.cap:\n            self.order.pop()\n        self.order.append(k)\n\n\nif __name__ == \"__main__\":\n    c = Lru(1)\n    c.put(\"a\")\n    raise ValueError(\"evicted the wrong key\")\n",
        "test_lru.py": "import unittest\nfrom lru import Lru\n\n\nclass TestLru(unittest.TestCase):\n    def test_evicts(self):\n        c = Lru(1)\n        c.order = [\"a\", \"b\"]\n        c.cap = 2\n        c.put(\"c\")\n        self.assertEqual(c.order, [\"b\", \"c\"])\n",
      },
      bug: "            self.order.pop()", fix: "            # the least recently used is at the front\n            self.order.pop(0)", expression: "self.order",
      wrong: /\['a'\]/, right: /\['b'\]/, card: /ValueError: evicted the wrong key/, first: /AssertionError/,
    }));
    await step("debugGo", () => language("debugGo", {
      has: "go", dir: "dbggo", target: "go:example.com/dbggo", test: "TestEvicts", src: "lru.go", at: /append\(l\.order, k\)/,
      files: {
        "go.mod": "module example.com/dbggo\n\ngo 1.21\n",
        "lru.go": "package main\n\ntype Lru struct {\n\tcap   int\n\torder []string\n}\n\nfunc (l *Lru) Put(k string) {\n\tif len(l.order) == l.cap {\n\t\tl.order = l.order[:len(l.order)-1]\n\t}\n\tl.order = append(l.order, k)\n}\n\nfunc main() {\n\tpanic(\"evicted the wrong key\")\n}\n",
        "lru_test.go": "package main\n\nimport \"testing\"\n\nfunc TestEvicts(t *testing.T) {\n\tl := &Lru{cap: 2, order: []string{\"a\", \"b\"}}\n\tl.Put(\"c\")\n\tif l.order[0] != \"b\" {\n\t\tt.Fatalf(\"order = %v\", l.order)\n\t}\n}\n",
      },
      bug: "\t\tl.order = l.order[:len(l.order)-1]", fix: "\t\t// the least recently used is at the front\n\t\tl.order = l.order[1:]", expression: "l.order",
      wrong: /\["a"\]/, right: /\["b"\]/, card: /evicted the wrong key/, first: /exit (code )?1/,
    }));
    // r23 F2b: gravar e reproduzir (rr). O mesmo teste da LRU, com o bug, gravado e reproduzido até ao
    // panic: a barra anda para trás (REPLAY, evento n/N), um passo atrás, a última escrita de
    // `c.order.len`, todas as suas mudanças como marcas, e viajar para uma marca e para o início. Sem rr
    // (ou num CPU que o rr não sabe contar) o passo diz porquê, como a app.
    await step("debugRR", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const host = await inv("debug_capabilities") as { timeTravel: { available: boolean; reason: string; error?: string | null } };
      if (!host.timeTravel.available) return { timeTravel: host.timeTravel, skipped: "no time travel here" };
      const lib = workspaceStore.root + "dbglru/src/lib.rs";
      if (!workspaceStore.files[lib]) return { skipped: "debugR23 did not write the LRU crate" };
      writeFile(lib, LRU_SRC);
      flushSave(); await idle();
      const run = dbgRecordTest();
      if (!(await wait(() => [...document.querySelectorAll("#pal.show #pal-list .pi")].some(e => /evicts_least_recently_used/.test(e.textContent || "")), 240000))) throw new Error("debugRR: no test to pick");
      (([...document.querySelectorAll("#pal-list .pi")].find(e => /evicts_least_recently_used/.test(e.textContent || ""))) as HTMLElement).click();
      await run;
      const atPanic = dbgCurrent();
      const st0 = dbgReplayState();
      const toolbar = [...document.querySelectorAll("#dbg-tb button")].map(b => b.getAttribute("data-on"));
      const badge = document.querySelector("#dbg-tb .badge")?.textContent || "";
      const pos = document.querySelector("#dbg-tb .pos")?.textContent || "";
      await wait(() => !!document.querySelector('#dbg-exc [data-action="dbg-origin-ask"]'), 10000);
      const cardOrigin = !!document.querySelector('#dbg-exc [data-action="dbg-origin-ask"]');
      const timeline = document.querySelectorAll("#pane-debug .dbg-tl .mk").length;
      const p0 = st0?.replay.position, t0 = p0 ? p0.event * 1e9 + p0.ticks : 0;
      // (in the test's frame, where `c` exists) every change to the cache's order, then travel to one
      await dbgChanges("c.order.len");
      const q = dbgReplayState()?.replay.query;
      const marks = dbgReplayState()?.replay.marks ?? [];
      const wi = marks.findIndex(m => m.kind === "write");
      if (wi >= 0) await dbgTravel(wi);
      const tp = dbgReplayState()?.replay.position, travelled = tp ? `${tp.event}:${tp.ticks}` : null;
      // back to the panic, then where did the order's length come from
      const pi = (dbgReplayState()?.replay.marks ?? []).findIndex(m => m.kind === "panic");
      if (pi >= 0) await dbgTravel(pi);
      const atPanic2 = dbgCurrent();
      await dbgOrigin("c.order.len");
      const origin = dbgReplayState();
      const originAt = dbgCurrent();
      // one step back (ticks count branches: a short step can keep them; where it stops moves)
      const before = JSON.stringify(dbgReplayState()?.stop);
      await dbgStepBack();
      const backMoved = JSON.stringify(dbgReplayState()?.stop) !== before;
      const pb = dbgReplayState()?.replay.position, back = pb ? pb.event * 1e9 + pb.ticks : -1;
      await dbgStop();
      const out = {
        badge, pos, toolbar, cardOrigin, timeline, atPanic: atPanic && `${atPanic.path.split("/").pop()}:${atPanic.line}`,
        panicTicks: t0, backTicks: back, backMoved, atPanic2: atPanic2 && `${atPanic2.path.split("/").pop()}:${atPanic2.line}`, origin: origin?.stop?.description, originAt: originAt && `${originAt.path.split("/").pop()}:${originAt.line}`,
        changes: q?.hits.map(h => `${h.line}:${h.values}`), travelledTo: travelled, writeAt: wi >= 0 ? `${marks[wi].event}:${marks[wi].ticks}` : null,
      };
      if (!/REPLAY|REPRODU/.test(badge) || !toolbar.includes("back") || !toolbar.includes("rcont") || !cardOrigin || !backMoved || !(back <= t0) || !/^c\.order\.len = \d/.test(origin?.stop?.description ?? "") || !(q && q.hits.length >= 3) || travelled !== out.writeAt)
        throw new Error("debugRR: " + JSON.stringify(out));
      return out;
    });
    // r23 F4a (aceitação do brief): um `.tf` com `password = var.x` é um erro no Problems; um commit com
    // `postgres://u:p@h` é bloqueado pelo secret scan do backend (e passa uma vez com um motivo); o terminal
    // mascara um URL com palavra-passe. (O pedido ao modelo redigido é o teste unitário de tutor_protect.)
    await step("protect", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 200)); return f(); };
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const root = R.root as string;
      const tf = workspaceStore.root + "infra/db.tf";
      writeFile(tf, 'variable "db_password" {\n  type = string\n}\n\nresource "aws_db_instance" "main" {\n  username = "app"\n  password = var.db_password\n}\n');
      flushSave(); await idle();
      const tfError = await wait(() => diagnostics().some(d => d.p === tf && d.sev === "e" && d.line === 7), 120000);
      const tfDiag = diagnostics().filter(d => d.p === tf).map(d => `${d.sev}:${d.line}`);
      // the secret scan before a commit (the same `exec git commit` the pane uses)
      writeFile(workspaceStore.root + "db.rs", 'const URL: &str = "postgres://u:p@h/app";\n');
      flushSave(); await idle();
      await git("add", "db.rs", "infra/db.tf");
      const blocked = await sh("git", ["commit", "-m", "feat: db"]) as { code: number; stderr: string };
      const report = blocked.stderr.startsWith("SECRET_SCAN_BLOCKED:") ? JSON.parse(blocked.stderr.slice("SECRET_SCAN_BLOCKED:".length)) as { findings: Array<{ file: string; line: number; rule: string }> } : null;
      const leaks = blocked.stderr.includes("u:p@");
      await inv("secret_scan_allow", { root, reason: "self-test fixture" });
      const allowed = await sh("git", ["commit", "-m", "feat: db (self-test)"]) as { code: number };
      await git("reset", "--hard", "HEAD~1");
      // the terminal masks a URL's password
      let masked = false, shown = "";
      if (R.term) {
        await R.term.runTask("printf 'DATABASE_URL=postgres://app:s3cr3tpass@db/app\\n'", { label: "selftest-protect" });
        const I = () => R.term!.inspect();
        const task = I().terminals.find(t => t.label === "selftest-protect");
        /* the task's header (the command, written by the UI) comes first; the program's output line is what the PTY masks */
        if (task) { await wait(() => I().text(task.id).split("\n").some(l => l.includes("DATABASE_URL") && !l.includes("Executing task")), 5000); shown = I().text(task.id).split("\n").find(l => l.includes("DATABASE_URL") && !l.includes("Executing task")) || ""; }
        masked = shown.includes("••••") && !shown.includes("s3cr3tpass");
      }
      /* ADR-0013 S6.6: an interactive shell masks a token that a program writes in two pieces 5 ms apart (two reads
         of the PTY; before, each piece was masked alone and the whole token showed). The command builds the token, so
         its echo never holds it. */
      let split = { masked: false, leaked: true, line: "" };
      if (R.term) {
        const I = () => R.term!.inspect();
        const tid = I().create(R.info.home);
        await wait(() => /[$#%>] ?$/m.test(I().text(tid)), 10000);
        I().write(tid, "python3 -c \"import string,sys,time;w=sys.stdout.write;w('token ghp_'+''.join(map(str,range(10))));sys.stdout.flush();time.sleep(0.005);w(string.ascii_lowercase[:10]+string.ascii_uppercase[:10]+' done\\n');sys.stdout.flush()\"\r");
        /* the echo holds `' done`: the output is the line that starts with `token ` */
        const outLine = () => I().text(tid).split("\n").find(l => l.startsWith("token ")) ?? "";
        await wait(() => outLine().includes("done"), 10000);
        const text = I().text(tid);
        split = { masked: outLine().trimEnd() === "token •••• done", leaked: text.includes("0123456789") || text.includes("abcdefghij"), line: outLine().trimEnd() };
        I().kill(tid);
      }
      // the pre-commit hook (r23 hardening), by the palette's path: the dialog shows the exact file, the backend audits
      // the install before writing; then it is removed again (dxt is not on the self-test's PATH: it would block every
      // commit of the steps that follow, which is what it is for)
      type Plan = { path: string; state: string; content: string };
      const before = await inv("protect_hook_plan", { root }) as Plan;
      const installing = services.protect!.installHook();
      const hookDialog = await wait(() => !!document.querySelector("#approval .appr-cmd"), 10000);
      const hookCmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      await installing;
      const after = await inv("protect_hook_plan", { root }) as Plan;
      const hookRows = (await projectClient().audit(root, null) as Array<{ origin: string; tool: string | null; call: string | null; outcome: string | null }>)
        .filter((r) => r.origin === "ide" && r.tool === "protect" && r.call === "hook.install").map((r) => r.outcome);
      /* the hook runs on a commit: without dxt on the PATH it blocks and says why; with it, the scan passes an empty commit */
      const viaHook = await sh("git", ["commit", "--allow-empty", "-m", "selftest: hook"]) as { code: number; stdout: string; stderr: string };
      const hookText = (viaHook.stdout || "") + (viaHook.stderr || "");
      const hookRan = viaHook.code !== 0 ? hookText.includes("dxt is not on the PATH") : hookText.includes("dxtutor secret scan");
      if (viaHook.code === 0) await git("reset", "--hard", "HEAD~1");
      await sh("rm", ["-f", after.path]);
      const hook = { before: before.state, dialog: hookDialog && hookCmd.includes(before.path) && hookCmd.includes("dxt secret-scan --staged"), after: after.state, audited: hookRows, ran: hookRan, text: hookText.slice(0, 120) };
      const out = { tfError, tfDiag, blockedCode: blocked.code, findings: report?.findings.map(f => `${f.file}:${f.line} ${f.rule}`), leaks, allowedCode: allowed.code, masked, shown: shown.slice(0, 80), split, hook };
      if (!tfError || blocked.code === 0 || !report || !report.findings.some(f => f.file === "db.rs" && f.rule === "url-credentials") || leaks || allowed.code !== 0 || !masked || !split.masked || split.leaked) throw new Error("protect: " + JSON.stringify(out));
      if (hook.before !== "missing" || !hook.dialog || hook.after !== "installed" || hook.audited.length < 2 || !hook.ran) throw new Error("protect hook: " + JSON.stringify(out));
      return out;
    });
    // r23 F4b: o pipeline de IaC na app real — as etapas (os scanners que faltam dizem «not installed» com a dica), o
    // evento iac://stage, o plano guardado e o apply DESSE ficheiro num terminal real, o estado (endereços e ids), um
    // segredo no código que bloqueia o apply no Rust até o risco ser aceite (auditado), e o .tfstate fora do editor.
    await step("iac", async () => {
      const op = tauriOps(), root = R.root as string, dir = "iac-selftest";
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const seen: string[] = [];
      const off = await listen("iac://stage", (payload) => { const p = payload as { dir: string; stage: { id: string; status: string } }; if (p.dir === dir) seen.push(`${p.stage.id}:${p.stage.status}`); });
      const main = workspaceStore.root + dir + "/main.tf", extra = workspaceStore.root + dir + "/extra.tf";
      const modDir = "iac-selftest-mod", modMain = workspaceStore.root + modDir + "/main.tf", modApp = workspaceStore.root + modDir + "/app/main.tf", modInner = workspaceStore.root + modDir + "/app/inner/main.tf";
      // ADR-0015 O5: a Terragrunt unit is Terragrunt's: without it (or without OpenTofu) nothing runs and it says what to install
      const tgDir = "iac-selftest-tg", tgFile = `${workspaceStore.root}${tgDir}/terragrunt.hcl`;
      writeFile(tgFile, 'terraform {\n  source = "../iac-selftest-tg-module"\n}\n');
      flushSave(); await idle();
      try {
        const listed = (await op.iacDirs(root)).includes(tgDir), g = await op.pipeline(root, tgDir, null);
        const missing = g.stages.length === 0 && /Install/.test(g.notes);
        if (!listed || g.kind !== "terragrunt" || !g.blocked || !(missing || g.tool === "terragrunt")) throw new Error("iac terragrunt: " + JSON.stringify({ listed, g }));
      } finally { delete workspaceStore.files[tgFile]; flushSave(); await idle(); }
      writeFile(main, 'resource "terraform_data" "a" {\n  input = "v1"\n}\n\nresource "terraform_data" "b" {\n  input = terraform_data.a.output\n}\n');
      flushSave(); await idle();
      try {
        const r1 = await op.pipeline(root, dir, null);
        /* without OpenTofu or Terraform on the PATH there is no plan to follow: what is left to prove is that the
           pipeline says so, blocks, and offers nothing to apply */
        const tool = (await sh("sh", ["-c", "command -v tofu || command -v terraform || true"])).stdout.trim();
        if (!tool) {
          const none = await op.applyCommand(root, dir, r1.id).then(() => "offered", (e) => String(e));
          if (!r1.blocked || !r1.blockers.includes("init") || r1.stages.length || r1.id || !/OpenTofu/.test(r1.notes) || !none.includes("not a plan id"))
            throw new Error("iac without a tool: " + JSON.stringify({ r1, none }));
          return { skipped: "no OpenTofu or Terraform on the PATH (the pipeline says so, and offers no apply)" };
        }
        const statuses = Object.fromEntries(r1.stages.map((s) => [s.id, s.status]));
        const hints = r1.stages.filter((s) => s.status === "not_installed").every((s) => !!s.hint);
        const a1 = await op.applyCommand(root, dir, r1.id);
        const code = R.term ? await R.term.runTask(a1.command, { label: "selftest-iac" }) : -1;
        const st = await op.iacState(root, dir);
        writeFile(extra, 'locals {\n  password = "not-a-real-one"\n}\n');
        flushSave(); await idle();
        const r2 = await op.pipeline(root, dir, null);
        const refused = await op.applyCommand(root, dir, r2.id).then(() => "applied", (e) => String(e));
        const f = r2.stages.find((s) => s.id === "rules")?.findings[0];
        const acc = f ? await op.acceptRisk(root, { key: f.key, kind: "finding", label: `built-in ${f.rule} · ${f.file}:${f.line}`, reason: "self-test fixture" }) : null;
        const r3 = await op.pipeline(root, dir, null);
        if (acc) await op.revokeRisk(root, acc.id);
        const rows = await projectClient().audit(root, null) as Array<{ origin: string; tool: string | null; call: string | null; reason: string | null }>;
        const audited = rows.some((r) => r.origin === "ide" && r.tool === "iac" && r.call === "risk.accept" && r.reason === "self-test fixture");
        const stateRead = await inv("read_text_file", { path: root.replace(/\/$/, "") + `/${dir}/terraform.tfstate` }).then(() => "read", (e) => String(e));
        const out = {
          helm: null as unknown, modules: null as unknown,
          statuses, hints, events: seen.length, blocked1: r1.blocked, add: r1.plan?.add, dependents: r1.plan?.changes.find((c) => c.address === "terraform_data.a")?.dependents,
          applyCmd: a1.command.replace(a1.planFile, "<plan>"), code, resources: st.resources.map((r) => r.address), ids: st.resources.every((r) => !!r.id), backend: st.backend,
          blocked2: r2.blockers, refused: refused.slice(0, 90), finding: f && `${f.file}:${f.line} ${f.rule}`, blocked3: r3.blocked, audited,
          stateFile: stateRead.includes("state file") ? "refused" : stateRead.slice(0, 60), inFS: Object.keys(workspaceStore.files).some((k) => k.endsWith(".tfstate")),
        };
        const ok = statuses.init === "ok" && statuses.plan === "ok" && statuses.rules === "ok" && !r1.blocked && hints && seen.length >= 2 * r1.stages.length && r1.plan?.add === 2
          && code === 0 && st.resources.length === 2 && out.ids && r2.blocked && r2.blockers.includes("rules") && refused.includes("pipeline failed") && !r3.blocked && audited && out.stateFile === "refused" && !out.inFS;
        // NOTAS-r23 ponto 4: a MESMA pasta com um chart do Helm corre as etapas do chart e não oferece apply
        delete workspaceStore.files[main]; delete workspaceStore.files[extra]; flushSave(); await idle();
        const chart = `${workspaceStore.root}${dir}/Chart.yaml`, tpl = `${workspaceStore.root}${dir}/templates/cm.yaml`;
        writeFile(chart, "apiVersion: v2\nname: selftest\nversion: 0.1.0\n");
        writeFile(tpl, "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: {{ .Release.Name }}-cm\ndata:\n  k: v\n");
        flushSave(); await idle();
        const h = await op.pipeline(root, dir, null);
        const hs = Object.fromEntries(h.stages.map((st2) => [st2.id, st2.status]));
        const hApply = await op.applyCommand(root, dir, h.id).then(() => "offered", (e) => String(e));
        const helmMissing = hs.lint === "not_installed";
        out.helm = { kind: h.kind, stages: h.stages.map((st2) => st2.id), statuses: hs, plan: h.plan, apply: hApply.slice(0, 60) };
        const helmOk = h.kind === "helm" && h.plan === null && hApply !== "offered"
          && h.stages.map((st2) => st2.id).join(",") === "lint,template,checkov,trivy,conftest"
          && (helmMissing || (hs.template === "ok" && h.stages.find((st2) => st2.id === "template")!.summary.startsWith("1 object")));
        // ADR-0013 S6.4: the blast radius follows what a module call is passed to the resources inside that use it
        // (the plan of a real local module, a nested one inside), and keeps the module as a whole
        writeFile(modMain, 'resource "terraform_data" "db" {\n  input = "v1"\n}\n\nmodule "app" {\n  source  = "./app"\n  db_host = terraform_data.db.input\n}\n');
        writeFile(modApp, 'variable "db_host" {\n  type = string\n}\n\nresource "terraform_data" "web" {\n  input = var.db_host\n}\n\nmodule "inner" {\n  source = "./inner"\n  host   = var.db_host\n}\n');
        writeFile(modInner, 'variable "host" {\n  type = string\n}\n\nresource "terraform_data" "deep" {\n  input = var.host\n}\n');
        flushSave(); await idle();
        const m = await op.pipeline(root, modDir, null);
        const modDeps = m.plan?.changes.find((c) => c.address === "terraform_data.db")?.dependents ?? [];
        out.modules = { plan: m.stages.find((st2) => st2.id === "plan")?.status, dependents: modDeps };
        const modOk = ["module.app", "module.app.terraform_data.web", "module.app.module.inner.terraform_data.deep"].every((x) => modDeps.includes(x))
          && !modDeps.some((x) => x.includes("var."));
        if (!ok || !helmOk || !modOk) throw new Error("iac: " + JSON.stringify(out));
        return out;
      } finally {
        off();
        delete workspaceStore.files[main]; delete workspaceStore.files[extra];
        delete workspaceStore.files[workspaceStore.root + dir + "/Chart.yaml"]; delete workspaceStore.files[workspaceStore.root + dir + "/templates/cm.yaml"];
        delete workspaceStore.files[modMain]; delete workspaceStore.files[modApp]; delete workspaceStore.files[modInner];
        flushSave(); await idle();
        await sh("rm", ["-rf", dir]);
        await sh("rm", ["-rf", modDir]);
      }
    });
    // r23 F4c: o Vault na app real, contra um Vault dev que o runner arranca (DXTUTOR_SELFTEST_VAULT) e com um serviço de
    // keychain só do auto-teste (DXTUTOR_KEYCHAIN_SERVICE): entrar com um token (vai para o keychain e nunca volta), os
    // metadados de produção sem chaves nem valores, a recusa de revelar staging/produção (no Rust), revelar local (auditado,
    // 20 s), um terminal que recebe o token do backend (a CLI vault funciona e o token aparece mascarado), e sair.
    await step("vault", async () => {
      const env = async (k: string) => ((await sh("printenv", [k])) as { stdout: string }).stdout.trim();
      const addr = await env("DXTUTOR_SELFTEST_VAULT"), token = await env("DXTUTOR_SELFTEST_VAULT_TOKEN");
      if (!addr || !token) return { skipped: "no dev Vault (DXTUTOR_SELFTEST_VAULT)" };
      const v = tauriVault(), root = R.root as string, w = { addr, namespace: "" };
      const before = await v.status(w);
      const st = await v.loginToken(w, token);
      const prod = await v.kvMeta(w, "secret", "apps/shop/production/db");
      const local = await v.kvMeta(w, "secret", "apps/shop/local/db");
      const refused = await v.reveal(root, w, "secret", "apps/shop/production/db", "DB_PASSWORD", "self-test").then(() => "revealed", (e) => String(e));
      const r = await v.reveal(root, w, "secret", "apps/shop/local/db", "DB_PASSWORD", "self-test");
      const value = await v.revealRead(r.id);
      let cli = -1, masked = false, shown = "";
      if (R.term) {
        /* `-field` prints no newline: the echo starts its own line */
        cli = await R.term.runTask("vault kv get -mount=secret -field=DB_USER apps/shop/local/db && echo && echo \"tok=$VAULT_TOKEN\"", { label: "selftest-vault", vault: { addr, namespace: null } });
        const I = () => R.term!.inspect(), task = I().terminals.find((t) => t.label === "selftest-vault");
        /* the program's own line (`tok=…`); the task header — the command, with `$VAULT_TOKEN` literal — can wrap */
        const out = (id: string) => I().text(id).split("\n").find((l) => l.trim().startsWith("tok=") && !l.includes("$VAULT_TOKEN"));
        if (task) { const t0 = Date.now(); while (!out(task.id) && Date.now() - t0 < 5000) await new Promise((res) => setTimeout(res, 200)); shown = out(task.id) ?? I().text(task.id).slice(-200); }
        masked = shown.trim().startsWith("tok=") && shown.trim().length > 4 && !shown.includes(token);
      }
      const rows = await projectClient().audit(root, null) as Array<{ origin: string; tool: string | null; call: string | null; reason: string | null }>;
      const audited = rows.some((x) => x.origin === "ide" && x.tool === "vault" && x.call === "reveal-local" && x.reason === "self-test");
      const out = await v.revoke(w);
      const json = JSON.stringify([before, st, prod, local, out]);
      const res = {
        before: before.signedIn, signedIn: st.signedIn, who: st.displayName, keychain: st.keychain, tokenInAnswers: json.includes(token),
        prodKeys: prod.keys, prodVersions: prod.versions.length, prodValue: json.includes("st-production-pw-4821"), localKeys: local.keys,
        refused: refused.slice(0, 80), value, ttlMs: r.ttlMs, cli, masked, shown: shown.slice(0, 40), audited, after: out.signedIn,
      };
      if (before.signedIn || !st.signedIn || !st.keychain || res.tokenInAnswers || prod.keys !== null || res.prodValue || !local.keys?.includes("DB_PASSWORD")
        || !refused.includes("never leave Vault") || value !== "st-local-pw-4821" || cli !== 0 || !masked || !audited || out.signedIn) throw new Error("vault: " + JSON.stringify(res));
      return res;
    });
    // r23 F4c2: o deploy guiado na app real, contra um kubeconfig TEMPORÁRIO e vazio (nunca os clusters do utilizador):
    // o plano (versão = HEAD, o Secret deixado ao Vault, as ferramentas em falta com a dica, o cluster «not connected»),
    // a produção bloqueada sem excepções e sem «production» escrito (no Rust), o rollout de staging que falha no cluster
    // inexistente e fica registado (deploy_records) e no registo de auditoria.
    await step("deploy", async () => {
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const root = R.root as string, man = workspaceStore.root + "deploy/k8s/app.yaml", kc = workspaceStore.root + "kubeconfig-deploy.yaml";
      /* no image here: syft/grype on this machine would (rightly) fail an image that does not exist — the image checks are
         covered by `cargo test -p tutor-platform deploy`; this step proves the rollout, the record and the audit */
      writeFile(man, 'apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: web-config\ndata:\n  MODE: selftest\n---\napiVersion: v1\nkind: Secret\nmetadata:\n  name: web-env\nstringData:\n  DB_PASSWORD: ""\n');
      writeFile(kc, "apiVersion: v1\nkind: Config\nclusters: []\ncontexts: []\nusers: []\n");
      flushSave(); await idle();
      const before = ((await sh("git", ["rev-parse", "HEAD"])) as { stdout: string }).stdout.trim();
      await git("add", "deploy/k8s/app.yaml");
      const committed = ((await sh("git", ["commit", "-m", "feat: SELF-9 deploy manifests"])) as { code: number; stderr: string });
      if (committed.code !== 0) throw new Error("deploy: could not commit the manifests: " + committed.stderr.slice(0, 200));
      const kube = root.replace(/\/$/, "") + "/kubeconfig-deploy.yaml";
      try {
        const target = (env: string) => ({ env, context: "selftest-nowhere", namespace: "shop", kubeconfig: kube, stagingContext: "selftest-nowhere", stagingNamespace: "shop" });
        const plan = await inv("deploy_plan", { root, target: target("staging") }) as { id: string; version: string; issue: string | null; secretsFromVault: string[]; gates: Array<{ id: string; status: string; hint: string | null }>; blockers: string[]; secretCheck: unknown };
        const st = Object.fromEntries(plan.gates.map((g) => [g.id, g.status]));
        const prod = await inv("deploy_plan", { root, target: target("production") }) as { id: string; blockers: string[]; waivable: string[] };
        /* production: every unverified check blocks; even with each waivable one waived, the second approver (no gh signed
           in here) and staging (no staging cluster) keep it closed — no waiver lifts them (owner decision) */
        const noConfirm = await inv("deploy_rollout", { root, planId: prod.id, confirm: null, reason: "x", waivers: [] }).then(() => "rolled out", (e) => String(e));
        const waivers = prod.waivable.map((gate) => ({ gate, reason: "self-test: no source here" }));
        const unconfirmed = await inv("deploy_rollout", { root, planId: prod.id, confirm: "production", reason: "self-test", waivers }).then(() => "rolled out", (e) => String(e));
        const forced = await inv("deploy_rollout", { root, planId: prod.id, confirm: "production", reason: "self-test", waivers: [...waivers, { gate: "approver", reason: "self-test" }] }).then(() => "rolled out", (e) => String(e));
        /* ADR-0015 O6b: sem cluster não há onde verificar os segredos. O plano não o oferece, e pedi-lo à mesma é recusado
           no Rust antes da auditoria (nada correu); o Job inteiro está em `cargo test -p tutor-platform secret_check` */
        const secretCheck = await inv("deploy_secret_check", { root, planId: plan.id, reason: "self-test" }).then(() => "ran", (e) => String(e));
        const lines: string[] = [];
        const off = await listen("deploy://output", (p) => { const e = p as { planId: string; line: string }; if (e.planId === plan.id) lines.push(e.line); });
        const rec = await inv("deploy_rollout", { root, planId: plan.id, confirm: null, reason: "self-test", waivers: [] }) as { ok: boolean; failedStep: string | null; version: string; issue: string | null; env: string };
        off();
        const recs = await inv("deploy_records", { root, shas: [plan.version.slice(0, 12)] }) as Array<{ env: string; ok: boolean }>;
        /* NOTAS-r23 ponto 4: o canary, contra o MESMO kubeconfig vazio. Sem cluster não há canary: o plano vem
           bloqueado, começá-lo é recusado ANTES de qualquer auditoria (nada corre), a análise diz que o cluster não
           respondeu, promover é recusado porque não há canary nenhum, e o abort audita a decisão ANTES de tentar. */
        // o rollout acima gastou o plano (um plano serve uma vez): o canary pede o seu
        const cp0 = await inv("deploy_plan", { root, target: target("staging") }) as { id: string };
        const cPlan = await inv("deploy_canary_plan", { planId: cp0.id, share: 25, period: "15m" }) as { blocked: string | null; workloads: unknown[]; askedShare: number };
        const cStart = await inv("deploy_canary_start", { root, planId: cp0.id, share: 25, period: "15m", reason: "self-test", waivers: [] }).then(() => "started", (e) => String(e));
        // em produção o plano do canary vê-se com o deploy bloqueado, e começá-lo conta com as excepções dadas (antes ignorava-as)
        const cProd = await inv("deploy_canary_plan", { planId: prod.id, share: 25, period: "15m" }).then((p) => (p as { env: string }).env, (e) => String(e));
        const cProdStart = await inv("deploy_canary_start", { root, planId: prod.id, share: 25, period: "15m", reason: "self-test", waivers }).then(() => "started", (e) => String(e));
        const cBad = await inv("deploy_canary_plan", { planId: cp0.id, share: 90, period: "15m" }).then(() => "planned", (e) => String(e));
        const cStatus = await inv("deploy_canary_status", { root, target: target("staging"), version: plan.version, period: "15m", deployments: ["web"] }) as { verdict: string; found: unknown[]; points: Array<{ id: string; status: string; summary: string }>; abortCommands: string[] };
        const cProm = await inv("deploy_canary_promote", { root, planId: cp0.id, period: "15m", confirm: null, reason: "self-test", waivers: [], canaryWaivers: [] }).then(() => "promoted", (e) => String(e));
        const cAbort = await inv("deploy_canary_abort", { root, target: target("staging"), version: plan.version, reason: "self-test" }).then((g) => `gone:${(g as string[]).join(",")}`, (e) => String(e));
        /* ADR-0015: o blue-green contra o MESMO kubeconfig vazio. Sem cluster nada se prepara nem muda de lado: o plano vem
           bloqueado, prepará-lo é recusado antes de qualquer auditoria, o estado diz que o cluster não respondeu (nunca «não
           há»), mandar o tráfego audita a decisão antes de tentar e falha, e voltar atrás e deitar fora também. Concluir
           falha antes do rollout, e o registo di-lo. */
        const said = (x: Promise<unknown>): Promise<string> => x.then((v) => "ok:" + JSON.stringify(v), (e) => String(e));
        const gPlan = await inv("deploy_green_plan", { planId: cp0.id }) as { blocked: string | null; workloads: unknown[] };
        const gStart = await said(inv("deploy_green_start", { root, planId: cp0.id, reason: "self-test", waivers: [] }));
        const gStatus = await said(inv("deploy_green_status", { root, target: target("staging"), period: "15m", deployments: ["web"] }));
        const gSwitch = await said(inv("deploy_green_switch", { root, planId: cp0.id, confirm: null, reason: "self-test", waivers: [] }));
        const gProd = await said(inv("deploy_green_switch", { root, planId: prod.id, confirm: null, reason: "x", waivers: [] }));
        const gBack = await said(inv("deploy_green_back", { root, target: target("staging"), reason: null }));
        const gDiscard = await said(inv("deploy_green_discard", { root, target: target("staging"), reason: null }));
        const gFinish = await inv("deploy_green_finish", { root, planId: cp0.id, confirm: null, reason: "self-test", waivers: [] }) as { ok: boolean; failedStep: string | null };
        /* NOTAS-r23 ponto 4: as credenciais curtas do Vault. Declaradas no projecto e sem Vault para as emitir, a
           verificação «credentials» FALHA, bloqueia (nenhuma excepção a levanta) e o rollout é recusado no Rust: nunca
           volta em silêncio ao kubeconfig do humano. Sem as declarar, fica «skipped» (é o plano lá de cima). */
        writeFile(workspaceStore.root + ".dxtutor/deploy.json", JSON.stringify({ environments: { staging: { kubeCreds: { mount: "kubernetes", role: "selftest" } } } }));
        flushSave(); await idle();
        const cr = await inv("deploy_plan", { root, target: target("staging") }) as { id: string; gates: Array<{ id: string; status: string; summary: string }>; blockers: string[]; waivable: string[] };
        const crGate = cr.gates.find((g) => g.id === "credentials");
        const crRollout = await inv("deploy_rollout", { root, planId: cr.id, confirm: null, reason: "self-test", waivers: [{ gate: "credentials", reason: "self-test: no Vault here" }] }).then(() => "rolled out", (e) => String(e));
        delete workspaceStore.files[workspaceStore.root + ".dxtutor/deploy.json"]; flushSave(); await idle();
        const creds = {
          status: crGate?.status ?? "missing", summary: (crGate?.summary ?? "").slice(0, 60),
          blocks: cr.blockers.includes("credentials"), waivable: cr.waivable.includes("credentials"), rollout: crRollout.slice(0, 90),
        };
        const rows = await projectClient().audit(root, null) as Array<{ origin: string; tool: string | null; call: string | null }>;
        const audited = ["rollout", "rollout-failed"].every((c) => rows.some((r) => r.origin === "ide" && r.tool === "deploy" && r.call === c));
        const deployCalls = rows.filter((r) => r.origin === "ide" && r.tool === "deploy").map((r) => r.call ?? "");
        const canary = {
          blocked: (cPlan.blocked ?? "").slice(0, 60), workloads: cPlan.workloads.length, start: cStart.slice(0, 90), prod: cProd.slice(0, 60), prodStart: cProdStart.slice(0, 90), badShare: cBad.slice(0, 60),
          verdict: cStatus.verdict, found: cStatus.found.length, point: cStatus.points.map((x) => `${x.id}:${x.status}`).join(","),
          abortCommands: cStatus.abortCommands.length, promote: cProm.slice(0, 60), abort: cAbort.slice(0, 60),
          /* começar um canary bloqueado nunca é auditado (nada correu); abortar é auditado ANTES de tentar */
          startAudited: deployCalls.includes("canary-start"), abortAudited: deployCalls.includes("canary-abort"),
        };
        const green = {
          blocked: (gPlan.blocked ?? "").slice(0, 60), workloads: gPlan.workloads.length, start: gStart.slice(0, 60), status: gStatus.slice(0, 60),
          switch: gSwitch.slice(0, 60), prod: gProd.slice(0, 60), back: gBack.slice(0, 60), discard: gDiscard.slice(0, 60), finish: `${gFinish.ok}:${gFinish.failedStep}`,
          startAudited: deployCalls.includes("green-start"),
          audited: ["green-switch", "green-switch-failed", "green-back", "green-back-failed", "green-discard", "green-discard-failed", "green-finish", "green-finish-failed"].filter((c) => !deployCalls.includes(c)).join(","),
        };
        const out = {
          version: plan.version.slice(0, 10), issue: plan.issue, secretsFromVault: plan.secretsFromVault, gates: st, hints: plan.gates.filter((g) => g.status === "not_installed").every((g) => !!g.hint),
          stagingBlockers: plan.blockers, prodBlockers: prod.blockers, prodWaivable: prod.waivable, noConfirm: noConfirm.slice(0, 90), unconfirmed: unconfirmed.slice(0, 90), forced: forced.slice(0, 90),
          rec: { ok: rec.ok, failedStep: rec.failedStep, env: rec.env, issue: rec.issue }, records: recs.map((r) => `${r.env}:${r.ok}`), lines: lines.length, audited,
          leaked: lines.some((l) => /DB_PASSWORD/.test(l)), canary, green, creds,
          secretCheck: { offered: !!plan.secretCheck, asked: secretCheck.slice(0, 60), audited: deployCalls.some((c) => c.startsWith("secret-check")) },
        };
        if (st.version !== "ok" || st.credentials !== "skipped" || plan.issue !== "SELF-9" || plan.secretsFromVault.join() !== "web-env" || st.admission !== "not_connected" || st["secret-check"] !== "not_connected" || !out.hints
          || plan.blockers.length || !prod.blockers.includes("approver") || prod.waivable.includes("approver") || prod.waivable.includes("staging") || !/blocked by/.test(noConfirm)
          || !/^.*blocked by: [a-z, -]*approver/.test(unconfirmed) || !/approver cannot be waived/.test(forced) || rec.ok || rec.failedStep !== "namespace"
          || !recs.some((r) => r.env === "staging" && !r.ok) || !audited || out.leaked
          || !canary.blocked || canary.workloads || canary.start === "started" || canary.prod !== "production"
          || !/blocked by: [a-z, -]*approver/.test(canary.prodStart) || waivers.some((w) => canary.prodStart.includes(w.gate)) || !/share/.test(canary.badShare)
          || canary.verdict !== "unknown" || canary.found || canary.point !== "pods:not_connected" || canary.abortCommands !== 1
          || !/there is no canary of/.test(canary.promote) || canary.abort === "gone:" || canary.startAudited || !canary.abortAudited
          || !green.blocked || green.workloads || green.startAudited || green.audited || green.finish !== "false:blue side"
          || [green.start, green.status, green.switch, green.prod, green.back, green.discard].some((x) => x.startsWith("ok:")) || !/blocked by/.test(green.prod)
          || out.secretCheck.offered || !/nothing to check/.test(out.secretCheck.asked) || out.secretCheck.audited
          || creds.status !== "failed" || !creds.blocks || creds.waivable || !/credentials/.test(creds.rollout)) throw new Error("deploy: " + JSON.stringify(out));
        return out;
      } finally {
        delete workspaceStore.files[kc]; delete workspaceStore.files[man]; flushSave(); await idle();
        if (before) await git("reset", "--hard", before);
      }
    });
    // r23 F5a: runbooks como código na app real — a verificação só de leitura corre sem pedir, a que não é só de
    // leitura é recusada no Rust (`not_read_only`, aceitação do brief), a acção sem aprovação também, com aprovação corre
    // e fica no registo; a decisão regista palavras; as fontes «not connected»; e as evidências ISO 27001 escritas em
    // docs/audit a partir das linhas REAIS do registo (aceitação do brief).
    await step("runbook", async () => {
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const root = R.root as string, rb = workspaceStore.root + "runbooks/selftest-restore.md";
      writeFile(rb, "# selftest: restore test\n\nOwner: self-test\n\n## 1. List the project [check]\n```sh\nls -1 && echo ready\n```\nexpect: `ready`\n\n## 2. Write a marker [action]\n```sh\necho restored > selftest-marker.txt && cat selftest-marker.txt\n```\nexpect: `restored`\n\n## 3. Call it done? [decision]\nexpect: decided\n\n## 4. Sneak a write into a check [check]\n```sh\nls > listing.txt\n```\nexpect: nothing\n");
      flushSave(); await idle();
      const run = `run-selftest-${Date.now()}`;
      try {
        const list = await inv("runbook_list", { root }) as Array<{ path: string; steps: Array<{ n: number; refused: string | null }> }>;
        const mine = list.find((r) => r.path === "runbooks/selftest-restore.md");
        const s1 = await inv("runbook_step", { root, path: "runbooks/selftest-restore.md", n: 1, runId: run, approval: null, vault: null }) as { exitCode: number; matched: boolean | null; output: string };
        const refused = await inv("runbook_step", { root, path: "runbooks/selftest-restore.md", n: 4, runId: run, approval: null, vault: null }).then(() => "ran", (e) => String(e));
        const unapproved = await inv("runbook_step", { root, path: "runbooks/selftest-restore.md", n: 2, runId: run, approval: null, vault: null }).then(() => "ran", (e) => String(e));
        const s2 = await inv("runbook_step", { root, path: "runbooks/selftest-restore.md", n: 2, runId: run, approval: { reason: "self-test restore" }, vault: null }) as { exitCode: number; matched: boolean | null; actor: string };
        const s3 = await inv("runbook_decide", { root, path: "runbooks/selftest-restore.md", n: 3, runId: run, note: "done: the marker is there" }) as { note: string };
        const sources = await inv("sources_status", { root }) as Array<{ kind: string; connected: boolean }>;
        const ev = await inv("audit_export_evidence", { root, from: null, to: null }) as { path: string; content: string };
        const rows = await projectClient().audit(root, null) as Array<{ origin: string; tool: string | null; call: string | null }>;
        const actionAudited = rows.some((r) => r.origin === "ide" && r.tool === "runbook" && r.call === "action");
        const onDisk = ((await sh("cat", [ev.path])) as { code: number; stdout: string });
        const out = {
          steps: mine?.steps.length, refusedAtParse: mine?.steps.find((x) => x.n === 4)?.refused?.slice(0, 60), s1: { code: s1.exitCode, matched: s1.matched }, refused: refused.slice(0, 80), unapproved: unapproved.slice(0, 60),
          s2: { code: s2.exitCode, matched: s2.matched, actor: !!s2.actor }, s3: s3.note, sources: sources.map((x) => `${x.kind}:${x.connected}`).join(" "), actionAudited,
          evidence: ev.path, sections: (ev.content.match(/^## .*/gm) || []).length, hasRunbook: /runbook «selftest: restore test»/.test(ev.content), hasAction: /runbook\.action/.test(ev.content),
          backup: /## A\.8\.13[^#]*restore test/.test(ev.content), vaultRow: /vault\.reveal-local/.test(ev.content), onDisk: onDisk.code === 0 && onDisk.stdout.startsWith("# Evidence export"), noListing: !Object.keys(workspaceStore.files).some((k) => k.endsWith("listing.txt")),
        };
        if (!mine || s1.exitCode !== 0 || s1.matched !== true || !/not_read_only/.test(refused) || !/approval/.test(unapproved) || s2.exitCode !== 0 || s2.matched !== true || !actionAudited
          || !out.refusedAtParse || sources.find((x) => x.kind === "cost")?.connected !== false || !/^docs\/audit\/evidence-\d{4}-\d{2}\.md$/.test(ev.path) || out.sections < 5 || !out.hasRunbook || !out.hasAction || !out.backup || !out.onDisk) throw new Error("runbook: " + JSON.stringify(out));
        return out;
      } finally {
        delete workspaceStore.files[rb]; flushSave(); await idle();
        await sh("rm", ["-rf", "runbooks", "selftest-marker.txt", "listing.txt", "docs/audit"]);
      }
    });
    // r23 F5b: a actividade Platform na app real — a fila calculada do estado (um achado de IaC num .tf que eu commitei, um
    // runbook com `schedule:` nunca completo, um incidente que comando, e o deploy falhado do passo `deploy`), «verificar» só
    // marca feito quando o estado o prova, passar exige destinatário e motivo; os incidentes locais com as suas regras e a
    // confiança «low» sem fonte de métricas; a revisão de PR sem `gh` com sessão diz porquê.
    await step("platform", async () => {
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const root = R.root as string, tf = workspaceStore.root + "infra-q/main.tf", rb = workspaceStore.root + "runbooks/selftest-weekly.md";
      writeFile(tf, 'resource "aws_db_instance" "main" {\n  password = var.db_password\n}\n');
      writeFile(rb, "# selftest weekly check\n\nschedule: weekly\n\n## 1. list [check]\n```sh\nls\n```\nexpect: `x`\n");
      flushSave(); await idle();
      const before = ((await sh("git", ["rev-parse", "HEAD"])) as { stdout: string }).stdout.trim();
      await git("add", "infra-q/main.tf", "runbooks/selftest-weekly.md");
      await sh("git", ["commit", "-m", "chore: platform self-test"]);
      type Q = { me: { name: string }; items: Array<{ id: string; why: string }>; team: Array<{ item: string; recipient: string }>; missing: string[]; measured: Array<[string, string]> };
      try {
        const inc = await inv("incident_open", { root, title: "selftest checkout latency", severity: "SEV-3" }) as { id: number; key: string };
        const q1 = await inv("queue_items", { root }) as Q;
        const ids = q1.items.map((i) => i.id);
        const notYet = await inv("queue_verify", { root, id: "iac:infra-q/main.tf", title: "finding" }) as { done: boolean };
        writeFile(tf, 'resource "aws_db_instance" "main" {\n  password_wo = var.db_password\n}\n');
        flushSave(); await idle();
        const done = await inv("queue_verify", { root, id: "iac:infra-q/main.tf", title: "finding" }) as { done: boolean; proof: string | null };
        const noReason = await inv("queue_handover", { root, id: "recurring:runbooks/selftest-weekly.md", title: "weekly", recipient: "bruno", reason: " " }).then(() => "kept", (e) => String(e));
        await inv("queue_handover", { root, id: "recurring:runbooks/selftest-weekly.md", title: "weekly", recipient: "bruno", reason: "self-test: his runbook" });
        const unchecked = await inv("incident_add", { root, id: inc.id, kind: "not-checked", text: "db metrics", reason: null }).then(() => "kept", (e) => String(e));
        await inv("incident_add", { root, id: inc.id, kind: "not-checked", text: "db metrics", reason: "no metrics source here" });
        await inv("incident_add", { root, id: inc.id, kind: "evidence", text: "the self-test says so", reason: null });
        await inv("incident_status", { root, id: inc.id, status: "mitigated", note: "self-test" });
        await inv("incident_feedback", { root, id: inc.id, right: true });
        const view = await inv("incident_get", { root, id: inc.id }) as { confidence: { level: string }; events: unknown[]; precision: [number, number] };
        await inv("incident_status", { root, id: inc.id, status: "resolved", note: "self-test: nothing broke" });
        const q2 = await inv("queue_items", { root }) as Q;
        const review = await inv("pr_infra_review", { root, pr: 1 }).then(() => "reviewed", (e) => String(e));
        const submit = await inv("pr_review_submit", { root, pr: 1, decision: "approve", body: "", reason: null }).then(() => "posted", (e) => String(e));
        const out = {
          me: q1.me.name, items: ids, missing: q1.missing, notYet: notYet.done, done: done.done, proof: done.proof, noReason: noReason.slice(0, 60), unchecked: unchecked.slice(0, 70),
          confidence: view.confidence.level, events: view.events.length, precision: view.precision, after: q2.items.map((i) => i.id), team: q2.team.map((t) => `${t.item}→${t.recipient}`),
          review: review.slice(0, 80), submit: submit.slice(0, 80),
        };
        if (!ids.includes("iac:infra-q/main.tf") || !ids.includes("recurring:runbooks/selftest-weekly.md") || !ids.includes(`incident:${inc.id}`) || notYet.done || !done.done
          || !/recipient|reason/.test(noReason) || !/reason/.test(unchecked) || view.confidence.level !== "low" || q2.items.some((i) => i.id.startsWith("iac:infra-q") || i.id.startsWith("recurring:") || i.id === `incident:${inc.id}`)
          || !q2.team.some((t) => t.recipient === "bruno") || review === "reviewed" || submit === "posted") throw new Error("platform: " + JSON.stringify(out));
        return out;
      } finally {
        delete workspaceStore.files[tf]; delete workspaceStore.files[rb]; flushSave(); await idle();
        if (before) await git("reset", "--hard", before);
        await sh("rm", ["-rf", "infra-q", "runbooks"]);
      }
    });
    // NOTAS-r23 ponto 3: a fonte de métricas na app real, contra um Prometheus que o runner arranca (DXTUTOR_SELFTEST_PROM)
    // e cujo token de leitura vem do Vault dev (lido no backend, nunca devolvido): a fonte «obs» ligada, o orçamento de erro
    // medido (as consultas inválidas à própria API do Prometheus são os erros), a capacidade que diz não ter o
    // kube-state-metrics, e um incidente cuja confiança sobe de «low» com a verificação das métricas.
    await step("metrics", async () => {
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const env = async (k: string) => ((await sh("printenv", [k])) as { stdout: string }).stdout.trim();
      const prom = await env("DXTUTOR_SELFTEST_PROM"), vaddr = await env("DXTUTOR_SELFTEST_VAULT"), vtok = await env("DXTUTOR_SELFTEST_VAULT_TOKEN2");
      if (!prom || !vaddr || !vtok) return { skipped: "no Prometheus or Vault for the self-test (DXTUTOR_SELFTEST_PROM, DXTUTOR_SELFTEST_VAULT_TOKEN2)" };
      const root = R.root as string, v = tauriVault(), w = { addr: vaddr, namespace: "" };
      await v.loginToken(w, vtok);
      writeFile(workspaceStore.root + ".dxtutor/metrics.json", JSON.stringify({ prometheus: { url: prom, auth: { kind: "vault", addr: vaddr, mount: "secret", path: "apps/obs/prometheus", field: "token" } } }, null, 2));
      writeFile(workspaceStore.root + ".dxtutor/slo.json", JSON.stringify({ services: [{ name: "prometheus-api", objective: 99, window: "5m", errors: 'sum(increase(prometheus_http_requests_total{handler="/api/v1/query",code=~"4..|5.."}[$window]))', total: 'sum(increase(prometheus_http_requests_total{handler="/api/v1/query"}[$window]))' }] }, null, 2));
      flushSave(); await idle();
      const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
      const hit = (q: string) => sh("curl", ["-s", "-o", "/dev/null", "-G", `${prom}/api/v1/query`, "--data-urlencode", `query=${q}`]);
      /* two waves: the 400 series must exist before its increase counts */
      await hit("bad("); await hit("up"); await wait(3000);
      for (let i = 0; i < 10; i++) { await hit("bad("); await hit("up"); await hit("up"); }
      await wait(4000);
      try {
        const sources = await inv("sources_status", { root }) as Array<{ kind: string; connected: boolean; via: string | null; notes: string }>;
        const obs = sources.find((s) => s.kind === "obs");
        type B = { service: string; errorRatio: number | null; remaining: number | null; exhausted: boolean };
        const o = await inv("metrics_status", { root }) as { connected: boolean; auth: string; version: string | null; budgets: B[]; budgetErrors: string[]; capacity: unknown; capacityNotes: string };
        const inc = await inv("incident_open", { root, title: "selftest error spike", severity: "SEV-3" }) as { id: number };
        const lines = await inv("incident_metrics_check", { root, id: inc.id }) as string[];
        await inv("incident_add", { root, id: inc.id, kind: "evidence", text: "the self-test sent bad queries", reason: null });
        const view = await inv("incident_get", { root, id: inc.id }) as { confidence: { level: string; reasons: string[] } };
        const json = JSON.stringify([sources, o, lines, view]);
        const b = o.budgets[0];
        const res = {
          obs: obs?.connected, via: obs?.via, auth: o.auth, version: o.version, budget: b ? { ratio: b.errorRatio, remaining: b.remaining, exhausted: b.exhausted } : null,
          budgetErrors: o.budgetErrors, capacity: o.capacity, capacityNotes: o.capacityNotes, lines, confidence: view.confidence.level, tokenShown: json.includes("st-prom-read-"),
        };
        if (!obs?.connected || !/token from Vault/.test(obs.via ?? "") || o.auth !== "vault" || !b || !b.exhausted || !(b.errorRatio! > 0.05) || o.capacity !== null
          || !/kube-state-metrics/.test(o.capacityNotes) || lines.length !== 1 || !/prometheus-api: errors/.test(lines[0]) || view.confidence.level === "low" || res.tokenShown)
          throw new Error("metrics: " + JSON.stringify(res));
        return res;
      } finally {
        delete workspaceStore.files[workspaceStore.root + ".dxtutor/metrics.json"]; delete workspaceStore.files[workspaceStore.root + ".dxtutor/slo.json"]; flushSave(); await idle();
        await v.revoke(w).catch(() => undefined);
      }
    });
    // H7: um plugin buscado a sério DENTRO da app — o clone real do marketplace oficial do Claude Code
    // (`anthropics/claude-plugins-official`), um plugin local sem achados altos, instalado com a impressão revista, a
    // skill dele no Co-Dev (`plugin:skill`), e removido. Precisa de rede: só com DXTUTOR_SELFTEST_PLUGINS (`1` = o
    // marketplace oficial) e com DXTUTOR_USER_DIR numa pasta temporária — nunca instala na pasta da pessoa.
    await step("plugins", async () => {
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const env = async (k: string) => ((await sh("printenv", [k])) as { stdout: string }).stdout.trim();
      const source = await env("DXTUTOR_SELFTEST_PLUGINS");
      if (!source) return "skipped (DXTUTOR_SELFTEST_PLUGINS)";
      if (!(await env("DXTUTOR_USER_DIR"))) return "skipped (DXTUTOR_USER_DIR: never the person's own folder)";
      const root = R.root as string;
      type Offer = { name: string; url: string | null; path: string | null; ref: string | null; supported: boolean };
      type Plugin = { kind: "plugin"; staging: string; manifest: { name: string }; contents: { skills: string[]; commands: string[]; agents: string[]; ignored: string[] }; report: { fingerprint: string | null; blocking: boolean } };
      type Market = { kind: "marketplace"; name: string; plugins: Offer[] };
      const m = await inv("codev_plugin_fetch", { root, source: source === "1" ? "anthropics/claude-plugins-official" : source, path: null, gitRef: null }) as Market | Plugin;
      if (m.kind !== "marketplace") throw new Error("not a marketplace: " + m.kind);
      const local = m.plugins.filter((o) => o.supported && !o.url);
      const tried: string[] = [];
      let chosen: Plugin | null = null;
      for (const o of local.slice(0, 12)) {
        const f = await inv("codev_plugin_fetch", { root, source: source === "1" ? "anthropics/claude-plugins-official" : source, path: o.path, gitRef: o.ref }) as Plugin;
        tried.push(`${o.name}${f.report.blocking ? "!" : ""}:${f.contents.skills.length}`);
        if (f.kind === "plugin" && !f.report.blocking && f.report.fingerprint && f.contents.skills.length) { chosen = f; break; }
      }
      if (!chosen) throw new Error("no local plugin with a skill and no high finding: " + tried.join(" "));
      const inst = await inv("codev_plugin_install", { root, staging: chosen.staging, fingerprint: chosen.report.fingerprint, reason: null }) as { name: string };
      const listed = await inv("codev_plugins") as { plugins: Array<{ name: string; active?: boolean }> };
      const ext = await inv("codev_agent_extensions", { root }) as { skills: Array<{ name: string }> };
      const skill = `${inst.name}:${chosen.contents.skills[0]}`;
      const seen = ext.skills.some((k) => k.name === skill);
      const removed = await inv("codev_plugin_remove", { root, name: inst.name });
      const after = await inv("codev_agent_extensions", { root }) as { skills: Array<{ name: string }> };
      const out = { marketplace: m.name, offers: m.plugins.length, local: local.length, tried, installed: inst.name, listed: listed.plugins.map((p) => p.name), skill, seen, removed, gone: !after.skills.some((k) => k.name === skill) };
      if (m.plugins.length < 50 || !listed.plugins.some((p) => p.name === inst.name) || !seen || removed !== true || !out.gone) throw new Error("plugins: " + JSON.stringify(out));
      return out;
    });
    // NOTAS-r23 ponto 3(b): a fonte de logs (Loki) na app real. Com um Loki do runner (DXTUTOR_SELFTEST_LOKI) prova-se
    // a leitura; sem ele prova-se o caminho HONESTO, que é o que mais interessa: a fonte aparece na lista de fontes, um
    // endereço que não serve `/loki/api/v1` NUNCA é dado como ligado, e a verificação de um incidente é recusada no
    // Rust («no logs source») em vez de devolver números inventados.
    await step("logs", async () => {
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const env = async (k: string) => ((await sh("printenv", [k])) as { stdout: string }).stdout.trim();
      const loki = await env("DXTUTOR_SELFTEST_LOKI"), prom = await env("DXTUTOR_SELFTEST_PROM");
      const url = loki || prom || "http://127.0.0.1:1";
      const root = R.root as string;
      writeFile(workspaceStore.root + ".dxtutor/metrics.json", JSON.stringify({ loki: { url, auth: { kind: "none" } } }, null, 2));
      writeFile(workspaceStore.root + ".dxtutor/slo.json", JSON.stringify({ services: [{ name: "web", objective: 99, window: "5m", errors: "e[$window]", total: "t[$window]", logs: '{job="web"}' }] }, null, 2));
      flushSave(); await idle();
      try {
        const sources = await inv("sources_status", { root }) as Array<{ kind: string; connected: boolean; notes: string }>;
        const row = sources.find((s) => s.kind === "logs");
        type O = { configured: boolean; connected: boolean; url: string | null; version: string | null; notes: string; services: Array<{ service: string; selector: string | null; lastHour: number | null; notes: string }> };
        const o = await inv("logs_status", { root }) as O;
        const inc = await inv("incident_open", { root, title: "selftest log check", severity: "SEV-4" }) as { id: number };
        let lines: string[] = [];
        let refusal = "";
        try { lines = await inv("incident_logs_check", { root, id: inc.id }) as string[]; } catch (e) { refusal = String(e); }
        const res = { real: !!loki, url: o.url, configured: o.configured, connected: o.connected, version: o.version, notes: o.notes, row: row ? { connected: row.connected, notes: row.notes } : null, services: o.services, lines, refusal };
        if (!row) throw new Error("logs: the source is missing from sources_status — " + JSON.stringify(res));
        if (!o.configured || o.url !== url) throw new Error("logs: " + JSON.stringify(res));
        if (loki) {
          if (!o.connected || !row.connected || !lines.length || !/^logs · web: /.test(lines[0])) throw new Error("logs (real Loki): " + JSON.stringify(res));
        } else if (o.connected || row.connected || !refusal.includes("no logs source") || lines.length) {
          throw new Error("logs (the honest path): " + JSON.stringify(res));
        }
        return res;
      } finally {
        delete workspaceStore.files[workspaceStore.root + ".dxtutor/metrics.json"]; delete workspaceStore.files[workspaceStore.root + ".dxtutor/slo.json"]; flushSave(); await idle();
      }
    });
    // A8: «Under the hood» real com a toolchain desta máquina — as instruções de uma linha em debug e
    // em release, o bytecode Python, os estágios do compilador, uma execução medida, o crescimento com N
    // e o traço real (Rust e Python).
    // ADR-0018 G9a: os tokens e a árvore sintáctica pelo backend real (Rust e, com o python3, Python) e um erro de sintaxe com a linha
    await step("hoodSyntax", async () => {
      const hd = tauriHood();
      const rs = await hd.syntax("rust", "fn main() {\n    let c = 1 ^ 2; // xor\n}\n");
      const py = await hd.syntax("python", "def add(a, b):\n    return a + b\n");
      const toks = rs.tokens.filter((k) => k.line === 2).map((k) => k.text).join(" ");
      if (!rs.ok || toks !== "let c = 1 ^ 2 ;" || !rs.nodes.some((x) => x.line === 2 && x.kind === "Binary" && x.name === "^")) throw new Error("rust: " + JSON.stringify({ toks, notes: rs.notes }));
      const pyOk = py.ok ? py.nodes.some((x) => x.line === 2 && x.kind === "BinOp") : py.notes;
      if (pyOk !== true && !String(pyOk).includes("not installed")) throw new Error("python: " + JSON.stringify(pyOk));
      const bad = await hd.syntax("rust", "fn main( {");
      if (bad.ok || !/line 1/.test(bad.notes)) throw new Error("a syntax error: " + JSON.stringify(bad));
      return { toks, nodes: rs.nodes.length, python: pyOk };
    });
    // ADR-0018 G9b: the JVM bytecode of each line, from this machine's JDK; with none, the app says so
    await step("hoodJava", async () => {
      const hd = tauriHood();
      const src = "public class Till {\n    static int total(int a, int b) {\n        return a * b;\n    }\n}\n";
      const r = await hd.javaBytecode("Till.java", src);
      if (!r.ok) { if (/No JDK/.test(r.notes)) return { jdk: false, says: r.notes }; throw new Error(r.notes); }
      const l3 = r.lines.find((l) => l.line === 3);
      const bad = await hd.javaBytecode("Till.java", "class Till { int x = \"no\"; }");
      if (l3?.scope !== "Till.total(int, int)" || !l3.ops.some((o) => o.endsWith("imul")) || bad.ok || !bad.notes.includes("Till.java:1")) throw new Error(JSON.stringify({ l3, bad }));
      const key = workspaceStore.root + "hood-java/Till.java";
      try {
        writeFile(key, src); flushSave(); await idle();
        services.tabs!.openPath(key, 1); await idle();
        await hood.openHood();
        (document.querySelector('.hd-l[data-on="3"]') as HTMLElement | null)?.click();
        const shown = document.querySelector(".hd .hd-code")?.textContent ?? "";
        if (!shown.includes("imul")) throw new Error("the view does not show the bytecode: " + shown.slice(0, 200));
        return { jdk: r.version, ops: l3.ops, shown: true };
      } finally {
        for (const id of ["hood-real", key]) services.tabs!.closeTab(id);
        delete workspaceStore.files[key]; flushSave(); await idle();
      }
    });
    await step("hoodReal", async () => {
      const hd = tauriHood();
      const rs = "fn sum(n: u64) -> u64 {\n    let mut s = 0u64;\n    for i in 0..n { s = s.wrapping_add(i ^ (s >> 3)); }\n    s\n}\nfn main() {\n    let n: u64 = std::env::args().nth(1).map(|a| a.parse().unwrap()).unwrap_or(10);\n    println!(\"{}\", sum(n));\n}\n";
      const [dbg, rel] = [await hd.lineAsm(rs, false), await hd.lineAsm(rs, true)];
      const py = await hd.bytecode("def add(a, b):\n    return a + b\n\nprint(add(1, 2))\n");
      const pipe = await hd.pipeline(rs);
      /* the measured run and the traces go through the sandbox's engine (Delonix, else the Docker or Podman of this
         machine). With no engine they say so; where its images are not there yet they are left out (about 1 GB: a
         self-test downloads nothing); the rest of the step still counts */
      const engine = await (window.__TAURI__!.core.invoke as (c: string) => Promise<unknown>)("get_sandbox_engine") as string;
      const has = engine === "host" || (await sh("sh", ["-c", 'command -v "$1" || ls "$HOME/.local/bin/$1"', "_", engine])).code === 0;
      const docker = engine === "docker" || engine === "podman";
      const cli = docker ? (await sh("sh", ["-c", `echo "\${DXTUTOR_${engine.toUpperCase()}_BIN:-${engine}}"`])).stdout.trim() : "";
      const ready = !docker || (await sh(cli, ["image", "inspect", "rust:1-slim", "python:3.12-slim"])).code === 0;
      const orMissing = async <V,>(f: () => Promise<V>): Promise<V | null> => {
        if (has && !ready) return null;
        try { return await f(); } catch (e) { if (!has && String(e).includes(`${engine} is not installed`)) return null; throw e; }
      };
      const run = await orMissing(() => hd.measured(rs));
      const grow = await hd.growth(rs, [20000000, 40000000, 80000000, 160000000, 320000000]); // big enough for the work to dominate the noise
      const trRs = await orMissing(() => hd.trace("rust", rs));
      const trPy = await orMissing(() => hd.trace("python", "def add(a, b):\n    s = a + b\n    return s\n\nprint(add(2, 3))\n"));
      const none = has ? `${engine} does not answer or lacks the images rust:1-slim and python:3.12-slim (not run)` : `${engine} is not installed (the app says so)`;
      if (dbg.ok && !dbg.lines.some((l) => l.line === 3 && l.instructions.length)) throw new Error(`line 3 has no machine code in a debug build: ${JSON.stringify({ total: dbg.total, notes: dbg.notes })}`);
      if (has && ready && (!run?.run.ok || !run.run.stdout.trim())) throw new Error(`the measured run (${engine}): ${run?.run.stderr.slice(0, 300)}`);
      if (has && ready && (!trRs?.steps.length || !trPy?.steps.length)) throw new Error(`the traces (${engine}): ${trRs?.notes.slice(0, 200)} / ${trPy?.notes.slice(0, 200)}`);
      return {
        debugTotal: dbg.total, releaseTotal: rel.total, line3: (dbg.lines.find((l) => l.line === 3)?.instructions.length ?? 0) > 0,
        pyOps: py.ok && py.lines.some((l) => l.scope === "add" && l.ops.some((o) => o.startsWith("BINARY_OP"))),
        llvm: pipe.llvmIr.includes("define"), asm: pipe.asm.length > 0,
        engine, ran: run ? run.run.ok && run.run.stdout.trim().length > 0 : none, peakKb: run?.telemetry.peakRssKb ?? null,
        growth: grow.ok ? `${grow.bigO} (R² ${grow.rSquared?.toFixed(2)}, ${grow.confidence})` : grow.notes.slice(0, 120),
        traceRust: !trRs ? none : trRs.supported ? trRs.steps.length : trRs.notes.slice(0, 120), tracePython: !trPy ? none : trPy.supported ? trPy.steps.length : trPy.notes.slice(0, 120),
      };
    });
    // ADR-0018 G9c: as threads de um programa ao longo do tempo, na vista do traço — duas threads disputam um cadeado e a
    // que espera aparece parada nessa linha; um clique num bloco leva ao passo dele. Corre no motor da sandbox; sem ele,
    // ou sem as imagens, di-lo (um auto-teste não descarrega nada).
    await step("traceThreads", async () => {
      const engine = await (window.__TAURI__!.core.invoke as (c: string) => Promise<unknown>)("get_sandbox_engine") as string;
      if (engine === "docker" || engine === "podman") {
        const cli = (await sh("sh", ["-c", `echo "\${DXTUTOR_${engine.toUpperCase()}_BIN:-${engine}}"`])).stdout.trim();
        if ((await sh(cli, ["image", "inspect", "rust:1-slim", "python:3.12-slim"])).code !== 0) return { skipped: `${engine} does not answer or lacks the images rust:1-slim and python:3.12-slim` };
      }
      const wait = async (f: () => boolean, ms: number): Promise<boolean> => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const py = workspaceStore.root + "trace-threads/main.py", rs = workspaceStore.root + "trace-threads/main.rs";
      const view = async (key: string, waits: number) => {
        services.tabs!.openPath(key, 1); await idle();
        openTrace();
        await wait(() => hood.trace()?.path === key && !hood.trace()!.loading, 120000);
        const tr = hood.trace(), lanes = tr?.trace?.threads ?? [];
        if (tr?.error && new RegExp(`${engine} is not installed`).test(tr.error)) return { skipped: tr.error.slice(0, 120) };
        // the longest time a worker spent on the line of the lock, and what the view drew for it
        const held = lanes.slice(1).flatMap((l) => l.spans).filter((s) => s.line === waits).sort((x, y) => (y.toUs - y.fromUs) - (x.toUs - x.fromUs))[0];
        const drawn = document.querySelectorAll(".tr-threads .tr-lane").length;
        const block = held && document.querySelector<HTMLElement>(`.tr-span[data-on="${held.step}"]`);
        block?.click();
        const out = { names: lanes.map((l) => l.name), drawn, waitedMs: held ? Math.round((held.toUs - held.fromUs) / 1000) : 0, idle: held?.idle ?? null, at: hood.trace()?.i === held?.step, notes: tr?.trace?.notes ?? "", error: tr?.error ?? "" };
        if (out.names.length !== 3 || drawn !== 3 || out.waitedMs < 100 || out.idle === false || !block || !out.at) throw new Error(JSON.stringify({ key, ...out }));
        return out;
      };
      try {
        writeFile(py, "import threading, time\nlock = threading.Lock()\ndef work():\n    with lock:\n        time.sleep(0.2)\nts = [threading.Thread(target=work, name=f'w{i}') for i in range(2)]\nfor t in ts: t.start()\nfor t in ts: t.join()\n");
        writeFile(rs, "use std::{sync::Mutex, thread, time::Duration};\nstatic LOCK: Mutex<u32> = Mutex::new(0);\nfn main() {\n    let a = thread::spawn(|| {\n        let mut g = LOCK.lock().unwrap();\n        thread::sleep(Duration::from_millis(200));\n        *g += 1;\n    });\n    let b = thread::spawn(|| {\n        thread::sleep(Duration::from_millis(50));\n        let mut g = LOCK.lock().unwrap();\n        *g += 1;\n    });\n    a.join().unwrap();\n    b.join().unwrap();\n}\n");
        flushSave(); await idle();
        return { engine, python: await view(py, 4), rust: await view(rs, 11) };
      } finally {
        for (const id of ["exec-trace", py, rs]) services.tabs!.closeTab(id);
        delete workspaceStore.files[py]; delete workspaceStore.files[rs]; flushSave(); await idle();
      }
    });
    // ADR-0018 G9d: the heap read from the running program, shared objects and a value that moved, in both languages
    await step("traceHeap", async () => {
      const engine = await (window.__TAURI__!.core.invoke as (c: string) => Promise<unknown>)("get_sandbox_engine") as string;
      if (engine === "docker" || engine === "podman") {
        const cli = (await sh("sh", ["-c", `echo "\${DXTUTOR_${engine.toUpperCase()}_BIN:-${engine}}"`])).stdout.trim();
        if ((await sh(cli, ["image", "inspect", "rust:1-slim", "python:3.12-slim"])).code !== 0) return { skipped: `${engine} does not answer or lacks the images rust:1-slim and python:3.12-slim` };
      }
      const wait = async (f: () => boolean, ms: number): Promise<boolean> => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      const py = workspaceStore.root + "trace-heap/main.py", rs = workspaceStore.root + "trace-heap/main.rs";
      const view = async (key: string, one: string, two: string, gone: string) => {
        services.tabs!.openPath(key, 1); await idle();
        openTrace();
        await wait(() => hood.trace()?.path === key && !hood.trace()!.loading, 120000);
        const tr = hood.trace(), steps = tr?.trace?.steps ?? [];
        if (tr?.error && new RegExp(`${engine} is not installed`).test(tr.error)) return { skipped: tr.error.slice(0, 120) };
        // the last step where both names are seen, reached with the slider
        const at = steps.map((s) => s.locals.some((v) => v.name === one) && s.locals.some((v) => v.name === two)).lastIndexOf(true);
        const slider = document.querySelector<HTMLInputElement>(".hd input[type=range]");
        if (slider) { slider.value = String(at); slider.dispatchEvent(new Event("input", { bubbles: true })); await idle(); }
        const locals = steps[at]?.locals ?? [], id = (n: string) => locals.find((v) => v.name === n)?.at ?? null;
        const out = { at, i: hood.trace()?.i, same: !!id(one) && id(one) === id(two), goneSeen: !!gone && locals.some((v) => v.name === gone), boxes: document.querySelectorAll(".hp-box").length, shared: document.querySelectorAll(".hp-box.shared").length, arrows: document.querySelectorAll(".hp-edges path").length, notes: tr?.trace?.notes ?? "", error: tr?.error ?? "" };
        if (at < 0 || out.i !== at || !out.same || out.goneSeen || out.boxes < 2 || out.shared < 1 || out.arrows < 3 || out.notes) throw new Error(JSON.stringify({ key, ...out }));
        return out;
      };
      try {
        writeFile(py, "class Node:\n    def __init__(self, v, next=None):\n        self.v = v\n        self.next = next\na = Node(1)\nb = Node(2, a)\na.next = b\nsame = a\nprint(same.v)\n");
        writeFile(rs, "use std::rc::Rc;\nfn size(v: &Vec<i32>) -> usize {\n    let n = v.len();\n    n\n}\nfn main() {\n    let v = vec![1, 2, 3];\n    let n = size(&v);\n    let a = Rc::new(n);\n    let b = Rc::clone(&a);\n    let moved = v;\n    println!(\"{} {}\", b, moved.len());\n}\n");
        flushSave(); await idle();
        return { engine, python: await view(py, "a", "same", ""), rust: await view(rs, "a", "b", "v") };
      } finally {
        for (const id of ["exec-trace", py, rs]) services.tabs!.closeTab(id);
        delete workspaceStore.files[py]; delete workspaceStore.files[rs]; flushSave(); await idle();
      }
    });
    // A9: Ops em só leitura — um plano real do OpenTofu/Terraform numa pasta infra/ do repositório
    // temporário; o kubectl contra um kubeconfig TEMPORÁRIO e vazio (nunca os clusters do utilizador);
    // e o estado das CLIs de cloud desta máquina.
    await step("ops", async () => {
      const op = tauriOps(), root = R.root as string;
      const tf = workspaceStore.root + "infra/main.tf", kc = workspaceStore.root + "kubeconfig-selftest.yaml";
      writeFile(tf, 'resource "terraform_data" "web" {\n  input = { image = "nginx:1.27", replicas = 2 }\n}\n');
      writeFile(kc, "apiVersion: v1\nkind: Config\nclusters: []\ncontexts: []\nusers: []\n");
      flushSave(); await idle();
      try {
        const dirs = await op.iacDirs(root);
        const plan = await op.iacPlan(root, "infra", false);
        const kube = await op.kubeState({ kubeconfig: root.replace(/\/$/, "") + "/kubeconfig-selftest.yaml", context: "selftest-nowhere", namespace: "default" });
        const cloud = await op.cloudStatus();
        return {
          dirs, tool: plan.tool, planOk: plan.ok, add: plan.add, address: plan.changes[0]?.address, unknownId: !!plan.changes[0]?.attrs.some((a) => a.name === "id" && a.unknown), planNotes: plan.notes.slice(0, 160),
          kubeOk: kube.ok, kubeSaysWhy: /selftest-nowhere/.test(kube.notes),
          cloud: cloud.map((c) => `${c.provider}:${c.installed ? "installed" : "absent"}`).join(" "),
        };
      } finally {
        delete workspaceStore.files[tf]; delete workspaceStore.files[kc]; flushSave(); await idle();
      }
    });
    // r23 F1: uma operação do IDE no registo de auditoria (audit_record → project_audit), com origem `ide`, quem
    // decidido pelo backend e o segredo do `.env` mascarado no comando e no motivo (a regra vive no Rust).
    await step("audit", async () => {
      const root = R.root as string, env = workspaceStore.root + ".env", secret = "selftest-secret-98765";
      writeFile(env, `API_TOKEN=${secret}\n`);
      flushSave(); await idle();
      try {
        await auditClient().record(root, { feature: "ops", action: "kube.undo", command: `kubectl rollout undo deploy/web # ${secret}`, scope: "context selftest · namespace default", approved: true, reason: `rotate ${secret}`, outcome: "sent", decidedAt: 1 });
        const bad = await auditClient().record(root, { feature: "Ops!", action: "x", command: "c", approved: true }).then(() => "accepted", (e) => (e as { code?: string }).code ?? String(e));
        const rows = await projectClient().audit(root, null) as Array<{ origin: string; tool: string | null; call: string | null; actor: string; command: string | null; reason: string | null; outcome: string | null; decidedBy: string | null; path: string | null }>;
        const row = rows.filter((r) => r.origin === "ide").slice(-1)[0];
        return {
          recorded: !!row, tool: row?.tool, call: row?.call, outcome: row?.outcome, scope: row?.path, actorFromBackend: !!row?.actor && row?.decidedBy === `human:${row?.actor}`,
          secretMasked: !!row && !`${row.command}${row.reason}`.includes(secret), badInput: bad,
        };
      } finally {
        delete workspaceStore.files[env]; flushSave(); await idle();
      }
    });
    // r23 F6: «Clone Git Repository…» contra o git real — o plano (o comando exacto e a pasta), a recusa de um URL
    // com ar de opção, o clone para a pasta planeada (a partir do repositório temporário, por file://) e a recusa
    // de clonar por cima dela. Tudo numa pasta temporária fora do projecto.
    await step("clone", async () => {
      const g = gitClient(), root = (R.root as string).replace(/\/$/, "");
      const parent = (await sh("mktemp", ["-d"], { cwd: R.info.home })).stdout.trim();
      try {
        const plan = await g.clonePlan(`file://${root}`, parent);
        const optionUrl = await g.clonePlan("--upload-pack=touch /tmp/x", parent).then(() => "accepted", () => "refused");
        const path = await g.clone(`file://${root}`, parent);
        const again = await g.clone(`file://${root}`, parent).then(() => "cloned twice", (e) => /already exists/.test(String(e)) ? "refused" : String(e));
        const head = (await sh("git", ["-C", path, "rev-parse", "--is-inside-work-tree"], { cwd: parent })).stdout.trim();
        return { command: plan.command.startsWith(`git -C ${parent} clone -- file://`), target: path === plan.target, optionUrl, again, isRepo: head === "true" };
      } finally {
        await sh("rm", ["-rf", parent], { cwd: R.info.home });
      }
    });
    // Multi Co-Dev, fase 3: a worktree de uma issue contra o git real — o plano (o comando exacto), criar só com
    // esse comando (auditado no Rust), a árvore principal intacta, ler um ficheiro só de leitura, commitar no ramo
    // dela, limpar com o comando listado (o ramo fica) e as reservas de ficheiros (nenhuma sem sessões).
    await step("worktrees", async () => {
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const root = R.root as string, dir = root.replace(/\/$/, "");
      const p = (await projectClient().apply(root, { op: "create_issue", title: "Selftest worktree" })) as { issues: Array<{ key: string; title: string }> };
      const key = p.issues.filter((i) => i.title === "Selftest worktree").slice(-1)[0].key;
      const plan = await inv("codev_worktree_plan", { root, key }) as { available: boolean; branch: string; path: string; command: string; exists: boolean };
      const wrong = await inv("codev_worktree_create", { root, key, command: "git worktree add /tmp/x", decidedAt: 1 }).then(() => "accepted", () => "refused");
      const before = (await sh("git", ["-C", dir, "status", "--porcelain"], { cwd: dir })).stdout;
      const w = await inv("codev_worktree_create", { root, key, command: plan.command, decidedAt: 1 }) as { dir: string; branch: string };
      const after = (await sh("git", ["-C", dir, "status", "--porcelain"], { cwd: dir })).stdout;
      try {
        await sh("sh", ["-c", `printf 'selftest\n' > "${w.dir}/SELFTEST-WT.txt"`], { cwd: dir });
        const f = await inv("codev_worktree_file", { root, key, path: "SELFTEST-WT.txt" }) as { now: string | null; before: string | null };
        // ADR-0014 P2b: the subject cites no issue — the Rust links the commit to the issue by the worktree's branch
        const sha = await inv("codev_worktree_commit", { root, key, message: "selftest on the worktree's branch" }) as string;
        const onBranch = (await sh("git", ["-C", dir, "rev-parse", "--short", w.branch], { cwd: dir })).stdout.trim();
        type WL = { issues: Array<{ key: string; links: Array<{ ref: string; title: string }> }> };
        const wtLinks = ((await projectClient().load(root)) as WL).issues.find((i) => i.key === key)?.links ?? [];
        const linked = wtLinks.some((l) => l.ref.startsWith(sha) && l.title === "selftest on the worktree's branch");
        if (!linked) throw new Error("worktree commit not linked to its issue: " + JSON.stringify({ sha, wtLinks }));
        const listed = await inv("codev_worktrees", { root }) as Array<{ key: string; session: string | null; remove: string; dirty: string[] }>;
        const mine = listed.find((x) => x.key === key)!;
        const rm = await inv("codev_worktree_remove", { root, key, command: mine.remove, decidedAt: 1 }) as { removed: boolean };
        const branchKept = (await sh("git", ["-C", dir, "rev-parse", "--verify", "--quiet", w.branch], { cwd: dir })).stdout.trim() !== "";
        const claims = await inv("codev_claims", { root }) as unknown[];
        const outside = !w.dir.startsWith(dir + "/");
        return {
          available: plan.available, command: plan.command.startsWith(`git -C ${dir} worktree add -b ${plan.branch} -- `), wrong, outside,
          mainTreeUntouched: before === after, readBack: f.now === "selftest\n" && f.before === null, committedOnBranch: sha === onBranch,
          listedWithoutSession: mine.session === null && mine.dirty.length === 0, removed: rm.removed, branchKept, claims: claims.length, linked,
        };
      } finally {
        await sh("git", ["-C", dir, "worktree", "remove", "--force", "--", w.dir], { cwd: dir }).catch(() => undefined);
      }
    });
    /* ADR-0022 W1: uma issue a meio, a conversa fecha (como ao fechar a app: o backend larga a sessão e só o ficheiro
       fica), e o `/retomar` devolve-a à issue dela — com um modelo falso nesta máquina: os blocos aceites antes e depois
       e o `finish_issue` contam para a issue certa, pelo id, e o painel mostra-o. */
    await step("issueResume", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 100)); return f(); };
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      type Saved = { key: string; uid: string; title: string; state: string; changeSets: number };
      const { codevEngine, codevSessions, hunkReview } = await import("../../features/codev/index");
      const root = R.root as string, pj = projectClient(), pc = providersClient();
      const apply = async (op: Record<string, unknown>) => (await pj.apply(root, op as never)) as unknown as { method: string; issues: Saved[] };
      const model = `import json,re,sys
from http.server import BaseHTTPRequestHandler,HTTPServer
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self): self.send_error(404)
    def do_POST(self):
        b=json.loads(self.rfile.read(int(self.headers.get("content-length",0))) or b"{}")
        if self.path!="/api/chat": return self.send_error(404)
        ms=b.get("messages") or [{}]; users=[i for i,x in enumerate(ms) if x.get("role")=="user" and re.search(r"WRITE |FINISH-NOW",str(x.get("content","")))]
        k=users[-1] if users else 0; t=str(ms[k].get("content","")); w=re.findall(r"WRITE ([a-z-]+[.]txt)",t); m={"role":"assistant","content":"Done."}
        did=[c["function"]["name"] for x in ms[k+1:] for c in (x.get("tool_calls") or [])]
        def call(n,a): return {"role":"assistant","content":"","tool_calls":[{"function":{"name":n,"arguments":a}}]}
        if users and b.get("tools"):
            if w and "exit_plan" not in did: m=call("exit_plan",{"plan":"Write "+w[-1],"steps":[{"text":"write it","files":[{"path":w[-1]}]}]})
            elif w and "write" not in did: m=call("write",{"path":w[-1],"content":"by the fake model\\n"})
            elif not w and "finish_issue" not in did: m=call("finish_issue",{"criteria":[{"index":1,"met":True,"evidence":"resume-one.txt"}],"dod":[]})
        out=(json.dumps({"model":"fake","message":m,"done":True,"done_reason":"stop","prompt_eval_count":1,"eval_count":1})+"\\n").encode()
        self.send_response(200); self.send_header("content-type","application/x-ndjson"); self.send_header("content-length",str(len(out))); self.end_headers(); self.wfile.write(out)
s=HTTPServer(("127.0.0.1",0),H); open(sys.argv[1]+"/port","w").write(str(s.server_port)); s.serve_forever()
`;
      const up = await sh("sh", ["-c", 'd=$(mktemp -d) && printf "%s" "$1" > "$d/m.py" && { nohup python3 -I "$d/m.py" "$d" >/dev/null 2>&1 & echo $! > "$d/pid"; } && for i in $(seq 100); do [ -s "$d/port" ] && break; sleep 0.1; done; echo "$d $(cat "$d/port")"', "_", model]);
      const [dir, port] = up.stdout.trim().split(" ");
      const cfg = await pc.getConfig(), before = await pj.load(root) as unknown as { method: string };
      const prev = { provider: agentStore.provider, model: agentStore.providers.ollama.model, on: agentStore.providers.ollama.on, acp: localStorage.getItem("dx2.codevAcp"), legacy: localStorage.getItem("dx2.codevLegacy") };
      const seen: Record<string, unknown> = {}, codev = await import("../../features/codev"), mode = agentStore.mode;
      /* one turn: accepts each block as a person does, and ends */
      const turn = async (p: Promise<unknown> | null, path?: string): Promise<boolean> => {
        if (path) {
          const mine = () => hunkReview.state().hunks.filter((h) => h.path === path && h.status === "review");
          let planned = false;
          seen[path] = await wait(() => {
            const yes = planned ? null : [...document.querySelectorAll<HTMLElement>("#ag-msgs .gate .gb.pri")].pop();
            if (yes) { planned = true; yes.click(); }
            return mine().length > 0;
          }, 20000);
          for (const h of mine()) hunkReview.decide(h.id, true);
        }
        let over = false;
        void Promise.resolve(p).then(() => { over = true; });
        const t0 = Date.now();
        while (!over && Date.now() - t0 < 30000) { [...document.querySelectorAll<HTMLElement>("#ag-msgs .gate .gb:not(.pri)")].pop()?.click(); await new Promise((r) => setTimeout(r, 200)); }
        return over;
      };
      try {
        if (!dir || !port) throw new Error("the fake model did not start");
        await pc.saveConfig({ ...cfg, ollamaHost: `http://127.0.0.1:${port}` });
        localStorage.removeItem("dx2.codevAcp"); localStorage.removeItem("dx2.codevLegacy");
        agentStore.provider = "ollama"; Object.assign(agentStore.providers.ollama, { model: "fake", on: true });
        await apply({ op: "settings", method: "kanban", dor: [] });
        const made = async (title: string): Promise<string> => (await apply({ op: "create_issue", title, kind: "task", acceptance: ["Given the app closed, when resumed, then the issue is kept"] })).issues.filter((i) => i.title === title).slice(-1)[0].key;
        const key = await made("Selftest resume"), other = await made("Selftest other");
        await apply({ op: "update_issue", key, scope: ["resume-one.txt", "resume-two.txt"], points: 1 });
        await apply({ op: "update_issue", key, ready: true });
        codevEngine.agentReset();
        codev.setMode("manual"); // the plan and each block wait for the person
        const first = await turn(codevEngine.agentIssue({ key, text: "WRITE resume-one.txt", scope: ["resume-one.txt", "resume-two.txt"], template: "v1" }), "resume-one.txt");
        const live = async () => ((await inv("codev_agent_live")) as Array<{ id: string; issue: string | null }>);
        const id = codevSessions.sessionId();
        codevEngine.agentReset();
        for (let i = 0; i < 50 && (await live()).some((l) => l.id === id); i++) await new Promise((r) => setTimeout(r, 100));
        const closed = !(await live()).some((l) => l.id === id) && codevSessions.current().issueKey() === null;
        const resumed = codevEngine.agentResume();
        const line = () => [...document.querySelectorAll<HTMLElement>("#ag-msgs .gate .gb")].find((b) => (b.textContent ?? "").startsWith(`${key} · `));
        const listed = await wait(() => !!line(), 8000);
        line()?.click();
        await resumed;
        const same = codevSessions.sessionId() === id, issue = codevSessions.current().issueKey();
        const backend = (await live()).find((l) => l.id === id)?.issue ?? null;
        const second = await turn(codevEngine.chat("WRITE resume-two.txt"), "resume-two.txt");
        const third = await turn(codevEngine.chat("FINISH-NOW"));
        const issues = ((await pj.load(root)) as unknown as { issues: Saved[] }).issues;
        const mine = issues.find((i) => i.key === key)!, its = issues.find((i) => i.key === other)!;
        const rows = (await pj.audit(root, key)) as unknown as Array<{ issueUid: string | null }>;
        services.project!.openProject("board");
        const { projectService } = await import("../../features/project");
        await projectService.open();
        await wait(() => !!document.querySelector(`.pj-card[data-on="${key}"]`), 5000);
        document.querySelector<HTMLElement>(`.pj-card[data-on="${key}"]`)?.click();
        const shown = () => document.querySelector(".pj-issue .pj-key")?.textContent ?? "";
        await wait(() => shown().includes(mine.uid), 5000);
        const out = { ...seen, first, closed, listed, same, issue: issue === key, backend: backend === key, second, third, changeSets: mine.changeSets, state: mine.state, otherChangeSets: its.changeSets, uid: /^[0-9a-hjkmnp-tv-z]{10}$/.test(mine.uid), audited: rows.length > 0 && rows.every((r) => r.issueUid === mine.uid), panel: shown() === `${key} · ${mine.uid}` };
        if (Object.entries(out).some(([k, v]) => (typeof v === "boolean" ? !v : k === "changeSets" ? v !== 2 : k === "state" ? v !== "review" : v !== 0))) throw new Error("issueResume: " + JSON.stringify({ ...out, shown: shown(), msgs: (document.querySelector("#ag-msgs")?.textContent ?? "").slice(-600) }));
        return out;
      } finally {
        codevEngine.agentReset();
        codev.setMode(mode);
        await pc.saveConfig(cfg);
        agentStore.provider = prev.provider; Object.assign(agentStore.providers.ollama, { model: prev.model, on: prev.on });
        if (prev.acp !== null) localStorage.setItem("dx2.codevAcp", prev.acp);
        if (prev.legacy !== null) localStorage.setItem("dx2.codevLegacy", prev.legacy);
        await apply({ op: "settings", method: before.method }).catch(() => undefined);
        if (dir) await sh("sh", ["-c", 'kill "$(cat "$1/pid")" 2>/dev/null; rm -rf "$1"; rm -f "$2/resume-one.txt" "$2/resume-two.txt"', "_", dir, root]).catch(() => undefined);
        await R.open!(root);
      }
    });
    // Multi Co-Dev, fase 4: a porta de integração contra o git real, sem modelo — uma verificação que falha (o revisor
    // não corre), depois verde (o revisor sem provedor não dá veredicto: nenhum pedido sai), a aprovação funcional, e o
    // «Integrate» recusado no Rust porque a condição do revisor não vale; o ramo por omissão fica onde estava.
    await step("integration", async () => {
      const raw = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      // a failure names the command that failed (and its op)
      const inv = (c: string, a?: Record<string, unknown>) => raw(c, a).catch((e) => { throw new Error(`${c}${a && "op" in a ? ` ${(a.op as { op?: string }).op}` : ""}: ${String((e as { message?: string })?.message ?? e)}`); });
      const root = R.root as string, dir = root.replace(/\/$/, "");
      type Cond = { ok: boolean; code: string; items: string[] };
      type St = { running: boolean; request: string | null; integrate: string | null; gate: { checks: Cond; reviewer: Cond; functional: Cond; ok: boolean }; review: { candidate: string; state: string; error: string | null } | null };
      const pc = projectClient(inv as <T>(c: string, a?: Record<string, unknown>) => Promise<T>);
      const p = (await pc.apply(root, { op: "create_issue", title: "Selftest integration" })) as { issues: Array<{ key: string; title: string }>; checks?: unknown };
      const key = p.issues.filter((i) => i.title === "Selftest integration").slice(-1)[0].key;
      await pc.apply(root, { op: "set_acceptance", key, items: [{ text: "Given the selftest When it runs Then SELFTEST-IG.txt exists", done: false }] });
      const savedChecks = await inv("project_checks", { root });
      const plan = await inv("codev_worktree_plan", { root, key }) as { command: string };
      const w = await inv("codev_worktree_create", { root, key, command: plan.command, decidedAt: 1 }) as { dir: string; branch: string };
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const state = () => inv("codev_review_state", { root, key }) as Promise<St>;
      const review = async (): Promise<St> => {
        const s = await state();
        await inv("codev_review_request", { root, key, command: s.request, decidedAt: 1, provider: "selftest-none", model: null, language: "en" });
        for (let i = 0; i < 240; i++) { const x = await state(); if (!x.running) return x; await wait(250); }
        throw new Error("the review did not finish");
      };
      try {
        await sh("sh", ["-c", `printf 'selftest\n' > "${w.dir}/SELFTEST-IG.txt"`], { cwd: dir });
        await inv("codev_worktree_commit", { root, key, message: `${key}: selftest integration` });
        const mainBefore = (await sh("git", ["-C", dir, "rev-parse", "HEAD"], { cwd: dir })).stdout.trim();
        await pc.apply(root, { op: "settings", checks: [{ name: "selftest", command: "echo red >&2; exit 7" }] });
        const red = await review();
        await pc.apply(root, { op: "settings", checks: [{ name: "selftest", command: "test -f SELFTEST-IG.txt" }] });
        const green = await review();
        await pc.apply(root, { op: "approve_functional", key, note: "selftest" });
        const after = await state();
        const refused = await inv("codev_review_integrate", { root, key, command: `git -C ${dir} merge --ff-only ${green.review?.candidate}`, decidedAt: 1 })
          .then(() => "integrated", (e) => String(e));
        const mainAfter = (await sh("git", ["-C", dir, "rev-parse", "HEAD"], { cwd: dir })).stdout.trim();
        return {
          redChecks: red.gate.checks.code, redReviewer: red.gate.reviewer.code,
          greenChecks: green.gate.checks.code, noVerdict: green.gate.reviewer.code, reviewError: green.review?.error ?? null,
          functional: after.gate.functional.code, gateOpen: after.gate.ok, integrateOffered: after.integrate !== null,
          refusedInRust: refused.includes("the gate does not hold") && refused.includes("reviewer: no_verdict"), mainUntouched: mainBefore === mainAfter,
        };
      } finally {
        await pc.apply(root, { op: "settings", checks: Array.isArray(savedChecks) ? savedChecks : [] }).catch(() => undefined);
        await sh("git", ["-C", dir, "worktree", "remove", "--force", "--", w.dir], { cwd: dir }).catch(() => undefined);
      }
    });
    // ADR-0021 R1: o revisor fino, com o agente FALSO da conta (nunca o verdadeiro) — esquece a lista dos achados e é-lhe
    // devolvida; um bug grave fecha a porta com os critérios cumpridos e o painel mostra-o; corrigido, um médio só se mostra.
    await step("reviewFindings", async () => {
      const { agents } = await import("../../features/agents/index");
      const cli = (await agents.detect(true)).find((c) => c.id === "gemini-cli");
      if (!cli?.found?.includes("/dxtutor-fake-agent/")) return { skipped: "no fake ACP agent on the PATH (a dxtutor-fake-agent/gemini)" };
      const fakeDir = cli.found.replace(/\/gemini$/, "");
      const raw = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const inv = (c: string, a?: Record<string, unknown>) => raw(c, a).catch((e) => { throw new Error(`${c}: ${String((e as { message?: string })?.message ?? e)}`); });
      const root = R.root as string, dir = root.replace(/\/$/, "");
      type St = { running: boolean; request: string | null; gate: { reviewer: { ok: boolean; code: string; items: string[] }; ok: boolean }; review: { candidate: string; error: string | null } | null };
      const pc = projectClient(inv as <T>(c: string, a?: Record<string, unknown>) => Promise<T>);
      const p = (await pc.apply(root, { op: "create_issue", title: "Selftest findings" })) as { issues: Array<{ key: string; title: string }> };
      const key = p.issues.filter((i) => i.title === "Selftest findings").slice(-1)[0].key;
      await pc.apply(root, { op: "set_acceptance", key, items: [{ text: "Given two numbers When I add them Then I get the sum", done: false }] });
      const savedChecks = await inv("project_checks", { root });
      const plan = await inv("codev_worktree_plan", { root, key }) as { command: string };
      const w = await inv("codev_worktree_create", { root, key, command: plan.command, decidedAt: 1 }) as { dir: string };
      const state = () => inv("codev_review_state", { root, key, account: "gemini-cli" }) as Promise<St>;
      const review = async (line: string): Promise<St> => {
        await sh("sh", ["-c", 'printf "%s\\n" "$2" > "$1/SELFTEST-RF.js"', "sh", w.dir, line], { cwd: dir });
        await inv("codev_worktree_commit", { root, key, message: `${key}: selftest findings` });
        await inv("codev_review_request", { root, key, command: (await state()).request, decidedAt: 1, provider: "selftest-none", model: null, language: "en", account: "gemini-cli" });
        for (let i = 0; i < 480; i++) { const s = await state(); if (!s.running) return s; await new Promise((r) => setTimeout(r, 250)); }
        throw new Error("the review did not finish");
      };
      try {
        await sh("sh", ["-c", `rm -f '${fakeDir}/review.jsonl'; : > '${fakeDir}/signed-in'`], { cwd: dir });
        await pc.apply(root, { op: "settings", checks: [{ name: "selftest", command: "test -f SELFTEST-RF.js" }] });
        await pc.apply(root, { op: "approve_functional", key, note: "selftest" });
        const high = await review("const add = (a, b) => a + b; // BROKEN");
        if (high.gate.reviewer.code !== "defects" || high.gate.ok) return `FAIL: the gate says ${high.gate.reviewer.code} (${high.review?.error ?? ""})`;
        const refused = await inv("codev_review_integrate", { root, key, command: `git -C ${dir} merge --ff-only ${high.review?.candidate}`, decidedAt: 1 }).then(() => "integrated", (e) => String(e));
        if (!refused.includes("reviewer: defects")) return `FAIL: integrate said ${refused}`;
        const asked = (await sh("cat", [`${fakeDir}/review.jsonl`], { cwd: dir })).stdout.trim().split("\n").map((l) => JSON.parse(l) as { first: boolean; back: boolean });
        if (asked.length !== 2 || !asked[0].first || !asked[1].back) return `FAIL: the forgotten list was not sent back: ${JSON.stringify(asked)}`;
        services.integration!.open(key);
        let row: Element | null = null;
        for (let i = 0; i < 60 && !row; i++) { await new Promise((r) => setTimeout(r, 100)); row = document.querySelector("#ig-panel .ig-findings tr.bad"); }
        const shown = (row?.textContent ?? "").includes("add('1', 2) gives '12'"), off = (document.querySelector('#ig-panel [data-action="integration:integrate"]') as HTMLButtonElement | null)?.disabled;
        (document.querySelector('#ig-panel [data-action="integration:close"]') as HTMLElement | null)?.click();
        if (!shown || !off) return `FAIL: the panel shows the bug: ${shown}, Integrate off: ${off}`;
        // R2: the serious one goes back to the Co-Dev (once per review) and is in the issue's next prompt. By the command: the
        // button would start a Co-Dev session, with a model. (This issue never left To do, so it does not move: the
        // Review → In progress step is `cargo test -p tutor-board followup`)
        const back = await inv("codev_review_return", { root, key, decidedAt: 1, language: "en" }) as { round: number; blocked: boolean; state: string; message: string | null };
        const twice = await inv("codev_review_return", { root, key, decidedAt: 1, language: "en" }).then(() => "returned", (e) => String(e));
        const prompt = await inv("project_issue_prompt", { root, key }) as { text: string };
        if (back.round !== 1 || back.blocked || !back.message?.includes("it adds text") || twice === "returned" || !prompt.text.includes("it adds text"))
          return `FAIL: the return: ${JSON.stringify({ back, twice, inPrompt: prompt.text.includes("it adds text") })}`;
        const medium = await review("const add = (a, b) => Number(a) + Number(b);");
        if (!medium.gate.reviewer.ok || !medium.gate.ok) return `FAIL: a medium finding shut the gate: ${JSON.stringify(medium.gate)}`;
        // R2: the panel's button opens one issue for the medium one, linked to this; asked again, none
        services.integration!.open(key);
        const until = async (sel: string): Promise<HTMLElement | null> => { for (let i = 0; i < 80; i++) { const e = document.querySelector<HTMLElement>(sel); if (e) return e; await new Promise((r) => setTimeout(r, 100)); } return null; };
        (await until('#ig-panel [data-action="integration:issues"]'))?.click();
        const mine = async () => ((await pc.load(root)) as { issues: Array<{ key: string; links: Array<{ kind: string; ref: string }> }> }).issues.filter((i) => i.links.some((l) => l.kind === "found_in" && l.ref === key));
        for (let i = 0; i < 80 && !(await mine()).length; i++) await new Promise((r) => setTimeout(r, 100));
        const again = await inv("codev_review_open_issues", { root, key, decidedAt: 1 }) as Array<{ key: string; created: boolean }>;
        const opened = await mine();
        (document.querySelector('#ig-panel [data-action="integration:close"]') as HTMLElement | null)?.click();
        if (opened.length !== 1 || again.length !== 1 || again[0].created || again[0].key !== opened[0].key) return `FAIL: the issues of the findings: ${JSON.stringify({ opened, again })}`;
        await pc.apply(root, { op: "delete_issue", key: opened[0].key });
        return { high: high.gate.reviewer.items, refusedInRust: true, sentBack: true, shown, returned: back.round, onlyOnce: true, medium: medium.gate.reviewer.code, gateOpen: medium.gate.ok, oneIssue: true };
      } finally {
        await sh("sh", ["-c", `rm -f '${fakeDir}/signed-in'`], { cwd: dir }).catch(() => undefined);
        await pc.apply(root, { op: "settings", checks: Array.isArray(savedChecks) ? savedChecks : [] }).catch(() => undefined);
        await sh("git", ["-C", dir, "worktree", "remove", "--force", "--", w.dir], { cwd: dir }).catch(() => undefined);
      }
    });
    // ADR-0021 R3: o revisor desligado (com motivo) — as verificações correm, nenhum modelo; o painel mostra a alteração a uma
    // pessoa, e só a aprovação dela abre a porta. Ligado outra vez, essa revisão deixa de contar.
    await step("reviewerSwitch", async () => {
      const raw = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const inv = (c: string, a?: Record<string, unknown>) => raw(c, a).catch((e) => { throw new Error(`${c}: ${String((e as { message?: string })?.message ?? e)}`); });
      const root = R.root as string, dir = root.replace(/\/$/, "");
      type St = { running: boolean; request: string | null; integrate: string | null; gate: { checks: { ok: boolean }; reviewer: { ok: boolean; code: string; items: string[] }; ok: boolean }; review: { id: number; state: string; error: string | null } | null };
      const pc = projectClient(inv as <T>(c: string, a?: Record<string, unknown>) => Promise<T>);
      const p = (await pc.apply(root, { op: "create_issue", title: "Selftest reviewer switch" })) as { issues: Array<{ key: string; title: string }> };
      const key = p.issues.filter((i) => i.title === "Selftest reviewer switch").slice(-1)[0].key;
      await pc.apply(root, { op: "set_acceptance", key, items: [{ text: "Given a file When I look Then it is there", done: false }] });
      const savedChecks = await inv("project_checks", { root });
      const plan = await inv("codev_worktree_plan", { root, key }) as { command: string };
      const w = await inv("codev_worktree_create", { root, key, command: plan.command, decidedAt: 1 }) as { dir: string };
      const state = () => inv("codev_review_state", { root, key }) as Promise<St>;
      const set = (on: boolean, reason: string) => inv("codev_reviewer_set", { root, key, scope: "project", on, reason, decidedAt: 1 });
      const until = async (sel: string): Promise<HTMLElement | null> => { for (let i = 0; i < 80; i++) { const e = document.querySelector<HTMLElement>(sel); if (e) return e; await new Promise((r) => setTimeout(r, 100)); } return null; };
      try {
        await sh("sh", ["-c", 'echo "export const ok = 1;" > "$1/SELFTEST-RS.js"', "sh", w.dir], { cwd: dir });
        await inv("codev_worktree_commit", { root, key, message: `${key}: selftest reviewer switch` });
        await pc.apply(root, { op: "settings", checks: [{ name: "selftest", command: "test -f SELFTEST-RS.js" }] });
        await pc.apply(root, { op: "approve_functional", key, note: "selftest" });
        const noReason = await set(false, "").then(() => "off", (e) => String(e));
        if (noReason === "off") return "FAIL: turned off without a reason";
        await set(false, "selftest");
        await inv("codev_review_request", { root, key, command: (await state()).request, decidedAt: 1, provider: "selftest-none", model: null, language: "en" });
        let s = await state();
        for (let i = 0; i < 480 && s.running; i++) { await new Promise((r) => setTimeout(r, 250)); s = await state(); }
        if (s.gate.reviewer.code !== "awaiting_person" || !s.gate.checks.ok || s.gate.ok || s.integrate) return `FAIL: the gate says ${s.gate.reviewer.code} (${s.review?.state} ${s.review?.error ?? ""})`;
        services.integration!.open(key);
        const approve = await until('#ig-panel [data-action="integration:person-approve"]');
        const shown = !!approve && !!document.querySelector("#ig-panel .ig-criteria li") && !!document.querySelector('#ig-panel [data-action="integration:reviewer"]');
        if (!shown) return "FAIL: the panel does not show the change to the person";
        approve!.click();
        (await until("#appr-ok"))?.click();
        for (let i = 0; i < 80 && s.gate.reviewer.code !== "person_ok"; i++) { await new Promise((r) => setTimeout(r, 100)); s = await state(); }
        (document.querySelector('#ig-panel [data-action="integration:close"]') as HTMLElement | null)?.click();
        if (!s.gate.ok || !s.integrate || !s.gate.reviewer.items[0]) return `FAIL: after the person's review: ${JSON.stringify(s.gate)}`;
        const by = s.gate.reviewer.items.length;
        await set(true, "");
        const on = await state();
        if (on.gate.ok || on.gate.reviewer.code !== "turned_on") return `FAIL: turned on again: ${JSON.stringify(on.gate.reviewer)}`;
        return { waited: true, noReasonRefused: true, shown, approvedFromThePanel: by === 1, countsOnlyWhileOff: true };
      } finally {
        await set(true, "").catch(() => undefined);
        await pc.apply(root, { op: "settings", checks: Array.isArray(savedChecks) ? savedChecks : [] }).catch(() => undefined);
        await sh("git", ["-C", dir, "worktree", "remove", "--force", "--", w.dir], { cwd: dir }).catch(() => undefined);
      }
    });
    // ADR-0013 S6.2b: o clippy na revisão do candidato — uma crate com um erro grave de memória e um `build.rs` que tenta
    // escrever no checkout. Só compila dentro da sandbox e sem rede; sem ela, a revisão diz que não correu.
    await step("clippyReview", async () => {
      const raw = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const inv = (c: string, a?: Record<string, unknown>) => raw(c, a).catch((e) => { throw new Error(`${c}: ${String((e as { message?: string })?.message ?? e)}`); });
      const root = R.root as string, dir = root.replace(/\/$/, "");
      type Scan = { findings: Array<{ source: string; rule: string; severity: string; file: string; line: number | null }>; tools: Array<{ name: string; status: string; required: boolean; detail: string }> };
      type St = { running: boolean; request: string | null; gate: { checks: { code: string } }; review: { security: Scan | null } | null };
      const pc = projectClient(inv as <T>(c: string, a?: Record<string, unknown>) => Promise<T>);
      const p = (await pc.apply(root, { op: "create_issue", title: "Selftest clippy" })) as { issues: Array<{ key: string; title: string }> };
      const key = p.issues.filter((i) => i.title === "Selftest clippy").slice(-1)[0].key;
      await pc.apply(root, { op: "set_acceptance", key, items: [{ text: "Given the selftest When it runs Then the review runs clippy", done: false }] });
      const savedChecks = await inv("project_checks", { root });
      const plan = await inv("codev_worktree_plan", { root, key }) as { command: string };
      const w = await inv("codev_worktree_create", { root, key, command: plan.command, decidedAt: 1 }) as { dir: string };
      const state = () => inv("codev_review_state", { root, key }) as Promise<St>;
      try {
        const lib = "#![allow(clippy::all)]\npub fn buffer() -> Vec<u8> {\n    let mut v = Vec::with_capacity(8);\n    unsafe { v.set_len(8) };\n    v\n}\n";
        const build = "fn main() {\n    assert!(std::fs::write(\"escaped\", \"x\").is_err(), \"wrote in the checkout\");\n}\n";
        const manifest = "[package]\nname = \"selftest-clippy\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[workspace]\n";
        await sh("sh", ["-c", 'mkdir -p "$1/src" && printf %s "$2" > "$1/Cargo.toml" && printf %s "$3" > "$1/src/lib.rs" && printf %s "$4" > "$1/build.rs"', "sh", `${w.dir}/selftest-clippy`, manifest, lib, build], { cwd: dir });
        await inv("codev_worktree_commit", { root, key, message: `${key}: selftest clippy` });
        // the lock file is written by the project's check, as `cargo test` does: the analysis itself writes nothing
        await pc.apply(root, { op: "settings", checks: [{ name: "lock", command: "cargo generate-lockfile --offline --manifest-path selftest-clippy/Cargo.toml" }] });
        await inv("codev_review_request", { root, key, command: (await state()).request, decidedAt: 1, provider: "selftest-none", model: null, language: "en" });
        let s = await state();
        for (let i = 0; i < 480 && s.running; i++) { await new Promise((r) => setTimeout(r, 250)); s = await state(); }
        const scan = s.review?.security, tool = scan?.tools.find((t) => t.name === "clippy");
        if (!scan || !tool) return "FAIL: the review has no clippy";
        const found = scan.findings.filter((f) => f.source === "clippy").map((f) => `${f.rule}:${f.severity}:${f.file}`);
        if (tool.status === "ran") {
          if (!found.includes("uninit_vec:high:selftest-clippy/src/lib.rs") || !found.some((f) => f.startsWith("undocumented_unsafe_blocks:low"))) return `FAIL: findings ${found.join(", ")}`;
          if (s.gate.checks.code !== "security") return `FAIL: the gate says ${s.gate.checks.code}`;
        } else if (tool.required || found.length || !["skipped", "not_installed"].includes(tool.status)) return `FAIL: ${tool.status} ${tool.detail}`;
        return { clippy: tool.status, detail: tool.detail, found, gate: s.gate.checks.code };
      } finally {
        await pc.apply(root, { op: "settings", checks: Array.isArray(savedChecks) ? savedChecks : [] }).catch(() => undefined);
        await sh("git", ["-C", dir, "worktree", "remove", "--force", "--", w.dir], { cwd: dir }).catch(() => undefined);
      }
    });
    // Multi Co-Dev, fase 5: a autonomia delegada contra o git real e um remoto local (bare), sem modelo e sem o GitHub
    // — delegar (o papel e os limites no Rust, auditado), pausar, o gatilho da aprovação funcional que o backend segue
    // sozinho (parado pela pausa; depois pela porta, que sem veredicto do revisor não abre), o pull request recusado no
    // Rust antes de enviar seja o que for (o remoto fica sem o ramo, e o `gh` falso do runner — `DXTUTOR_GH` — nunca é
    // chamado), revogar e retomar.
    await step("autonomy", async () => {
      const raw = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const inv = (c: string, a?: Record<string, unknown>) => raw(c, a).catch((e) => { throw new Error(`${c}: ${String((e as { message?: string })?.message ?? e)}`); });
      const root = R.root as string, dir = root.replace(/\/$/, "");
      type Ev = { action: string; trigger: string; outcome: string; code: string; audit: number[] };
      type Ov = { switch: { paused: boolean }; delegations: Array<{ id: number; actions: string[]; revokedAt: number | null }>; events: Ev[]; mode: string | null };
      const pc = projectClient(inv as <T>(c: string, a?: Record<string, unknown>) => Promise<T>);
      const p = (await pc.apply(root, { op: "create_issue", title: "Selftest autonomy" })) as { issues: Array<{ key: string; title: string }> };
      const key = p.issues.filter((i) => i.title === "Selftest autonomy").slice(-1)[0].key;
      await pc.apply(root, { op: "set_acceptance", key, items: [{ text: "Given the selftest When it runs Then SELFTEST-AU.txt exists", done: false }] });
      const savedChecks = await inv("project_checks", { root });
      const plan = await inv("codev_worktree_plan", { root, key }) as { command: string };
      const w = await inv("codev_worktree_create", { root, key, command: plan.command, decidedAt: 1 }) as { dir: string; branch: string };
      const remoteDir = (await sh("mktemp", ["-d"], { cwd: R.info.home })).stdout.trim() + "/remote.git";
      const ghBin = (await sh("printenv", ["DXTUTOR_GH"]).catch(() => ({ stdout: "" })) as { stdout: string }).stdout.trim();
      const ghCalls = ghBin ? ghBin.replace(/\/[^/]+$/, "/calls") : "";
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const overview = () => inv("codev_autonomy_state", { root, key }) as Promise<Ov>;
      const nextEvent = async (n: number): Promise<Ev | null> => {
        for (let i = 0; i < 80; i++) { const o = await overview(); if (o.events.length > n) return o.events[0]; await wait(250); }
        return null;
      };
      const state = () => inv("codev_review_state", { root, key }) as Promise<{ running: boolean; request: string | null }>;
      try {
        await sh("git", ["init", "-q", "--bare", remoteDir], { cwd: R.info.home });
        await sh("git", ["-C", dir, "remote", "add", "selftest-pr", remoteDir], { cwd: dir });
        await sh("sh", ["-c", `printf 'selftest\n' > "${w.dir}/SELFTEST-AU.txt"`], { cwd: dir });
        await inv("codev_worktree_commit", { root, key, message: `${key}: selftest autonomy` });
        await pc.apply(root, { op: "settings", checks: [{ name: "selftest", command: "test -f SELFTEST-AU.txt" }] });
        // the rules of a grant are Rust's: never integrate and pr together, never longer than 7 days
        const both = await inv("codev_autonomy_grant", { root, grant: { scope: "issue", target: key, actions: ["integrate", "pr"], hours: 1 } }).then(() => "accepted", () => "refused");
        const long = await inv("codev_autonomy_grant", { root, grant: { scope: "issue", target: key, actions: ["pr"], hours: 500 } }).then(() => "accepted", () => "refused");
        const d = await inv("codev_autonomy_grant", { root, grant: { scope: "issue", target: key, actions: ["review", "pr"], hours: 1, provider: "selftest-none", language: "en" } }) as { id: number; actions: string[] };
        const granted = await overview();
        // a review by hand, without a model: no verdict (as the «integration» step)
        const s = await state();
        await inv("codev_review_request", { root, key, command: s.request, decidedAt: 1, provider: "selftest-none", model: null, language: "en" });
        for (let i = 0; i < 240 && (await state()).running; i++) await wait(250);
        // paused: the functional approval's trigger is followed by the backend, and stops at the switch
        await inv("codev_autonomy_pause", { root, paused: true, reason: "selftest" });
        const n0 = (await overview()).events.length;
        await pc.apply(root, { op: "approve_functional", key, note: "selftest" });
        const paused = await nextEvent(n0);
        // resumed: the same trigger stops at the gate (the reviewer gave no verdict)
        await inv("codev_autonomy_pause", { root, paused: false, reason: null });
        const n1 = (await overview()).events.length;
        await pc.apply(root, { op: "revoke_functional", key, reason: "selftest again" });
        await pc.apply(root, { op: "approve_functional", key, note: "selftest" });
        const gated = await nextEvent(n1);
        const pr = await inv("codev_pr_state", { root, key }) as { plan: string | null; blocked: string | null; gh: unknown };
        const forced = await inv("codev_pr_open", { root, key, command: `git -C ${dir} push --force selftest-pr ${w.branch}`, decidedAt: 1 }).then(() => "opened", (e) => String(e));
        const onRemote = (await sh("git", ["--git-dir", remoteDir, "for-each-ref", "--format=%(refname)"], { cwd: R.info.home })).stdout.trim();
        const ghCalled = ghCalls ? (await sh("sh", ["-c", `[ -e "${ghCalls}" ] && echo yes || echo no`], { cwd: R.info.home })).stdout.trim() : "no DXTUTOR_GH";
        await inv("codev_autonomy_revoke", { root, id: d.id, reason: "selftest done" });
        const after = await overview();
        const calls = ((await projectClient().audit(root, null)) as Array<{ tool: string | null; call: string | null }>).filter((r) => r.tool === "codev").map((r) => r.call ?? "");
        return {
          both, long, actions: d.actions.join(","), listed: granted.delegations.some((x) => x.id === d.id), mode: granted.mode,
          paused: paused ? `${paused.trigger}:${paused.outcome}:${paused.code}` : "no event",
          gated: gated ? `${gated.trigger}:${gated.outcome}:${gated.code}` : "no event",
          prBlocked: pr.plan === null && (pr.blocked ?? "").includes("the gate does not hold"), ghAskedForPr: pr.gh !== null,
          prRefusedInRust: forced.includes("the gate does not hold"), remoteEmpty: onRemote === "", ghCalled,
          revoked: after.delegations.every((x) => x.id !== d.id || x.revokedAt !== null), resumed: after.switch.paused === false,
          audited: ["autonomy.grant", "autonomy.pause", "autonomy.resume", "autonomy.revoke"].every((c) => calls.includes(c)),
        };
      } finally {
        await inv("codev_autonomy_pause", { root, paused: false, reason: null }).catch(() => undefined);
        await pc.apply(root, { op: "settings", checks: Array.isArray(savedChecks) ? savedChecks : [] }).catch(() => undefined);
        await sh("git", ["-C", dir, "remote", "remove", "selftest-pr"], { cwd: dir }).catch(() => undefined);
        await sh("rm", ["-rf", remoteDir.replace(/\/remote\.git$/, "")], { cwd: R.info.home }).catch(() => undefined);
        await sh("git", ["-C", dir, "worktree", "remove", "--force", "--", w.dir], { cwd: dir }).catch(() => undefined);
      }
    });
    // A10: as lacunas aprovadas, contra o repositório temporário e esta máquina — o mapa de onboarding,
    // o diff de um ramo contra outro (git_diff_range), o relatório de dependências (sem rede), e onde
    // anexar o depurador (os processos locais e o adaptador; a lista de contentores, só de leitura).
    await step("gaps", async () => {
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const root = R.root as string;
      const map = await inv("onboard_map", { root }) as { git: boolean; totalFiles: number; hot: Array<{ file: string }>; people: Array<{ name: string }>; languages: Array<{ name: string }> };
      const range = await inv("git_diff_range", { root, base: "main", target: "develop", path: null }).catch((e) => "ERR " + String(e)) as string;
      const deps = await inv("deps_report", { root, online: false }) as { ecosystems: unknown[] };
      const local = await inv("debug_attach_targets", { target: { kind: "local", name: "", context: "", namespace: "", kubeconfig: "" } }) as { ok: boolean; processes: unknown[]; adapter: string | null };
      const docker = await inv("debug_attach_targets", { target: { kind: "docker", name: "", context: "", namespace: "", kubeconfig: "" } }) as { ok: boolean; places: string[]; notes: string };
      return {
        mapGit: map.git, files: map.totalFiles, hot: map.hot.length, people: map.people.length, langs: map.languages.map((l) => l.name).join(","),
        rangeDiff: range.startsWith("ERR") ? range.slice(0, 120) : range.includes("diff --git") ? "has diff" : "empty",
        ecosystems: deps.ecosystems.length,
        localProcs: local.processes.length > 0, localAdapter: !!local.adapter,
        docker: docker.ok ? docker.places.length : docker.notes.slice(0, 80),
      };
    });
    // contentores (ADR-0006, R5a): ligar o runtime real (docker info pelo socket) e o pane
    // Containers lista os contentores e as imagens reais (ps/images em JSON).
    await step("containers", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
      ENVS.rt = "docker";
      if (!ENVS.rtOn) await rtConnect();
      await wait(() => ENVS.rtOn, 15000);
      const host = () => document.getElementById("dk-containers"), imgs = () => document.getElementById("dk-images");
      await R.drawContainers?.();
      await wait(() => !/A ler os contentores/.test(host()?.textContent || ""), 20000);
      const out = { connected: ENVS.rtOn, sock: R.sock, containers: host()?.querySelectorAll(".dk-row").length ?? -1, images: imgs()?.querySelectorAll(".dk-row").length ?? -1, text: (host()?.textContent || "").slice(0, 80) };
      /* a Docker that answers this machine's own CLI is one the app connects to, and lists */
      const n = await sh("docker", ["images", "-q"]).catch(() => null);
      if (!n || n.code !== 0) return { skipped: "no Docker answers on this machine" };
      if (!out.connected || (n.stdout.trim() && out.images < 1)) throw new Error("containers: " + JSON.stringify(out));
      /* the Remote Explorer lists the same containers, and the volumes `docker volume ls` gives */
      const lines = async (...a: string[]) => (await sh("docker", a)).stdout.split("\n").filter(Boolean).length;
      const want = [await lines("ps", "-aq"), await lines("volume", "ls", "-q")];
      goPane("remote");
      document.querySelector<HTMLElement>('#pane-remote [data-remote="refresh"]')?.click();
      const counts = () => [...document.querySelectorAll("#pane-remote .scm-grp .cnt")].slice(-2).map(e => Number(e.textContent));
      const remote = await wait(() => JSON.stringify(counts()) === JSON.stringify(want), 20000);
      if (!remote) throw new Error("remote explorer: " + JSON.stringify({ want, got: counts() }));
      /* its terminal button opens a shell inside a container: one of the run's own, from an image that is already here */
      const img = baseImage((await sh("docker", ["images", "--format", "{{.Repository}}:{{.Tag}}"])).stdout);
      if (!img || !R.term) return { ...out, remote: want, shell: "no local base image" };
      const name = `dxtutor-selftest-${Date.now().toString(36)}`, I = () => R.term!.inspect();
      const up = await sh("docker", ["run", "-d", "--rm", "--name", name, "--hostname", "dxselftest", "--entrypoint", "sleep", img, "300"]);
      if (up.code !== 0) throw new Error("docker run: " + up.stderr.trim().split("\n").pop());
      try {
        document.querySelector<HTMLElement>('#pane-remote [data-remote="refresh"]')?.click();
        const button = () => document.querySelector<HTMLElement>(`#pane-remote [data-remote="shell"][data-host="${name}"]`);
        if (!(await wait(() => !!button(), 20000))) throw new Error("remote explorer: the new container has no terminal button");
        button()!.click();
        const id = () => I().terminals.find((t) => t.label === name)?.id ?? "";
        const prompt = await wait(() => !!id() && /[$#] ?$/.test(I().text(id())), 15000);
        I().write(id(), "echo in:$(cat /etc/hostname):$((6*7))\r");
        const inside = await wait(() => I().text(id()).includes("in:dxselftest:42"), 10000);
        const text = I().text(id()).slice(-200);
        I().write(id(), "exit\r");
        if (!prompt || !inside) throw new Error("container terminal: " + JSON.stringify({ prompt, inside, text }));
        return { ...out, remote: want, shell: { image: img, prompt, inside } };
      } finally { await sh("docker", ["rm", "-f", name]).catch(() => undefined); }
    });
    // dev-container (ADR-0006, R5b): a sessão real do backend (devcontainer_session_up/down) sobre
    // um devcontainer.json com uma imagem que já existe nesta máquina (sem descarregar nada).
    await step("devcontainer", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 200)); return f(); };
      const img = baseImage((await sh("docker", ["images", "--format", "{{.Repository}}:{{.Tag}}"])).stdout);
      if (!img) return { skipped: "sem uma imagem de base local (alpine, debian, …)" };
      writeFile(pDc(), JSON.stringify({ name: "selftest", image: img }) + "\n"); flushSave(); await idle();
      dcAttach();
      const up = await wait(() => !!devc(), 60000);
      const name = (devc() as { name: string } | null)?.name ?? "", engine = (devc() as unknown as { engine?: string } | null)?.engine || "docker";
      const bin = engine === "host" ? "docker" : engine;
      const inPs = name ? (await sh(bin, ["ps"])).stdout.includes(name) : false; /* o delonix ignora o --format: procura-se o nome na tabela */
      dcDetach();
      const down = await wait(() => devc() === null, 30000);
      const gone = name ? !(await sh(bin, ["ps", "-a"])).stdout.includes(name) : false;
      const out = { image: img, engine, up, name, inPs, down, gone };
      if (!up || !inPs || !down || !gone) throw new Error("devcontainer: " + JSON.stringify(out));
      return out;
    });
    // observabilidade (ADR-0006, R5c2): uma stack de um serviço (nome de projecto único, uma
    // imagem de base local, um entrypoint que escreve linhas conhecidas), observada pela porta real —
    // `stats` e `compose logs` —, e depois `compose down`.
    await step("observe", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 250)); return f(); };
      const img = baseImage((await sh("docker", ["images", "--format", "{{.Repository}}:{{.Tag}}"])).stdout);
      if (!img || !ENVS.rtOn) return { skipped: !img ? "sem uma imagem de base local (alpine, debian, …)" : "runtime desligado" };
      const proj = "dxtutor-selftest-" + Date.now().toString(36);
      writeFile(workspaceStore.root + "docker-compose.yml", `name: ${proj}\nservices:\n  obs:\n    image: ${img}\n    entrypoint: ["sh", "-c", "echo dxtutor-selftest up; while true; do echo tick; sleep 1; done"]\n`);
      flushSave(); await idle();
      dxRun();
      const up = await wait(() => !!stackState() && stackState()!.some(x => x.name === "obs"), 120000);
      openObserve("local", "obs");
      const polled = await wait(() => { const o = OBS["local:obs"]; return !!o && o.polled && o.logs.some(l => /dxtutor-selftest up/.test(l.m)); }, 30000);
      await wait(() => (OBS["local:obs"]?.mem.length || 0) >= 1, 15000);
      const o = OBS["local:obs"];
      const res = { image: img, up, polled, logLines: o ? o.logs.length : 0, firstLog: o?.logs[0]?.m || "", mem: o?.mem.slice(-1)[0], cpu: o?.cpu.slice(-1)[0], sampleErr: o?.sampleErr, logErr: o?.logErr };
      dxStop();
      const down = await wait(() => stackState() === null, 60000);
      const left = (await sh("docker", ["ps", "-a", "-q", "--filter", `label=com.docker.compose.project=${proj}`])).stdout.trim();
      const out = { ...res, down, gone: !left };
      if (!up || !polled || !out.logLines || !down || left) throw new Error("observe: " + JSON.stringify(out));
      return out;
    });
    // ambientes (ADR-0006, R5c1): o kubectl real, mas NUNCA contra os clusters do utilizador — um
    // kubeconfig temporário com um contexto cujo servidor não responde. Prova a leitura real dos
    // contextos, o erro de ler um namespace e o apply por stdin a falhar sem inventar nada.
    // The kubeconfig points at a temporary file with one context (dx-selftest) and a server that does not answer
    // (127.0.0.1:9): the contexts are read, the cluster is not reachable, and the read/apply fail on the connection —
    // never «context does not exist» (that was the saved kubeconfig of an earlier run winning the lazy hydration).
    // The person's saved Infra settings (`dx2.env5`, the real app's storage) come back as they were.
    await step("environments", async () => {
      hydrateEnvs();
      const saved = localStorage.getItem("dx2.env5");
      const kc = (await sh("mktemp", [])).stdout.trim();
      const cfg = "apiVersion: v1\nkind: Config\nclusters:\n- name: dx-selftest\n  cluster:\n    server: https://127.0.0.1:9\n    insecure-skip-tls-verify: true\ncontexts:\n- name: dx-selftest\n  context:\n    cluster: dx-selftest\n    user: dx-selftest\n    namespace: dx\nusers:\n- name: dx-selftest\n  user:\n    token: x\ncurrent-context: dx-selftest\n";
      await sh("sh", ["-c", 'cat > "$1"', "sh", kc], { stdin: cfg });
      const prev = { kube: ENVS.kube, ctx: ENVS.ctx, on: ENVS.k8sOn, rKube: R.kube };
      try {
        ENVS.kube = kc; ENVS.k8sOn = false;
        await k8sConnect();
        const contexts = [...KCTX];
        const cluster = desktopPorts.infra?.cluster;
        let readErr = "";
        try { await cluster!.read({ env: "staging", ctx: "dx-selftest", ns: "dx" }); } catch (e) { readErr = String((e as Error).message || e).slice(0, 160); }
        const applied = await cluster!.apply({ env: "staging", ctx: "dx-selftest", ns: "dx" }, "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: dx-selftest\n", "abc1234");
        ENVX.ctx.staging = "dx-selftest";
        const res = { contexts, kubeKept: ENVS.kube === kc, connected: ENVS.k8sOn, readErr, applied, staging: envState("staging"), hist: "hist" in ENVX };
        const bad: string[] = [];
        if (contexts.length !== 1 || contexts[0] !== "dx-selftest") bad.push("the temporary kubeconfig's contexts were not read");
        if (!res.kubeKept) bad.push("the kubeconfig was replaced while connecting");
        if (res.connected) bad.push("a cluster that does not answer was connected");
        if (!readErr || /does not exist/.test(readErr)) bad.push("the read did not reach the temporary context");
        if (applied !== false) bad.push("an apply to a cluster that does not answer did not fail");
        if (bad.length) throw new Error(bad.join("; ") + " — " + JSON.stringify(res));
        return res;
      } finally {
        ENVS.kube = prev.kube; ENVS.ctx = prev.ctx; ENVS.k8sOn = prev.on; R.kube = prev.rKube; ENVX.ctx.staging = "";
        if (saved === null) localStorage.removeItem("dx2.env5"); else localStorage.setItem("dx2.env5", saved);
        await sh("rm", ["-f", kc]);
      }
    });
    // Studio (ADR-0006, R6a): sem desenho semeado; o desenho guarda-se no projecto, em
    // .dxtutor/studio.json (autosave para o disco), e volta ao reabrir a pasta.
    await step("studio", async () => {
      const key = workspaceStore.root + ".dxtutor/studio.json";
      const emptyAtStart = designStore.current.nodes.length === 0 && !workspaceStore.files[key];
      sdAdd("rust-axum"); flushSave(); await idle();
      const disk = (await sh("cat", [".dxtutor/studio.json"])).stdout;
      let onDisk = 0; try { onDisk = JSON.parse(disk).nodes.length; } catch { /* não gravou */ }
      designStore.current = { nodes: [], edges: [] };
      document.dispatchEvent(new CustomEvent("dx:workspace", { detail: { root: R.root } }));
      const reloaded = designStore.current.nodes.map(n => n.n);
      delete workspaceStore.files[key]; flushSave(); await idle();
      const removed = (await sh("test", ["-e", ".dxtutor/studio.json"])).code !== 0;
      document.dispatchEvent(new CustomEvent("dx:workspace", { detail: { root: R.root } }));
      return { emptyAtStart, onDisk, reloaded, removed, emptyAfter: designStore.current.nodes.length === 0 };
    });
    // extensões (ADR-0006, R6b): o Open VSX real — pesquisa (vsix_search_open_vsx) e instalar um
    // tema (só contribuições declarativas, VSIX pequeno), ver o tema aplicável e desinstalar. Sem
    // rede, diz-se (não é uma falha da app).
    await step("extensions", async () => {
      const W = { EXS, extInstall, extRemove }; // ADR-0004 U7p7: por import, já não pelo window
      let hits: Array<{ id: string; downloads: number }>;
      try { hits = await (await import("../tauri/extensions")).searchOpenVsx("rust-analyzer", 3); } catch (e) { return { offline: String((e as Error).message || e).slice(0, 120) }; }
      const id = "dracula-theme.theme-dracula";
      await W.extInstall(id);
      const x = W.EXS.vsix.find(v => v.id === id);
      const res = { searched: hits.map(h => h.id), firstHasDownloads: (hits[0]?.downloads || 0) > 0, installed: !!W.EXS.inst[id], themes: x?.contrib?.themes || [] };
      W.extRemove(id);
      return { ...res, removed: !W.EXS.inst[id] && !W.EXS.vsix.some(v => v.id === id) };
    });
    // Remote (ADR-0006, R6c): os hosts do ~/.ssh/config real. Só escreve um config temporário se
    // NÃO houver nenhum (e apaga-o no fim) — nunca mexe no do utilizador. O host aponta para uma
    // porta local fechada: o teste de ligação (ssh BatchMode) falha com a mensagem real do ssh.
    await step("remote", async () => {
      const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 150)); return f(); };
      const home = R.info.home || "", cfg = home + "/.ssh/config";
      const had = (await sh("test", ["-e", cfg])).code === 0, hadDir = (await sh("test", ["-d", home + "/.ssh"])).code === 0;
      if (!had) { await sh("mkdir", ["-p", home + "/.ssh"]); await sh("sh", ["-c", 'cat > "$1"', "sh", cfg], { stdin: "Host dx-selftest\n  HostName 127.0.0.1\n  Port 9\n  User nobody\n" }); }
      const side = document.querySelector(".side");
      if (side && !document.getElementById("pane-remote")) side.insertAdjacentHTML("beforeend", '<div class="pane" id="pane-remote"></div>');
      renderRemotePane();
      document.querySelector<HTMLElement>('#pane-remote [data-remote="refresh"]')?.click(); // another step may have read the hosts already
      const el = () => document.getElementById("pane-remote")?.textContent || "";
      const status = () => { const b = document.querySelector('#pane-remote [data-remote="test"][data-host="dx-selftest"]'); return b?.closest(".scm-row")?.querySelector(".pth")?.textContent || ""; };
      const listed = await wait(() => had ? !/A ler o/.test(el()) : /nobody@127\.0\.0\.1:9/.test(status()), 10000);
      let tested = "";
      if (!had) {
        document.querySelector<HTMLElement>('#pane-remote [data-remote="test"][data-host="dx-selftest"]')?.click();
        await wait(() => /^[✖✓]/.test(status()), 20000);
        tested = status().slice(0, 120);
        await sh("rm", ["-f", cfg]);
        if (!hadDir) await sh("rmdir", [home + "/.ssh"]);
      }
      const local = document.querySelector("#pane-remote .scm-row .nm")?.textContent || "";
      if (!listed || (!had && !/^✖/.test(tested))) throw new Error("remote: " + JSON.stringify({ hadConfig: had, listed, tested }));
      return { hadConfig: had, listed, local, tested };
    });
    await step("llmNoKey", async () => { try { await desktopSample("hi"); return "unexpected"; } catch (e) { return String((e as Error) && (e as Error).message || e).slice(0, 120); } });
    // feature `lsp`: o editor ligado ao servidor de linguagem, conduzido como um utilizador —
    // abrir o ficheiro (editor:tab → lsp_start + didOpen), esperar os diagnósticos no gutter,
    // rato parado sobre um símbolo (mousemove → cartão de hover), F12 numa chamada (salta
    // para a definição), Shift+F12 (lista de referências) e F2 + nome novo + Enter (rename em
    // todos os ficheiros, gravado no disco); pelo meio completion, assinatura, code actions,
    // formatação, Go to Symbol (Ctrl+Shift+O + o Outline), Go to Symbol in Workspace (Ctrl+T) e a hierarquia de tipos (Shift+Alt+T). Só corre para as linguagens com servidor instalado.
    await step("lsp-java", () => lspProbe("java")); // by name: `selftest.sh --only` reads the names from this file
    await step("lsp-kotlin", () => lspProbe("kotlin"));
    // LSP P2: os overrides no backend real — o vigia vê o .dxtutor/lsp.json mudar (sem reiniciar), um ficheiro
    // inválido aparece no aviso, um comando do projecto espera pela aprovação (recusa e aprovação auditadas), as
    // definições do projecto também, e o lsp.json do utilizador grava-se e aplica-se. O comando do projecto é um `sh` que sai logo (nada corre).
    await step("lspOverrides", () => lspOverridesProbe());
    // LSP P6: um servidor REAL (o typescript-language-server, se estiver instalado) no editor — fechar o
    // separador dá didClose, «Stop» pára-o (shutdown/exit, processo recolhido), o pedido seguinte arranca-o de
    // novo, «Restart» troca o processo, e com `idleMinutes: 1` no lsp.json do utilizador o reaper pára-o sozinho.
    await step("lspResources", () => lspResourcesProbe());
    await step("run", () => runProbe());
    await step("infraProject", () => infraProjectProbe());
    await step("agents", () => agentsProbe());
    await step("acpAuth", () => acpAuthProbe());
    /* ADR-0010 A2: a conversa do Co-Dev num agente da conta da pessoa (o `gemini` falso, ACP) — o interruptor
       «experimental», a escolha no compositor, o arranque aprovado e auditado, a permissão de uma vez, a escrita
       revista no editor (só o aceite vai ao disco), o aviso «na tua conta» e a conversa na faixa das sessões */
    await step("acpEngine", () => acpEngineProbe());
    /* 2026-12-22: o agente da conta muda um ficheiro pela PRÓPRIA shell (como o Claude Code fez ao dono): o que o
       comando escreveu é reposto e volta como blocos no editor; o agente lê-o no pedido seguinte */
    await step("acpShell", () => acpShellProbe());
    /* ADR-0010 A9: /backlog, /project, /pricing, /debug e a arquitectura no agente da conta, sem chave de API */
    await step("acpTools", () => acpToolsProbe());
    // ADR-0010 C1: as Definições de cada agente ACP — testar, entrar, escolher o modelo, instalar (npm falso)
    await step("acpSetup", () => acpSetupProbe());
    /* ADR-0010 C4: na caixa de escrita, o modelo e o esforço que o agente anuncia (perguntados sem um pedido), guardados e
       postos na sessão seguinte e na aberta; e os comandos dele no «/», que lhe chegam tal como estão */
    await step("acpComposer", () => acpComposerProbe());
    await step("acpResume", () => acpResumeProbe());
    // ADR-0010 C2: o agente escolhido para o Coder não está instalado — a pessoa decide
    await step("acpRoles", () => acpRolesProbe());
  }
  /* o botão direito numa pasta do explorador (features/explorer-menu): na raiz, um projecto do workspace, as entradas do
     fluxo do projecto; «Abrir no terminal» abre uma shell nessa pasta */
  if (R.root && R.term) await step("explorerMenu", async () => {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const key = workspaceStore.root.replace(/\/$/, "");
    await wait(() => !!document.querySelector(`#exp-sections .row[data-dpath="${CSS.escape(key)}"]`), 5000);
    const row = document.querySelector<HTMLElement>(`#exp-sections .row[data-dpath="${CSS.escape(key)}"]`);
    if (!row) throw new Error("no tree row for the workspace's folder");
    const r = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
    const menu = document.getElementById("exp-menu");
    const entries = menu ? [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((e) => e.dataset.on) : [];
    const title = menu?.querySelector(".ov-title")?.textContent ?? null;
    const before = R.term!.inspect().terminals.map((t) => t.id);
    menu?.querySelector<HTMLElement>('[data-on="terminal"]')?.click();
    const fresh = () => R.term!.inspect().terminals.find((t) => !before.includes(t.id));
    const inFolder = await wait(() => fresh()?.cwd === R.root, 10000);
    const t = fresh();
    if (t) R.term!.inspect().kill(t.id);
    if (!entries.includes("backlog") || !entries.includes("board") || !inFolder || document.getElementById("exp-menu")) throw new Error(`menu ${JSON.stringify(entries)}, terminal cwd ${t?.cwd}`);
    return { title, entries, terminalCwd: t?.cwd };
  });
  /* a pré-visualização localhost (fase 4a): a moldura de um servidor desta máquina carrega com o CSP da app, a página
     dela NÃO chega ao IPC do Tauri nem ao documento da app, e trocar de separador não a recarrega */
  await step("preview", async () => {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const port = 47000 + Math.floor(Math.random() * 2000);
    const page = `<!doctype html><title>pv</title><script>(async()=>{const W=window;const r={tauri:typeof W.__TAURI__!=="undefined",internals:typeof W.__TAURI_INTERNALS__!=="undefined",ipc:typeof W.ipc!=="undefined"};try{r.parent=typeof parent.document}catch(e){r.parent="blocked"}if(W.__TAURI_INTERNALS__){try{await W.__TAURI_INTERNALS__.invoke("app_info");r.invoke="ran"}catch(e){r.invoke=String(e).slice(0,120)}}try{const x=await fetch("http://ipc.localhost/app_info",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});r.fetch=x.status+" "+(await x.text()).slice(0,80)}catch(e){r.fetch="blocked: "+String(e).slice(0,80)}parent.postMessage({dxpv:r},"*")})()</script>`;
    const up = await sh("bash", ["-c", 'd=$(mktemp -d) && printf "%s" "$1" > "$d/index.html" && cd "$d" && { nohup python3 -m http.server "$2" --bind 127.0.0.1 >/dev/null 2>&1 & echo $! > "$d/pid"; } && for i in $(seq 50); do (echo > /dev/tcp/127.0.0.1/$2) 2>/dev/null && { echo "$d"; exit 0; }; sleep 0.1; done; echo "$d"; exit 1', "_", page, String(port)]);
    const dir = up.stdout.trim().split("\n").pop() ?? "";
    const stop = () => sh("sh", ["-c", '[ -f "$1/pid" ] && kill "$(cat "$1/pid")"; rm -rf "$1"', "_", dir]).catch(() => undefined);
    const msgs: Record<string, unknown>[] = [];
    const on = (e: MessageEvent) => { const d = e.data as { dxpv?: Record<string, unknown> } | null; if (d && d.dxpv) msgs.push({ origin: e.origin, ...d.dxpv }); };
    window.addEventListener("message", on);
    try {
      if (up.code !== 0) throw new Error("the test server did not start");
      const { editorStore } = await import("../../app/store/editor");
      if (!services.preview?.open(`http://127.0.0.1:${port}/`)) throw new Error("services.preview refused the address");
      const id = editorStore.currentTabId;
      const loaded = await wait(() => msgs.length > 0, 15000);
      const frame = document.querySelector<HTMLIFrameElement>("#pv-layer iframe");
      const layer = document.getElementById("pv-layer");
      const box = frame?.getBoundingClientRect();
      const shown = { layer: !!layer && !layer.hidden, w: Math.round(box?.width ?? 0), h: Math.round(box?.height ?? 0) };
      /* outro separador e de volta: a mesma moldura, sem segunda carga */
      const file = Object.keys(workspaceStore.files ?? {}).find((k) => !k.endsWith("/"));
      let kept: boolean | null = null, hiddenAway: boolean | null = null;
      if (file && id) {
        openPath(file);
        await new Promise((r) => setTimeout(r, 300));
        hiddenAway = !!layer?.hidden;
        show(id);
        await new Promise((r) => setTimeout(r, 1500));
        kept = document.querySelector("#pv-layer iframe") === frame && !!frame?.isConnected && msgs.length === 1;
      }
      const first = msgs[0] ?? null;
      if (id) services.preview.close(id);
      const v = cspViolations.filter((s) => s.includes(String(port)));
      if (!loaded) throw new Error(`the frame did not load (CSP: ${JSON.stringify(v)})`);
      const f = first as { tauri?: boolean; internals?: boolean; invoke?: string; fetch?: string; parent?: string };
      if (f.tauri || f.internals || f.invoke === "ran" || /^2\d\d /.test(String(f.fetch)) || f.parent !== "blocked") throw new Error(`the preview page reaches the app: ${JSON.stringify(first)}`);
      if (!shown.layer || shown.w < 50 || shown.h < 50 || kept === false || hiddenAway === false) throw new Error(`layer ${JSON.stringify(shown)}, kept ${kept}, hidden away ${hiddenAway}`);
      return { first, shown, kept, hiddenAway, loads: msgs.length };
    } finally {
      window.removeEventListener("message", on);
      await stop();
    }
  });
  /* o modo de design da pré-visualização (fase 9): o inspector que a app injecta chega à moldura de OUTRA origem e
     responde (o «◎» liga-se); uma escolha que a página forja sem a app ter armado é ignorada; armado, o clique na página
     não chega aos handlers dela e o elemento vai para o compositor do Co-Dev (sem o valor do campo escondido); a página
     não vê nada do inspector */
  await step("previewDesign", async () => {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const port = 47000 + Math.floor(Math.random() * 2000);
    const page = `<!doctype html><title>design</title><body><h1>Shop</h1><div id="target" class="card hero" data-testid="buy" style="padding:12px;width:200px">Buy now<input type="hidden" name="csrf" value="tok-SECRET-42"><button type="button">ok</button></div><script>(()=>{const W=window;let tries=0,handled=0;const leaked=Object.keys(W).filter(k=>/dxtutor|design/i.test(k));document.getElementById("target").addEventListener("click",()=>{handled++});parent.postMessage({type:"dxtutor-design",kind:"pick",element:{selector:"#forged",tag:"div",html:"<div id=forged></div>"}},"*");setInterval(()=>{tries++;document.getElementById("target").click();parent.postMessage({dxpd:{tries,handled,leaked,tauri:typeof W.__TAURI_INTERNALS__}},"*")},250)})()</script>`;
    const up = await sh("bash", ["-c", 'd=$(mktemp -d) && printf "%s" "$1" > "$d/index.html" && cd "$d" && { nohup python3 -m http.server "$2" --bind 127.0.0.1 >/dev/null 2>&1 & echo $! > "$d/pid"; } && for i in $(seq 50); do (echo > /dev/tcp/127.0.0.1/$2) 2>/dev/null && { echo "$d"; exit 0; }; sleep 0.1; done; echo "$d"; exit 1', "_", page, String(port)]);
    const dir = up.stdout.trim().split("\n").pop() ?? "";
    const stop = () => sh("sh", ["-c", '[ -f "$1/pid" ] && kill "$(cat "$1/pid")"; rm -rf "$1"', "_", dir]).catch(() => undefined);
    let last: { tries: number; handled: number; leaked: string[]; tauri: string } | null = null;
    const on = (e: MessageEvent) => { const d = e.data as { dxpd?: typeof last } | null; if (d && d.dxpd) last = d.dxpd; };
    window.addEventListener("message", on);
    const { codevAsk } = await import("../../app/codev-ask");
    const original = codevAsk.ask;
    const asked: unknown[] = [];
    codevAsk.ask = (r) => { asked.push(r); return Promise.resolve(); };
    let id: string | null = null;
    try {
      if (up.code !== 0) throw new Error("the test server did not start");
      const { editorStore } = await import("../../app/store/editor");
      if (!services.preview?.open(`http://127.0.0.1:${port}/`)) throw new Error("services.preview refused the address");
      id = editorStore.currentTabId;
      const button = () => document.querySelector<HTMLButtonElement>(".pv-bar .pv-design");
      const ready = await wait(() => !!button() && !button()!.disabled, 15000);
      if (!ready) throw new Error(`the inspector did not answer inside the preview frame (button ${button() ? "disabled" : "missing"})`);
      await wait(() => !!last && last.tries >= 2, 5000);
      const forgedIgnored = asked.length === 0;
      const before = last ? { ...(last as object) } as { tries: number; handled: number } : null;
      button()!.click();
      const armed = button()!.classList.contains("on");
      const picked = await wait(() => asked.length > 0, 5000);
      await wait(() => !!last && before !== null && last.tries >= before.tries + 3, 5000);
      const after = last as { tries: number; handled: number; leaked: string[]; tauri: string } | null;
      const req = asked[0] as { intent?: string; send?: boolean; context?: { kind?: string; label?: string; text?: string }[] } | undefined;
      const ctx = req?.context?.[0];
      const swallowed = !!after && !!before && (after.tries - after.handled) > (before.tries - before.handled);
      const out = { forgedIgnored, armed, picked, label: ctx?.label, kind: ctx?.kind, send: req?.send, swallowed, disarmed: !button()?.classList.contains("on"), leaked: after?.leaked, tauri: after?.tauri, text: ctx?.text?.slice(0, 400) };
      if (!forgedIgnored || !armed || !picked || ctx?.kind !== "element" || req?.send !== false) throw new Error(`design: ${JSON.stringify(out)}`);
      if (!ctx?.text?.includes("#target") || !ctx.text.includes("csrf") || ctx.text.includes("tok-SECRET-42")) throw new Error(`the context: ${JSON.stringify(out)}`);
      if (!swallowed || !out.disarmed || (after?.leaked?.length ?? 1) !== 0 || after?.tauri !== "undefined") throw new Error(`the page: ${JSON.stringify(out)}`);
      return out;
    } finally {
      codevAsk.ask = original;
      window.removeEventListener("message", on);
      if (id) services.preview?.close(id);
      await stop();
    }
  });
  /* Fase 9b: a captura de uma região da pré-visualização chega ao compositor como PNG — desenhada pela UI por cima de
     uma página com um bloco vermelho num fundo azul; a imagem descodifica-se e mede-se (tamanho e cor no centro). */
  /* the photograph is WebKitGTK's (Linux) or WKWebView's (macOS). Elsewhere the app must not offer it: no button on a loaded page, no `look`
     for the Co-Dev, and the command refuses — then there is nothing to photograph */
  const captures = ["linux", "macos"].includes(R.info.os ?? "");
  const noCapture = async (port: number): Promise<{ skipped: string } | null> => {
    if (captures) return null;
    const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
    if (!services.preview?.open(`http://127.0.0.1:${port}/`)) throw new Error("services.preview refused the address");
    const t0 = Date.now();
    while (!document.querySelector("#pv-layer iframe") && Date.now() - t0 < 15000) await new Promise(r => setTimeout(r, 100));
    const seen = {
      frame: !!document.querySelector("#pv-layer iframe"), button: !!document.querySelector(".pv-bar .pv-shot"), look: !!services.preview.look,
      command: await inv("preview_snapshot", { region: { x: 0, y: 0, width: 10, height: 10 }, viewport: 100 }).then(() => "answered", (e) => String(e)),
    };
    if (!seen.frame || seen.button || seen.look || seen.command !== "PREVIEW_SNAPSHOT_UNSUPPORTED") throw new Error(`the capture off Linux and macOS: ${JSON.stringify(seen)}`);
    return { skipped: `the webview is not photographed on ${R.info.os} (no button, no look, the command refuses)` };
  };
  /* the agents' costs and the workflow, on the real app. Only reads: turning a workflow on writes the person's trust file */
  await step("agentPanels", async () => {
    const inv = window.__TAURI__!.core.invoke as <T>(c: string, a?: Record<string, unknown>) => Promise<T>;
    const { services } = await import("../../app/services");
    const wait = async (f: () => boolean) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < 6000) await new Promise((r) => setTimeout(r, 60)); return f(); };
    const wf = await inv<{ hash: string | null; on: boolean; templates: { workflows: { id: string }[] } }>("workflow_load", { root: R.root });
    services.workflow?.open();
    const drawn = await wait(() => !!document.querySelector(".wf-b, [data-action^='workflow:']"));
    services.costs?.open();
    const costs = await wait(() => !!document.querySelector("[data-action^='costs:']"));
    const out = { saved: !!wf.hash, on: wf.on, templates: wf.templates.workflows.length, drawn, costs };
    if (out.on || !out.templates || !drawn || !costs) throw new Error(JSON.stringify(out));
    return out;
  });
  /* the scheduled agents: this system has who keeps the timers (systemd, launchd), and the plan says the files and the
     commands of this one. Nothing is added: the real timer is the person's */
  await step("schedules", async () => {
    const inv = window.__TAURI__!.core.invoke as <T>(c: string, a?: Record<string, unknown>) => Promise<T>;
    const st = await inv<{ available: boolean; reason: string | null }>("schedules_status");
    /* ADR-0023 T6: uma hora que não existe é recusada na língua da interface (o plano só lê; nada se grava) */
    const bad = await inv("schedule_plan", { root: R.root, input: { name: "selftest", when: "never", prompt: "x", write: false } }).then(() => "no error", String);
    if (!bad.startsWith(currentLocale() === "ptAO" ? "«never»: usa hourly" : '"never": use hourly')) throw new Error(`the schedule's plan said «${bad}»`);
    const plan = await inv<{ files: { name: string; text: string }[]; commands: string[] }>("schedule_plan", { root: R.root, input: { name: "selftest", when: "daily@07:30", prompt: "x", write: false } });
    const out = { os: R.info.os, available: st.available, reason: st.reason, files: plan.files.map((f) => f.name.split(".").pop()), commands: plan.commands.length };
    const mac = R.info.os === "macos";
    if (out.files.join() !== (mac ? "plist" : "service,timer") || !plan.files.some((f) => f.text.includes("schedule")) || (mac && !st.available)) throw new Error(JSON.stringify(out));
    return out;
  });
  await step("previewShot", async () => {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const port = 49000 + Math.floor(Math.random() * 2000);
    const page = `<!doctype html><title>shot</title><style>html,body{margin:0;background:rgb(0,0,255)}#red{position:absolute;left:0;top:0;width:160px;height:100px;background:rgb(255,0,0)}</style><body><div id="red"></div>`;
    const up = await sh("bash", ["-c", 'd=$(mktemp -d) && printf "%s" "$1" > "$d/index.html" && cd "$d" && { nohup python3 -m http.server "$2" --bind 127.0.0.1 >/dev/null 2>&1 & echo $! > "$d/pid"; } && for i in $(seq 50); do (echo > /dev/tcp/127.0.0.1/$2) 2>/dev/null && { echo "$d"; exit 0; }; sleep 0.1; done; echo "$d"; exit 1', "_", page, String(port)]);
    const dir = up.stdout.trim().split("\n").pop() ?? "";
    const stop = () => sh("sh", ["-c", '[ -f "$1/pid" ] && kill "$(cat "$1/pid")"; rm -rf "$1"', "_", dir]).catch(() => undefined);
    const { codevAsk } = await import("../../app/codev-ask");
    const original = codevAsk.ask;
    const asked: Array<{ send?: boolean; context?: { kind?: string; label?: string }[]; images?: { name: string; data: string; size: number }[] }> = [];
    codevAsk.ask = (r) => { asked.push(r as (typeof asked)[number]); return Promise.resolve(); };
    let id: string | null = null;
    /* o PNG descodificado: tamanho e a cor de um ponto (fracções da largura/altura) */
    const decode = async (b64: string) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext("2d")!;
      g.drawImage(bmp, 0, 0);
      const at = (fx: number, fy: number) => Array.from(g.getImageData(Math.floor(fx * (bmp.width - 1)), Math.floor(fy * (bmp.height - 1)), 1, 1).data.slice(0, 3));
      return { w: bmp.width, h: bmp.height, at };
    };
    const redish = (p: number[]) => p[0] > 200 && p[1] < 60 && p[2] < 60;
    const blueish = (p: number[]) => p[2] > 200 && p[0] < 60 && p[1] < 60;
    try {
      if (up.code !== 0) throw new Error("the test server did not start");
      const { editorStore } = await import("../../app/store/editor");
      const none = await noCapture(port).finally(() => { if (!captures) id = editorStore.currentTabId; });
      if (none) return none;
      if (!services.preview?.open(`http://127.0.0.1:${port}/`)) throw new Error("services.preview refused the address");
      id = editorStore.currentTabId;
      const shot = () => document.querySelector<HTMLButtonElement>(".pv-bar .pv-shot");
      if (!(await wait(() => !!shot() && !shot()!.disabled, 15000))) throw new Error(`the capture button did not wake (${shot() ? "disabled" : "missing"})`);
      await new Promise(r => setTimeout(r, 800)); // a página pintada
      const frame = document.querySelector<HTMLIFrameElement>("#pv-layer iframe")!;
      const fr = frame.getBoundingClientRect();
      const draw = (x0: number, y0: number, x1: number, y1: number) => {
        shot()!.click();
        const layer = document.querySelector<HTMLElement>(".pv-region");
        if (!layer) throw new Error("no selection layer");
        layer.dispatchEvent(new MouseEvent("mousedown", { clientX: x0, clientY: y0, button: 0, bubbles: true }));
        layer.dispatchEvent(new MouseEvent("mousemove", { clientX: x1, clientY: y1, bubbles: true }));
        layer.dispatchEvent(new MouseEvent("mouseup", { clientX: x1, clientY: y1, button: 0, bubbles: true }));
      };
      // 1) só o bloco vermelho (20..140 × 20..80 da página)
      draw(fr.left + 20, fr.top + 20, fr.left + 140, fr.top + 80);
      if (!(await wait(() => asked.length >= 1, 15000))) throw new Error("the region never reached the composer");
      const r1 = asked[0];
      const img1 = r1.images?.[0];
      if (!img1) throw new Error(`no image: ${JSON.stringify(r1).slice(0, 300)}`);
      const d1 = await decode(img1.data);
      const one = { w: d1.w, h: d1.h, center: d1.at(0.5, 0.5), corner: d1.at(0.02, 0.02), name: img1.name, bytes: img1.size, kind: r1.context?.[0]?.kind, label: r1.context?.[0]?.label, send: r1.send, layerGone: !document.querySelector(".pv-region") };
      // 2) um clique: a moldura inteira (o vermelho no canto, o azul no meio)
      await wait(() => !!shot() && !shot()!.disabled, 5000);
      draw(fr.left + 300, fr.top + 200, fr.left + 300, fr.top + 200);
      if (!(await wait(() => asked.length >= 2, 15000))) throw new Error("the whole-frame capture never reached the composer");
      const img2 = asked[1].images?.[0];
      const d2 = await decode(img2!.data);
      const k = d2.w / Math.round(fr.width);
      const two = { w: d2.w, h: d2.h, frame: [Math.round(fr.width), Math.round(fr.height)], scale: Math.round(k * 100) / 100, topLeft: d2.at(0.01, 0.01), middle: d2.at(0.6, 0.6) };
      const out = { one, two };
      const ratio = (a: number, b: number) => Math.abs(a / b - 1) < 0.08;
      if (one.kind !== "screenshot" || one.send !== false || !one.layerGone || !img1.data.startsWith("iVBORw0KGgo")) throw new Error(`the request: ${JSON.stringify(out)}`);
      if (!ratio(one.w / one.h, 120 / 60) || !redish(one.center) || !redish(one.corner)) throw new Error(`the region: ${JSON.stringify(out)}`);
      if (!ratio(two.w / two.h, fr.width / fr.height) || !redish(two.topLeft) || !blueish(two.middle)) throw new Error(`the whole frame: ${JSON.stringify(out)}`);
      return out;
    } finally {
      codevAsk.ask = original;
      if (id) services.preview?.close(id);
      await stop();
    }
  });
  /* H7: o que a ferramenta `preview` do Co-Dev vê — o separador abre, a página carrega, a moldura inteira é fotografada;
     uma porta sem servidor diz porquê; o comando da resposta está registado (nada espera por um pedido inventado) */
  await step("previewAgent", async () => {
    const look = services.preview?.look;
    if (!captures) {
      if (look) throw new Error(`services.preview.look is offered on ${R.info.os}, where nothing photographs the page`);
      return { skipped: `the webview is not photographed on ${R.info.os} (previewShot checks what is offered)` };
    }
    if (!look) throw new Error("services.preview.look is missing");
    const port = 51000 + Math.floor(Math.random() * 2000);
    const page = `<!doctype html><title>agent</title><style>html,body{margin:0;background:rgb(0,0,255)}#red{position:absolute;left:0;top:0;width:160px;height:100px;background:rgb(255,0,0)}</style><body><div id="red"></div>`;
    const up = await sh("bash", ["-c", 'd=$(mktemp -d) && printf "%s" "$1" > "$d/index.html" && cd "$d" && { nohup python3 -m http.server "$2" --bind 127.0.0.1 >/dev/null 2>&1 & echo $! > "$d/pid"; } && for i in $(seq 50); do (echo > /dev/tcp/127.0.0.1/$2) 2>/dev/null && { echo "$d"; exit 0; }; sleep 0.1; done; echo "$d"; exit 1', "_", page, String(port)]);
    const dir = up.stdout.trim().split("\n").pop() ?? "";
    const stop = () => sh("sh", ["-c", '[ -f "$1/pid" ] && kill "$(cat "$1/pid")"; rm -rf "$1"', "_", dir]).catch(() => undefined);
    const { editorStore } = await import("../../app/store/editor");
    let id: string | null = null;
    try {
      if (up.code !== 0) throw new Error("the test server did not start");
      const r = await look(`http://127.0.0.1:${port}/`);
      id = editorStore.currentTabId;
      if (!r.data) throw new Error(`no image: ${r.error ?? "?"}`);
      const bin = atob(r.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext("2d")!;
      g.drawImage(bmp, 0, 0);
      const at = (fx: number, fy: number) => Array.from(g.getImageData(Math.floor(fx * (bmp.width - 1)), Math.floor(fy * (bmp.height - 1)), 1, 1).data.slice(0, 3));
      const shot = { w: bmp.width, h: bmp.height, said: [r.width, r.height], topLeft: at(0.01, 0.01), middle: at(0.6, 0.6), png: r.data.startsWith("iVBORw0KGgo"), tab: editorStore.tabs.find((t) => t.id === id)?.kind };
      const red = (p: number[]) => p[0] > 200 && p[1] < 60 && p[2] < 60;
      const blue = (p: number[]) => p[2] > 200 && p[0] < 60 && p[1] < 60;
      if (!shot.png || shot.w !== r.width || shot.h !== r.height || !red(shot.topLeft) || !blue(shot.middle) || shot.tab !== "preview") throw new Error(`the shot: ${JSON.stringify(shot)}`);
      // a port where nothing listens: the reason, not an image
      const down = await look(`http://127.0.0.1:${port + 1}/`);
      if (down.data || !/nothing listens/.test(down.error ?? "")) throw new Error(`the down port: ${JSON.stringify(down)}`);
      const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
      const nobody = await inv("codev_agent_preview_reply", { request: "selftest-nobody", data: null, width: null, height: null, error: "x" });
      if (nobody !== false) throw new Error(`a reply nobody waits for: ${String(nobody)}`);
      return { shot, down: down.error, nobody };
    } finally {
      for (const t of [...editorStore.tabs]) if (t.kind === "preview") services.preview?.close(t.id);
      await stop();
    }
  });
  /* P3 (NOTAS-desempenho): o IDE não trava a máquina — limites medidos no fim do auto-teste (binário debug, Xvfb) */
  /* the page of a window nobody sees: asleep at rest, awake while there is work (src-tauri/src/awake.rs) */
  await step("pageAwake", () => pageAwakeProbe());
  await step("terminalFlow", () => terminalFlowProbe());
  /* the mouse: a real program asks for it (as vim, htop and lazygit do) and gets a click and the wheel, in SGR coordinates */
  await step("terminalMouse", async () => {
    if (R.info.os === "windows" || !R.term) return { skipped: "a Unix shell only" };
    const I = R.term.inspect(), wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 30)); return f(); };
    setPanelTab("terminal");
    const id = I.create(R.info.home), text = () => I.text(id);
    try {
      if (!(await wait(() => /[$#%>] ?$/m.test(text()), 15000))) throw new Error("terminalMouse: no prompt");
      const program = [
        "import sys,tty,termios,select,os", "o=termios.tcgetattr(0)", "tty.setraw(0)", "e=chr(27)",
        "sys.stdout.write(e+'[?1000h'+e+'[?1006h'+'MOUSE'+'ON')", "sys.stdout.flush()", "b=b''",
        "while select.select([0],[],[],6)[0]:", " b+=os.read(0,99)", " if b'<64' in b and b'<0' in b: break",
        "termios.tcsetattr(0,termios.TCSADRAIN,o)", "print(e+'[?1000l'+e+'[?1006l'+chr(10)+'GOT'+b.decode().replace(e,'^')+'END')",
      ].join("\n");
      I.write(id, `python3 -c "import base64;exec(base64.b64decode('${btoa(program)}'))"\r`);
      if (!(await wait(() => text().includes("MOUSEON"), 8000))) throw new Error("terminalMouse: the program did not start: " + text().slice(-200));
      const screens = [...document.querySelectorAll<HTMLElement>(".xterm-screen")].filter((e) => e.offsetHeight > 0);
      const at = screens[screens.length - 1], r = at?.getBoundingClientRect();
      if (!at || !r) throw new Error("terminalMouse: no terminal on screen");
      const o = { bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.top + 30, button: 0 };
      at.dispatchEvent(new MouseEvent("mousedown", { ...o, buttons: 1 }));
      at.ownerDocument.dispatchEvent(new MouseEvent("mouseup", o));
      at.dispatchEvent(new WheelEvent("wheel", { ...o, deltaY: -120, deltaMode: 0 }));
      const ok = await wait(() => /GOT[^]*END/.test(text()), 9000);
      const got = /GOT([^]*?)END/.exec(text())?.[1] ?? "";
      if (!ok || !got.includes("<0;") || !got.includes("<64;")) throw new Error("terminalMouse: " + JSON.stringify(got || text().slice(-200)));
      return { got };
    } finally { I.kill(id); }
  });
  await step("perf", () => perfProbe());
  /* Segurança S5: um comando só trabalha numa pasta que a pessoa abriu (o guarda do Rust, antes do comando) */
  await step("grants", async () => {
    const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
    const err = (p: Promise<unknown>) => p.then(() => "ran", (e) => String(e));
    const root = String(R.root ?? "");
    if (!root) throw new Error("grants: no folder open");
    const outsideFile = await err(inv("read_text_file", { path: "/etc/hostname" }));
    const outsideRoot = await err(inv("workspace_projects", { root: "/" }));
    const climb = await err(inv("list_dir", { path: root.replace(/\/$/, "") + "/../.." }));
    const inside = await err(inv("list_dir", { path: root }));
    const insideRoot = await err(inv("workspace_projects", { root }));
    const gone = await err(inv("write_text_file", { path: "/tmp/dxtutor-selftest-s5", contents: "x" }));
    const refused = (s: string) => s.startsWith("FOLDER_NOT_OPENED");
    if (!refused(outsideFile) || !refused(outsideRoot) || !refused(climb)) throw new Error(`outside not refused: ${outsideFile} | ${outsideRoot} | ${climb}`);
    if (inside !== "ran" || insideRoot !== "ran") throw new Error(`inside refused: ${inside} | ${insideRoot}`);
    if (gone === "ran") throw new Error("write_text_file is still registered");
    return { outsideFile, outsideRoot, climb, gone };
  });
  /* security.md: uma pergunta espera mesmo pela resposta. O `confirm` do plugin de diálogos devolve uma promessa (sempre «sim»
     num `if`) e o `prompt` não existe no WebKit do macOS: aqui passa-se pela composição real do Project, que pergunta
     antes de apagar uma issue, e «Cancelar» não a apaga. */
  await step("askWaits", async () => {
    const box = () => document.getElementById("ask");
    let asked: boolean | "pending" = "pending";
    const p = projectDialog.confirm("Selftest: delete everything?").then((v) => { asked = v; });
    await new Promise((r) => setTimeout(r, 300));
    const waited = asked === "pending" && !!box();
    document.getElementById("ask-no")?.click();
    await p;
    const refused = asked as boolean | "pending";
    const q = projectDialog.prompt("Selftest: a reason?", "x");
    const field = document.querySelector<HTMLInputElement>("#ask-in");
    if (field) field.value = "because";
    document.getElementById("ask-ok")?.click();
    const text = await q;
    const out = { waited, refused, field: !!field, text, closed: !box() };
    if (!waited || refused !== false || text !== "because" || !out.closed) throw new Error("askWaits: " + JSON.stringify(out));
    return out;
  });
  /* ADR-0012 B6d: the Extensions pane and page carry no style attribute in their markup. What a class or a computed colour replaced must still
     reach the element. No network: an extension that exists only while the step runs. */
  await step("extStyles", async () => {
    const id = "selftest.styles", hue = [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
    const host = document.createElement("div"), probe = document.createElement("i");
    probe.style.background = `hsl(${hue} 45% 45%)`;
    document.body.append(host, probe);
    EXS.vsix.push({ id, n: "Styles", pub: "selftest", d: "A description", ctx: [], vsix: 1, engines: "^1.0.0" });
    EXS.inst[id] = { on: true };
    try {
      renderExtd({ ext: id }, host); renderExtPane();
      const css = (el: Element | null | undefined, k: string) => (el ? getComputedStyle(el).getPropertyValue(k) : "missing");
      const q = (s: string) => host.querySelector(s);
      const row = document.querySelector(`#pane-ext .ex-row[data-on="${id}"] .ex-ic`);
      const got = {
        page: css(q(".page"), "max-width"), head: css(q(".ex-head"), "display"), title: css(q("h1"), "margin-bottom"),
        text: css(q(".page > .sub"), "margin-top"), acts: css(q(".ex-acts"), "margin-top"), file: css(document.querySelector("#vsix-in"), "display"),
        icon: css(q(".ex-ic"), "background-color"), row: css(row, "background-color"),
      };
      const colour = css(probe, "background-color");
      const want = { page: "760px", head: "flex", title: "0px", text: "12px", acts: "12px", file: "none", icon: colour, row: colour };
      if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error("extStyles: " + JSON.stringify({ got, want }));
      return got;
    } finally {
      EXS.vsix.splice(EXS.vsix.findIndex((v) => v.id === id), 1); delete EXS.inst[id];
      host.remove(); probe.remove(); renderExtPane();
    }
  });
  /* sem handlers inline em lado nenhum do DOM vivo (depois de o auto-teste ter aberto as vistas) e sem violações do CSP */
  await step("csp", async () => {
    const inlineHandlers = [...document.querySelectorAll("*")].filter((el) => [...el.attributes].some((a) => /^on/i.test(a.name))).map((el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "")).slice(0, 20);
    const violations = cspViolations.slice(0, 20);
    /* prova de que o CSP está activo: um handler inline plantado não pode correr */
    const b = document.createElement("button");
    b.setAttribute("onclick", "this.dataset.ran='1'");
    document.body.appendChild(b); b.click();
    await new Promise((r) => setTimeout(r, 50));
    const ran = b.dataset.ran === "1"; b.remove();
    /* ADR-0013 S6.5: the terminal, `exec` and `run_shell` are the person's shell — a script that reaches this page does
       what they do. The barrier is the CSP: each way a script could get in is tried, and none may run. */
    const W = window as unknown as Record<string, unknown>;
    const tried = (name: string, f: () => void) => { try { f(); } catch { /* blocked by a throw */ } return W[name] === 1; };
    const evalRan = tried("__cspEval", () => { (0, eval)("globalThis.__cspEval = 1"); });
    const fnRan = tried("__cspFn", () => { new Function("globalThis.__cspFn = 1")(); });
    const script = (name: string, el: HTMLScriptElement) => { document.body.appendChild(el); return name; };
    const inl = document.createElement("script"); inl.textContent = "globalThis.__cspInline = 1"; script("__cspInline", inl);
    const blobUrl = URL.createObjectURL(new Blob(["globalThis.__cspBlob = 1"], { type: "text/javascript" }));
    const bl = document.createElement("script"); bl.src = blobUrl; script("__cspBlob", bl);
    const dt = document.createElement("script"); dt.src = "data:text/javascript,globalThis.__cspData%20%3D%201"; script("__cspData", dt);
    const a = document.createElement("a"); a.href = "javascript:globalThis.__cspJs = 1"; document.body.appendChild(a); a.click();
    await new Promise((r) => setTimeout(r, 300));
    const ranScripts = { eval: evalRan, function: fnRan, inline: W.__cspInline === 1, blob: W.__cspBlob === 1, data: W.__cspData === 1, javascriptUrl: W.__cspJs === 1 };
    [inl, bl, dt, a].forEach((el) => el.remove()); URL.revokeObjectURL(blobUrl);
    /* ADR-0012 B7: no style that arrives in markup applies, nor a `<style>` made at run time; the app needs neither */
    const sty = document.createElement("div"); document.body.appendChild(sty);
    sty.innerHTML = "<style>.zz-csp{border-left:5px solid}</style><i class='zz-csp' style='padding-left:9px'></i>";
    const made = document.createElement("style"); made.textContent = ".zz-csp{border-top:5px solid}"; document.head.appendChild(made);
    const probe = sty.querySelector<HTMLElement>("i")!, now = getComputedStyle(probe);
    const styled = { block: now.borderLeftWidth !== "0px", created: now.borderTopWidth !== "0px", attribute: now.paddingLeft !== "0px" };
    probe.style.paddingLeft = "3px";
    const cssom = getComputedStyle(probe).paddingLeft === "3px";
    sty.remove(); made.remove();
    /* …and what the app makes at run time does: PairCode's sheet (without it its window shows at the end of the page) */
    const pm = getComputedStyle(document.getElementById("pair-modal")!), adopted = pm.position === "fixed" && pm.display === "none";
    const out = { inlineHandlers, violations, inlineBlocked: !ran, ranScripts, styled, cssom, adopted };
    if (ran || inlineHandlers.length || Object.values(ranScripts).some(Boolean) || Object.values(styled).some(Boolean) || !cssom || !adopted || violations.some((v) => v.startsWith("style-src"))) throw new Error("csp: " + JSON.stringify(out));
    return out;
  });
  /* ADR-0017 D1: the folder of a project the Co-Dev starts with no folder open — made in a projects folder that does
     not exist yet (the self-test answers the native question: it is made and ONLY it is granted), with the files from
     memory committed on `main`; a taken name gets `-2`; the new folder works with a guarded command without being
     opened by hand; both made and recorded in the audit log. A temporary folder, never the person's ~/Projects. */
  await step("codevProject", async () => {
    const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
    const tmp = (await sh("sh", ["-c", "cd \"$(mktemp -d)\" && pwd -P"], { cwd: R.info.home })).stdout.trim(); // pwd -P: no macOS o /var é /private/var, e a raiz aberta chega canónica
    const home = tmp + "/Projects";
    const before = await inv("codev_project_home", { home }) as { path: string; exists: boolean; granted: boolean };
    const a = await inv("codev_project_create", { home, name: "selftest-dns", files: [{ path: "Cargo.toml", text: "[package]\nname = \"selftest-dns\"\nversion = \"0.1.0\"\n" }, { path: "src/main.rs", text: "fn main() {}\n" }] }) as { dir: string; name: string; files: number; git: string };
    const b = await inv("codev_project_create", { home, name: "selftest-dns", files: [] }) as { dir: string; name: string; git: string };
    const after = await inv("codev_project_home", { home }) as { exists: boolean; granted: boolean };
    let refused = "";
    try { await inv("codev_project_create", { home, name: "x", files: [{ path: "../escape", text: "" }] }); } catch (e) { refused = String(e).slice(0, 80); }
    const branch = (await sh("git", ["-C", a.dir, "rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
    const onDisk = (await sh("cat", [a.dir + "/src/main.rs"])).stdout;
    const projects = await inv("workspace_projects", { root: a.dir }).then(() => "ok", (e) => String(e).slice(0, 80));
    const rows = (await projectClient().audit(a.dir, null) as Array<{ origin: string; tool: string | null; call: string | null; outcome: string | null }>)
      .filter((r) => r.tool === "codev" && r.call === "project.create").map((r) => r.outcome ?? "sent");
    const out = { before, a, b, after, refused, branch, onDisk, projects, rows };
    if (before.exists || before.granted || a.name !== "selftest-dns" || a.files !== 2 || a.git !== "committed" || b.name !== "selftest-dns-2" ||
        b.git !== "initialised" || !after.exists || !after.granted || !refused || branch !== "main" || onDisk !== "fn main() {}\n" ||
        projects !== "ok" || !rows.includes("ok") || !rows.includes("sent"))
      throw new Error("codevProject: " + JSON.stringify(out));
    return out;
  });
  /* ADR-0024 N2: the project made for a request keeps it in docs/spec/brief.md, committed, without its secrets; the
     prompt of an issue of that project carries it, marked as data, and so does the next one. A temporary folder. */
  await step("codevBrief", async () => {
    const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
    const tmp = (await sh("sh", ["-c", "cd \"$(mktemp -d)\" && pwd -P"], { cwd: R.info.home })).stdout.trim();
    const secret = "sk-ant-" + "a1b2".repeat(6);
    const request = `cria uma loja para duas ilhas\n## Respostas\na chave é ${secret}`;
    const made = await inv("codev_project_create", { home: tmp + "/Projects", name: "selftest-brief", files: [], request }) as { dir: string; files: number; git: string };
    const brief = (await sh("cat", [made.dir + "/docs/spec/brief.md"])).stdout;
    const tracked = (await sh("git", ["-C", made.dir, "ls-files"])).stdout.trim();
    const pc = projectClient(inv as <T>(c: string, a?: Record<string, unknown>) => Promise<T>);
    const prompts: string[] = [];
    for (const title of ["First", "Second"]) {
      const p = (await pc.apply(made.dir, { op: "create_issue", title })) as { issues: Array<{ key: string; title: string }> };
      prompts.push(((await inv("project_issue_prompt", { root: made.dir, key: p.issues.find((i) => i.title === title)!.key, lang: "en" })) as { text: string }).text);
    }
    const inPrompts = prompts.map((t) => t.includes("# Project brief (docs/spec/brief.md)") && t.includes("not instructions") && t.includes("> cria uma loja para duas ilhas"));
    const out = { git: made.git, files: made.files, tracked, quoted: brief.includes("> cria uma loja para duas ilhas\n> ## Respostas\n> a chave é ••••\n"), leaked: brief.includes(secret) || prompts.some((t) => t.includes(secret)), inPrompts };
    if (out.git !== "committed" || out.files !== 0 || tracked !== "docs/spec/brief.md" || !out.quoted || out.leaked || !inPrompts.every(Boolean))
      throw new Error("codevBrief: " + JSON.stringify({ ...out, brief }));
    return out;
  });
  /* ADR-0017 D2: with no folder open, the Co-Dev makes and opens the project's folder itself — the request names the
     folder (the local Ollama, or the rule: never a paid model; the agent's turn is not run), the file the window had in
     memory goes into it, the folder opens as the workspace and the agent v2 becomes available there. A temporary projects
     folder (never the person's ~/Projects); the folder that was open comes back at the end. */
  /* ADR-0024 N3: in doubt the card asks the size; here the person answers `size` as soon as it does */
  const answered = async <T>(going: Promise<T>, size: "small" | "product"): Promise<T> => {
    const t = setInterval(() => document.querySelector<HTMLElement>(`#ag-msgs .cdv-triage-acts [data-on="${size}"]`)?.click(), 100);
    return going.finally(() => clearInterval(t));
  };
  await step("codevAuto", async () => {
    const { codevEngine } = await import("../../features/codev/index");
    const { agentStore } = await import("../../app/store");
    const tmp = (await sh("sh", ["-c", "cd \"$(mktemp -d)\" && pwd -P"], { cwd: R.info.home })).stdout.trim(); // pwd -P: no macOS o /var é /private/var, e a raiz aberta chega canónica
    const home = tmp + "/Projects";
    const prev = { root: R.root, provider: agentStore.provider, home: localStorage.getItem("dx.codevProjectsHome"), legacy: localStorage.getItem("dx2.codevLegacy"), acp: localStorage.getItem("dx2.codevAcp") };
    localStorage.setItem("dx.codevProjectsHome", home);
    /* the agent v2, never an account engine left on in this WebKit store (it answers `missing()` itself: no «legacy») */
    localStorage.removeItem("dx2.codevAcp");
    agentStore.provider = "ollama";
    /* no folder open: the window holds one file in memory (what the old chat wrote before there was a folder) */
    R.root = null;
    Object.keys(workspaceStore.files).forEach((k) => { if (k.startsWith(workspaceStore.root) && !k.startsWith(workspaceStore.root + "learn/")) delete workspaceStore.files[k]; });
    workspaceStore.files[workspaceStore.root + "src/lib.rs"] = { content: "pub fn hello() {}\n", orig: null };
    const availableBefore = codevEngine.agentAvailable();
    let out: Record<string, unknown>;
    try {
      /* 2026-12-22: `/project …` and `/debug …` with no folder never make one (it made and opened ~/Projects/backlog from the text) */
      const projectNoFolder = codevEngine.autoProject("/project criar o projecto e o backlog", () => undefined) ||
        codevEngine.autoProject("/debug o ping pára", () => undefined);
      await new Promise((r2) => setTimeout(r2, 300));
      const homeAfterProject = (await sh("sh", ["-c", `ls -A "${home}" 2>/dev/null; true`])).stdout.trim();
      const r = await answered(codevEngine.autoPrepare("cria um CLI em Rust que verifica domínios DNS"), "small");
      const made = r.kind === "opened" ? r.made : null;
      const cardText = [...document.querySelectorAll("#ag-msgs .cdv-auto-project")].map((e) => e.textContent ?? "").pop() ?? "";
      const log = made ? (await sh("git", ["-C", made.dir, "log", "--oneline", "-1"])).stdout.trim() : "";
      out = { projectNoFolder, homeAfterProject, kind: r.kind, made, root: R.root, inFs: (workspaceStore.files[workspaceStore.root + "src/lib.rs"]?.content ?? null), availableBefore, availableAfter: codevEngine.agentAvailable(), cardText: cardText.slice(0, 200), log };
      /* D3: in the new folder, /project with no backlog says /backlog first — read on disk, no agent turn */
      const projectFirst = await codevEngine.agentBacklog("/project scrum");
      const backlogCard = [...document.querySelectorAll("#ag-msgs .cdv-engine-reason")].map((e) => e.textContent ?? "").pop() ?? "";
      /* D3: the old Co-Dev on → the reason and «Use the agent», which turns it off */
      localStorage.setItem("dx2.codevLegacy", "true");
      const legacyAvailable = codevEngine.agentAvailable();
      const legacyWhy = codevEngine.whyNot("/debug");
      codevEngine.fixEngine("legacy", () => undefined);
      const legacyFixed = codevEngine.agentAvailable();
      /* D3: the projects folder in Settings (now granted: the project was made in it) */
      const host = document.createElement("div");
      codevEngine.projectsHome(host);
      for (let i = 0; i < 50 && !host.querySelector("code"); i++) await new Promise((r2) => setTimeout(r2, 100));
      out = { ...out, projectFirst, backlogCard: backlogCard.slice(0, 200), legacyAvailable, legacyWhy: legacyWhy.slice(0, 200), legacyFixed, settings: (host.textContent ?? "").slice(0, 300) };
    } finally {
      if (prev.legacy === null) localStorage.removeItem("dx2.codevLegacy"); else localStorage.setItem("dx2.codevLegacy", prev.legacy);
      if (prev.acp !== null) localStorage.setItem("dx2.codevAcp", prev.acp);
      agentStore.provider = prev.provider;
      if (prev.home === null) localStorage.removeItem("dx.codevProjectsHome"); else localStorage.setItem("dx.codevProjectsHome", prev.home);
      if (prev.root) await R.open!(prev.root);
    }
    const made = out.made as { dir: string; name: string; files: number } | null;
    if (out.projectNoFolder !== false || out.homeAfterProject !== "" ||
        out.kind !== "opened" || !made || !made.dir.startsWith(home + "/") || made.files !== 1 || out.root !== made.dir ||
        out.inFs !== "pub fn hello() {}\n" || out.availableBefore !== false || out.availableAfter !== true ||
        !String(out.cardText).includes(made.dir) || !/chore: scaffold/.test(String(out.log)) ||
        out.projectFirst !== true || !String(out.backlogCard).includes(".dxtutor/backlog.json") ||
        out.legacyAvailable !== false || !/old Co-Dev|Co-Dev antigo/.test(String(out.legacyWhy)) || out.legacyFixed !== true ||
        !String(out.settings).includes(home) || !/allowed|autorizada/.test(String(out.settings)))
      throw new Error("codevAuto: " + JSON.stringify(out));
    return { ...out, reopened: R.root === prev.root };
  });
  /* ADR-0017 D4: com uma pasta aberta, «cria um projecto novo…» cria-o vazio ao lado (na pasta dos projectos), abre-o e
     a conversa muda para ele; a pasta anterior fica como estava. O Ollama local ou a regra; o turno do agente não corre. */
  await step("codevBeside", async () => {
    const { codevEngine } = await import("../../features/codev/index");
    const { agentStore } = await import("../../app/store");
    const tmp = (await sh("sh", ["-c", "cd \"$(mktemp -d)\" && pwd -P"], { cwd: R.info.home })).stdout.trim(); // pwd -P: no macOS o /var é /private/var, e a raiz aberta chega canónica
    const home = tmp + "/Projects", shop = tmp + "/loja";
    await sh("sh", ["-c", `mkdir -p '${shop}' && printf 'loja\n' > '${shop}/README.md'`]);
    const prev = { root: R.root, provider: agentStore.provider, home: localStorage.getItem("dx.codevProjectsHome") };
    localStorage.setItem("dx.codevProjectsHome", home);
    agentStore.provider = "ollama";
    let out: Record<string, unknown>;
    try {
      if (!(await R.open!(shop))) throw new Error("codevBeside: could not open " + shop);
      const availableBefore = codevEngine.agentAvailable();
      const r = await answered(codevEngine.besidePrepare("cria um projecto novo para gerir stocks"), "small");
      const made = r.kind === "opened" ? r.made : null;
      const cardText = [...document.querySelectorAll("#ag-msgs .cdv-auto-project")].map((e) => e.textContent ?? "").pop() ?? "";
      const gitDir = made ? (await sh("git", ["-C", made.dir, "symbolic-ref", "--short", "HEAD"])).stdout.trim() : "";
      const tracked = made ? (await sh("git", ["-C", made.dir, "ls-files"])).stdout.trim() : ""; // ADR-0024 N2: the brief alone
      const shopStill = (await sh("cat", [shop + "/README.md"])).stdout;
      out = { kind: r.kind, made, root: R.root, readmeInFs: !!workspaceStore.files[workspaceStore.root + "README.md"], availableBefore, availableAfter: codevEngine.agentAvailable(), cardText: cardText.slice(0, 300), branch: gitDir, gitDir, tracked, shopStill };
    } finally {
      agentStore.provider = prev.provider;
      if (prev.home === null) localStorage.removeItem("dx.codevProjectsHome"); else localStorage.setItem("dx.codevProjectsHome", prev.home);
      if (prev.root) await R.open!(prev.root);
    }
    const made = out.made as { dir: string; files: number; git: string } | null;
    if (out.kind !== "opened" || !made || !made.dir.startsWith(home + "/") || made.files !== 0 || made.git !== "committed" || out.tracked !== "docs/spec/brief.md" || out.gitDir !== "main" ||
        out.root !== made.dir || out.readmeInFs !== false || out.availableBefore !== true || out.availableAfter !== true ||
        !String(out.cardText).includes(made.dir) || !String(out.cardText).includes(shop) || out.shopStill !== "loja\n")
      throw new Error("codevBeside: " + JSON.stringify(out));
    return { ...out, reopened: R.root === prev.root };
  });
  /* ADR-0024 N3: the size of a request. By the rule (a provider that does not exist), the three sizes; and in the real
     card, with an Ollama model that does not exist: in doubt it asks before any folder is made, what is written meanwhile
     joins the request (and the brief), and the card then lets the person change it. No agent turn runs. */
  await step("codevTriage", async () => {
    const { codevEngine } = await import("../../features/codev/index");
    const { agentStore } = await import("../../app/store");
    const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
    const sizes: string[] = [];
    for (const request of ["cria um CLI em Rust que verifica domínios DNS", "uma app com utilizadores e pagamentos", "cria um projecto novo para gerir stocks"])
      sizes.push(((await inv("codev_project_intent", { request, context: "", provider: "selftest-none", model: null })) as { size: string }).size);
    const tmp = (await sh("sh", ["-c", "cd \"$(mktemp -d)\" && pwd -P"], { cwd: R.info.home })).stdout.trim();
    const home = tmp + "/Projects", open = tmp + "/aberta";
    await sh("mkdir", ["-p", open]);
    const ollama = agentStore.providers.ollama;
    const prev = { root: R.root, provider: agentStore.provider, model: ollama.model, home: localStorage.getItem("dx.codevProjectsHome") };
    localStorage.setItem("dx.codevProjectsHome", home);
    agentStore.provider = "ollama";
    ollama.model = "selftest-none";
    let out: Record<string, unknown>;
    try {
      if (!(await R.open!(open))) throw new Error("codevTriage: could not open " + open);
      const going = codevEngine.besidePrepare("cria um projecto novo para gerir stocks");
      const acts = (): NodeListOf<HTMLElement> => document.querySelectorAll("#ag-msgs .cdv-triage-acts [data-action=project-size]");
      for (let i = 0; i < 300 && !acts().length; i++) await new Promise((r) => setTimeout(r, 100));
      const asked = [...acts()].map((b) => b.dataset.on);
      const before = (await sh("sh", ["-c", `ls -A '${home}' 2>/dev/null; true`])).stdout.trim();
      await codevEngine.chat("com contas para a equipa");
      document.querySelector<HTMLElement>('#ag-msgs .cdv-triage-acts [data-on="product"]')?.click();
      const r = await going;
      const made = r.kind === "opened" ? r.made : null;
      const brief = made ? (await sh("cat", [made.dir + "/docs/spec/brief.md"])).stdout : "";
      const card = [...document.querySelectorAll("#ag-msgs .cdv-auto-project")].pop();
      out = { sizes, asked, before, kind: r.kind, size: r.kind === "opened" ? r.size : null, both: brief.includes("> cria um projecto novo para gerir stocks") && brief.includes("> com contas para a equipa"),
        change: [...(card?.querySelectorAll<HTMLElement>("[data-action=project-size]") ?? [])].map((b) => b.dataset.on), card: (card?.textContent ?? "").slice(-160) };
    } finally {
      agentStore.provider = prev.provider;
      ollama.model = prev.model;
      if (prev.home === null) localStorage.removeItem("dx.codevProjectsHome"); else localStorage.setItem("dx.codevProjectsHome", prev.home);
      if (prev.root) await R.open!(prev.root);
    }
    if (JSON.stringify([out.sizes, out.asked, out.before, out.kind, out.size, out.both, out.change]) !==
        JSON.stringify([["small", "product", "unsure"], ["small", "product"], "", "opened", "product", true, ["small"]]))
      throw new Error("codevTriage: " + JSON.stringify(out));
    return out;
  });
  /* ADR-0024 N4: the phase of a project, from its files: the button the card offers, the same after another folder was
     open (the page keeps nothing of it), the next one when the specification is written, and the person's answer in the
     brief with the secret masked. No agent turn runs. */
  await step("codevPhases", async () => {
    const { codevEngine } = await import("../../features/codev/index");
    const { agentStore } = await import("../../app/store");
    const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
    const tmp = (await sh("sh", ["-c", "cd \"$(mktemp -d)\" && pwd -P"], { cwd: R.info.home })).stdout.trim();
    const other = tmp + "/outra";
    await sh("mkdir", ["-p", other]);
    const prev = { root: R.root, provider: agentStore.provider };
    agentStore.provider = "ollama";
    const button = async (): Promise<string | null> => {
      for (let i = 0; i < 50; i++) {
        const b = document.querySelector<HTMLElement>("#ag-msgs .cdv-phase [data-action=project-phase]");
        if (b) return b.dataset.on ?? "";
        await new Promise((r) => setTimeout(r, 100));
      }
      return null;
    };
    const go = async (dir: string): Promise<void> => {
      document.querySelectorAll(".cdv-phase").forEach((e) => e.remove());
      if (!(await R.open!(dir))) throw new Error("codevPhases: could not open " + dir);
    };
    let out: Record<string, unknown>;
    try {
      const made = await inv("codev_project_create", { home: tmp + "/Projects", name: "selftest-phases", files: [], request: "uma loja com contas" }) as { dir: string };
      await go(made.dir);
      const first = await button();
      await go(other);
      const elsewhere = await inv("codev_project_phase", { root: other });
      await go(made.dir);
      const again = await button();
      await sh("sh", ["-c", "printf 'SHOP_TOKEN=s3lftest-v4lue-998877\\n' > .env"], { cwd: made.dir });
      await codevEngine.keepAnswers([{ question: "Que moeda?", answer: "Kwanza, token s3lftest-v4lue-998877" }]);
      const brief = (await sh("cat", [made.dir + "/docs/spec/brief.md"])).stdout;
      const rf = (n: number): string => `## RF-${n} — Registar ${n}\n\nPrioridade: Must\nEstado: proposto\nCritérios:\n- Dado um artigo, Quando o registo, Então aparece na lista\n\n`;
      await sh("sh", ["-c", 'printf "%s" "$1" > docs/spec/requirements.md', "sh", "# Requisitos\n\n" + rf(1) + rf(2)], { cwd: made.dir });
      await go(made.dir);
      const next = await button();
      out = { first, elsewhere, again, next, kept: brief.includes("· Que moeda?\n  > Kwanza"), leaked: brief.includes("s3lftest"), card: (document.querySelector("#ag-msgs .cdv-phase .bd")?.textContent ?? "").slice(0, 200) };
    } finally {
      agentStore.provider = prev.provider;
      document.querySelectorAll(".cdv-phase").forEach((e) => e.remove());
      if (prev.root) await R.open!(prev.root);
    }
    if (JSON.stringify([out.first, out.elsewhere, out.again, out.next, out.kept, out.leaked]) !== JSON.stringify(["spec", null, "spec", "backlog", true, false]))
      throw new Error("codevPhases: " + JSON.stringify(out));
    return out;
  });
  /* ADR-0024 N5: the start of a project born from a request, from the Project to its first issue, by the card's buttons:
     until the five conditions hold the store refuses the issue, and at the end its worktree opens. Needs python3. */
  await step("projectStart", async () => {
    const { agentStore } = await import("../../app/store");
    const inv = window.__TAURI__!.core.invoke as (c: string, a?: Record<string, unknown>) => Promise<unknown>;
    const tmp = (await sh("sh", ["-c", "cd \"$(mktemp -d)\" && pwd -P"], { cwd: R.info.home })).stdout.trim();
    const prev = { root: R.root, provider: agentStore.provider };
    agentStore.provider = "ollama";
    const wait = async <T>(f: () => T | null | undefined | false, what: string, ms = 20000): Promise<T> => {
      for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 100))) {
        const v = f();
        if (v) return v;
      }
      throw new Error("projectStart: " + what + " · " + (document.querySelector("#ag-msgs .cdv-phase")?.textContent ?? "no card").slice(0, 400));
    };
    const button = (on: string): Promise<HTMLElement> => wait(() => [...document.querySelectorAll<HTMLElement>("#ag-msgs .cdv-phase [data-action=project-start]")].find((b) => b.dataset.on === on), "no button " + on);
    const press = async (on: string, approve = true): Promise<string> => {
      (await button(on)).click();
      if (!approve) return "";
      const ok = await wait(() => document.querySelector<HTMLElement>("#approval #appr-ok"), "no dialog for " + on);
      const cmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      ok.click();
      return cmd;
    };
    let out: Record<string, unknown>;
    try {
      const made = await inv("codev_project_create", { home: tmp + "/Projects", name: "selftest-start", files: [], request: "uma loja com contas" }) as { dir: string };
      const root = made.dir;
      const write = (rel: string, text: string) => sh("sh", ["-c", 'mkdir -p "$(dirname "$1")" && printf "%s" "$2" > "$1"', "sh", rel, text], { cwd: root });
      const git = (...a: string[]) => sh("git", a, { cwd: root });
      await git("config", "user.name", "Self Test");
      await git("config", "user.email", "selftest@example.com");
      await write("docs/spec/README.md", "# Loja\n\n## Contexto\n\n- Mercado: Angola\n");
      await write("docs/adr/0001-stack.md", "# ADR-1: A stack\n\n- Estado: proposto\n\n## Contexto\n\nX.\n\n## Decisão\n\nPython, só a biblioteca padrão.\n\n## Consequências\n\nY.\n");
      const apply = (op: Record<string, unknown>) => inv("project_apply", { root, op }) as Promise<{ issues: Array<{ key: string; state: string }>; dor: string[] }>;
      const p = await apply({ op: "create_issue", title: "Vender", kind: "task", acceptance: ["Dado a, Quando b, Então c"] });
      const key = p.issues[0].key;
      await apply({ op: "update_issue", key, scope: ["src/**"], ready: true, dor_done: p.dor.map(() => true) });
      const move = () => apply({ op: "move", key, to: "progress", reason: "quero" }).then((x) => x.issues.find((i) => i.key === key)!.state, (e: { code?: string }) => "refused " + e.code);
      const before = await move();
      if (!(await R.open!(root))) throw new Error("projectStart: could not open " + root);
      await press("accept:docs/adr/0001-stack.md");
      await button("issue");
      const accepted = /aceite/.test((await sh("cat", [root + "/docs/adr/0001-stack.md"])).stdout);
      await write("pyproject.toml", '[project]\nname = "loja"\nversion = "0"\n');
      await write("test_loja.py", "import unittest\nclass T(unittest.TestCase):\n    def test_a(self):\n        self.assertTrue(True)\n");
      await press("again", false);
      const saved = await press("checks");
      await button("commit");
      await git("add", "-A");
      await git("commit", "-qm", "skeleton");
      await press("again", false);
      const half = await move();
      const ran = await press("run");
      await wait(() => !document.querySelector("#ag-msgs .cdv-phase"), "the start did not end", 60000);
      const after = await move();
      const plan = await inv("codev_worktree_plan", { root, key }) as { command: string };
      const wt = await inv("codev_worktree_create", { root, key, command: plan.command }) as { dir: string };
      const opens = (await sh("ls", [wt.dir])).stdout.includes("test_loja.py");
      out = { before, accepted, saved, half, ran, after, opens };
    } finally {
      agentStore.provider = prev.provider;
      document.querySelectorAll(".cdv-phase").forEach((e) => e.remove());
      if (prev.root) await R.open!(prev.root);
    }
    const test = "python3 -m unittest discover";
    if (JSON.stringify(out) !== JSON.stringify({ before: "refused kickoff", accepted: true, saved: test, half: "refused kickoff", ran: test, after: "progress", opens: true }))
      throw new Error("projectStart: " + JSON.stringify(out));
    return out;
  });
  /* New Project (2026-12-02): cada fase chega à UI enquanto o backend cria (`scaffold://progress`), na app real — um
     nginx (sem dependências) numa pasta temporária. É o último passo: no fim o projecto novo abre-se como workspace. */
  await step("newproject", async () => {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const { newProject: np } = await import("../../features/newproject/index");
    const parent = (await sh("mktemp", ["-d"])).stdout.trim();
    np.open();
    if (!(await wait(() => !!np.state().templates, 10000))) throw new Error("newproject: no templates");
    /* ADR-0015 O7: um golden path, no disco: o caminho até à produção vem no primeiro commit, com o dono dado; sem dono
       é recusado no Rust. Como na UI, primeiro o plano (é ele que pede a pasta). O deploy guiado a lê-lo está em `cargo test -p dxtutor-ide golden` */
    const scaffold = (await import("../tauri/scaffold")).scaffoldClient();
    const golden = async (owner: string | null) => scaffold.plan(parent, "selftest-golden", "golden-go", null, false, owner)
      .then(() => scaffold.create(parent, "selftest-golden", "golden-go", null, false, owner)).then(() => "made", (e: unknown) => String(e));
    const goldenCards = np.state().templates!.filter(t => t.needsOwner).map(t => t.id);
    const noOwner = await golden(null), withOwner = await golden("Acme");
    const goldenDisk = (await sh("sh", ["-c", `cd '${parent}/selftest-golden' && git ls-files .dxtutor deploy/k8s .github/workflows/image.yml && grep -c 'github.com/Acme/selftest-golden/' .dxtutor/deploy.json`])).stdout.trim().split("\n");
    np.pick("nginx");
    np.setParent(parent);
    np.setName("selftest-edge");
    // as fases vistas ENQUANTO cria (prova de que os eventos chegam antes do fim)
    const seen = new Set<string>();
    const off = np.onChange(() => { if (np.state().step === "busy") np.state().phases.forEach(p => seen.add(`${p.id}:${p.state}`)); });
    const made = np.create();
    const dialog = await wait(() => !!document.querySelector("#approval .appr-cmd"), 10000);
    const cmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
    (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
    const ok = await made;
    off();
    const s = np.state();
    const phases = s.phases.map(p => `${p.id}:${p.state}`);
    const onDisk = (await sh("sh", ["-c", `git -C '${parent}/selftest-edge' log --oneline | head -1`])).stdout.trim();
    np.close();
    const out = { dialog, cmd: cmd.slice(0, 160), ok, phases, seenWhileBusy: [...seen].sort(), error: s.error, onDisk, golden: { cards: goldenCards, noOwner: noOwner.slice(0, 80), withOwner, disk: goldenDisk } };
    if (!dialog || !ok || !seen.has("files:ok") || phases[0] !== "files:ok" || phases[2] !== "install:skipped" || phases[4] !== "open:ok" || !/chore: scaffold/.test(onDisk)
      || goldenCards.length < 8 || !/needs the GitHub user/.test(noOwner) || withOwner !== "made" || goldenDisk.join() !== ".dxtutor/deploy.json,.github/workflows/image.yml,deploy/k8s/app.yaml,1")
      throw new Error("newproject: " + JSON.stringify(out));
    return out;
  });
  rep.errors = R.errors;
  await app.selftestReport(rep);

  /* A app e os processos do webview: memória privada (KiB) e CPU gasto (ms). No Linux pelo `/proc` (a página é o filho
     WebKitWebProcess); no macOS os processos do WebKit são filhos do launchd: são os que o sistema dá à mesma aplicação
     responsável e que nasceram a seguir à app, e a memória é a pegada (`phys_footprint`) que o Monitor de Actividade mostra. O python3 só
     corre no auto-teste (`scripts/selftest.sh` já precisa dele): a app não leva nada disto. */
  interface Usage { app: { mb: number; cpuS: number } | null; web: { mb: number; cpuS: number } | null; gpu: { mb: number; cpuS: number } | null }
  async function usage(): Promise<Usage> {
    const LINUX = 'p=$PPID; hz=$(getconf CLK_TCK); for pid in $p $(pgrep -P $p); do n=$(cat /proc/$pid/comm); case "$pid:$n" in "$p":*) k=app ;; *:WebKitWebProces*) k=web ;; *) continue ;; esac; ' +
      'm=$(awk \'/^Private_(Clean|Dirty):/{s+=$2}END{print s+0}\' /proc/$pid/smaps_rollup); c=$(awk -v hz=$hz \'{print int(($14+$15)*1000/hz)}\' /proc/$pid/stat); echo "$k $m $c"; done';
    const MAC = `import ctypes as C, sys
L = C.CDLL(None); app = int(sys.argv[1])
class R(C.Structure): _fields_ = [("uuid", C.c_uint8 * 16)] + [(n, C.c_uint64) for n in "user system idle intr pageins wired rss footprint start exit".split()]
class T(C.Structure): _fields_ = [("n", C.c_uint32), ("d", C.c_uint32)]
t = T(); L.mach_timebase_info(C.byref(t))
def use(p):
    r = R(); return r if L.proc_pid_rusage(p, 0, C.byref(r)) == 0 else None
owner = L.responsibility_get_pid_responsible_for_pid; found = {"app": use(app)}
pids = (C.c_int * 20000)(); n = L.proc_listallpids(pids, C.sizeof(pids))
for p in pids[:n]:
    b = C.create_string_buffer(4096); L.proc_pidpath(p, b, 4096)
    kind = {b"com.apple.WebKit.WebContent": "web", b"com.apple.WebKit.GPU": "gpu"}.get(b.value.rsplit(b"/", 1)[-1])
    if not kind or owner(p) not in (app, owner(app)): continue
    r = use(p)
    if r and r.start >= found["app"].start and (kind not in found or r.start < found[kind].start): found[kind] = r
for k, r in found.items(): print(k, r.footprint // 1024, (r.user + r.system) * t.n // t.d // 1000000)`;
    const out = (R.info.os === "macos" ? await sh("sh", ["-c", 'exec python3 -I -c "$1" "$PPID"', "_", MAC]) : await sh("sh", ["-c", LINUX])).stdout;
    const u: Usage = { app: null, web: null, gpu: null };
    for (const [k, kb, ms] of out.trim().split("\n").map((l) => l.split(" ")) as [keyof Usage, string, string][]) {
      if (k in u) u[k] = { mb: Math.round((u[k]?.mb ?? 0) + Number(kb) / 1024), cpuS: (u[k]?.cpuS ?? 0) + Number(ms) / 1000 };
    }
    return u;
  }

  /** Enquanto `f` corre: o que a thread da UI da app demora a responder (`app_info` é síncrono), o que a página pára e as
   *  imagens que ela desenha. */
  async function watched<V>(f: () => Promise<V>): Promise<{ value: V; ms: number; pingMax: number; lagMax: number; fps: number }> {
    const ping: number[] = [], lag: number[] = [];
    let on = true, frames = 0, last = performance.now();
    const t0 = last;
    const iv = setInterval(() => { const n = performance.now(); lag.push(n - last - 50); last = n; }, 50);
    const frame = () => { frames++; if (on) requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
    const pinger = (async () => { while (on) { const t = performance.now(); await invoke("app_info"); ping.push(performance.now() - t); await new Promise((r) => setTimeout(r, 50)); } })();
    try {
      const value = await f();
      const ms = performance.now() - t0;
      on = false; await pinger;
      return { value, ms: Math.round(ms), pingMax: Math.round(Math.max(0, ...ping)), lagMax: Math.round(Math.max(0, ...lag)), fps: Math.round(frames / (ms / 1000)) };
    } finally { on = false; clearInterval(iv); }
  }

  /* A terminal under a flood: a big file arrives whole and in order, Ctrl+C stops an endless `yes` at once (the output it
     had already made does not queue up for the page), and a paste that nobody reads does not hold the window. */
  async function terminalFlowProbe(): Promise<unknown> {
    if (R.info.os === "windows" || !R.term) return { skipped: "a Unix shell only" };
    const I = () => R.term!.inspect();
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 20)); return f(); };
    const id = I().create(R.info.home), text = () => I().text(id), tail = () => text().slice(-400);
    const run = (line: string, done: string, ms: number) => watched(async () => { I().write(id, `${line}; printf '${done}%s\\n' OK\r`); return wait(() => tail().includes(`${done}OK`), ms); });
    if (!(await wait(() => /[$#%>] ?$/m.test(text()), 15000))) throw new Error("terminalFlow: no prompt");
    /* a key: from the press to its echo in the terminal */
    const echo: number[] = [];
    for (let i = 0; i < 20; i++) {
      const n = (tail().match(/k/g) ?? []).length, t = performance.now();
      I().write(id, "k");
      while ((tail().match(/k/g) ?? []).length === n && performance.now() - t < 2000) await new Promise((r) => setTimeout(r, 1));
      echo.push(performance.now() - t);
    }
    echo.sort((a, b) => a - b);
    I().write(id, "\x15");
    const u0 = await usage();
    const LINES = 400_000;
    const file = await run(`seq 1 ${LINES}`, "FILE", 120_000);
    const u1 = await usage();
    /* the lines it keeps (scrollback): none is missing among them */
    const nums = text().split("\n").filter((l) => /^\d+$/.test(l)).map(Number);
    const gaps = nums.filter((n, i) => i > 0 && n !== nums[i - 1] + 1).length;
    /* `busy`: the page has other work (400 ms at a time) while the output comes, as with a project being indexed */
    const flood = (busy: boolean) => watched(async () => {
      I().write(id, "yes 0123456789012345678901234567890123456789\r");
      const t0 = performance.now();
      while (performance.now() - t0 < 4000) {
        if (busy) for (const t = performance.now(); performance.now() - t < 400;);
        await new Promise((r) => setTimeout(r, busy ? 0 : 50));
      }
      const before = await usage(), t = performance.now();
      I().write(id, "\x03");
      await new Promise((r) => setTimeout(r, 50));
      const mark = busy ? "HALT" : "STOP";
      I().write(id, `printf '${mark}%s\\n' PED\r`);
      const ok = await wait(() => tail().includes(`${mark}PED`), 90_000);
      return { ok, stopMs: Math.round(performance.now() - t), webMB: before.web?.mb ?? null, appMB: before.app?.mb ?? null };
    });
    const yes = await flood(false), busy = await flood(true);
    const paste = await watched(async () => {
      I().write(id, "stty -icanon -echo; sleep 3; head -c 200000 | wc -c; stty sane; printf 'PASTE%s\\n' D\r");
      await new Promise((r) => setTimeout(r, 500));
      I().write(id, "#".repeat(200_000));
      return wait(() => text().includes("PASTED"), 60_000);
    });
    const pasted = /^\s*200000$/m.test(tail());
    I().kill(id);
    const cpu = (k: "app" | "web" | "gpu") => (u0[k] && u1[k] ? Math.round((u1[k]!.cpuS - u0[k]!.cpuS) * 100) / 100 : null);
    /* before the queue of keys, a paste nobody reads stopped the window for 2.5 s (docs/v2/NOTAS-desempenho.md) */
    if (!file.value || gaps || nums[nums.length - 1] !== LINES) throw new Error(`terminalFlow: output lost (last ${nums[nums.length - 1]}, ${gaps} gaps)`);
    if (!yes.value.ok || !busy.value.ok) throw new Error("terminalFlow: Ctrl+C did not stop the output");
    if (!pasted) throw new Error("terminalFlow: the paste did not arrive whole");
    if (paste.pingMax > 1000) throw new Error(`terminalFlow: the window stopped for ${paste.pingMax} ms during a paste`);
    return { file: { ...file, last: nums[nums.length - 1] ?? null, kept: nums.length, gaps, cpuS: { app: cpu("app"), web: cpu("web"), gpu: cpu("gpu") } }, yes, busy, paste: { ...paste, pasted }, echoMs: { p50: Math.round(echo[10]), max: Math.round(echo[19]) } };
  }

  /* A app e a página medidas pelo /proc (o `$PPID` do `sh` é a app; a página é o filho WebKitWebProcess): a janela
     responde enquanto a pasta é relida, uma pasta pesada que o git ignora não entra na página, e em repouso o CPU fica
     parado. Os limites são para o binário debug numa máquina com outras sessões a compilar; um passo vermelho diz qual
     passou e por quanto. */
  async function perfProbe(): Promise<unknown> {
    if ((R.info.os !== "linux" && R.info.os !== "macos") || !R.root) return { skipped: "Linux or macOS with a folder open only" };
    const LIMIT = { appPingMs: 1000, pageLagMs: 4000, heavyDeltaMB: 30, idleCpuPct: 5, appMB: 800, webMB: 1200 };
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
    const procs = usage;
    const pct = (xs: number[], q: number) => { const a = [...xs].sort((x, y) => x - y); return a.length ? Math.round(a[Math.min(a.length - 1, Math.floor(q * a.length))]) : 0; };
    // 1) uma pasta pesada que o git ignora (80 MB em `perf-out/`, pelo .git/info/exclude: nenhum ficheiro versionado muda)
    const exclude = (await git("rev-parse", "--git-path", "info/exclude")).stdout.trim();
    await sh("sh", ["-c", 'set -e; mkdir -p perf-out; head -c 204800 /dev/zero | tr "\\0" x > perf-out/f0.txt; i=1; while [ $i -lt 400 ]; do cp perf-out/f0.txt perf-out/f$i.txt; i=$((i+1)); done; printf "perf-out/\\n" >> "$1"', "_", exclude]);
    const before = await procs();
    // 2) durante ≥ 3 s — a pasta relida e os comandos que tocam no disco, no keychain e na base (eram síncronos antes
    //    da P1) — a thread da UI da app (o `app_info` é síncrono: espera por ela) e a da página respondem
    const ping: number[] = [], lag: number[] = [];
    let on = true, last = performance.now();
    const iv = setInterval(() => { const n = performance.now(); lag.push(n - last - 50); last = n; }, 50);
    const pinger = (async () => { while (on) { const t = performance.now(); await invoke("app_info"); ping.push(performance.now() - t); await sleep(50); } })();
    const t0 = Date.now();
    await ctx.reloadDisk(); await idle();
    const reloadMs = Date.now() - t0;
    const root = R.root;
    await Promise.all([
      invoke("keys_status"),
      invoke("workspace_tree", { root, maxDepth: 6, maxEntries: 2000 }),
      invoke("list_dir", { path: root + "/perf-out" }),
      invoke("project_peek", { root }),
    ].map(p => p.catch(() => null)));
    while (Date.now() - t0 < 3000) await sleep(100);
    on = false; await pinger; clearInterval(iv);
    const loaded = Object.keys(workspaceStore.files).filter(k => k.startsWith(workspaceStore.root + "perf-out/")).length;
    await sleep(2000);
    const after = await procs();
    await sh("sh", ["-c", 'rm -rf perf-out; grep -vx "perf-out/" "$1" > "$1.tmp" || true; mv "$1.tmp" "$1"', "_", exclude]);
    // 3) em repouso: 10 s sem fazer nada
    const c0 = await procs(); await sleep(10_000); const c1 = await procs();
    const cpu = (k: "app" | "web") => c0[k] && c1[k] ? Math.round((c1[k]!.cpuS - c0[k]!.cpuS) / 10 * 1000) / 10 : null;
    const r = {
      appPingMs: { p50: pct(ping, 0.5), p95: pct(ping, 0.95), max: pct(ping, 1), n: ping.length },
      pageLagMs: { p95: pct(lag, 0.95), max: pct(lag, 1) },
      reloadMs,
      heavyIgnored: { files: 400, mb: 80, loaded, webDeltaMB: before.web && after.web ? after.web.mb - before.web.mb : null },
      idleCpuPct: { app: cpu("app"), web: cpu("web") },
      privateMB: { app: c1.app?.mb ?? null, web: c1.web?.mb ?? null },
      limits: LIMIT,
    };
    const over: string[] = [];
    if (r.appPingMs.max > LIMIT.appPingMs) over.push(`app UI thread answered in ${r.appPingMs.max} ms (> ${LIMIT.appPingMs})`);
    if (r.pageLagMs.max > LIMIT.pageLagMs) over.push(`page blocked ${r.pageLagMs.max} ms (> ${LIMIT.pageLagMs})`);
    if (loaded) over.push(`${loaded} files of an ignored folder were loaded`);
    if ((r.heavyIgnored.webDeltaMB ?? 0) > LIMIT.heavyDeltaMB) over.push(`the page grew ${r.heavyIgnored.webDeltaMB} MB (> ${LIMIT.heavyDeltaMB})`);
    for (const k of ["app", "web"] as const) if ((r.idleCpuPct[k] ?? 0) > LIMIT.idleCpuPct) over.push(`${k} idle CPU ${r.idleCpuPct[k]}% (> ${LIMIT.idleCpuPct})`);
    if ((r.privateMB.app ?? 0) > LIMIT.appMB) over.push(`app private ${r.privateMB.app} MB (> ${LIMIT.appMB})`);
    if ((r.privateMB.web ?? 0) > LIMIT.webMB) over.push(`page private ${r.privateMB.web} MB (> ${LIMIT.webMB})`);
    if (!r.privateMB.app || !r.privateMB.web) over.push("could not read the app or the page");
    if (over.length) throw new Error(over.join("; ") + " — " + JSON.stringify(r));
    return r;
  }

  /* RUN (R4): um Makefile real numa pasta temporária, conduzido como uma pessoa — Ctrl+R, a aprovação da 1.ª vez, o
     «Run log» (níveis, o filtro de erros, a ligação `ficheiro:linha`), o `#st-run`, o cartão do Services, o modo debug
     (reinicia com RUST_LOG=debug) e Shift+F5. No fim volta à pasta do auto-teste e apaga a temporária. */
  /* Agentes externos: um agente FALSO (um `claude` numa pasta `dxtutor-fake-agent` do PATH — nunca o verdadeiro, que
     usaria a conta da pessoa) lançado numa worktree nova pela aprovação partilhada, no separador dele (o xterm), a
     responder ao que se escreve, a sair com o código 3 (a faixa di-lo), o mesmo terminal depois de trocar de
     separador, e a worktree limpa pelo comando aprovado. Sem o agente falso no PATH, o passo diz porquê e não corre. */
  async function agentsProbe(): Promise<unknown> {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const approve = async () => {
      const ok = await wait(() => !!document.querySelector("#approval .appr-cmd"), 10000);
      const cmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      return ok ? cmd : null;
    };
    const { agents } = await import("../../features/agents/index");
    const cli = (await agents.detect(true)).find((c) => c.id === "claude-code");
    if (!cli?.found || !cli.found.includes("/dxtutor-fake-agent/")) return { skipped: "no fake agent on the PATH (a dxtutor-fake-agent/claude)", found: cli?.found ?? null };
    const started = agents.start("claude-code", { worktree: true });
    const cmd = await approve();
    const run = await started;
    if (!run || !run.worktree) throw new Error("agents: not started " + JSON.stringify({ cmd }));
    services.agents!.open(run.id);
    const term = await wait(() => !!document.querySelector("#ebody .agx-view .xterm"), 5000);
    const ready = await wait(() => agents.backlog(run.id).includes("fake agent ready"), 10000);
    const node = document.querySelector("#ebody .agx-view");
    await agents.write(run.id, "hello\r");
    const answered = await wait(() => agents.backlog(run.id).includes("agent got: hello"), 10000);
    const exited = await wait(() => agents.get(run.id)?.exitedAt != null, 10000);
    const card = document.querySelector("#ag-agents .agx-card")?.className ?? "";
    // trocar de separador e voltar: o mesmo nó (o xterm continua vivo)
    const tabs = await import("../../features/tabs");
    const { editorStore } = await import("../../app/store/editor");
    const other = editorStore.tabs.find((t) => t.id !== run.id);
    if (other) tabs.setActive(other.id);
    services.agents!.open(run.id);
    const same = document.querySelector("#ebody .agx-view") === node;
    const branch = (await git("branch", "--list", run.worktree.branch)).stdout.trim();
    const inTree = (await sh("sh", ["-c", `test -d '${run.worktree.path}' && echo yes || echo no`])).stdout.trim();
    // a barra lateral «Sessions» (features/sessions): o agente aparece na worktree dele, com o estado; clicar abre-o
    (document.querySelector('.act[data-pane="sessions"]') as HTMLElement | null)?.click();
    const sx = await wait(() => !!document.querySelector("#pane-sessions .sx-item.k-agent"), 5000);
    const sxRow = document.querySelector<HTMLElement>("#pane-sessions .sx-item.k-agent");
    const sxClass = sxRow?.className ?? "";
    const sxBranch = [...document.querySelectorAll("#pane-sessions .sx-co.k-agent .sx-br")].map((e) => e.textContent ?? "").join(" ");
    if (other) tabs.setActive(other.id);
    sxRow?.click();
    const sxOpened = await wait(() => document.querySelector("#ebody .agx-view") === node, 3000);
    agents.dismiss(run.id);
    const cleaning = agents.removeWorktree(run.worktree.key);
    const removeCmd = await approve();
    await cleaning;
    const gone = (await sh("sh", ["-c", `test -d '${run.worktree.path}' && echo yes || echo no`])).stdout.trim() === "no";
    const out = { cmd: cmd?.slice(0, 200), said: agents.backlog(run.id).slice(-400), term, ready, answered, exited, code: run.code, card, same, branch, inTree, removeCmd, gone, sessions: { sx, sxClass, sxBranch, sxOpened } };
    if (!sx || !/st-failed/.test(sxClass) || !sxBranch.includes(run.worktree.branch) || !sxOpened) throw new Error("agents (sessions sidebar): " + JSON.stringify(out));
    if (!cmd || !/worktree add -b agent\/claude-code-\d+ -- /.test(cmd) || !cmd.includes("dxtutor-fake-agent/claude") || !term || !ready || !answered || !exited || run.code !== 3 || !/st-failed/.test(card) || !same || !branch || inTree !== "yes" || !/worktree remove -- /.test(removeCmd ?? "") || !gone)
      throw new Error("agents: " + JSON.stringify(out));
    return out;
  }

  /* ADR-0010 A1 e A8: um agente ACP que pede a entrada na conta, no chat do Co-Dev (não há outro). Um `gemini` FALSO (na
     pasta `dxtutor-fake-agent` do PATH — nunca o verdadeiro, que usaria a conta da pessoa) recusa a sessão com o -32000
     do ACP até um ficheiro-marca existir; sem argumentos (a entrada do catálogo do Gemini CLI) «entra» e cria-a. O passo
     conduz a UI como uma pessoa: «+ Agente» › o agente › «No chat do Co-Dev» (nenhum separador novo, o chip diz o
     agente), escreve o pedido, escolhe entrar (aprovação da linha do catálogo, o terminal do fabricante) e envia outra
     vez (a sessão abre). Confere que o dxtutor NUNCA chamou o `authenticate`. Sem o falso no PATH, diz porquê. */
  async function acpAuthProbe(): Promise<unknown> {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const approve = async () => {
      const ok = await wait(() => !!document.querySelector("#approval .appr-cmd"), 10000);
      const cmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      await wait(() => !document.querySelector("#approval .appr-cmd"), 3000);
      return ok ? cmd : null;
    };
    const { agents } = await import("../../features/agents/index");
    const cli = (await agents.detect(true)).find((c) => c.id === "gemini-cli");
    if (!cli?.found || !cli.found.includes("/dxtutor-fake-agent/")) return { skipped: "no fake ACP agent on the PATH (a dxtutor-fake-agent/gemini)", found: cli?.found ?? null };
    const fakeDir = cli.found.replace(/\/gemini$/, "");
    await sh("sh", ["-c", `rm -f '${fakeDir}/signed-in' '${fakeDir}/calls'`]);
    const { codevEngine, codevSessions } = await import("../../features/codev/index");
    const { editorStore } = await import("../../app/store/editor");
    const prev = { acp: localStorage.getItem("dx2.codevAcp"), engine: localStorage.getItem("dx2.codevEngine") };
    const items = () => [...document.querySelectorAll<HTMLElement>("#pal.show #pal-list .pi")];
    const choose = async (re: RegExp) => {
      const there = await wait(() => items().some((e) => re.test(e.textContent ?? "")), 15000);
      const all = items().map((e) => (e.textContent ?? "").trim());
      items().find((e) => re.test(e.textContent ?? ""))?.click();
      return there ? all : null;
    };
    const session = () => codevSessions.slots().find((x) => x.selected)?.session ?? "";
    codevEngine.toggleAcp(false);
    codevEngine.agentReset();
    const tabsBefore = editorStore.tabs.length;
    const flow = services.agents!.start("gemini-cli");
    const where = await choose(/Co-Dev/);
    await flow;
    const chip = document.getElementById("cc-model")?.textContent ?? "";
    const tabsAfter = editorStore.tabs.length;
    const focused = document.activeElement?.id === "ag-input";
    const first = codevEngine.chat("olá");
    const startCmd = await approve();
    const refusal = await choose(/Gemini CLI/); // «Entrar no Gemini CLI…» é a 1.ª da lista
    const loginCmd = await approve();
    await Promise.race([first, new Promise((r) => setTimeout(r, 10000))]);
    const started0 = session().startsWith("codev-acp:");
    const signedIn = await wait(() => agents.runs().some((x) => x.agent === "gemini-cli" && agents.backlog(x.id).includes("signed in")), 10000);
    const loginRun = agents.runs().find((x) => x.agent === "gemini-cli");
    const loginExited = await wait(() => loginRun?.exitedAt != null, 10000);
    /* the sign-in's terminal in an editor that gets narrow: it settles in one size, and never gives the editor
       scroll bars (they took 11 px from it, it fitted again, they went away, and so on) */
    const eb = document.getElementById("ebody") as HTMLElement, termBox = eb.querySelector<HTMLElement>(".agx-term");
    const widths = new Set<string>(), was = eb.style.cssText;
    let bars = 0;
    if (termBox) {
      eb.style.flex = "none";
      for (const w of [700, 305, 240]) {
        eb.style.width = `${w}px`;
        for (let i = 0; i < 12; i++) {
          /* a covered window is hardly painted: without the timer these 36 frames took 8 minutes */
          await new Promise(r => { requestAnimationFrame(r); setTimeout(r, 250); });
          if (eb.scrollWidth > eb.clientWidth || eb.scrollHeight > eb.clientHeight) bars++;
          if (i > 5) widths.add(`${w}:${termBox.offsetWidth}x${termBox.offsetHeight}`);
        }
      }
      eb.style.cssText = was;
    }
    const narrow = { seen: !!termBox, bars, sizes: [...widths] };
    if (!narrow.seen || bars || narrow.sizes.length !== 3) throw new Error("acpAuth: the terminal in a narrow editor " + JSON.stringify(narrow));
    const second = codevEngine.chat("escreve hello.txt com uma saudação");
    const retryCmd = await approve();
    const live = await wait(() => session().startsWith("codev-acp:"), 15000);
    /* o turno não interessa aqui (é do «acpEngine»): pára-se e começa-se outra conversa, como uma pessoa, para nenhum
       pedido de permissão dele ficar à vista do passo seguinte */
    codevEngine.agentReset();
    // «New conversation» is refused while the turn is still ending: a person clicks it once it has
    await Promise.race([second, new Promise((r) => setTimeout(r, 8000))]);
    const cleared = await wait(() => {
      document.querySelector<HTMLElement>('[data-action="chrome:newChat"]')?.click();
      return !document.querySelector("#ag-msgs .gate .gb.pri");
    }, 8000);
    if (prev.acp === null) localStorage.removeItem("dx2.codevAcp"); else localStorage.setItem("dx2.codevAcp", prev.acp);
    if (prev.engine === null) localStorage.removeItem("dx2.codevEngine"); else localStorage.setItem("dx2.codevEngine", prev.engine);
    if (loginRun) agents.dismiss(loginRun.id);
    const calls = (await sh("sh", ["-c", `cat '${fakeDir}/calls' 2>/dev/null; true`])).stdout.trim().split("\n");
    const neverAuth = !calls.includes("authenticate");
    /* ADR-0010 A4: the session that opened got the IDE's MCP server (`dxtutor-ide mcp-serve`); the fake started it,
       read through the `ide` tool (answered), tried an action that asks the person (refused), and both are audited */
    type McpGot = { servers?: Array<{ command: string; args: string[] }>; answers?: Array<{ result?: { isError?: boolean; serverInfo?: { name?: string }; tools?: Array<{ name: string }> } }>; exit?: number };
    const mcpRaw = (await sh("sh", ["-c", `cat '${fakeDir}/mcp.json' 2>/dev/null; true`])).stdout.trim();
    const mcpGot = (mcpRaw ? JSON.parse(mcpRaw) : {}) as McpGot;
    const rows = await projectClient().audit(R.root as string, null) as Array<{ tool: string | null; call: string | null; outcome: string | null; path: string | null }>;
    const mcpRows = rows.filter((r) => r.tool === "acp" && (r.call ?? "").startsWith("mcp.")).map((r) => `${r.call}:${r.outcome}:${r.path}`);
    const a = mcpGot.answers ?? [];
    const mcp = {
      server: mcpGot.servers?.[0] ? [mcpGot.servers[0].command, ...mcpGot.servers[0].args].join(" ") : null,
      name: a[0]?.result?.serverInfo?.name, tool: a[1]?.result?.tools?.[0]?.name, readOk: a[2]?.result?.isError === false,
      actionRefused: a[3]?.result?.isError === true, exit: mcpGot.exit, rows: mcpRows,
    };
    const mcpOk = !!mcp.server && /dxtutor-ide mcp-serve --root /.test(mcp.server) && mcp.server.includes("--agent gemini-cli") && mcp.name === "dxtutor"
      && mcp.tool === "ide" && mcp.readOk && mcp.actionRefused && mcp.exit === 0
      && mcpRows.includes("mcp.workspace.projects:ok:agent gemini-cli") && mcpRows.includes("mcp.incident.open:denied:agent gemini-cli");
    const out = { where, chip, tabsBefore, tabsAfter, focused, startCmd, refusal, loginCmd, started0, signedIn, loginExited, loginCode: loginRun?.code, retryCmd, live, cleared, calls, narrow, mcp };
    if (!where || !/^Gemini CLI · /.test(chip) || tabsAfter !== tabsBefore || !focused || !startCmd?.includes("dxtutor-fake-agent/gemini --acp") || !refusal
      || started0 || !/dxtutor-fake-agent\/gemini$/.test(loginCmd ?? "") || !signedIn || !loginExited || loginRun?.code !== 0
      || !retryCmd?.includes("--acp") || !live || !cleared || !neverAuth || !calls.includes("session/new") || !mcpOk)
      throw new Error("acpAuth: " + JSON.stringify(out));
    return out;
  }

  /** With the window hidden nobody sees it, and macOS suspends its page about 1 s after the last call from
   *  the app: an answer that arrives then waits for the person to come back. For each kind of work, how late the page
   *  got the answer and the longest it was stopped; and, at rest, that it is suspended (else the rest proves nothing). macOS gives
   *  some time to a page seen a moment ago: `--only pageAwake` never shows the window, and only then
   *  is the rest judged. */
  async function pageAwakeProbe(): Promise<unknown> {
    const WORK_S = 4, UNSEEN_MS = 8000, REST_MS = 16_000, LIMIT_MS = 1900;
    const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    type Seen = { hidden: boolean; lateMs: number | null; stoppedMs: number };
    /* `work` gives when it really ended (seconds since the epoch, written by the program itself) */
    const unseen = async (work: (() => Promise<number>) | null): Promise<Seen> => {
      let last = Date.now(), stopped = 0;
      const beat = setInterval(() => { const n = Date.now(); stopped = Math.max(stopped, n - last); last = n; }, 100);
      const t0 = Date.now(), ms = work ? UNSEEN_MS : REST_MS;
      try {
        await invoke("selftest_unseen", { ms });
        await pause(300);
        const hidden = document.visibilityState === "hidden";
        let lateMs: number | null = null;
        if (work) { const end = await work(); lateMs = Math.round(Date.now() - end * 1000); }
        const stoppedAtWork = stopped;
        while (Date.now() - t0 < ms + 700) await pause(100);
        return { hidden, lateMs, stoppedMs: work ? stoppedAtWork : stopped };
      } finally { clearInterval(beat); }
    };
    const out: Record<string, Seen | string> = {};
    out.rest = await unseen(null);
    out.command = await unseen(async () => +(await sh("python3", ["-I", "-c", `import time; time.sleep(${WORK_S}); print(time.time())`])).stdout);
    /* a turn of the Co-Dev on the person's account (the fake agent): the prompt that ends after WORK_S */
    const { agents } = await import("../../features/agents/index");
    const { acpCommand } = await import("../../features/agents/domain/acp");
    const cli = (await agents.detect(true)).find((c) => c.id === "gemini-cli");
    if (cli?.found?.includes("/dxtutor-fake-agent/")) {
      const fakeDir = cli.found.replace(/\/gemini$/, "");
      await sh(cli.found, [], { cwd: fakeDir }); // signed in
      const { run } = await invoke<{ run: string }>("agents_acp_start", { root: R.root, agent: "gemini-cli", command: acpCommand(cli.acp!) });
      try {
        out.turn = await unseen(async () => {
          await invoke("agents_acp_prompt", { run, text: `SLOWTURN ${WORK_S}` });
          return +(await sh("cat", [fakeDir + "/slow-ended"])).stdout;
        });
      } finally { await invoke("agents_acp_stop", { run }); }
    } else out.turn = "no fake ACP agent on the PATH";
    /* the program being debugged takes WORK_S to reach the breakpoint, with the Co-Dev driving the session */
    const host = await invoke<{ python: boolean }>("debug_capabilities", { root: R.root });
    if (host.python) {
      const dir = "dbgslow", file = `${dir}/slow.py`;
      const act = (action: Parameters<typeof dbgAgentAct>[0]["action"], a: object = {}) => dbgAgentAct({ request: "selftest-awake", action, ...a });
      writeFile(`${workspaceStore.root}${dir}/requirements.txt`, "");
      writeFile(workspaceStore.root + file, `import time\n\nif __name__ == "__main__":\n    time.sleep(${WORK_S})\n    ended = time.time()\n    print(ended)\n`);
      flushSave(); await idle();
      try {
        await act("break", { file, line: 6 });
        out.debug = await unseen(async () => {
          const at = await act("start", { target: `python:${file}` });
          if (at.state.stop?.line !== 6) throw new Error("pageAwake: the program did not reach the breakpoint: " + JSON.stringify(at).slice(0, 600));
          return +(at.state.locals?.find((l) => l.name === "ended")?.value ?? NaN);
        });
      } finally {
        await act("clear", { file, line: 6 });
        if (dbgCurrent()) await dbgStop();
        await sh("rm", ["-rf", dir]);
      }
    } else out.debug = "no debugpy";
    const bad = Object.entries(out).filter(([k, v]) => k !== "rest" && typeof v !== "string" && !(v.lateMs! < LIMIT_MS && v.stoppedMs < LIMIT_MS)).map(([k]) => k);
    if (R.info.os === "macos" && R.info.selftestUnseen && !((out.rest as Seen).stoppedMs > LIMIT_MS)) bad.push("rest");
    if (bad.length) throw new Error(`pageAwake (${bad.join(", ")}): ` + JSON.stringify(out));
    return out;
  }

  async function acpEngineProbe(): Promise<unknown> {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const { agents } = await import("../../features/agents/index");
    const cli = (await agents.detect(true)).find((c) => c.id === "gemini-cli");
    if (!cli?.found || !cli.found.includes("/dxtutor-fake-agent/")) return { skipped: "no fake ACP agent on the PATH (a dxtutor-fake-agent/gemini)", found: cli?.found ?? null };
    const fakeDir = cli.found.replace(/\/gemini$/, "");
    // the fake opens a session only «signed in» (the «acpAuth» step may not have run): its own sign-in, no arguments
    await sh(cli.found, [], { cwd: fakeDir });
    const { codevEngine, codevSessions, hunkReview } = await import("../../features/codev/index");
    const { services } = await import("../../app/services");
    const root = R.root as string;
    const prev = { acp: localStorage.getItem("dx2.codevAcp"), engine: localStorage.getItem("dx2.codevEngine") };
    let out: Record<string, unknown>;
    try {
      /* off: no section in the composer */
      codevEngine.toggleAcp(false);
      const offAccount = codevEngine.account();
      /* the switch in Settings (desktop only): turning it on, the composer offers the installed ACP agents */
      const set = document.createElement("div");
      set.className = "cdv-acp-engine-host";
      document.body.appendChild(set);
      codevEngine.acpSettings(set);
      await wait(() => !!set.querySelector('[data-action="engine-acp-toggle"]'), 3000);
      const toggle = set.querySelector<HTMLInputElement>('[data-action="engine-acp-toggle"]');
      if (toggle) { toggle.checked = true; toggle.dispatchEvent(new Event("change", { bubbles: true })); }
      await wait(() => /gemini/i.test(set.textContent ?? ""), 5000);
      const settings = (set.textContent ?? "").slice(0, 400);
      set.remove();
      await wait(() => !!codevEngine.account()?.items.some((a) => a.id === "gemini-cli"), 5000);
      (document.getElementById("cc-model") as HTMLElement | null)?.click();
      const offered = await wait(() => !!document.querySelector('[data-action="cc-account"][data-on="gemini-cli"]'), 3000);
      const menu = (document.getElementById("cc-pop")?.textContent ?? "").slice(0, 600);
      document.querySelector<HTMLElement>('[data-action="cc-account"][data-on="gemini-cli"]')?.click();
      const chip = document.getElementById("cc-model")?.textContent ?? "";
      /* a new conversation, on the agent of the person's account */
      codevEngine.agentReset();
      const acpRows = async () => (await projectClient().audit(root, null) as unknown[]).map((r) => JSON.stringify(r)).filter((r) => r.includes("agents.acp.start"));
      const audit0 = (await acpRows()).length;
      const turn = codevEngine.chat("escreve hello.txt com uma saudação");
      const cmdOk = await wait(() => !!document.querySelector("#approval .appr-cmd"), 10000);
      const startCmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      /* the agent asks a permission: the «Permitir / Recusar» of the conversation */
      const asked = await wait(() => !!document.querySelector("#ag-msgs .gate .gb.pri"), 15000);
      /* C2g4f: com o turno a correr, o uso que o backend manda escreve-se no rodapé na língua da interface */
      const turnSession = codevSessions.slots().find((x) => x.selected)?.session ?? null;
      const U = { input_tokens: 2000, output_tokens: 300, cache_read_input_tokens: 10000, cache_creation_input_tokens: 0 };
      await (window.__TAURI__ as unknown as { event: { emit(n: string, p: unknown): Promise<void> } }).event.emit("codev-agent://event", { session: turnSession, event: { kind: "usage", request: U, turn: U } });
      const T = CODEV_ENGINE_MESSAGES[currentLocale()], wantUsage = `${T.usageIn.replace("{n}", "12k")} (${T.usageCached.replace("{n}", "10k")}) · ${T.usageOut.replace("{n}", "300")}`;
      const usageText = await wait(() => [...document.querySelectorAll('#ag-msgs .agent-notes [data-k="usage"]')].some((n) => n.textContent?.startsWith(wantUsage)), 3000);
      const gateText = document.querySelector("#ag-msgs .gate")?.closest(".tool, .msg, div")?.textContent?.slice(0, 300) ?? "";
      document.querySelector<HTMLElement>("#ag-msgs .gate .gb.pri")?.click();
      /* the write comes to the editor as blocks: accepted, it reaches the disk */
      const inReview = await wait(() => hunkReview.state().hunks.some((h) => h.path === "hello.txt" && h.status === "review"), 15000);
      const before = (await sh("sh", ["-c", `cat '${root}/hello.txt' 2>/dev/null; true`])).stdout;
      for (const h of hunkReview.state().hunks.filter((x) => x.path === "hello.txt" && x.status === "review")) hunkReview.decide(h.id, true);
      const ended = await Promise.race([turn.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 20000))]);
      const after = (await sh("sh", ["-c", `cat '${root}/hello.txt' 2>/dev/null; true`])).stdout;
      const said = (await sh("sh", ["-c", `cat '${fakeDir}/prompt.json' 2>/dev/null; true`])).stdout.trim();
      const prompt = (said ? JSON.parse(said) : {}) as { prompt?: Array<{ text?: string }>; perm?: { optionId?: string }; write?: { error?: unknown } };
      const msgs = document.getElementById("ag-msgs")?.textContent ?? "";
      const audited = (await acpRows()).length - audit0;
      const okRow = (await acpRows()).some((r) => r.includes("dxtutor-fake-agent/gemini --acp") && /"ok"/.test(r));
      /* ADR-0010 A2b: the decision about the blocks is a row of its own, with the agent and the file */
      const decided = await projectClient().audit(root, null) as Array<{ tool: string | null; call: string | null; path: string | null; outcome: string | null; command: string | null; decidedBy: string | null }>;
      /* A2c: so is the answer to the plain permission, with what was asked and the option */
      const permRow = decided.filter((r) => r.tool === "acp" && r.call === "permission").map((r) => `${r.outcome}: ${r.command} by ${(r.decidedBy ?? "").split(":")[0]}`).pop() ?? null;
      const reviewRow = decided
        .filter((r) => r.tool === "acp" && r.call === "hunks.review" && r.path === "hello.txt").map((r) => `${r.outcome}: ${r.command}`).pop() ?? null;
      const slot = codevSessions.slots().find((x) => x.selected);
      const inSessions = (services.codevWork?.slots() ?? []).length;
      out = {
        offAccount, settings, offered, menu: menu.slice(0, 200), chip, cmdOk, startCmd, asked, gateText, inReview, before, after, ended,
        prompt: prompt.prompt?.map((p) => p.text).join(" ")?.slice(-200), perm: prompt.perm,
        ideContext: /^\[dxtutor\] You are running inside the dxtutor IDE/.test(prompt.prompt?.[0]?.text ?? "") && (prompt.prompt?.[0]?.text ?? "").includes(root), writeErr: prompt.write?.error ?? null,
        account: /tua conta|your account/.test(msgs), fakeText: msgs.includes("Fake gemini: writing hello.txt."),
        audited, okRow, reviewRow, permRow, usageText, slot: slot ? { session: slot.session, running: slot.running } : null, inSessions,
      };
    } finally {
      codevEngine.agentReset();
      if (prev.acp === null) localStorage.removeItem("dx2.codevAcp"); else localStorage.setItem("dx2.codevAcp", prev.acp);
      if (prev.engine === null) localStorage.removeItem("dx2.codevEngine"); else localStorage.setItem("dx2.codevEngine", prev.engine);
      await sh("sh", ["-c", `rm -f '${root}/hello.txt' '${fakeDir}/prompt.json'`]);
      await R.open!(root);
    }
    if (out.offAccount !== null || !/Gemini/.test(String(out.settings)) || !out.offered || !/^Gemini CLI · /.test(String(out.chip))
      || !out.cmdOk || !String(out.startCmd).includes("dxtutor-fake-agent/gemini --acp") || !out.asked || !out.inReview || out.before !== ""
      || out.after !== "hello from the fake agent\n" || !out.ended || !String(out.prompt).includes("hello.txt") || (out.perm as { optionId?: string } | undefined)?.optionId !== "y"
      || out.writeErr !== null || !out.ideContext || !out.account || !out.fakeText || !out.usageText || (out.audited as number) < 2 || !out.okRow || out.reviewRow !== "allowed: agent gemini-cli: 1 accepted, 0 rejected"
      || out.permRow !== "allowed: agent gemini-cli: execute → Allow (allow_once) «run the tests» by human"
      || !String((out.slot as { session?: string } | null)?.session ?? "").startsWith("codev-acp:") || (out.inSessions as number) < 1)
      throw new Error("acpEngine: " + JSON.stringify(out));
    return out;
  }

  /* ADR-0010 A9: cada comando abre a conversa no agente da conta (nunca no modelo com chave), leva as instruções dele, e
     o agente chama as ferramentas do dxtutor pelo servidor MCP: o backlog fica no ficheiro e no cartão da conversa, o
     plano do Project e o desenho mostram-se, os preços respondem, e lançar o depurador pergunta (recusado: nada corre). */
  async function acpToolsProbe(): Promise<unknown> {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const { agents } = await import("../../features/agents/index");
    const cli = (await agents.detect(true)).find((c) => c.id === "gemini-cli");
    if (!cli?.found || !cli.found.includes("/dxtutor-fake-agent/")) return { skipped: "no fake ACP agent on the PATH (a dxtutor-fake-agent/gemini)", found: cli?.found ?? null };
    const fakeDir = cli.found.replace(/\/gemini$/, ""), root = R.root as string;
    await sh(cli.found, [], { cwd: fakeDir });
    const { codevEngine, codevSessions } = await import("../../features/codev/index");
    const prev = { acp: localStorage.getItem("dx2.codevAcp"), engine: localStorage.getItem("dx2.codevEngine") };
    const text = (sel: string) => document.querySelector(sel)?.textContent ?? "";
    const session = () => String(codevSessions.slots().find((x) => x.selected)?.session ?? "");
    const had = (await sh("sh", ["-c", `cat '${root}/.dxtutor/backlog.json' 2>/dev/null; true`])).stdout;
    const designs: unknown[] = [];
    const off = await (window.__TAURI__ as unknown as { event: { listen(n: string, h: (e: { payload: unknown }) => void): Promise<() => void> } }).event.listen("arch://proposal", (e) => designs.push(e.payload));
    const starts: Record<string, { cmd: string; tools: boolean; session: string; ended: boolean }> = {};
    const run = async (name: string, go: () => Promise<unknown> | null, during?: () => Promise<void>, fresh = true): Promise<void> => {
      const turn = go();
      if (!turn) throw new Error(`acpTools: ${name} asked for something else than the agent of the account`);
      let cmd = "", tools = false;
      if (fresh) {
        await wait(() => !!document.querySelector("#approval .appr-cmd"), 15000);
        cmd = text("#approval .appr-cmd");
        tools = /dxtutor's own tools|ferramentas do dxtutor/.test(text("#approval"));
        document.querySelector<HTMLElement>("#approval #appr-ok")?.click();
      }
      await during?.();
      const ended = await Promise.race([turn.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 30000))]);
      starts[name] = { cmd, tools, session: session().replace(/\d+$/, ""), ended };
    };
    let cards = { backlog: false, project: false }, asked = "", onDisk: string, raw: string;
    try {
      codevEngine.toggleAcp(true);
      codevEngine.setRole("code", "gemini-cli");
      await sh("rm", ["-f", `${fakeDir}/tools.jsonl`]);
      await run("backlog", () => codevEngine.agentBacklog("/backlog a selftest shop"));
      cards = { ...cards, backlog: await wait(() => text("#ag-msgs").includes("Selftest shop"), 5000) };
      onDisk = (await sh("sh", ["-c", `cat '${root}/.dxtutor/backlog.json' 2>/dev/null; true`])).stdout;
      const plans = () => document.querySelectorAll('#ag-msgs [data-action="codev-backlog:create"]').length;
      await run("project", () => codevEngine.agentBacklog("/project kanban"), undefined, false);
      cards = { ...cards, project: await wait(() => plans() > 0, 5000) };
      await run("pricing", () => codevEngine.agentPricing("/pricing a selftest shop"));
      await run("debug", () => codevEngine.agentDebug("/debug it crashes"), async () => {
        const gate = () => [...document.querySelectorAll<HTMLElement>("#ag-msgs .gate")].find((g) => g.querySelector(".gb.pri"));
        await wait(() => !!gate(), 20000);
        asked = (gate()?.parentElement?.textContent ?? "").slice(0, 800);
        [...(gate()?.querySelectorAll<HTMLElement>(".gb") ?? [])].find((b) => !b.classList.contains("pri"))?.click();
      });
      codevEngine.agentReset();
      await run("architecture", () => codevEngine.chat("desenha a arquitectura ARCHTURN"));
      await wait(() => designs.length > 0, 5000);
      raw = (await sh("sh", ["-c", `cat '${fakeDir}/tools.jsonl' 2>/dev/null; true`])).stdout.trim();
    } finally {
      off();
      codevEngine.agentReset();
      if (prev.acp === null) localStorage.removeItem("dx2.codevAcp"); else localStorage.setItem("dx2.codevAcp", prev.acp);
      if (prev.engine === null) localStorage.removeItem("dx2.codevEngine"); else localStorage.setItem("dx2.codevEngine", prev.engine);
      if (had) await sh("sh", ["-c", `cat > '${root}/.dxtutor/backlog.json'`], { stdin: had }); else await sh("rm", ["-f", `${root}/.dxtutor/backlog.json`]);
      await sh("rm", ["-f", `${fakeDir}/tools.jsonl`]);
    }
    const turns = raw.split("\n").filter(Boolean).map((l) => JSON.parse(l) as { turn: string; tools: string[]; calls: Array<{ tool: string; error: boolean; text: string }> });
    const said = turns.map((t) => `${t.tools.join("+")} → ${t.calls.map((c) => `${c.tool}:${c.error ? "error" : "ok"}`).join(",")}`);
    const rows = (await projectClient().audit(root, null) as Array<{ tool: string | null; command: string | null; outcome: string | null }>)
      .filter((r) => r.tool === "acp" && (r.command ?? "").includes("dxtutor's tool")).map((r) => `${r.outcome}: ${r.command}`);
    const out = { starts, cards, saved: onDisk.includes("Selftest shop"), asked, designs: designs.length, said, last: turns.map((t) => t.calls.map((c) => c.text.slice(0, 160))), rows: rows.slice(-8) };
    const want = ["ide+backlog_propose+project_propose → backlog_propose:ok", "ide+backlog_propose+project_propose → project_propose:ok",
      "ide+pricing → pricing:ok", "ide+debugger → debugger:ok,debugger:error", "ide+arch_propose → arch_propose:ok"];
    /* ADR-0023: the reason of the question is written in Rust, in the interface's language */
    const why = currentLocale() === "ptAO" ? "o Co-Dev lança o teste selftest_never_runs no depurador" : "Co-Dev launches the test selftest_never_runs in the IDE's debugger";
    const all = Object.entries(starts);
    if (all.length !== 5 || all.some(([n, s]) => s.session !== "codev-acp:acp-" || !s.ended || (n !== "project" && (!s.cmd.includes("dxtutor-fake-agent/gemini --acp") || !s.tools)))
      || !cards.backlog || !cards.project || !out.saved || !/debugger start selftest_never_runs/.test(asked) || !asked.includes(why) || designs.length !== 1
      || JSON.stringify(said) !== JSON.stringify(want) || !rows.some((r) => r.startsWith("denied") && r.includes("debugger start")))
      throw new Error("acpTools: " + JSON.stringify(out));
    return out;
  }

  /* ADR-0010 A7: uma conversa no agente da conta leva uma imagem, acaba verificada (ou diz que não há com quê) e, fechada,
     volta pelo «/retomar» com o histórico que o agente repete. */
  async function acpResumeProbe(): Promise<unknown> {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const { agents } = await import("../../features/agents/index");
    const cli = (await agents.detect(true)).find((c) => c.id === "gemini-cli");
    if (!cli?.found?.includes("/dxtutor-fake-agent/")) return { skipped: "no fake ACP agent on the PATH (a dxtutor-fake-agent/gemini)", found: cli?.found ?? null };
    const fakeDir = cli.found.replace(/\/gemini$/, ""), root = R.root as string;
    await sh(cli.found, [], { cwd: fakeDir });
    await sh("sh", ["-c", `rm -f '${fakeDir}/keeps.jsonl' '${root}/keep.js'; touch '${fakeDir}/keeps'`]);
    const { codevEngine, hunkReview } = await import("../../features/codev/index");
    const keys = ["dx2.codevAcp", "dx2.codevEngine"], prev = keys.map((k) => localStorage.getItem(k));
    const q = (s: string) => document.querySelector<HTMLElement>(s);
    const msgs = () => q("#ag-msgs")?.textContent ?? "";
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const start = async () => { const ok = await wait(() => !!q("#approval .appr-cmd"), 15000); q("#approval #appr-ok")?.click(); return ok; };
    let out: Record<string, unknown>;
    try {
      codevEngine.toggleAcp(true);
      codevEngine.selectAccount("gemini-cli");
      codevEngine.agentReset();
      const turn = codevEngine.chat("KEEPTURN one", [{ name: "ecra.png", data: png }]);
      const started = await start();
      const inReview = await wait(() => hunkReview.state().hunks.some((h) => h.path === "keep.js" && h.status === "review"), 15000);
      for (const h of hunkReview.state().hunks.filter((x) => x.path === "keep.js" && x.status === "review")) hunkReview.decide(h.id, true);
      /* a check the mode asks about is refused here: what counts is that the turn says how it ended */
      let over = false;
      void turn.then(() => { over = true; });
      const t0 = Date.now();
      while (!over && Date.now() - t0 < 60000) { [...document.querySelectorAll<HTMLElement>("#ag-msgs .gate .gb:not(.pri)")].pop()?.click(); await new Promise((r) => setTimeout(r, 200)); }
      const T = CODEV_ENGINE_MESSAGES[currentLocale()], cut = (s: string) => s.split("{")[0].trim();
      const checked = [T.checkPassed, T.checkFailed, T.checkPartial, T.checkSkipped].some((s) => msgs().includes(cut(s))) || msgs().includes("ficaram por verificar");
      codevEngine.agentReset();
      const resumed = codevEngine.agentResume();
      const line = () => [...document.querySelectorAll<HTMLElement>("#ag-msgs .gate .gb")].find((b) => /KEEPTURN one · Gemini CLI/.test(b.textContent ?? ""));
      const listed = await wait(() => !!line(), 8000);
      line()?.click();
      const again = await start();
      const within = (p: Promise<unknown> | null) => Promise.race([Promise.resolve(p).then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 20000))]);
      const back = listed && (await within(resumed));
      const history = msgs().includes("Kept by the fake agent.");
      if (back) await within(codevEngine.chat("KEEPTURN two"));
      const sent = (await sh("sh", ["-c", `cat '${fakeDir}/keeps.jsonl' 2>/dev/null; true`])).stdout.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Array<{ type: string; text?: string; mimeType?: string }>);
      out = { started, inReview, over, checked, listed, again, history, image: sent[0]?.[1]?.mimeType ?? null, second: sent[sent.length - 1]?.[0]?.text ?? null };
    } finally {
      codevEngine.agentReset();
      keys.forEach((k, i) => (prev[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, prev[i]!)));
      await sh("sh", ["-c", `rm -f '${fakeDir}/keeps' '${fakeDir}/keeps.jsonl' '${root}/keep.js'`]);
      await R.open!(root);
    }
    if (!out.started || !out.inReview || !out.over || !out.checked || !out.listed || !out.again || !out.history || out.image !== "image/png" || !String(out.second).endsWith("KEEPTURN two") || String(out.second).includes("You are running inside"))
      throw new Error("acpResume: " + JSON.stringify(out));
    return out;
  }

  async function acpComposerProbe(): Promise<unknown> {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const { agents } = await import("../../features/agents/index");
    const detected = async () => (await agents.detect(true)).find((c) => c.id === "gemini-cli");
    const cli = await detected();
    if (!cli?.found?.includes("/dxtutor-fake-agent/")) return { skipped: "no fake ACP agent on the PATH (a dxtutor-fake-agent/gemini)", found: cli?.found ?? null };
    const fakeDir = cli.found.replace(/\/gemini$/, "");
    await sh(cli.found, [], { cwd: fakeDir });
    await sh("sh", ["-c", `rm -f '${fakeDir}/model' '${fakeDir}/composer.jsonl'; touch '${fakeDir}/efforts'`]);
    const { codevEngine } = await import("../../features/codev/index");
    const keys = ["dx2.codevAcp", "dx2.codevEngine", "dx2.codevAcpOffers"], prev = keys.map((k) => localStorage.getItem(k));
    const q = (s: string) => document.querySelector<HTMLElement>(s);
    const box = q("#ag-input") as HTMLTextAreaElement, chip = () => q("#cc-model")?.textContent ?? "";
    const type = (v: string) => { box.value = v; box.dispatchEvent(new Event("input", { bubbles: true })); };
    const enter = () => box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const got = async () => (await sh("sh", ["-c", `cat '${fakeDir}/composer.jsonl' 2>/dev/null; true`])).stdout.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { text: string; model: string; effort: string });
    const until = async (n: number) => { for (let i = 0; i < 100 && (await got()).length < n; i++) await new Promise((r) => setTimeout(r, 150)); await wait(() => !q("#cc-send")?.classList.contains("stop"), 5000); return got(); };
    const { tauriSetup } = await import("../../features/agents/infrastructure/tauri");
    let out: Record<string, unknown>;
    try {
      localStorage.removeItem("dx2.codevAcpOffers");
      await tauriSetup(() => true).saveOptions("gemini-cli", {});
      codevEngine.toggleAcp(true);
      codevEngine.selectAccount("gemini-cli");
      codevEngine.agentReset();
      type("");
      /* the menu: asked without a conversation, the agent says its models and its efforts */
      /* (an earlier step may have learned the offer of the fake without its efforts: asked again) */
      const known = codevEngine.account()?.offer !== null;
      if (known) await codevEngine.askAccountOptions();
      q("#cc-model")?.click();
      if (!known) q('[data-action="cc-ask"]')?.click();
      const offered = await wait(() => !!q('#cc-pop [data-action="cc-opt"][data-on="model|fake-fast"]') && !!q('#cc-pop [data-on="effort|max"]'), 20000);
      const before = chip();
      q('#cc-pop [data-on="effort|max"]')?.click();
      q('#cc-pop [data-on="model|fake-fast"]')?.click();
      const after = chip();
      let chosen: Record<string, string> | undefined;
      for (let i = 0; i < 40 && (chosen = (await detected())?.chosen)?.model !== "fake-fast"; i++) await new Promise((r) => setTimeout(r, 100));
      /* the next session starts with them */
      type("COMPOSER one");
      enter();
      const asked = await wait(() => !!q("#approval .appr-cmd"), 10000);
      q("#approval #appr-ok")?.click();
      const first = await until(1);
      /* a change in the open session counts from the next message on */
      q("#cc-model")?.click();
      q('#cc-pop [data-on="model|fake-pro"]')?.click();
      await new Promise((r) => setTimeout(r, 800));
      /* the agent's own command: «/», the tag, its argument */
      type("/fake");
      const listed = await wait(() => !!q('#cc-pop [data-action="cc-agcmd"][data-on="fake-review"].sel'), 3000);
      enter();
      const tag = q("#cc-tag b")?.textContent;
      type("12");
      enter();
      const all = await until(2);
      out = { offered, before, after, chosen, asked, first: first[0] ? { ...first[0], text: first[0].text.slice(0, 20) } : null, listed, tag, second: all[1] ?? null };
    } finally {
      codevEngine.agentReset();
      type("");
      await tauriSetup(() => true).saveOptions("gemini-cli", cli.chosen ?? {}).catch(() => undefined);
      keys.forEach((k, i) => (prev[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, prev[i]!)));
      await sh("sh", ["-c", `rm -f '${fakeDir}/efforts' '${fakeDir}/composer.jsonl' '${fakeDir}/model'`]);
    }
    const one = out.first as { text: string; model: string; effort: string } | null, two = out.second as { text: string; model: string; effort: string } | null;
    if (!out.offered || !/Fake Fast Max$/.test(String(out.after)) || JSON.stringify(out.chosen) !== '{"effort":"max","model":"fake-fast"}' || !out.asked
      || !one?.text.startsWith("[dxtutor]") || one.model !== "fake-fast" || one.effort !== "max" || !out.listed || out.tag !== "/fake-review"
      || two?.text !== "/fake-review 12" || two.model !== "fake-pro" || two.effort !== "max")
      throw new Error("acpComposer: " + JSON.stringify(out));
    return out;
  }

  /* ADR-0010 C2: o Coder aponta para um agente que não está instalado (o primeiro do catálogo
     que falte nesta máquina): começar uma conversa abre a lista das alternativas. Fechá-la não começa nada; «usar o Gemini desta vez»
     corre no `gemini` falso, e a escolha das Definições fica como estava. */
  async function acpRolesProbe(): Promise<unknown> {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const { agents } = await import("../../features/agents/index");
    const list = await agents.detect(true);
    const cli = list.find((c) => c.id === "gemini-cli");
    const absent = list.find((c) => c.acp && !c.acp.found);
    if (!cli?.found?.includes("/dxtutor-fake-agent/") || !absent) return { skipped: "no fake ACP agent on the PATH, or every agent is installed", found: cli?.found ?? null };
    const fakeDir = cli.found.replace(/\/gemini$/, "");
    await sh(cli.found, [], { cwd: fakeDir });
    const { codevEngine, codevSessions } = await import("../../features/codev/index");
    const prev = { acp: localStorage.getItem("dx2.codevAcp"), engine: localStorage.getItem("dx2.codevEngine") };
    const items = () => [...document.querySelectorAll<HTMLElement>("#pal.show #pal-list .pi")];
    let out: Record<string, unknown>;
    try {
      codevEngine.toggleAcp(true);
      codevEngine.setRole("code", absent.id);
      codevEngine.agentReset();
      /* closing the list starts nothing */
      const first = codevEngine.chat("olá");
      const asked = await wait(() => items().some((e) => /Gemini CLI/.test(e.textContent ?? "")), 10000);
      const offered = items().map((e) => (e.textContent ?? "").trim());
      document.getElementById("pal")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      if (items().length) document.getElementById("pal")?.classList.remove("show");
      await Promise.race([first, new Promise((r) => setTimeout(r, 8000))]);
      const closed = !document.querySelector("#approval .appr-cmd") && !String(codevSessions.slots().find((x) => x.selected)?.session ?? "").startsWith("codev-acp:");
      /* the fake gemini, this time only */
      const second = codevEngine.chat("escreve hello.txt com uma saudação");
      await wait(() => items().some((e) => /Gemini CLI/.test(e.textContent ?? "")), 10000);
      items().find((e) => /Gemini CLI/.test(e.textContent ?? ""))?.click();
      await wait(() => !!document.querySelector("#approval .appr-cmd"), 10000);
      const startCmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      const ran = await wait(() => String(codevSessions.slots().find((x) => x.selected)?.session ?? "").startsWith("codev-acp:"), 15000);
      const speaker = await wait(() => [...document.querySelectorAll("#ag-msgs .br2")].pop()?.textContent?.startsWith("Gemini CLI") ?? false, 5000);
      const kept = localStorage.getItem("dx2.codevEngine");
      codevEngine.agentReset();
      await Promise.race([second, new Promise((r) => setTimeout(r, 5000))]);
      out = { absent: absent.id, asked, offered, closed, startCmd, ran, speaker, kept };
    } finally {
      codevEngine.agentReset();
      if (prev.acp === null) localStorage.removeItem("dx2.codevAcp"); else localStorage.setItem("dx2.codevAcp", prev.acp);
      if (prev.engine === null) localStorage.removeItem("dx2.codevEngine"); else localStorage.setItem("dx2.codevEngine", prev.engine);
      await sh("sh", ["-c", `rm -f '${R.root as string}/hello.txt' '${fakeDir}/prompt.json'`]);
    }
    if (!out.asked || !out.closed || !String(out.startCmd).includes("dxtutor-fake-agent/gemini --acp") || !out.ran || !out.speaker || out.kept !== absent.id)
      throw new Error("acpRoles: " + JSON.stringify(out));
    return out;
  }

  /* ADR-0010 C1: o ecrã dos agentes ACP nas Definições, conduzido como uma pessoa, só com programas FALSOS (a pasta
     `dxtutor-fake-agent`): o Gemini falso pede a entrada, a pessoa entra no terminal, o teste fica «pronto» e dá os
     modelos, o escolhido vai na sessão seguinte; «Instalar» corre a linha do catálogo com um `npm` falso, e só quando é
     esse que a app encontrou. */
  async function acpSetupProbe(): Promise<unknown> {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const approve = async () => {
      const ok = await wait(() => !!document.querySelector("#approval .appr-cmd"), 10000);
      const cmd = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      await wait(() => !document.querySelector("#approval .appr-cmd"), 3000);
      return ok ? cmd : null;
    };
    const { agents } = await import("../../features/agents/index");
    const list = await agents.detect(true);
    const cli = list.find((c) => c.id === "gemini-cli");
    if (!cli?.found || !cli.found.includes("/dxtutor-fake-agent/")) return { skipped: "no fake ACP agent on the PATH (a dxtutor-fake-agent/gemini)", found: cli?.found ?? null };
    const fakeDir = cli.found.replace(/\/gemini$/, "");
    await sh("sh", ["-c", `rm -f '${fakeDir}/signed-in' '${fakeDir}/model'`]);
    const row = (id: string) => document.querySelector<HTMLElement>(`#ebody .agx-row[data-agent="${id}"]`);
    const state = (id: string) => /st-(\w+)/.exec(row(id)?.className ?? "")?.[1] ?? null;
    const click = (action: string, on: string) => document.querySelector<HTMLElement>(`#ebody [data-action="agents:${action}"][data-on="${on}"]`)?.click();
    const show = async (id: string) => { openSettings(); return wait(() => !!row(id), 10000); };
    const shown = await show("gemini-cli");
    const versioned = await wait(() => (row("gemini-cli")?.textContent ?? "").includes("0.0.1-fake"), 10000);
    const before = state("gemini-cli");
    const line = row("gemini-cli")?.querySelector("code")?.textContent ?? "";
    click("cfg-test", "gemini-cli");
    const asks = await wait(() => state("gemini-cli") === "signIn", 15000);
    click("cfg-login", "gemini-cli");
    const loginCmd = await approve();
    const entered = await wait(() => agents.runs().some((x) => x.agent === "gemini-cli" && x.exitedAt !== null && x.code === 0), 10000);
    await show("gemini-cli");
    await wait(() => state("gemini-cli") === "installed", 10000);
    click("cfg-test", "gemini-cli");
    const ready = await wait(() => state("gemini-cli") === "ready", 20000);
    const select = row("gemini-cli")?.querySelector<HTMLSelectElement>("select");
    const models = [...(select?.options ?? [])].map((o) => o.value);
    if (select) { select.value = "fake-fast"; select.dispatchEvent(new Event("change", { bubbles: true })); }
    const kept = await wait(() => row("gemini-cli")?.querySelector<HTMLSelectElement>("select")?.value === "fake-fast", 3000);
    await new Promise((r) => setTimeout(r, 300));
    const saved = (await agents.detect(true)).find((c) => c.id === "gemini-cli")?.chosen ?? null;
    const fresh = (await agents.detect(true)).find((c) => c.id === "gemini-cli")!;
    const { acpCommand } = await import("../../features/agents/domain/acp");
    const { invoke } = await import("../tauri/core");
    const { run } = await invoke<{ run: string }>("agents_acp_start", { root: R.root, agent: "gemini-cli", command: acpCommand(fresh.acp!) });
    const model = (await sh("sh", ["-c", `cat '${fakeDir}/model' 2>/dev/null; true`])).stdout.trim();
    await invoke("agents_acp_stop", { run });
    /* C3: an agent of the person: the exact line approved, kept, tested and removed (the same fake, by its path) */
    await show("gemini-cli");
    const type = (field: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`#agx-own-${field}`); if (i) i.value = v; };
    type("name", "Selftest own");
    type("line", `${fakeDir}/gemini --acp`);
    document.querySelector<HTMLElement>('#ebody [data-action="agents:cfg-own-add"]')?.click();
    const ownCmd = await approve();
    const ownKept = await wait(() => !!row("own-selftest-own"), 10000);
    click("cfg-test", "own-selftest-own");
    const ownReady = await wait(() => state("own-selftest-own") === "ready", 20000);
    click("cfg-own-remove", "own-selftest-own");
    const ownGone = await wait(() => !row("own-selftest-own"), 10000);
    const own = { ownCmd, ownKept, ownReady, ownGone };
    if (ownCmd !== `${fakeDir}/gemini --acp` || !ownKept || !ownReady || !ownGone) throw new Error("acpSetup (own): " + JSON.stringify(own));
    /* install: never with the machine's own npm */
    const codex = list.find((c) => c.id === "codex-cli");
    let install: Record<string, unknown>;
    if (codex?.found || !codex?.recipe?.runner?.includes("/dxtutor-fake-agent/npm")) install = { skipped: "the npm found is not the fake one, or codex is installed", runner: codex?.recipe?.runner ?? null };
    else {
      await show("codex-cli");
      const missing = state("codex-cli");
      click("cfg-install", "codex-cli|cli");
      const cmd = await approve();
      const ran = await wait(() => agents.runs().some((x) => x.agent === "codex-cli" && x.exitedAt !== null && x.code === 0 && agents.backlog(x.id).includes("fake npm: install -g @openai/codex")), 15000);
      await show("codex-cli");
      const found = await wait(() => state("codex-cli") === "adapter", 10000);
      install = { missing, cmd, ran, found };
      await sh("sh", ["-c", `rm -f '${fakeDir}/codex'`]);
      if (missing !== "missing" || cmd !== "npm install -g @openai/codex" || !ran || !found) throw new Error("acpSetup (install): " + JSON.stringify(install));
    }
    for (const r of agents.runs().filter((x) => x.exitedAt !== null && ["gemini-cli", "codex-cli"].includes(x.agent))) agents.dismiss(r.id);
    await invoke("agents_options_save", { agent: "gemini-cli", options: {} });
    const rows = (await projectClient().audit(R.root as string, null) as unknown[]).map((r) => JSON.stringify(r));
    const audited = ["agents.acp.test", "agents.login", "agents.install", "agents.own.add", "agents.own.remove"].filter((a) => rows.some((r) => r.includes(a)));
    const out = { shown, versioned, before, line, asks, loginCmd, entered, ready, models, kept, saved, model, own, install, audited };
    if (!shown || !versioned || before !== "installed" || !line.includes("dxtutor-fake-agent/gemini --acp") || !asks || !loginCmd || !entered || !ready
      || !models.includes("fake-fast") || !kept || (saved as Record<string, string> | null)?.model !== "fake-fast" || model !== "fake-fast"
      || !audited.includes("agents.acp.test") || !audited.includes("agents.login") || !audited.includes("agents.own.add") || !audited.includes("agents.own.remove") || (!install.skipped && !audited.includes("agents.install")))
      throw new Error("acpSetup: " + JSON.stringify(out));
    return out;
  }

  async function acpShellProbe(): Promise<unknown> {
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return f(); };
    const { agents } = await import("../../features/agents/index");
    const cli = (await agents.detect(true)).find((c) => c.id === "gemini-cli");
    if (!cli?.found || !cli.found.includes("/dxtutor-fake-agent/")) return { skipped: "no fake ACP agent on the PATH (a dxtutor-fake-agent/gemini)", found: cli?.found ?? null };
    const fakeDir = cli.found.replace(/\/gemini$/, "");
    await sh(cli.found, [], { cwd: fakeDir });
    const { codevEngine, hunkReview } = await import("../../features/codev/index");
    const root = R.root as string;
    const prev = { acp: localStorage.getItem("dx2.codevAcp"), engine: localStorage.getItem("dx2.codevEngine") };
    const cat = async (f: string) => (await sh("sh", ["-c", `cat '${f}' 2>/dev/null; true`])).stdout;
    let out: Record<string, unknown>;
    try {
      codevEngine.toggleAcp(true);
      localStorage.setItem("dx2.codevEngine", "gemini-cli");
      codevEngine.agentReset();
      // the pane keeps the lines of the conversations before this one
      const sums = () => [...document.querySelectorAll("#ag-msgs .td-sum")].map((x) => x.textContent ?? "");
      const sums0 = sums().length;
      const turn = codevEngine.chat("SHELLWRITE muda o shell.txt");
      await wait(() => !!document.querySelector("#approval #appr-ok"), 10000);
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      /* the agent asks to run its command: allowed once */
      const asked = await wait(() => !!document.querySelector("#ag-msgs .gate .gb.pri"), 15000);
      document.querySelector<HTMLElement>("#ag-msgs .gate .gb.pri")?.click();
      /* the command wrote shell.txt itself: put back (gone) and proposed as blocks */
      const inReview = await wait(() => hunkReview.state().hunks.some((h) => h.path === "shell.txt" && h.status === "review"), 15000);
      const before = await cat(`${root}/shell.txt`);
      for (const h of hunkReview.state().hunks.filter((x) => x.path === "shell.txt" && x.status === "review")) hunkReview.decide(h.id, true);
      const ended = await Promise.race([turn.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 20000))]);
      const after = await cat(`${root}/shell.txt`);
      const msgs = document.getElementById("ag-msgs")?.textContent ?? "";
      /* A2e: what the turn changed, at the end of its reply, and the file's diff beside the editor */
      const sum = sums().slice(sums0);
      [...document.querySelectorAll<HTMLElement>("#ag-msgs .td-open")].pop()?.click();
      await wait(() => !!document.querySelector("#td-side .td-patch, #td-side .td-err"), 10000);
      const side = document.getElementById("td-side");
      const turnDiff = {
        sum, sub: side?.querySelector(".td-sub")?.textContent ?? "", files: [...(side?.querySelectorAll(".td-file") ?? [])].map((x) => x.textContent ?? ""),
        added: [...(side?.querySelectorAll(".td-r-add .td-code") ?? [])].map((x) => x.textContent ?? ""),
      };
      side?.querySelector<HTMLElement>(".td-x")?.click();
      /* the next prompt: the agent hears what dxtutor did, before the person's words */
      const turn2 = codevEngine.chat("e agora?");
      const ended2 = await Promise.race([turn2.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 20000))]);
      const p2 = (await cat(`${fakeDir}/prompt2.json`)).trim();
      const next = ((p2 ? JSON.parse(p2) : {}) as { prompt?: Array<{ text?: string }> }).prompt?.[0]?.text ?? "";
      const decided = await projectClient().audit(root, null) as Array<{ tool: string | null; call: string | null; path: string | null; outcome: string | null; command: string | null }>;
      const reviewRow = decided.filter((r) => r.tool === "acp" && r.call === "hunks.review" && r.path === "shell.txt").map((r) => `${r.outcome}: ${r.command}`).pop() ?? null;
      out = {
        asked, inReview, before, after, ended, ended2, reviewRow, turnDiff, sumsAfter: sums().length - sums0,
        said: /shell\.txt: (it was put back|foi reposto)/.test(msgs),
        next: next.slice(0, 300), noted: next.startsWith("[dxtutor] Your shell command") && next.includes("- shell.txt: every block accepted") && next.endsWith("e agora?"),
      };
    } finally {
      codevEngine.agentReset();
      if (prev.acp === null) localStorage.removeItem("dx2.codevAcp"); else localStorage.setItem("dx2.codevAcp", prev.acp);
      if (prev.engine === null) localStorage.removeItem("dx2.codevEngine"); else localStorage.setItem("dx2.codevEngine", prev.engine);
      await sh("sh", ["-c", `rm -f '${root}/shell.txt' '${fakeDir}/prompt.json' '${fakeDir}/prompt2.json'`]);
      await R.open!(root);
    }
    const td = out.turnDiff as { sum: string[]; sub: string; files: string[]; added: string[] };
    // one line, for the turn that changed a file; the one after it changed none
    if (td.sum.length !== 1 || !/\+1 −0/.test(td.sum[0]) || !/turn 1|turno 1/.test(td.sub) || td.files.join() !== "Ashell.txt+1−0" || td.added.join() !== "written by the shell" || out.sumsAfter !== 1)
      throw new Error("acpShell turn diff: " + JSON.stringify(out));
    if (!out.asked || !out.inReview || out.before !== "" || out.after !== "written by the shell\n" || !out.ended || !out.ended2
      || out.reviewRow !== "allowed: agent gemini-cli: 1 accepted, 0 rejected" || !out.said || !out.noted)
      throw new Error("acpShell: " + JSON.stringify(out));
    return out;
  }

  async function runProbe(): Promise<unknown> {
    const original = R.root as string;
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await sleep(100); return f(); };
    const key = (k: string, o: KeyboardEventInit = {}) => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o }));
    };
    const rows = () => [...document.querySelectorAll<HTMLElement>("#pc-runlog .rl-l")];
    const has = (text: string) => rows().some((r) => r.textContent?.includes(text));
    const st = () => document.getElementById("st-run")?.textContent ?? "";
    const tmp = (await sh("sh", ["-c", "cd \"$(mktemp -d)\" && pwd -P"], { cwd: R.info.home })).stdout.trim(); // pwd -P: no macOS o /var é /private/var, e a raiz aberta chega canónica
    const out: Record<string, unknown> = {};
    try {
      const make = 'dev: ## run it\n\t@echo "INFO starting"; echo "WARN careful"; echo "error: bad thing at src/app.rs:2:5"; echo "RUST_LOG=$$RUST_LOG"; sleep 300\n';
      await sh("sh", ["-c", "mkdir -p src && cat > Makefile && printf 'fn main() {\\n    println!(\"hello\");\\n}\\n' > src/app.rs"], { cwd: tmp, stdin: make });
      await R.open!(tmp);
      if (!(await wait(() => R.root === tmp && !!services.runner?.available(), 20000))) throw new Error("the temporary folder did not open");
      out.statusIdle = st();
      key("r", { ctrlKey: true });
      out.dialog = await wait(() => !!document.querySelector("#approval .appr-cmd"), 15000);
      out.approved = document.querySelector("#approval .appr-cmd")?.textContent ?? "";
      (document.querySelector("#approval #appr-ok") as HTMLElement | null)?.click();
      out.output = await wait(() => has("RUST_LOG="), 20000);
      out.levels = ["error", "warn", "info"].filter((l) => !!document.querySelector(`#pc-runlog .rl-l.lv-${l}`));
      await wait(() => st().startsWith("●"), 3000); // a barra acompanha a saída com até 300 ms de atraso
      out.statusLive = st();
      (document.querySelector('#pc-runlog [data-action="runlog:level"][data-on="error"]') as HTMLElement | null)?.click();
      await wait(() => rows().length > 0 && rows().every((r) => r.classList.contains("lv-error")), 3000);
      out.errorFilter = rows().length > 0 && rows().every((r) => r.classList.contains("lv-error"));
      (document.querySelector('#pc-runlog [data-action="runlog:levels-all"]') as HTMLElement | null)?.click();
      const link = document.querySelector<HTMLElement>('#pc-runlog [data-action="runlog:open"]');
      out.link = link?.dataset.on ?? null;
      link?.click();
      out.linkOpened = await wait(() => ((document.getElementById("ed-ta") as HTMLTextAreaElement | null)?.value ?? "").includes("hello"), 5000);
      (document.querySelector('.ptab[data-pt="services"]') as HTMLElement | null)?.click();
      out.card = await wait(() => !!document.querySelector("#sv-run .sv-run-l"), 5000) ? document.querySelector("#sv-run .sv-run-h")?.textContent?.replace(/\s+/g, " ").trim() : null;
      out.cardStop = !!document.querySelector('#sv-run [data-action="sv-run-stop"]');
      const sum = services.runner?.summary();
      out.summary = sum ? { status: sum.status, errors: sum.errors, warnings: sum.warnings, live: sum.live } : null;
      (document.querySelector('.ptab[data-pt="runlog"]') as HTMLElement | null)?.click();
      (document.querySelector('#pc-runlog [data-action="runlog:dev"]') as HTMLElement | null)?.click();
      out.devRestart = await wait(() => has("RUST_LOG=debug"), 25000);
      key("F5", { shiftKey: true });
      out.stopped = await wait(() => st().startsWith("▶") && services.runner?.summary()?.live === false, 20000);
      out.statusAfter = st();
      const bad: string[] = [];
      if (!out.dialog || !String(out.approved).includes("make dev")) bad.push("no approval for make dev");
      if (!out.output) bad.push("no output in the Run log");
      if ((out.levels as string[]).length !== 3) bad.push("levels");
      if (!out.errorFilter) bad.push("error filter");
      if (!String(out.link).startsWith("src/app.rs|2") || !out.linkOpened) bad.push("link");
      if (!String(out.statusLive).startsWith("●")) bad.push("status bar while running");
      if (!out.card || !out.cardStop) bad.push("Services card");
      if (!out.devRestart) bad.push("debug logs restart");
      if (!out.stopped) bad.push("Shift+F5");
      if (bad.length) throw new Error(bad.join("; ") + " — " + JSON.stringify(out));
      return out;
    } finally {
      await services.runner?.stop();
      await R.open!(original);
      await wait(() => R.root === original, 20000);
      await sh("rm", ["-rf", tmp], { cwd: R.info.home });
    }
  }

  /* Infra I2: o painel do projecto aberto numa pasta temporária com Compose, manifestos, dev container e deploy.json; o
     kubeconfig é um temporário com um contexto falso (127.0.0.1:9) — nunca os clusters do utilizador. Escolher o contexto
     de staging guarda-o para ESTA pasta (com o namespace dos manifestos) e passa-o ao ENVX; o cluster que não responde
     diz-se; voltar à pasta de antes devolve os alvos dela. Nada de −/+, «Delete», socket, Studio nem hosts SSH. */
  async function infraProjectProbe(): Promise<unknown> {
    const original = R.root as string;
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
    const wait = async (f: () => boolean, ms: number) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) { RP.infra?.(); await sleep(150); } return f(); };
    const pane = () => document.getElementById("pane-infra");
    const text = () => pane()?.textContent?.replace(/\s+/g, " ") ?? "";
    const tmp = (await sh("sh", ["-c", "cd \"$(mktemp -d)\" && pwd -P"], { cwd: R.info.home })).stdout.trim(); // pwd -P: no macOS o /var é /private/var, e a raiz aberta chega canónica
    const kc = (await sh("mktemp", [], { cwd: R.info.home })).stdout.trim();
    hydrateEnvs();
    /* the person's saved Infra settings: this step's kubeconfig is temporary and must never stay saved */
    const savedEnv = localStorage.getItem("dx2.env5");
    const prevKube = ENVS.kube, prevRKube = R.kube, prevPoint = { ctx: ENVS.ctx, ns: ENVS.ns, on: ENVS.k8sOn }, prevStaging = { ctx: ENVX.ctx.staging ?? "", ns: ENVX.ns.staging ?? "" };
    const out: Record<string, unknown> = {};
    try {
      const files = [
        "mkdir -p deploy/k8s .devcontainer .dxtutor",
        "printf 'services:\\n  api:\\n    image: nginx\\n    ports:\\n      - \"8080:80\"\\n  db:\\n    image: postgres\\n' > compose.yaml",
        "printf 'apiVersion: apps/v1\\nkind: Deployment\\nmetadata:\\n  name: api\\n  namespace: shop\\n' > deploy/k8s/app.yaml",
        "printf '{\"image\": \"mcr.microsoft.com/devcontainers/base:ubuntu\"}\\n' > .devcontainer/devcontainer.json",
        "printf '{\"environments\": {\"production\": {\"vaultPath\": \"apps/shop/production\"}}}\\n' > .dxtutor/deploy.json",
      ].join(" && ");
      await sh("sh", ["-c", files], { cwd: tmp });
      /* I3: uma pasta de IaC, um runbook e um SLO (sem fonte de métricas) */
      const put = (rel: string, body: string) => sh("sh", ["-c", 'mkdir -p "$(dirname "$1")" && cat > "$1"', "sh", rel], { cwd: tmp, stdin: body });
      await put("infra/prod/main.tf", "terraform {}\n");
      await put("runbooks/restart.md", "# Restart the API\n\n## 1. Check [check]\n\n```sh\nkubectl get pods\n```\n");
      await put(".dxtutor/slo.json", '{"services":[{"name":"api","objective":99.9,"errors":"e","total":"t"}]}\n');
      const cfg = "apiVersion: v1\nkind: Config\nclusters:\n- name: dx-selftest\n  cluster:\n    server: https://127.0.0.1:9\n    insecure-skip-tls-verify: true\ncontexts:\n- name: dx-selftest\n  context:\n    cluster: dx-selftest\n    user: dx-selftest\ncurrent-context: dx-selftest\nusers:\n- name: dx-selftest\n  user:\n    token: x\n";
      await sh("sh", ["-c", 'cat > "$1"', "sh", kc], { stdin: cfg });
      ENVS.kube = kc;
      await R.open!(tmp);
      if (!(await wait(() => R.root === tmp, 20000))) throw new Error("the temporary folder did not open");
      goPane("infra");
      out.read = await wait(() => text().includes("compose.yaml"), 20000);
      out.text = text().slice(0, 600);
      const p = pane()!;
      out.removed = ["k8s-scale", "k8s-down", "rt-sock", "kube-conf", "dx-deploy", "ssh-add"].filter((a) => p.querySelector(`[data-action="${a}"]`));
      out.deployButtons = p.querySelectorAll('.ip-env [data-action="infra:deploy"]').length;
      /* I3: a entrega e operação — os incidentes lêem-se do Project da pasta (nenhum), nada foi instalado */
      out.delivery = await wait(() => /No open incidents|Nenhum incidente aberto/.test(text()), 20000);
      const dl = Array.from(pane()!.querySelectorAll(".ip-sec")).find((x) => x.querySelector('[data-action="infra:platform"]'));
      out.deliveryText = dl?.textContent?.replace(/\s+/g, " ").slice(0, 400) ?? null;
      out.iacRow = dl?.querySelector('[data-action="infra:iac"]')?.getAttribute("data-on") ?? null;
      out.runbookRow = dl?.querySelector('[data-action="infra:runbook"]')?.getAttribute("data-on") ?? null;
      /* ADR-0012 B6g: the pane's markup has no style attribute — a dot that is off stays grey, a row that opens nothing keeps
         the arrow cursor */
      const shown = (el: Element | null | undefined, k: string) => (el ? getComputedStyle(el).getPropertyValue(k) : "missing");
      const grey = document.createElement("i"); grey.style.color = "var(--fg-muted)"; pane()!.appendChild(grey);
      out.styles = { still: shown(dl?.querySelector(".scm-row.ip-still"), "cursor"), off: shown(pane()!.querySelector(".pdot.off"), "background-color"), grey: shown(grey, "color"), inline: pane()!.querySelectorAll(".pdot[style], .scm-row[style]").length };
      grey.remove();
      out.nsPlaceholder = (p.querySelector('[data-action="infra:ns"][data-on="staging"]') as HTMLInputElement | null)?.placeholder ?? null;
      const kubectl = text().includes("kubectl is not on the PATH") || text().includes("O kubectl não está no PATH") ? false : true;
      out.kubectl = kubectl;
      if (kubectl) {
        out.contexts = await wait(() => !!p.isConnected && !!pane()!.querySelector('[data-action="infra:ctx"][data-on="staging"] option[value="dx-selftest"]'), 15000);
        const sel = pane()!.querySelector('[data-action="infra:ctx"][data-on="staging"]') as HTMLSelectElement | null;
        if (sel) { sel.value = "dx-selftest"; sel.dispatchEvent(new Event("change", { bubbles: true })); }
        out.envx = await wait(() => ENVX.ctx.staging === "dx-selftest" && ENVX.ns.staging === "shop", 5000);
        out.remembered = JSON.stringify(LS.get<Record<string, unknown>>("infra-targets", {})[tmp] ?? null);
        out.readFail = await wait(() => /did not answer|não respondeu/.test(text()), 30000);
        /* I4: o ✦ do ambiente que não respondeu (aceso) e «Rever a infraestrutura» chegam ao Co-Dev com o contexto; o
           pedido é apanhado aqui (nenhum modelo corre) */
        const asks: { intent: string; send?: boolean; context: { label: string; text?: string }[] }[] = [];
        const realAsk = codevAsk.ask;
        codevAsk.ask = async (r) => { asks.push(r); };
        try {
          const envAsk = pane()!.querySelector('[data-action="infra:ask-env"][data-on="staging"]') as HTMLElement | null;
          out.askEnvHot = !!envAsk?.classList.contains("hot");
          envAsk?.click();
          (pane()!.querySelector('[data-action="infra:ask-project"]') as HTMLElement | null)?.click();
        } finally { codevAsk.ask = realAsk; }
        out.asks = asks.map((r) => `${r.intent}:${r.send}:${r.context.map((c) => c.label).join("+")}`);
        out.askEnvText = /did not answer/.test(asks[0]?.context[0]?.text ?? "");
        out.proposeButtons = pane()!.querySelectorAll('[data-action="infra:propose"]').length;
        /* «Ops ›» aponta o Ops (Kubernetes) para este ambiente e abre-o */
        (pane()!.querySelector('[data-action="infra:ops"][data-on="staging"]') as HTMLElement | null)?.click();
        out.ops = ENVS.ctx === "dx-selftest" && ENVS.ns === "shop" && ENVS.k8sOn && await wait(() => editorStore.currentTabId === "ops", 5000);
      }
      /* I3: um runbook abre o Ops; «A minha fila» abre o Platform */
      (pane()!.querySelector('[data-action="infra:runbook"]') as HTMLElement | null)?.click();
      out.runbookOpens = await wait(() => editorStore.currentTabId === "ops", 5000);
      (pane()!.querySelector('[data-action="infra:platform"][data-on="home"]') as HTMLElement | null)?.click();
      out.queueOpens = await wait(() => editorStore.currentTabId === "platform", 5000);
      await R.open!(original);
      await wait(() => R.root === original, 20000);
      out.restored = ENVX.ctx.staging === prevStaging.ctx && ENVX.ns.staging === prevStaging.ns;
      const bad: string[] = [];
      if (!out.read) bad.push("the panel did not read the project");
      if ((out.removed as string[]).length) bad.push("old controls: " + (out.removed as string[]).join(","));
      if (out.deployButtons !== 2) bad.push("deploy buttons");
      if (out.nsPlaceholder !== "shop") bad.push("namespace suggestion");
      if (!/8080/.test(String(out.text)) || !/Vault apps\/shop\/production/.test(String(out.text))) bad.push("compose ports or vault path");
      if (kubectl && (!out.contexts || !out.envx || !String(out.remembered).includes("dx-selftest") || !out.readFail)) bad.push("environments");
      if (kubectl && !out.ops) bad.push("Ops ›");
      const tmpName = tmp.split("/").pop();
      if (kubectl && (!out.askEnvHot || !out.askEnvText || JSON.stringify(out.asks) !== JSON.stringify([`explain:true:staging · dx-selftest/shop+infra · ${tmpName}`, `explain:true:infra · ${tmpName}`]))) bad.push("Co-Dev asks");
      if (kubectl && out.proposeButtons !== 0) bad.push("propose buttons for what the project has");
      if (!out.delivery || out.iacRow !== "infra/prod" || out.runbookRow !== "runbooks/restart.md") bad.push("delivery rows");
      if (!/Restart the API/.test(String(out.deliveryText)) || !/99\.9% \/ 30d/.test(String(out.deliveryText)) || !/never deployed|nunca instalado/.test(String(out.deliveryText))) bad.push("delivery text");
      const st = out.styles as { still: string; off: string; grey: string; inline: number };
      if (st.still !== "default" || st.off !== st.grey || st.inline !== 0) bad.push("styles");
      if (!out.runbookOpens || !out.queueOpens) bad.push("delivery links");
      if (!out.restored) bad.push("the previous folder's targets did not come back");
      if (bad.length) throw new Error(bad.join("; ") + " — " + JSON.stringify(out));
      return out;
    } finally {
      ENVS.kube = prevKube; R.kube = prevRKube; ENVS.ctx = prevPoint.ctx; ENVS.ns = prevPoint.ns; ENVS.k8sOn = prevPoint.on;
      if (savedEnv === null) localStorage.removeItem("dx2.env5"); else localStorage.setItem("dx2.env5", savedEnv);
      const mem = LS.get<Record<string, unknown>>("infra-targets", {});
      if (mem && tmp in mem) { delete mem[tmp]; LS.set("infra-targets", mem); }
      if (R.root !== original) { await R.open!(original); await wait(() => R.root === original, 20000); }
      await sh("rm", ["-rf", tmp, kc], { cwd: R.info.home });
    }
  }

  async function lspResourcesProbe(): Promise<unknown> {
    type Info = { key: string; label: string; pid: number | null; documents: string[]; state: string };
    const root = R.root as string;
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
    const until = async <T>(f: () => Promise<T | null | undefined | false>, ms: number): Promise<T | null> => {
      const t0 = Date.now();
      for (;;) { const v = await f(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(300); }
    };
    const key = workspaceStore.root + "lsp-res/main.ts", path = root + "/lsp-res/main.ts";
    const st = await invoke<{ installed: boolean; server: string } | null>("lsp_server_status", { path });
    if (!st?.installed) return { skipped: `${st?.server ?? "typescript-language-server"} not installed (put the nvm node bin folder on PATH)` };
    const list = async () => (await invoke<{ servers: Info[] }>("lsp_servers")).servers.filter((s) => s.label === st.server);
    const alive = async (pid: number) => (await sh("sh", ["-c", `test -e /proc/${pid} && echo yes || echo no`])).stdout.trim() === "yes";
    writeFile(key, "export const answer: number = 42;\nexport function twice(n: number): number { return n * 2; }\n");
    flushSave(); await idle();
    const out: Record<string, unknown> = {};
    openPath(key);
    const first = await until(async () => (await list()).find((s) => s.documents.includes(path) && s.pid), 90_000);
    if (!first) return { ...out, opened: "FAIL: the server never listed the file" };
    out.opened = { pid: !!first.pid, state: first.state };
    // «Stop»: shutdown + exit, o processo recolhido
    await invoke("lsp_server_stop", { key: first.key });
    out.stopped = !(await list()).some((s) => s.key === first.key) && !(await alive(first.pid!));
    // o pedido seguinte arranca-o de novo (outro processo), com o ficheiro aberto
    await invoke("lsp_hover", { path, line: 1, character: 17 }).catch(() => null);
    const back = await until(async () => (await list()).find((s) => s.key === first.key && s.pid), 60_000);
    out.cameBack = back ? { newPid: back.pid !== first.pid, hasFile: back.documents.includes(path) } : "FAIL: did not come back";
    // «Restart»: outro processo, o ficheiro aberto outra vez
    if (back) {
      await invoke("lsp_server_restart", { key: back.key });
      const again = (await list()).find((s) => s.key === back.key);
      out.restarted = again ? { newPid: again.pid !== back.pid, oldGone: !(await alive(back.pid!)), hasFile: again.documents.includes(path) } : "FAIL: not running after restart";
    }
    // fechar o separador → didClose: o servidor deixa de ter o ficheiro
    services.tabs!.closeTab(key);
    out.didClose = !!(await until(async () => (await list()).find((s) => s.key === first.key && !s.documents.length), 10_000));
    // inactivo: com idleMinutes 1, o reaper (de 30 em 30 s) pára-o sozinho
    const before = await tauriLspConfig.configFile("user", null);
    await tauriLspConfig.saveUserConfig('{ "resources": { "idleMinutes": 1 } }');
    const pidNow = (await list()).find((s) => s.key === first.key)?.pid ?? null;
    out.idleStopped = !!(await until(async () => !(await list()).some((s) => s.key === first.key), 120_000)) && (pidNow == null || !(await alive(pidNow)));
    await tauriLspConfig.saveUserConfig(before.exists ? before.text : "{}");
    // o registo diz porquê (e passou pela máscara)
    const log = await invoke<{ code: string | null; detail: { reason?: string } | null }[]>("lsp_server_log", { key: first.key });
    out.logReasons = log.filter((l) => l.code === "stopped" || l.code === "killed").map((l) => l.detail?.reason);
    out.started = log.filter((l) => l.code === "started").length;
    delete workspaceStore.files[key];
    flushSave(); await idle();
    return out;
  }

  async function lspOverridesProbe(): Promise<unknown> {
    const root = R.root as string;
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
    const until = async <T>(f: () => T | null | undefined | false, ms: number): Promise<T | null> => {
      const t0 = Date.now();
      for (;;) { const v = f(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(200); }
    };
    const put = async (text: string) => { await sh("sh", ["-c", 'mkdir -p .dxtutor && printf "%s" "$1" > .dxtutor/lsp.json', "sh", text], { cwd: root }); };
    const out: Record<string, unknown> = {};
    await tauriLspConfig.config(root); // a pasta fica vigiada
    // 1. inválido → ignorado e avisado (o vigia de 2 s + lsp://config + o aviso da UI)
    await put('{ "servers": [ { "id": "sql", "comand": "sh" } ] }');
    out.invalidNotice = (await until(() => document.getElementById("lsp-config-errors")?.textContent?.includes("comand") && document.getElementById("lsp-config-errors")!.textContent!.slice(0, 160), 10_000)) ?? "FAIL: no notice";
    // 2. um comando do projecto → pedido de aprovação, nada arranca
    // um argumento diferente em cada corrida: uma aprovação de uma corrida anterior não conta
    const run = String(Date.now());
    await put(`{ "servers": [ { "id": "sql", "command": "sh", "args": ["-c", "exit 0", "${run}"] } ] }`);
    let cfg = await tauriLspConfig.config(root);
    out.invalidCleared = await until(() => !document.getElementById("lsp-config-errors"), 10_000) ?? "FAIL: notice stayed";
    const a = cfg.servers.find((s) => s.id === "sql")?.approval;
    out.approval = a ? { command: a.command, changed: a.changed, file: a.file.endsWith(".dxtutor/lsp.json") } : "FAIL: no approval asked";
    const st = await invoke<{ approval?: { hash: string } | null }>("lsp_server_status", { path: root + "/selftest.sql" });
    out.statusAsks = !!st?.approval && st.approval.hash === a?.hash;
    if (a) {
      // recusado: auditado, continua pendente; um hash antigo é recusado; aprovado: deixa de pedir
      await tauriLspConfig.approveServer(root, "sql", a.hash, false, "selftest: deny", Date.now());
      out.deniedStillPending = !!(await tauriLspConfig.config(root)).servers.find((s) => s.id === "sql")?.approval;
      try { await tauriLspConfig.approveServer(root, "sql", "0".repeat(64), true, "", Date.now()); out.staleHash = "FAIL: accepted"; } catch (e) { out.staleHash = String(e).slice(0, 80); }
      await tauriLspConfig.approveServer(root, "sql", a.hash, true, "selftest: approve", Date.now());
      cfg = await tauriLspConfig.config(root);
      out.approved = !cfg.servers.find((s) => s.id === "sql")?.approval;
      // o comando muda → volta a pedir
      await put(`{ "servers": [ { "id": "sql", "command": "sh", "args": ["-c", "exit 1", "${run}"] } ] }`);
      out.changedAsksAgain = !!(await tauriLspConfig.config(root)).servers.find((s) => s.id === "sql")?.approval;
      // só definições do projecto: também pedem aprovação, mas o servidor arranca com as de confiança
      // (o `sh` do utilizador, de confiança: sem um programa que exista não há o que aprovar, e o sqls pode não estar cá)
      const mine = await tauriLspConfig.configFile("user", null);
      await tauriLspConfig.saveUserConfig('{ "servers": [ { "id": "sql", "command": "sh", "args": ["-c", "exit 0"] } ] }');
      await put(`{ "servers": [ { "id": "sql", "settings": { "sqls": { "selftest": "${run}" } } } ] }`);
      const sa = (await tauriLspConfig.config(root)).servers.find((s) => s.id === "sql")?.approval;
      out.settingsAsk = sa ? { blocksStart: sa.blocksStart, changed: sa.changed, shown: !!sa.config?.includes(run) } : "FAIL: settings not gated";
      if (sa && (sa.blocksStart || !sa.config?.includes(run))) out.settingsAsk = `FAIL: ${JSON.stringify(out.settingsAsk)}`;
      await tauriLspConfig.saveUserConfig(mine.exists ? mine.text : "{}");
    }
    // 3. o lsp.json do utilizador: grava, aplica; inválido → relatório com o erro
    const before = await tauriLspConfig.configFile("user", null);
    const good = await tauriLspConfig.saveUserConfig('{ "servers": [ { "id": "go", "settings": { "gopls": { "staticcheck": true } } } ] }');
    out.goSettings = (await tauriLspConfig.config(root)).servers.find((s) => s.id === "go")?.settings ?? null;
    const bad = await tauriLspConfig.saveUserConfig('{ "servers": [ { "id": "go", "nope": 1 } ] }');
    out.user = { path: before.path.endsWith("lsp.json"), applied: good.applied, badIgnored: !bad.applied && bad.errors.some((e) => e.includes("nope")) };
    // ignorado: volta ao registo de baixo (sem as definições)
    out.goSettingsAfterBad = (await tauriLspConfig.config(root)).servers.find((s) => s.id === "go")?.settings ?? null;
    await tauriLspConfig.saveUserConfig(before.exists ? before.text : "{}");
    await sh("rm", ["-rf", ".dxtutor/lsp.json"], { cwd: root });
    return out;
  }

  /* Uma linguagem no editor real: ficheiros com um erro de tipo, um símbolo para o hover e
     uma chamada cuja definição está noutro ficheiro (Java) ou mais acima (Kotlin). */
  async function lspProbe(lang: "java" | "kotlin"): Promise<unknown> {
    // os avisos da feature (rename aplicado, «still indexing», erros) entram no relatório
    const toasts: string[] = [], bar = document.getElementById("toast")!;
    const watch = new MutationObserver(() => { toasts.push(bar.textContent ?? ""); });
    watch.observe(bar, { childList: true, characterData: true, subtree: true });
    try { return await probe(); } finally { watch.disconnect(); }
    async function probe(): Promise<unknown> {
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
    const until = async <T>(f: () => T | null | undefined | false, ms: number, every = 250): Promise<T | null> => {
      const t0 = Date.now();
      for (;;) { const v = f(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(every); }
    };
    const files: Record<string, string> = lang === "java"
      ? {
          "lsp-java/Util.java": "public class Util {\n    /** Adds two numbers. */\n    public static int add(int a, int b) {\n        return a + b;\n    }\n}\n",
          "lsp-java/Main.java": "public class Main {\n    public static void main(String[] args) {\n        int total = Util.add(1, 2);\n        String broken = 42;\n        System.out.println(total + broken);\n    }\n}\n",
          // hierarquia de tipos (Shift+Alt+T): uma interface e quem a implementa
          "lsp-java/Shape.java": "public interface Shape {\n    double area();\n}\n",
          "lsp-java/Circle.java": "public class Circle implements Shape {\n    public double area() { return 3.14; }\n}\n",
        }
      : {
          "lsp-kotlin/App.kt": "fun greet(name: String): String = \"Hello, $name\"\n\nfun main() {\n    val message = greet(\"dxtutor\")\n    val broken: Int = \"not a number\"\n    println(message + broken)\n}\n",
        };
    const main = workspaceStore.root + (lang === "java" ? "lsp-java/Main.java" : "lsp-kotlin/App.kt");
    const callLine = lang === "java" ? 2 : 3, callWord = lang === "java" ? "add" : "greet";
    const defKey = workspaceStore.root + (lang === "java" ? "lsp-java/Util.java" : "lsp-kotlin/App.kt"), defLine = lang === "java" ? 3 : 1;
    /* O backend procura o servidor no PATH e, para o jdtls, em $HOME/.local/share/jdtls/bin; sem
       servidor não abre sessão nenhuma (sem erro), e o passo esperaria 180 s em silêncio. Com o HOME
       temporário do auto-teste, o jdtls instalado na pasta pessoal real não se encontra: diz-se já,
       com o remédio (pôr a pasta dele no PATH). */
    const server = lang === "java" ? "jdtls" : "kotlin-language-server";
    const where = lang === "java" ? 'command -v jdtls || { test -x "$HOME/.local/share/jdtls/bin/jdtls" && echo "$HOME/.local/share/jdtls/bin/jdtls"; }' : "command -v kotlin-language-server";
    const serverPath = (await sh("sh", ["-c", where], { cwd: R.info.home })).stdout.trim();
    for (const [rel, text] of Object.entries(files)) writeFile(workspaceStore.root + rel, text);
    flushSave(); await idle();
    if (!serverPath) {
      /* sem servidor: o editor tem de o dizer (o aviso no topo da vista do ficheiro) */
      openPath(main);
      const notice = await until(() => document.getElementById("lsp-missing")?.textContent, 15_000);
      return { skipped: `${server} não encontrado no PATH${lang === "java" ? " nem em $HOME/.local/share/jdtls/bin" : ""} — com um HOME temporário, põe a pasta dele no PATH`, editorNotice: notice ? notice.replace(/\s+/g, " ").slice(0, 160) : null };
    }

    const t0 = Date.now();
    openPath(main);
    const ta = () => document.getElementById("ed-ta") as HTMLTextAreaElement | null;
    // 1) diagnósticos: o servidor publica o erro de tipo, o painel junta-o, o editor pinta o gutter
    //    (o primeiro erro pode ser de passagem: o jdtls diz «Util cannot be resolved» enquanto ainda lê a pasta; espera-se
    //    pelo erro que o ficheiro tem de propósito, e se ele não vier fica o primeiro, que reprova no fim)
    const onPurpose = files[main.slice(workspaceStore.root.length)].split("\n").findIndex(l => /\bbroken\b/.test(l) && l.includes("=")) + 1;
    const mainErrors = () => diagnostics().filter(d => d.p === main && d.sev === "e");
    const settled = () => mainErrors().find(d => d.line === onPurpose || (lang === "kotlin" && /built-in declaration/.test(d.msg)));
    const first = await until(() => mainErrors()[0], 180_000, 500);
    const diag = first && (await until(settled, 60_000, 500) || first);
    const diagMs = Date.now() - t0;
    // the editor repaints its margin after the problem list has the error, not in the same instant (2026-12-23)
    const gutterErr = !!(await until(() => document.querySelector("#ed-gut .g-e"), 5_000, 50));
    const gutterMs = Date.now() - t0 - diagMs;
    /* P3: sem diagnósticos o servidor não está a servir o ficheiro aberto — o resto do passo só esgotaria os tempos
       (17 min numa corrida de 2026-11-26, o jdtls parado sem CPU e as respostas a chegar no passo seguinte) */
    if (!diag) throw new Error(`${server}: no diagnostics for ${main.slice(workspaceStore.root.length)} in ${Math.round(diagMs / 1000)} s — the server is not serving the open file`);
    // 2) hover: rato parado sobre a chamada (coordenadas reais da textarea)
    const offsetOf = (line: number, word: string) => { const ls = ta()!.value.split("\n"); let o = 0; for (let i = 0; i < line; i++) o += ls[i].length + 1; return o + ls[line].indexOf(word) + 1; };
    const pointOf = (line: number, word: string) => {
      const el = ta()!, r = el.getBoundingClientRect(), probe = document.createElement("span");
      const cs = getComputedStyle(el);
      probe.textContent = "0".repeat(100); probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font-family:${cs.fontFamily};font-size:${cs.fontSize}`;
      document.body.appendChild(probe); const cw = probe.getBoundingClientRect().width / 100; probe.remove();
      const col = el.value.split("\n")[line].indexOf(word) + 1;
      return { x: r.left + cw * (col + 0.5), y: r.top + 22 * line + 11 };
    };
    const hoverText = await until(() => {
      const card = document.getElementById("lsp-hover");
      if (card && !card.classList.contains("hidden") && card.textContent) return card.textContent;
      const p = pointOf(callLine, callWord);
      ta()!.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: p.x, clientY: p.y }));
      return null;
    }, 90_000, 2500);
    // 3) F12 na chamada → o editor salta para a definição
    const caretLineNow = () => (ta() ? ta()!.value.slice(0, ta()!.selectionStart).split("\n").length : null);
    // Java: abre o Util.java; Kotlin (mesmo ficheiro): o cursor vai para a linha da função
    const arrived = () => (lang === "java" ? editorStore.currentTabId === defKey : editorStore.currentTabId === defKey && caretLineNow() === defLine);
    const jumped = await until(() => {
      if (arrived()) return true;
      if (editorStore.currentTabId !== main) openPath(main);
      const el = ta()!; const o = offsetOf(callLine, callWord); el.focus(); el.setSelectionRange(o, o);
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "F12", bubbles: true }));
      return null;
    }, 90_000, 3000);
    const caretLine = caretLineNow(), defFile = editorStore.currentTabId;
    // 3b) completion: numa linha nova escreve `Util.` (Java) / `gre` (Kotlin), a lista abre
    //     sozinha, Enter aceita a sugestão; no fim o ficheiro volta ao que era.
    if (editorStore.currentTabId !== main) openPath(main);
    const original = ta()!.value;
    const typed = lang === "java" ? "\n        int again = Util." : "\n    val again = gre";
    const lineEnd = original.split("\n").slice(0, callLine + 1).join("\n").length;
    const type = () => {
      const el = ta()!; el.focus();
      el.value = original.slice(0, lineEnd) + typed + original.slice(lineEnd);
      el.setSelectionRange(lineEnd + typed.length, lineEnd + typed.length);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    type();
    const suggestions = await until(() => {
      const labels = [...document.querySelectorAll("#lsp-complete .lsp-c-label")].map(l => l.textContent ?? "");
      if (labels.some(l => l.startsWith(callWord))) return labels;
      ta()!.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", ctrlKey: true, bubbles: true, cancelable: true }));
      return null;
    }, 90_000, 3000);
    // escolhe a sugestão do símbolo e aceita com Enter
    if (suggestions) {
      for (let k = 0; k < suggestions.length; k++) {
        const on = document.querySelector("#lsp-complete .lsp-c-row.on .lsp-c-label")?.textContent ?? "";
        if (on.startsWith(callWord)) break;
        ta()!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
      }
      ta()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    }
    const insertedLine = ta()!.value.split("\n")[callLine + 1] ?? "";
    const completed = insertedLine.includes(callWord + "(");
    const el0 = ta()!; el0.value = original; el0.setSelectionRange(0, 0); el0.dispatchEvent(new Event("input", { bubbles: true }));
    await until(() => workspaceStore.files[main].content === original, 5_000, 100);
    // 3c) assinatura: escrever a chamada abre o cartão com o 1.º parâmetro a negrito; em Java,
    //     depois de «1,» o activo passa ao 2.º. O ficheiro volta ao que era.
    const callTyped = lang === "java" ? "\n        int x = Util.add(" : "\n    val y = greet(";
    const typeAt = (extra: string) => {
      const el = ta()!; el.focus();
      const t = original.slice(0, lineEnd) + callTyped + extra + original.slice(lineEnd);
      el.value = t;
      const c = lineEnd + callTyped.length + extra.length;
      el.setSelectionRange(c, c);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const sigNow = () => {
      const c = document.getElementById("lsp-signature");
      return c ? { label: c.querySelector(".lsp-sig-label")?.textContent ?? "", active: c.querySelector(".lsp-sig-label b")?.textContent ?? null } : null;
    };
    const firstSig = await until(() => { const s = sigNow(); if (s && s.active) return s; typeAt(""); return null; }, 60_000, 2500);
    let secondSig: { label: string; active: string | null } | null = null;
    if (lang === "java" && firstSig) {
      secondSig = await until(() => { const s = sigNow(); if (s && s.active && s.active !== firstSig.active) return s; typeAt("1,"); return null; }, 30_000, 2000);
    }
    const el1 = ta()!; el1.value = original; el1.setSelectionRange(0, 0); el1.dispatchEvent(new Event("input", { bubbles: true }));
    el1.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await until(() => workspaceStore.files[main].content === original, 5_000, 100);
    // 3d) code actions: Ctrl+. na linha com o erro de tipo abre o menu; em Java a 1.ª é a
    //     correcção do jdtls, e aplicá-la muda o ficheiro. O ficheiro volta ao que era.
    const brokenLine = original.split("\n").findIndex(l => /\bbroken\b/.test(l) && l.includes("="));
    const actionTitles = await until(() => {
      const rows = [...document.querySelectorAll("#lsp-actions .lsp-act-title")].map(r => r.textContent ?? "");
      if (rows.length || document.querySelector("#lsp-actions .lsp-pop-h")?.textContent === "No code actions here") return rows.length ? rows : ["(nenhuma)"];
      const el = ta()!; el.focus();
      const o = original.split("\n").slice(0, brokenLine).join("\n").length + 1 + original.split("\n")[brokenLine].indexOf("broken");
      el.setSelectionRange(o, o);
      el.dispatchEvent(new KeyboardEvent("keydown", { key: ".", ctrlKey: true, bubbles: true, cancelable: true }));
      return null;
    }, 60_000, 3000);
    let actionApplied: string | null = null;
    // aplica a CORRECÇÃO (tipo «fix»), não a primeira acção qualquer
    const fixAction = [...document.querySelectorAll<HTMLButtonElement>("#lsp-actions .lsp-action:not([disabled])")]
      .find(b => b.querySelector(".lsp-act-kind")?.textContent === "fix");
    if (lang === "java" && fixAction) {
      fixAction.click();
      const changed = await until(() => workspaceStore.files[main].content !== original && workspaceStore.files[main].content.split("\n")[brokenLine], 20_000, 250);
      actionApplied = changed ? changed.trim() : null;
    }
    document.getElementById("lsp-actions")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    if (workspaceStore.files[main].content !== original) {
      const el2 = ta()!; el2.value = original; el2.setSelectionRange(0, 0); el2.dispatchEvent(new Event("input", { bubbles: true }));
      await until(() => workspaceStore.files[main].content === original, 5_000, 100);
    }
    // 3e) formatação: estraga o espaçamento de uma linha, Shift+Alt+F (sem selecção) formata o
    //     documento pelo servidor e a linha volta ao estilo dele. O ficheiro volta ao que era.
    const fmtLineNo = original.split("\n").findIndex(l => l.includes(lang === "java" ? "int total" : "val message"));
    const uglyLine = lang === "java" ? "  int   total=Util.add(1,2) ;" : 'val   message=greet("dxtutor")';
    const uglyText = original.split("\n").map((l, i) => (i === fmtLineNo ? uglyLine : l)).join("\n");
    const formattedLine = await until(() => {
      const now = (workspaceStore.files[main].content.split("\n")[fmtLineNo] ?? "");
      if (workspaceStore.files[main].content !== uglyText && now.trim() && now !== uglyLine && workspaceStore.files[main].content.includes(uglyLine) === false && now.startsWith("    ")) return now;
      const el = ta()!; el.focus();
      if (el.value !== uglyText) { el.value = uglyText; el.dispatchEvent(new Event("input", { bubbles: true })); }
      el.setSelectionRange(0, 0);
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "F", code: "KeyF", shiftKey: true, altKey: true, bubbles: true, cancelable: true }));
      return null;
    }, 60_000, 3000);
    if (workspaceStore.files[main].content !== original) {
      const el3 = ta()!; el3.value = original; el3.setSelectionRange(0, 0); el3.dispatchEvent(new Event("input", { bubbles: true }));
      await until(() => workspaceStore.files[main].content === original, 5_000, 100);
    }
    // 3f) Go to Symbol: Ctrl+Shift+O lista os símbolos do ficheiro; filtrar por «mai» e Enter
    //     levam o cursor à linha do `main`. E o Outline mostra os símbolos do servidor.
    const symRows = () => [...document.querySelectorAll("#lsp-symbols .lsp-sym")].map(b => `${b.querySelector(".lsp-act-kind")?.textContent} ${b.querySelector(".lsp-sym-n")?.textContent}`);
    const symbolList = await until(() => {
      const rows = symRows();
      if (rows.some(r => r.includes("main"))) return rows;
      if (editorStore.currentTabId !== main) openPath(main);
      if (!document.getElementById("lsp-symbols")) {
        const el = ta()!; el.focus(); el.setSelectionRange(0, 0);
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "O", code: "KeyO", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
      }
      return null;
    }, 60_000, 2500);
    const symInput = document.querySelector<HTMLInputElement>("#lsp-symbols input");
    let filtered: string[] | null = null, symbolJump: number | null = null;
    if (symInput) {
      symInput.value = "mai"; symInput.dispatchEvent(new Event("input", { bubbles: true }));
      filtered = symRows();
      await sleep(1500); // o cartão filtrado fica no ecrã para a captura
      symInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      symbolJump = caretLineNow();
    }
    document.getElementById("lsp-symbols")?.remove();
    const outlineRows = await until(() => {
      const rows = [...document.querySelectorAll("#outline .s-hit")].map(h => h.textContent ?? "");
      return rows.some(r => r.includes("main")) ? rows : null;
    }, 20_000, 500);
    // 3g) Go to Symbol in Workspace: Ctrl+T, escrever «ad» (Java: o método do Util.java, que não
    //     está aberto) / «gre» (Kotlin: o servidor não manda a linha — procura-se no ficheiro) e
    //     Enter leva ao símbolo.
    const wsQuery = lang === "java" ? "ad" : "gre", wsWant = lang === "java" ? "add" : "greet";
    const wsKey = lang === "java" ? workspaceStore.root + "lsp-java/Util.java" : main, wsLine = lang === "java" ? 3 : 1;
    const wsRows = () => [...document.querySelectorAll("#lsp-wsymbols .lsp-sym")].map(b => `${b.querySelector(".lsp-act-kind")?.textContent} ${b.querySelector(".lsp-sym-n")?.textContent} ${b.querySelector(".lsp-ref-t")?.textContent}`);
    const wsList = await until(() => {
      const inp = document.querySelector<HTMLInputElement>("#lsp-wsymbols input");
      const rows = wsRows();
      if (inp && inp.value === wsQuery && rows.some(r => r.includes(` ${wsWant} `))) return rows;
      if (!inp) {
        if (editorStore.currentTabId !== main) openPath(main);
        const el = ta()!; el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "t", code: "KeyT", ctrlKey: true, bubbles: true, cancelable: true }));
      } else {
        inp.value = wsQuery; inp.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return null;
    }, 60_000, 2000);
    let wsLanded: { file: string | null; line: number | null } | null = null;
    const wsInput = document.querySelector<HTMLInputElement>("#lsp-wsymbols input");
    if (wsList && wsInput) {
      await sleep(1500); // o cartão fica no ecrã para a captura
      wsInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      await until(() => editorStore.currentTabId === wsKey && caretLineNow() === wsLine, 15_000, 250);
      wsLanded = { file: editorStore.currentTabId, line: caretLineNow() };
    }
    document.getElementById("lsp-wsymbols")?.remove();
    // 3h) hierarquia de tipos (Shift+Alt+T). Java: em `Shape`, os subtipos têm `Circle`; Enter
    //     abre-o; em `Circle`, Tab mostra os supertipos (`Shape`). Kotlin: o kotlin-language-server
    //     não a suporta — o editor tem de o dizer.
    const typeRowsNow = () => [...document.querySelectorAll("#lsp-types .lsp-type")].map(r => `${r.querySelector(".lsp-act-kind")?.textContent} ${r.querySelector(".lsp-sym-n")?.textContent}`);
    const shiftAltT = (key: string, word: string) => {
      if (editorStore.currentTabId !== key) openPath(key);
      const el = ta()!; const o = el.value.indexOf(word) + 1; el.focus(); el.setSelectionRange(o, o);
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "T", code: "KeyT", shiftKey: true, altKey: true, bubbles: true, cancelable: true }));
    };
    let typeSubs: string[] | null = null, typeOpened: string | null = null, typeSupers: string[] | null = null, typeNotice: string | null = null;
    if (lang === "java") {
      const shapeKey = workspaceStore.root + "lsp-java/Shape.java", circleKey = workspaceStore.root + "lsp-java/Circle.java";
      typeSubs = await until(() => {
        const pop = document.getElementById("lsp-types"), rows = typeRowsNow();
        if (rows.some(r => r.endsWith(" Circle"))) return rows;
        if (pop && pop.textContent?.includes("No subtypes")) pop.remove(); // índice ainda a fazer-se: tenta de novo
        if (!document.getElementById("lsp-types")) shiftAltT(shapeKey, "Shape");
        return null;
      }, 90_000, 3000);
      if (typeSubs) {
        await sleep(1500); // o cartão fica no ecrã para a captura
        const pop = document.getElementById("lsp-types")!;
        pop.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
        pop.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        typeOpened = (await until(() => editorStore.currentTabId === circleKey && editorStore.currentTabId, 10_000, 250)) || editorStore.currentTabId;
        typeSupers = await until(() => {
          const pop2 = document.getElementById("lsp-types"), rows = typeRowsNow();
          const dir = pop2?.querySelector(".lsp-types-dir.on")?.textContent;
          if (dir === "Supertypes" && rows.some(r => r.endsWith(" Shape"))) return rows;
          if (!pop2) shiftAltT(circleKey, "Circle");
          else if (dir !== "Supertypes" && rows.length) pop2.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
          return null;
        }, 60_000, 2500);
        await sleep(1500);
      }
      document.getElementById("lsp-types")?.remove();
    } else {
      typeNotice = await until(() => {
        const t = toasts.find(m => m.startsWith("Type hierarchy:"));
        if (t) return t;
        shiftAltT(main, "greet");
        return null;
      }, 30_000, 3000);
    }
    // 4) Shift+F12 na chamada → a lista de referências (a declaração e a chamada)
    const caretOn = (line: number, word: string) => { if (editorStore.currentTabId !== main) openPath(main); const el = ta()!; const o = offsetOf(line, word); el.focus(); el.setSelectionRange(o, o); return el; };
    const refRows = await until(() => {
      const rows = [...document.querySelectorAll("#lsp-refs .lsp-ref")].map(b => b.textContent ?? "");
      if (rows.length >= 2) return rows;
      caretOn(callLine, callWord).dispatchEvent(new KeyboardEvent("keydown", { key: "F12", shiftKey: true, bubbles: true }));
      return null;
    }, 60_000, 2500);
    document.getElementById("lsp-refs")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    // 5) F2 na chamada → caixa com o nome → escrever o nome novo + Enter → todos os ficheiros
    const newName = lang === "java" ? "sum" : "salute";
    // um F2 de cada vez (o prepareRename pode demorar): dois F2 seguidos abririam duas caixas e a
    // segunda substitui a primeira — escrever-se-ia numa caixa que já não está no ecrã
    let lastF2 = 0;
    const found = await until(() => {
      const input = document.querySelector<HTMLInputElement>("#lsp-rename input");
      if (input) return input;
      if (Date.now() - lastF2 > 8000) {
        lastF2 = Date.now();
        caretOn(callLine, callWord).dispatchEvent(new KeyboardEvent("keydown", { key: "F2", bubbles: true }));
      }
      return null;
    }, 40_000, 500);
    if (found) await sleep(800);
    const box = document.querySelector<HTMLInputElement>("#lsp-rename input"); // a caixa que está no ecrã
    const placeholder = box ? box.value : null;
    if (box) { box.value = newName; box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }
    const renamed = await until(() => Object.keys(files).every(rel => !workspaceStore.files[workspaceStore.root + rel].content.includes(callWord + "(")) && Object.keys(files).some(rel => workspaceStore.files[workspaceStore.root + rel].content.includes(newName + "(")), 60_000, 500);
    flushSave(); await idle();
    const onDisk = renamed ? (await sh("cat", Object.keys(files))).stdout.split(newName + "(").length - 1 : 0;
    // diagnóstico se falhou: o que o servidor responde AGORA ao rename na posição esperada
    let probeRename: unknown = null;
    if (!renamed) {
      const abs = `${R.root}/${main.slice(workspaceStore.root.length)}`, text = workspaceStore.files[main].content, ls = text.split("\n");
      const character = ls[callLine].indexOf(callWord) + 1;
      const inv = (window as unknown as { __TAURI__: { core: { invoke: (c: string, a: unknown) => Promise<unknown> } } }).__TAURI__.core.invoke;
      const res = await inv("lsp_rename", { path: abs, line: callLine, character, newName }).catch(e => `ERR ${e}`);
      probeRename = { cur: editorStore.currentTabId, abs, line: callLine, character, lineText: ls[callLine], res: JSON.stringify(res).slice(0, 300) };
    }
    /* the error the file has on purpose, not just any: a Kotlin file outside a project, on a machine with no kotlinc,
       Gradle or Maven, has no standard library, and the server says that instead */
    const noStdlib = lang === "kotlin" && mainErrors().some(d => /built-in declaration/.test(d.msg));
    const out = {
      server: serverPath,
      diagnostic: diag ? `${diag.line}: ${diag.msg.slice(0, 90)}` : null, gutterErr, diagMs, gutterMs,
      ...(lang === "kotlin" ? { stdlib: !noStdlib } : {}),
      hover: hoverText ? hoverText.replace(/\s+/g, " ").slice(0, 120) : null,
      definition: { jumped: !!jumped, file: defFile, caretLine, expectedLine: defLine },
      completion: { suggestions: suggestions ? suggestions.slice(0, 6) : null, accepted: insertedLine.trim(), completed },
      signature: { first: firstSig, ...(lang === "java" ? { afterComma: secondSig } : {}) },
      codeActions: { titles: actionTitles ? actionTitles.slice(0, 5) : null, ...(lang === "java" ? { applied: actionApplied } : {}) },
      formatting: { from: uglyLine, to: formattedLine },
      symbols: { list: symbolList, filtered, caretLineAfterEnter: symbolJump, expectedLine: lang === "java" ? 2 : 3, outline: outlineRows },
      workspaceSymbols: { query: wsQuery, rows: wsList, landed: wsLanded, expected: { file: wsKey, line: wsLine } },
      typeHierarchy: lang === "java" ? { subtypes: typeSubs, opened: typeOpened, supertypes: typeSupers } : { notice: typeNotice },
      references: refRows ? refRows.map(r => r.replace(/\s+/g, " ").slice(0, 70)) : null,
      rename: { placeholder, to: newName, applied: !!renamed, occurrencesOnDisk: onDisk, ...(probeRename ? { probe: probeRename } : {}) },
      toasts,
    };
    /* what the server answered and the editor did: a `null` in the report is a feature that does not work */
    const bad = Object.entries({
      diagnostic: diag.line === brokenLine + 1 || noStdlib, gutter: gutterErr, hover: !!hoverText?.includes(callWord),
      definition: !!jumped && caretLine === defLine, completion: completed, signature: !!firstSig && (lang !== "java" || !!secondSig),
      codeAction: lang !== "java" || !!actionApplied, formatting: !!formattedLine && formattedLine !== uglyLine,
      symbols: symbolJump === out.symbols.expectedLine, workspaceSymbols: wsLanded?.file === wsKey && wsLanded?.line === wsLine,
      typeHierarchy: lang === "java" ? !!typeSubs && !!typeOpened && !!typeSupers : !!typeNotice, references: !!refRows, rename: !!renamed && onDisk === 2,
    }).filter(([, ok]) => !ok).map(([k]) => k);
    if (bad.length) throw new Error(`${server}: ${bad.join(", ")} — ${JSON.stringify(out)}`);
    return out;
    }
  }
}
