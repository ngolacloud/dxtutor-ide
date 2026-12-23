/* ═════════ dxtutor IDE — feature: Paleta de comandos / Quick Open ═════════
   Feature-folha da reestruturação POR FUNCIONALIDADE. Detém o overlay da paleta
   (Ctrl+P ficheiros · `>` comandos · `:` linha) e o prompt de texto reutilizável
   (novo ficheiro/pasta via `PAL_TEXT`). Migrada de app.ts.

   Estado com dono aqui (ADR-0004, U7j/U7o — era window-backed): a configuração aberta (`PAL`), os itens
   (`PITEMS`, lidos pelo arranque por import), o item seleccionado (`palState.idx`, que o keydown do arranque move
   com as setas) e o último «text» de uma paleta de pergunta (`PAL_TEXT`).

   Do core importa-se o que já é tipado (`$`, `esc`). O restante núcleo dono do
   monólito resolve-se por nome livre via window em runtime — as funções da paleta
   só correm DEPOIS do arranque (cliques/teclas): CMD, FS, short, fIcon, gotoLine,
   openPath, closeMenus — globais dinâmicos do monólito, resolvidos por window em runtime
   (declarados no contrato ambiente de pair.ts; ficheiro já tipado, sem supressão de tipos). */
import { $, esc } from "../core";
import { currentLocale, translator } from "../app/i18n";
import { PALETTE_MESSAGES } from "./palette.messages";
import { FRAME_MESSAGES } from "../app/frame-messages";
import { services } from "../app/services";
import { CMD } from "../app/store/commands";
import { workspaceStore } from "../app/store/workspace";
import { LS } from "../app/store";
import { trText } from "./i18n";
import { arrangeCommands, labelPairs, PALETTE_LIST_MESSAGES, paletteCommands, pushRecent, type PaletteCmd } from "./palette.commands";
import { LABELS_MESSAGES } from "../app/labels-messages";
import { COMMANDS_MESSAGES } from "../app/commands-messages";
/* os comandos cujo rótulo vem de um catálogo: a paleta lê-os e procura-os nas duas línguas */
const PAIRS=labelPairs(LABELS_MESSAGES,COMMANDS_MESSAGES);
/** Os textos deste módulo vêm do catálogo (ADR-0004, U6c). */
const txt = translator(PALETTE_MESSAGES), tl = translator(PALETTE_LIST_MESSAGES);
const tfr = translator(FRAME_MESSAGES);

/* ───── estado (window-backed; o resíduo boot/keydown de app.ts lê por window.*) ───── */
/* o estado da paleta, com dono aqui (ADR-0004, U7o — era PAL/PIDX/PAL_TEXT): a configuração aberta, o item
   seleccionado (o arranque move-o com as setas — `palState.idx`) e o último «text» de uma paleta de pergunta */
let PAL: PalCfg | null = null;
export const palState = { idx: 0 };
/* os itens da paleta: com dono aqui; o arranque lê-os por import (ligação viva — U7j, era PITEMS) */
export let PITEMS: PalItem[] = [];
let PAL_TEXT: (q: string) => void = () => {};

/** Uma linha da paleta: o rótulo, a descrição, a tecla, o ícone, o texto onde também se procura e o que faz. */
export interface PalItem { l: string; d?: string; k?: string; ic?: string; match?: string; group?: string; sec?: string; run: () => void }
export interface PalCfg { ph?: string; verb?: string; items?: PalItem[]; text?: (q: string) => void }
export function palette(pre: string, cfg?: PalCfg){services.menus!.closeMenus();PAL=cfg||null;const inp=$('#pal-in') as HTMLInputElement|null;$('#pal')!.classList.add('show');if(inp){inp.value=pre||'';inp.placeholder=cfg?(cfg.ph||''):txt("hint");}palState.idx=0;palDraw();setTimeout(()=>inp&&inp.focus(),0);}
export function closePal(){$('#pal')!.classList.remove('show');PAL=null;}
/* `match` de um item (a paleta de salto): o texto onde cada palavra da pesquisa também se procura, tal qual — uma
   subsequência de letras num texto comprido apanharia quase tudo */
