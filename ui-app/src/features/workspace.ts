/* ═════════ dxtutor IDE — feature: workspace (ADR-0004, U4f) ═════════
   Dona das operações de base sobre os ficheiros da IDE: escrever um ficheiro
   (`writeFile` — cria as pastas na árvore e redesenha pelo `refresh`) e repor o
   workspace vazio (`resetWorkspace`) com um repositório git simulado novo. Vivia no app.ts (@ts-nocheck);
   aqui é tipada, sobre o dono dos ficheiros (`workspaceStore`). O stage é do
   `app/store/git`. O `gitInit` saiu do window na U7p16a:
   vem por import (o `features/scm.ts` avalia antes deste módulo, por isso a ordem não muda). */

import { workspaceStore } from "../app/store/workspace";
import { $ } from "../core";
import { bus } from "../app/bus";
import { editorOverlay } from "../app/editor-overlay";
import { RP } from "../app/store/registry";
import { drawTabs } from "./tabs";
import { services } from "../app/services";
import { badges, hydrate } from "./shell";
import { editorStore } from "../app/store";
import { gitInit, stOf } from "./scm";
import { STAGED } from "../app/store/git";
import { layoutStore } from "../app/store/layout";

/** Escreve (ou cria) o ficheiro `p`; um ficheiro novo abre as pastas até ele na árvore. */
function writeFile(p: string, content: string): void {
  const FS = workspaceStore.files;
  if (FS[p]) FS[p].content = content;
  else {
    FS[p] = { content, orig: null };
    const d = p.split("/");
    d.pop();
    while (d.length) {
      workspaceStore.openDirs.add(d.join("/"));
      d.pop();
    }
  }
  services.workspace!.refresh();
}

/** Repõe o workspace vazio (sem ficheiros nem nada em stage) e um git simulado novo. A app não
 *  traz dados de demonstração (ADR-0006, R1a): os ficheiros chegam da pasta aberta (desktop). */
function resetWorkspace(): void {
  const FS = workspaceStore.files;
  Object.keys(FS).forEach((k) => delete FS[k]);
  STAGED.clear();
  gitInit();
}


/* ───── o refresh global (ADR-0004, U4j5a — era do app.ts) ─────
   O resto do IDE lê-se no acto: os stores por import e as funções pelo registo dos serviços. */
interface RefreshTab { id: string; kind: string; path?: string }
let SIG='';
/** O sinal global «o workspace mudou»: redesenha o explorador (se a árvore mudou), os problemas, os contadores, o
 *  painel lateral activo e o editor, e emite `workspace:changed` no bus. Era do app.ts (ADR-0004, U4j5a); como lá,
 *  usa as versões publicadas do show/paintEd/… (o show da barra de acções, o paintEd com breakpoints). */
function refresh(fromEd?: boolean, force?: boolean): void {const FS=workspaceStore.files,TB=editorStore.tabs as RefreshTab[];const sig=Object.keys(FS).map(p=>p+stOf(p)).join('|');
  TB.filter(t=>t.kind==='file'&&!FS[t.path as string]).forEach(t=>{TB.splice(TB.indexOf(t),1);if(editorStore.currentTabId===t.id)editorStore.currentTabId=null;});
  if(sig!==SIG||force){SIG=sig;services.explorer!.syncTree();services.explorer!.buildExplorer();}
  services.diagnostics!.drawProblems();badges();if(RP[layoutStore.pane]&&layoutStore.pane!=='search')RP[layoutStore.pane]();hydrate();
  if(!fromEd){const t=services.tabs!.tabOf(editorStore.currentTabId);if(!t)services.tabs!.show(TB.length?TB[TB.length-1].id:null);else if(t.kind==='file'){const ta=$('#ed-ta') as HTMLTextAreaElement|null,top=$('#ebody')!.scrollTop;/* o texto passa pela vista das propostas do Co-Dev e o cursor fica onde estava (2026-12-26) */if(ta){if(ta.dataset.path===t.path)editorOverlay.repaint(t.path as string);else services.editor!.paintEd(t.path as string);$('#ebody')!.scrollTop=top;}drawTabs();}else if(t.kind==='diff'||t.kind==='manager'){const top=$('#ebody')!.scrollTop;services.tabs!.show(editorStore.currentTabId);$('#ebody')!.scrollTop=top;}else drawTabs();}
  else if(services.tabs!.tabOf(editorStore.currentTabId)&&services.tabs!.tabOf(editorStore.currentTabId)!.kind==='file')services.editor!.paintEd(services.tabs!.tabOf(editorStore.currentTabId)!.path as string);services.explorer!.drawOutline();
  /* U3c (ADR-0004): o fim do refresh é o sinal «o workspace mudou» — quem reagia
     decorando o refresh (grafo/board, autosave do desktop, sync do PairCode) subscreve */
  bus.emit('workspace:changed',{fromEditor:!!fromEd,force:!!force});}
/* (o resetAll — «Repor protótipo» — saiu na R0 do ADR-0006: esvaziava o FS e o autosave do desktop apagava a pasta aberta) */

/* ───── caminhos do workspace (ADR-0004, U4j3 — eram do app.ts) ─────
   A raiz lógica é constante ('dxtutor/'), como era a const do app.ts. */
const ROOT = workspaceStore.root;
const extOf = (p: string): string => (p.includes('.') ? p.split('.').pop() as string : '').toLowerCase();
const short = (p: string): string => p.replace(ROOT, '');
const norm = (p: string): string => { p = String(p || '').replace(/^\.?\//, ''); return p.startsWith(ROOT) ? p : ROOT + p; };
/** Caminho de um ficheiro do Learning Track (fachada lida pelo learn.ts). */
const LF = (p: string): string => ROOT + 'learn/' + p;
/** As secções do explorador abertas/fechadas (sem dono próprio; lido por nome livre). */
export const SECOPEN: Record<string, boolean> = {};

export { writeFile, resetWorkspace, refresh, extOf, short, norm, LF };
/* os caminhos que a ponte do Co-Dev, a equipa e o Learning Track lêem — avaliam antes (ADR-0004, U7h) */
services.workspace = { norm, LF, writeFile, refresh, extOf, short };
