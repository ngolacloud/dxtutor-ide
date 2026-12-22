/* ═════════ dxtutor IDE — boot (dados iniciais e barra de actividade) ═════════
   O que resta do primeiro script do protótipo (ADR-0004, U4j1): as entradas da barra de actividade (`ACTS`, `OVERFLOW`), a
   árvore inicial (`TREE`), o painel de contentores do browser e dois listeners. As bases que publicava no window passaram
   a módulos na U7p27 do ADR-0011: `$`, `$$` e `toast` no `core.ts`, os ícones no `app/icons.ts`. */
import { services } from "./app/services";
import type { AppAct } from "./app/ide-globals";
import { translator } from "./app/i18n";
import { INFRA_DESKTOP_MESSAGES } from "./features/infra/ui/desktop-messages";
import { MENUS } from "./app/store/commands";
import { $, svg } from "./core";

declare global {
  /* o String.replaceAll existe em runtime (ES2021, webview e browsers suportados) mas a lib
     do projecto é ES2020; declara-se só a assinatura que o buildDocker usa */
  interface String { replaceAll(searchValue: string, replaceValue: string): string }
}

/* da barra do assistente: só este módulo o lê (U7o) */
const activeTab: string | null = null;

/* o relógio da barra de estado (tick) saiu (ADR-0004, U4g7): o v5 já o substituía por uma função vazia desde a camada «less noise», por isso nunca corria na app. */

/* ═════════ ACTIVITY BAR ═════════ */
// Activity bar NATIVA (VS Code core) + o Assistant próprio do dxtutor.
// Ícones contribuídos por plugins NÃO entram aqui — vão para o overflow "…".
export const ACTS: AppAct[]=[
  {ic:'explorer',pane:'explorer',title:'Explorer'},
  {ic:'search',pane:'search',title:'Search'},
  {ic:'scm',pane:'scm',title:'Source Control',badge:'3'},
  {ic:'run',pane:'run',title:'Run and Debug'},
  {ic:'test',pane:'test',title:'Testing'},
  {ic:'ext',pane:'ext',title:'Extensions',badge:'2'},
  {ic:'sparkle',pane:'assistant',title:'Assistant (dxtutor)',accBadge:1},
  {ic:'dots',overflow:1,title:'Additional Views…',spacer:1},
  {ic:'account',pane:'account',title:'Accounts'},
  {ic:'settings',pane:'settings',title:'Settings'},
];
// Vistas de plugin (só aparecem se o plugin estiver instalado) — vivem no overflow.
export const OVERFLOW: { l?: string; pane?: string; sep?: number }[]=[
  {l:'Remote Explorer',pane:'remote'},{l:'Containers',pane:'containers'},{l:'GitLens'},{l:'Python'},{l:'Launchpad'},
  {sep:1},
  {l:'Colab'},{l:'Cloud Code'},{l:'Google Cloud Data Agent Kit'},{l:'Firebase SQL Connect'},{l:'Kubernetes'},{l:'Makefile'},{l:'Prisma'},{l:'Ansible'},{l:'SonarQube Setup'},{l:'Trunk'},
];

