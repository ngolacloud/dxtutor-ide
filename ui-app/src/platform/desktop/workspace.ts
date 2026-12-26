/* ═════════ dxtutor IDE — desktop: pastas, autosave e o explorador (ADR-0004, U4h1) ═════════
   Abrir/recarregar uma pasta do disco (`openFolder`/`reloadDisk`), marcar o que difere do
   HEAD (`markChanged`), o autosave (`flushSave`, subscrito ao `workspace:changed`), o nome da
   pasta no explorador e o prompt real do terminal; e (installFolderUi) o menu File, a paleta,
   o Ctrl+O e os botões da página de boas-vindas. Eram as secções «folders and autosave» e
   «menus, palette, welcome» do bridge.ts, verbatim. */

import { refresh } from "../../features/workspace";
import { openNewProject } from "../../features/newproject/index";
import { bus } from "../../app/bus";
import { services } from "../../app/services";
import { editorStore } from "../../app/store/editor";
import { loadWorkspace } from "../tauri/workspace";
import type { Workspace } from "./types";
import type { GitOpened } from "../tauri/git";
import { desktopPorts } from "../../app/desktop";
import { registerActions } from "../../app/actions";
import type { Desktop } from "./types";
import type { DesktopContext } from "./context";
import { changedFromDisk, withDiskEol } from "./eol";
import { closeTab, show, tabOf } from "../../features/tabs";
import { workspaceStore } from "../../app/store";
import { TREE } from "../../boot";
import { cwd, echo, newInput } from "../../features/terminal";
import { buildMenubar, type MenuItem } from "../../features/menus";
import { card } from "../../features/codev";
import { COMMITS, GIT, STAGED, gitStore } from "../../app/store/git";
import { CMD, MENUS } from "../../app/store/commands";
import { LS } from "../../app/store/storage";
import { $, toast } from "../../core";
import { translator } from "../../app/i18n";
import { SHELL_MESSAGES } from "../../features/shell.messages";

const menuText = translator(SHELL_MESSAGES);

