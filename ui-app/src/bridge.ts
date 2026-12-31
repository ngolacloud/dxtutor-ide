/* ═════════ dxtutor IDE — desktop bridge (Tauri) ═════════
   No browser não faz nada; dentro da app desktop troca as partes simuladas pelas reais:
   pastas no disco, autosave, um terminal real, git real, modelos reais, docker/podman
   compose e kubectl.

   ADR-0004, U4h1: o bridge.ts é a COMPOSIÇÃO desktop. A parte desktop de cada área vive em
   platform/desktop/ (contexto partilhado + um módulo por área); aqui cria-se o contexto, os
   módulos instalam-se pela ordem das antigas secções (a mesma ordem de efeitos no eval) e
   corre o arranque. Avalia depois do startup (a app já arrancou) e antes do pair.ts. */

export {};
import { services } from "./app/services";
import { show, tabOf } from "./features/tabs";
import "./platform/desktop/types";
import { createDesktopContext } from "./platform/desktop/context";
import { installTerminal } from "./platform/desktop/terminal";
import { installWorkspace, installFolderUi } from "./platform/desktop/workspace";
import { installGit } from "./platform/desktop/git";
import { installLlm } from "./platform/desktop/llm";
import { installAgentTasks } from "./platform/desktop/agent-tasks";
import { installInfra } from "./platform/desktop/infra";
import { installExt } from "./platform/desktop/ext";
import { installRemote } from "./platform/desktop/remote";
import { installZoom } from "./platform/desktop/zoom";
import { mountBuildBadge } from "./app/build-info";
import { updateAgentUI } from "./features/codev";
import { currentLocale } from "./app/i18n";
import { LS } from "./app/store/storage";
import { editorStore } from "./app/store/editor";

(() => {
if (!window.__TAURI__ || !window.__TAURI__.core) return;
const ctx = createDesktopContext();
const { R, app, sh, gitc } = ctx;
installTerminal(ctx);
installWorkspace(ctx);
installGit(ctx);
installLlm(ctx);
installAgentTasks(ctx);
installInfra(ctx);
installRemote(ctx);
/* (installDemos saiu: o Sprint corre com o agente real também com pasta aberta — ADR-0006, R3a) */
installExt();
installFolderUi(ctx);
installZoom();

/* ───── start ───── */
void (async () => {
  await app.setLanguage(currentLocale()).catch(() => undefined); // first: what the backend answers next is already in it
  R.info = await app.info();
  if (R.info.version) mountBuildBadge(R.info.version);
  try {
    R.user = (await sh("whoami", [], { cwd: R.info.home })).stdout.trim().split(/[\\/]/).pop();
    R.host = (await sh("hostname", [], { cwd: R.info.home })).stdout.trim().split(".")[0];
  } catch { /* sem shell */ }
  /* a identidade git (a que assina os commits) para o pane Conta (ADR-0006, R2e1) */
  try {
    const id = await gitc.identity(null);
    R.gitName = id.name || undefined;
    R.gitEmail = id.email || undefined;
  } catch { /* sem git */ }
  await ctx.loadKeys();
  try { updateAgentUI(); } catch { /* painel ainda não montado */ }
  const last = LS.get("dx-last-folder", "") as string;
  const start = R.info.openAtStart || last;
  if (start && !(await ctx.openFolder(start)) && start === last && !R.info.openAtStart) {
    /* the folder of the last session is gone (moved, deleted, a temporary folder): a toast is easy to miss and the
       app would go on with no folder open, so the Welcome page says it and offers a way on; it is not retried */
    R.reopenFailed = { path: start, error: R.openError || "" };
    LS.set("dx-last-folder", "");
    document.dispatchEvent(new CustomEvent("dx:reopen-failed", { detail: R.reopenFailed }));
  }
  /* o Explorer desenhou-se antes de haver desktop: sem pasta, volta a desenhar-se para ter o «Open Folder…» */
  if (!R.root) services.explorer?.buildExplorer();
  try { if (tabOf("welcome") && editorStore.currentTabId === "welcome") show("welcome"); } catch { /* sem tab welcome */ }
  /* P2: o auto-teste (85 KB) só se carrega quando é pedido (DXTUTOR_SELFTEST): um chunk à parte, fora do arranque */
  if (R.info.selftest && !R.info.pairtest) void import("./platform/desktop/selftest").then(m => m.selftest(ctx));
  R.ready = true;
})();
})();