/* ═════════ MENUS ═════════ */
MENUS.push(
  {t:'File',items:[{l:'New Text File',k:'Ctrl+N'},{l:'New File…',k:'Ctrl+Alt+N'},{l:'New Window',k:'Ctrl+Shift+N'},{sep:1},{l:'Open File…',k:'Ctrl+O'},{l:'Open Folder…'},{l:'Open Recent',sub:[{l:'Clear Recently Opened'}]},{sep:1},{l:'Save',k:'Ctrl+S'},{l:'Save As…',k:'Ctrl+Shift+S'},{l:'Save All'},{sep:1},{l:'Preferences',sub:[{l:'Settings',k:'Ctrl+,'},{l:'Keyboard Shortcuts'},{l:'Color Theme',sub:[{l:'Grafite laranja',on:1},{l:'Slate índigo'},{l:'Papel claro'}]},{l:'Extensions'}]},{sep:1},{l:'Exit',k:'Ctrl+Q'}]},
  {t:'Edit',items:[{l:'Undo',k:'Ctrl+Z'},{l:'Redo',k:'Ctrl+Y'},{sep:1},{l:'Cut',k:'Ctrl+X'},{l:'Copy',k:'Ctrl+C'},{l:'Paste',k:'Ctrl+V'},{sep:1},{l:'Find',k:'Ctrl+F'},{l:'Replace',k:'Ctrl+H'},{l:'Find in Files',k:'Ctrl+Shift+F'}]},
  {t:'Selection',items:[{l:'Select All',k:'Ctrl+A'},{l:'Expand Selection',k:'Shift+Alt+→'},{sep:1},{l:'Add Cursor Above',k:'Ctrl+Alt+↑'},{l:'Add Cursor Below',k:'Ctrl+Alt+↓'},{l:'Select All Occurrences',k:'Ctrl+Shift+L'},{sep:1},{l:'Column Selection Mode'}]},
  {t:'View',items:[{l:'Command Palette…',k:'Ctrl+Shift+P'},{l:'Open View…'},{sep:1},{l:'Appearance',sub:[{l:'Full Screen',k:'F11'},{l:'Zen Mode',k:'Ctrl+K Z'},{sep:1},{l:'Menu Bar',on:1},{l:'Status Bar',on:1},{l:'Activity Bar',on:1}]},{l:'Editor Layout',sub:[{l:'Split Up'},{l:'Split Down'},{l:'Split Right'},{sep:1},{l:'Single'},{l:'Two Columns'}]},{sep:1},{l:'Explorer',k:'Ctrl+Shift+E',on:1},{l:'Search',k:'Ctrl+Shift+F'},{l:'Source Control',k:'Ctrl+Shift+G'},{sep:1},{l:'Terminal',k:'Ctrl+`',on:1},{l:'Problems',k:'Ctrl+Shift+M'},{l:'Assistant',k:'Ctrl+Shift+A',on:1}]},
  {t:'Go',items:[{l:'Back',k:'Alt+←'},{l:'Forward',k:'Alt+→'},{sep:1},{l:'Go to File…',k:'Ctrl+P'},{l:'Go to Symbol…',k:'Ctrl+Shift+O'},{l:'Go to Line…',k:'Ctrl+G'},{sep:1},{l:'Go to Definition',k:'F12'},{l:'Go to References',k:'Shift+F12'}]},
  {t:'Run',items:[{l:'Start Debugging',k:'F5'},{l:'Run Without Debugging',k:'Ctrl+F5'},{l:'Stop',k:'Shift+F5'},{sep:1},{l:'Toggle Breakpoint',k:'F9'},{sep:1},{l:'Run Project…'},{l:'Run Tests'}]},
  {t:'Terminal',items:[{l:'New Terminal',k:'Ctrl+Shift+`'},{l:'Split Terminal',k:'Ctrl+Shift+5'},{sep:1},{l:'Run Task…'},{l:'Run Build Task…',k:'Ctrl+Shift+B'},{sep:1},{l:'Clear'}]},
  {t:'Help',items:[{l:'Welcome'},{l:'Documentation'},{l:'Show All Commands',k:'Ctrl+Shift+P'},{sep:1},{l:'About dxtutor IDE'}]},
);
/* fecha os menus a cada clique — registado aqui (primeiro, como sempre) mas resolvido na hora: o
   closeMenus é da features/menus.ts, que avalia depois (ADR-0004, U4d2) */
document.addEventListener('click',()=>services.menus!.closeMenus());

/* ═════════ EXPLORER (tree + sections) ═════════ */
/* a árvore nasce vazia: o syncTree (features/explorer.ts) preenche-a com a pasta aberta (ADR-0006, R1a) */
/* lidos por import (ADR-0004, U7j — eram window.ACTS/OVERFLOW/TREE) */
/** Um nó da árvore do explorador: uma pasta (`dir`, `children`, `dpath` no desktop) ou um ficheiro (`path`). */
export interface TreeNode { dir?: number; open?: number | boolean; git?: string; path?: string; dpath?: string; children?: Record<string, TreeNode> }
export const TREE: { projects: { dir?: number; open?: number; children: Record<string, TreeNode> } }={projects:{dir:1,open:1,children:{}}};

/* o editor de demonstração v1 (DOCS, renderTabs/renderDocs/renderMinimap, agentShell, welcome) saiu: as
   features tabs/editor/codev são as donas (ADR-0006, R1a). Fica o atalho de teclado dos controlos de execução. */
document.addEventListener('keydown',e=>{if(/^(input|textarea)$/i.test((e.target as HTMLElement).tagName))return;
  const open=getComputedStyle(document.body).getPropertyValue('--agent-w').trim()!=='0px'||(activeTab==='Assistant');if(!open)return;
  const rc=$('#ag-runctl');if(e.key==='Escape'){services.codev!.agCtl('esc');return;}if(rc&&rc.classList.contains('hidden'))return;
  const m: Record<string, string>={p:'pause',x:'stop',d:'details'};if(m[e.key]){e.preventDefault();services.codev!.agCtl(m[e.key]);}});
const wireSections = function(scope: ParentNode): void {scope.querySelectorAll<HTMLElement>('.sec-hd').forEach(h=>{h.onclick=()=>{h.classList.toggle('open');const b=h.nextElementSibling;if(b&&b.classList.contains('sec-body'))b.classList.toggle('show');};});}
export function buildDocker(){const pane=$('#pane-containers')!;pane.innerHTML=pane.innerHTML.replaceAll('{chev}',svg('chev'));
  /* sem dados inventados (ADR-0006, R1a): no desktop, o pane lista os contentores e as imagens reais do
     runtime ligado (platform/desktop/infra.ts regista o RP.containers — R5a); no browser não há runtime */
  /* #dk-containers está no TR_SKIP (os nomes dos contentores não se traduzem): o texto vem já na língua da interface */
  $('#dk-containers')!.innerHTML=`<div class="sec-empty">${translator(INFRA_DESKTOP_MESSAGES)('containersNote')}</div>`;
  $('#dk-images')!.innerHTML='';
  wireSections(pane);services.shell!.hydrate();}

/* ═════════ RESIZE ═════════ */