export function installWorkspace(ctx: DesktopContext): void {
const { R, fsx, gitc, enqueue, escH, isReal, relOf, say } = ctx;
const syncGit = () => ctx.syncGit();
/* ───── folders and autosave ───── */
async function openFolder(path?: string): Promise<boolean> {
  if (!path) path = (await fsx.pickFolder()) ?? undefined;
  if (!path) return false;
  let L: Workspace;
  try { L = await loadWorkspace(path); } catch (e) { R.openError = String(e); toast("Could not open " + path + ": " + e); return false; }
  R.openError = undefined; R.reopenFailed = null;
  R.root = L.root; R.name = L.name; R.cwd = L.root; R.disk = {};
  Object.keys(workspaceStore.files).forEach(k => { if (!k.startsWith(workspaceStore.root + "learn/")) delete workspaceStore.files[k]; });
  L.files.forEach(f => { workspaceStore.files[workspaceStore.root + f.path] = { content: f.content, orig: f.content }; R.disk[f.path] = f.content; });
  /* fecha os separadores da pasta anterior (o antigo global TABS estava sempre vazio: não fechava nada) */
  try { editorStore.tabs.filter(t => t.kind === "file" || t.path).map(t => t.id).forEach(id => closeTab(id)); } catch { /* sem tabs */ }
  STAGED.clear(); workspaceStore.openDirs.clear(); workspaceStore.openDirs.add("dxtutor"); cwd.set([R.name!]);
  const opened = await gitc.opened(R.root!).catch(() => null);
  R.git = !!opened;
  if (opened) { R.prefix = opened.prefix; await markChanged(opened); await syncGit(); }
  else { Object.assign(GIT, { c: {}, order: [], refs: {}, trees: {}, base: {}, tags: {} }); COMMITS.length = 0; gitStore.branch = "no git"; }
  try { const l = $("#st-branch-l"); if (l) l.textContent = gitStore.branch; } catch { /* sem status bar */ }
  LS.set("dx-last-folder", R.root);
  const rec = (LS.get("dx-recent", []) as string[]).filter(p => p !== R.root);
  rec.unshift(R.root);
  LS.set("dx-recent", rec.slice(0, 8));
  document.title = `${R.name} — dxtutor IDE`;
  refresh(false, true);
  try { termBanner(); } catch { /* sem terminal */ }
  say(`opened ${R.root} · ${L.files.length} files${L.skipped ? ` · ${L.skipped} skipped (binary, large or ignored)` : ""}${L.ignoredDirs ? ` · ${L.ignoredDirs} git-ignored folder(s) not loaded` : ""}${L.truncated ? " · load limit reached (4000 files or 48 MB)" : ""}`);
  toast(menuText(R.git ? "openedGit" : "openedNoGit", { name: R.name, n: L.files.length, branch: gitStore.branch }));
  document.dispatchEvent(new CustomEvent("dx:workspace", { detail: { root: R.root } }));
  if (!R.git) { try { card(menuText("noGitWho"), `<p>${escH(menuText("noGit", { name: R.name }))}</p><button class="mini pri" data-action="desktop:gitInit">${menuText("noGitInit")}</button>`); } catch { /* sem chat */ } }
  return true;
}
async function reloadDisk(): Promise<void> {
  if (!R.root) return;
  const L: Workspace = await loadWorkspace(R.root);
  const keep: Record<string, typeof workspaceStore.files[string]> = {};
  Object.keys(workspaceStore.files).forEach(k => { if (!isReal(k) || k.startsWith(workspaceStore.root + "learn/")) keep[k] = workspaceStore.files[k]; });
  Object.keys(workspaceStore.files).forEach(k => delete workspaceStore.files[k]);
  Object.assign(workspaceStore.files, keep);
  R.disk = {};
  L.files.forEach(f => { workspaceStore.files[workspaceStore.root + f.path] = { content: f.content, orig: f.content }; R.disk[f.path] = f.content; });
  try { editorStore.tabs.filter(t => t.path && !workspaceStore.files[t.path]).map(t => t.id).forEach(id => closeTab(id)); } catch { /* sem tabs */ }
  if (R.git) await markChanged();
  refresh(false, true);
  try {
    const t = tabOf(editorStore.currentTabId);
    /* the file on screen was already updated in place by the refresh: building the editor again put it at the top and
       lost the caret, so Co-Dev's writing went out of sight for a moment (2026-12-26) */
    if (t?.kind === "file" && ($("#ed-ta") as HTMLElement | null)?.dataset.path === t.path) services.editor!.stPos();
    else if (t && t.path) {
      const body = $("#ebody") as HTMLElement, top = body.scrollTop;
      show(editorStore.currentTabId);
      body.scrollTop = top;
    }
  } catch { /* sem tab activa */ }
}
/* files that differ from HEAD keep HEAD as their "orig", so the SCM view and diffs are real.
   ADR-0012: the status and the HEAD texts come from the backend (`git_opened`, `git_head_texts`: one
   `git cat-file --batch`), no longer from `git` run through the `exec`. */
async function markChanged(known?: GitOpened): Promise<void> {
  if (!R.root) return;
  const opened = known ?? await gitc.opened(R.root).catch(() => null);
  if (!opened) return;
  /* os ficheiros cujo HEAD é preciso: os alterados (o `orig`) e os apagados (voltam ao FS para o diff) */
  const need: { k: string; p: string; deleted: boolean }[] = [];
  for (const { xy, path: p } of opened.entries) {
    const k = workspaceStore.root + p;
    if (xy === "??") { if (workspaceStore.files[k]) workspaceStore.files[k].orig = null; continue; }
    if (!workspaceStore.files[k]) { if (xy.includes("D")) need.push({ k, p, deleted: true }); continue; }
    need.push({ k, p, deleted: false });
  }
  const heads = need.length ? await gitc.headTexts(R.root, need.map(n => n.p)).catch(() => null) : [];
  for (let j = 0; j < need.length; j++) {
    const { k, deleted } = need[j];
    const head = heads ? heads[j] ?? null : null;
    if (deleted) { if (head !== null) workspaceStore.files[k] = { content: head, orig: head, _deleted: 1 } as unknown as typeof workspaceStore.files[string]; }
    else workspaceStore.files[k].orig = head;
  }
  Object.keys(workspaceStore.files).forEach(k => { if ((workspaceStore.files[k] as { _deleted?: number })._deleted) { delete workspaceStore.files[k]; } });
}
let saveT: number | undefined;
function flushSave(): void {
  clearTimeout(saveT); saveT = undefined;
  if (!R.root) return;
  const seen = new Set<string>(), w: [string, string][] = [], d: string[] = [];
  Object.keys(workspaceStore.files).forEach(k => {
    if (!k.startsWith(workspaceStore.root)) return;
    const r = relOf(k);
    if (k.startsWith(workspaceStore.root + "learn/") && !(r in R.disk)) return;
    seen.add(r);
    // RF-E06: a CRLF file stays CRLF (the editor's textarea gives LF); line endings alone are no change
    if (changedFromDisk(R.disk[r], workspaceStore.files[k].content)) { const c = withDiskEol(R.disk[r], workspaceStore.files[k].content); w.push([r, c]); R.disk[r] = c; }
  });
  /* Rede de segurança (ADR-0006, R0): um FS esvaziado por inteiro (estado reposto, simulação a
     limpar o workspace…) não é «o utilizador apagou tudo». Nesse caso não se apaga nada no
     disco: relê-se a pasta. Apagar ficheiros um a um (até ao último) continua a funcionar. */
  if (!seen.size && Object.keys(R.disk).length > 1) {
    console.warn("flushSave: o workspace em memória ficou vazio — não apago a pasta no disco; a reler");
    void reloadDisk();
    return;
  }
  Object.keys(R.disk).forEach(r => { if (!seen.has(r)) { d.push(r); delete R.disk[r]; } });
  if (!w.length && !d.length) return;
  const root = R.root;
  enqueue(async () => {
    for (const [rel, content] of w) await fsx.writeFile(root, rel, content);
    for (const rel of d) await fsx.deleteFile(root, rel);
    document.dispatchEvent(new CustomEvent("dx:saved", { detail: { root, files: w.map(x => x[0]).concat(d) } }));
  });
}
/* U3c: autosave do desktop a cada mudança do workspace (antes: decorava o refresh) */
bus.on("workspace:changed", () => {
  if (R.root) { clearTimeout(saveT); saveT = window.setTimeout(flushSave, 350); }
});
window.addEventListener("beforeunload", () => flushSave());

/* explorer shows the opened folder by its own name; terminal prompt shows the real user and host */
/* a raiz do explorador com o nome da pasta: porta `desktopPorts.explorer` (U4h5b; antes reatribuía o syncTree) */
desktopPorts.explorer = { syncTree(_syncTree) {
  _syncTree();
  if (R.root || R.remote) { const r = TREE.projects.children.dxtutor || { dir: 1, children: {}, dpath: "dxtutor" }; TREE.projects.children = {}; TREE.projects.children[R.name!] = r; }
} };
/* o prompt real (utilizador/host/cwd/ramo) passou para a porta do terminal (platform/desktop/terminal.ts, U4h3) */
function termBanner(): void {
  const t = $("#term");
  if (!t) return;
  t.innerHTML = "";
  echo(`<span class="ac">${escH(R.info.os === "windows" ? "cmd" : "sh")}</span> <span class="dim">· real shell in</span> ${escH(R.root)} <span class="dim">· Ctrl+C stops · clear</span>`);
  newInput(true);
}
ctx.openFolder = openFolder; ctx.reloadDisk = reloadDisk; ctx.markChanged = markChanged; ctx.flushSave = flushSave;
}