function words(q: string,s: string){const h=s.toLowerCase();const t=q.toLowerCase().split(/\s+/).filter(Boolean);return t.length>0&&t.every(w=>h.includes(w));}
function fuzzy(q: string,s: string){q=q.toLowerCase();s=s.toLowerCase();let i=0;for(const c of s){if(c===q[i])i++;if(i===q.length)return true;}return!q.length;}
/** Os comandos para a paleta (`palette.commands.ts`); correr um põe-no no topo da próxima vez. */
function commandItems(q: string): PalItem[]{
  const en=currentLocale()==='en',used=LS.get<string[]>('cmdRecent',[]),{recent,rest}=arrangeCommands(q,paletteCommands(CMD,en,s=>trText(s,en),PAIRS),used);
  const item=(c: PaletteCmd,i: number,sec: string): PalItem=>({l:c.title,group:c.group,k:c.key,...(i===0&&recent.length?{sec}:{}),run:()=>{LS.set('cmdRecent',pushRecent(LS.get<string[]>('cmdRecent',[]),c.source));c.run();}});
  return [...recent.map((c,i)=>item(c,i,tl('recent'))),...rest.map((c,i)=>item(c,i,tl('all')))];}
export function palDraw(){const q=($('#pal-in') as HTMLInputElement|null)?.value||'';
  if(PAL){PITEMS=PAL.items?PAL.items.filter(i=>fuzzy(q,i.l)||(!!i.match&&words(q,i.match))):[{l:`${PAL.verb||'Confirmar'}: ${q||'…'}`,run:()=>PAL_TEXT(q)}];}
  else if(q.startsWith('>')){const f=q.slice(1).trim();PITEMS=commandItems(f);}
  else if(q.startsWith(':')){const n=parseInt(q.slice(1))||1;PITEMS=[{l:tfr("goToLineN",{n}),run:()=>services.editor!.gotoLine(n)}];}
  else PITEMS=Object.keys(workspaceStore.files).filter(p=>fuzzy(q,services.workspace!.short(p))).sort((a,b)=>(a.split('/').pop()||'').localeCompare(b.split('/').pop()||'')).map(p=>({l:p.split('/').pop()!,d:services.workspace!.short(p),ic:services.explorer!.fIcon(p),run:()=>services.tabs!.openPath(p)}));
  palState.idx=Math.min(palState.idx,Math.max(0,PITEMS.length-1));
  $('#pal-list')!.innerHTML=PITEMS.length?PITEMS.map((it,i)=>`${it.sec?`<div class="pal-sec">${esc(it.sec)}</div>`:''}<div class="pi${i===palState.idx?' on':''}" data-i="${i}">${it.ic||''}<span>${it.group?`<i>${esc(it.group)}: </i>`:''}${esc(it.l)}</span>${it.d?`<span class="d">${esc(it.d)}</span>`:''}${it.k?`<span class="key">${it.k}</span>`:''}</div>`).join(''):`<div class="pal-empty">${txt("noResults")}</div>`;
  const on=$('#pal-list .on');const to=palState.idx===0?$('#pal-list')!.firstElementChild:on;if(on&&to&&typeof to.scrollIntoView==='function')to.scrollIntoView({block:'nearest'});}
export function palRun(i: number){const it=PITEMS[i];if(!it)return;if(PAL&&PAL.text)PAL_TEXT=PAL.text;closePal();it.run();}

/* ── quem abre a paleta ── (U7p19: já não se publica no window)
   Quem avalia DEPOIS deste módulo (os atalhos, as boas-vindas, os comandos e os menus, o arranque, o painel, o
   Vault, o deploy, o runner, os agentes, as worktrees, o salto e o explorador) importa a `palette`; quem avalia
   ANTES (as pontes do debug, do scm, do Co-Dev, do quadro e do Ops, o scm, a equipa, o quadro, os projectos do
   workspace e as acções da moldura) chama-a no acto pelo registo. */
services.palette = { open: palette };
