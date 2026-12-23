/* ═════════ dxtutor IDE — boot (dados iniciais e barra de actividade) ═════════
   O que resta do primeiro script do protótipo (ADR-0004, U4j1): as entradas da barra de actividade (`ACTS`, `OVERFLOW`), a
   árvore inicial (`TREE`), o painel de contentores do browser e dois listeners. As bases que publicava no window passaram
   a módulos na U7p27 do ADR-0011: `$`, `$$` e `toast` no `core.ts`, os ícones no `app/icons.ts`. */
import { services } from "./app/services";
import type { AppAct } from "./app/ide-globals";
import { translator } from "./app/i18n";
import { INFRA_DESKTOP_MESSAGES } from "./features/infra/ui/desktop-messages";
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
export const ACTS: AppAct[]=[];
// Vistas de plugin (só aparecem se o plugin estiver instalado) — vivem no overflow.
export const OVERFLOW: { l?: string; pane?: string; sep?: number }[]=[];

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