export function installFolderUi(ctx: DesktopContext): void {
const { R, idle } = ctx;
const openFolder = (p?: string) => ctx.openFolder(p);
const flushSave = () => ctx.flushSave();
/* ───── menus e paleta (as boas-vindas são da feature `welcome` desde a r23 F6) ───── */
R.open = p => openFolder(p);
const closeFolder = () => { flushSave(); void idle().then(() => { LS.set("dx-last-folder", ""); location.reload(); }); };
R.close = closeFolder;
function fileItems(): MenuItem[] {
  const rec = LS.get("dx-recent", []) as string[];
  return [
    { l: menuText("newProject"), act: () => openNewProject() },
    { l: menuText("openFolder"), k: "Ctrl+O", act: () => openFolder() },
    { l: menuText("recentFolders"), sub: rec.length ? rec.map(p => ({ l: p, act: () => openFolder(p) })) : [{ l: menuText("noRecent") }] },
    { l: menuText("closeFolder"), act: closeFolder },
    { sep: true },
  ];
}
const fm = MENUS.find(m => m.t === "File");
if (fm) {
  const ds = Object.getOwnPropertyDescriptor(fm, "items")!, g = () => ds.get ? ds.get.call(fm) : ds.value;
  Object.defineProperty(fm, "items", { configurable: true, get: () => fileItems().concat(g()) });
  try { $("#menubar")!.innerHTML = ""; buildMenubar(); } catch { /* menubar ainda não montada */ }
}
CMD.unshift(["File: New Project…", "", () => openNewProject()], ["File: Open Folder…", "Ctrl+O", () => openFolder()], ["File: Close Folder", "", closeFolder]);
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === "o" || e.key === "O")) { e.preventDefault(); void openFolder(); }
}, true);
/* as boas-vindas (Open Folder…, Recent, Clone) são da feature `welcome` desde a r23 F6: lê o `DXR` e o `dx-recent` pela ponte */
}

const DX = (): Desktop => window.DXR as unknown as Desktop;
/* os botões que o desktop acrescenta chamam o `DXR` no acto (eram `onclick="DXR.…"` inline — ADR-0004, U5c) */
registerActions({
  "desktop:gitInit": { click: () => void DX().gitInit!() },
});
