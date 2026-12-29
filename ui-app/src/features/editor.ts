/* ═════════ dxtutor IDE — feature: Editor (vista de edição de ficheiros + barra de estado) ═════════
   Feature-folha da reestruturação por funcionalidade. Detém o subsistema EDITOR que
   vivia no monólito `app.ts` (secção `/* editor de ficheiros *\/`): o corpo do renderer
   da tab `file` (agora `renderFileView(t,host)`: textarea/gutter/realce, liga
   oninput→paintEd+refresh, onkeydown Tab, onkeyup/onclick/onfocus→stPos), o pintor
   `paintEd` (gutter + realce `hlLine` + minimapa a partir de `diagnostics`), e os
   ajudantes da barra de estado `gotoLine`/`stPos`/`stLang`/`edCmd`/`selText`.

   Fronteira: a feature é DONA destas sete peças e já não publica nada no `window` (ADR-0011, U7p14). Quem avalia
   antes dela (workspace, separadores, paleta, explorador) e as pontes lêem `paintEd`/`gotoLine`/`stPos`/`selText`
   pelo registo `services.editor`, no acto; os outros importam-nas.

   Decorador: app.ts envolve `stLang` com `blame` (secção v3). Como `stLang` passa a ser
   `window.stLang`, essa reatribuição fica window-backed e envolve a função da feature.

   Mecânica (igual às migrações anteriores): a feature avalia ANTES de `app.ts`
   (ordem do index.html) e publica tudo no `window` no eval. Nada é lido ansiosamente —
   `FS`/`extOf`/`diagnostics`/`hlLine`/`tabOf`/`cur`/`short`/`refresh` só são
   tocados DENTRO das funções, chamadas depois do arranque, e resolvem no escopo GLOBAL
   em runtime. Do core importa-se só o que é dono de lá (`$`, `toast`). */

import { detectIndent } from "./lsp/domain/safe-format";
import { $, esc, toast, rel } from "../core";
import { blockStarts, hlLine } from "./syntax";
import { bus } from "../app/bus";
import { VIEW } from "../app/store/registry";
import { editorOverlay, type OverlayView } from "../app/editor-overlay";
import { lineAnnotation } from "../app/line-annotation";
import { lineLens } from "../app/line-lens";
import { inlineValues } from "../app/inline-values";
import { codevUndo } from "../app/codev-undo";
import { makeEditHistory, type Sel } from "../app/edit-history";
import { authorOf, stOf, openGraph } from "./scm";
import { dbgBreaks, dbgCurrent } from "./debug";
import { services } from "../app/services";
import { languageFor } from "./lsp/domain/registry";
import { fallbackHighlighter, fallbackCopy } from "./lsp/fallback";
import { autoEditKey } from "./editing/ui/keys";
import { applyDrawnStyles } from "../app/drawn-styles";
import { GIT } from "../app/store/git";
import { editorStore } from "../app/store/editor";
import { workspaceStore } from "../app/store/workspace";
import { translator } from "../app/i18n";
import { EDITOR_MESSAGES } from "./editor.messages";

const txt = translator(EDITOR_MESSAGES);

/* ───── overlay (RF-CODEV-STREAM §8): live Co-Dev hunks drawn over the file ─────
   With an overlay view, the textarea shows the view's text (the file plus the proposed
   lines) and each edit goes back to the real file through the overlay; an edit on the
   proposed lines is refused. Without one, nothing changes. */
const VIEWS = new Map<string, OverlayView | null>();
function syncView(p: string): string { const f = workspaceStore.files[p], ov = editorOverlay.get(), v = ov ? ov.view(p, f.content) : null; VIEWS.set(p, v); return v ? v.text : f.content; }
/** Replaces the textarea text keeping the caret where it was relative to the unchanged text. */
function setKeepingCaret(ta: HTMLTextAreaElement, next: string): void {
  const prev = ta.value; if (prev === next) return;
  const pos = ta.selectionStart; let a = 0; while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
  ta.value = next; const at = pos <= a ? pos : Math.max(a, pos + next.length - prev.length); ta.setSelectionRange(at, at);
}
/* the Learning Track's exercise uses the same textarea: it asks for the text and maps its edits through here */
editorOverlay.onTextView({
  text: (p) => (workspaceStore.files[p] ? syncView(p) : ''),
  edit: (p, ta) => {
    const f = workspaceStore.files[p], v = VIEWS.get(p), ov = editorOverlay.get();
    if (!f) return null;
    if (!v || !ov) return ta.value;
    const real = ov.edit(p, v, ta.value, f.content);
    if (real === null) { const pos = Math.max(0, ta.selectionStart - 1); ta.value = v.text; ta.setSelectionRange(Math.min(pos, v.text.length), Math.min(pos, v.text.length)); toast(txt("proposalLines")); return null; }
    f.content = real; setKeepingCaret(ta, syncView(p)); return real;
  },
});
editorOverlay.onRepaint((p) => { const ta = $('#ed-ta') as HTMLTextAreaElement | null; if (!ta || ta.dataset.path !== p || !workspaceStore.files[p]) return; setKeepingCaret(ta, syncView(p)); paintEdFull(p); });

/* ───── anular e refazer (2026-12-01): o histórico de cada ficheiro (app/edit-history.ts) ─────
   O texto do FICHEIRO é o que se guarda (com uma proposta do Co-Dev à vista, a textarea mostra outro). Cada `input`
   guarda a escrita com a selecção de antes e de depois; cada pintura apanha o que mudou por outro caminho. */
export const editHistory = makeEditHistory();
/** a selecção antes da tecla que vai mudar o texto (o `input` só chega depois) */
let selBefore: Sel | null = null;
/** anula (ou refaz) o último passo do ficheiro aberto; false se não havia nada */
function undoRedo(redo: boolean): boolean {
  const ta = $('#ed-ta') as (HTMLTextAreaElement & { _t?: ReturnType<typeof setTimeout> }) | null, p = ta?.dataset.path;
  if (!ta || !p || !workspaceStore.files[p]) return false;
  const f = workspaceStore.files[p], r = redo ? editHistory.redo(p, f.content) : editHistory.undo(p, f.content);
  if (!r) { toast(redo ? 'Nada para refazer' : 'Nada para anular'); return false; }
  f.content = r.text; ta.value = syncView(p);
  /* com uma proposta à vista as posições do ficheiro não são as da textarea: o cursor fica onde estava */
  if (!VIEWS.get(p)) { ta.setSelectionRange(Math.min(r.sel[0], ta.value.length), Math.min(r.sel[1], ta.value.length)); revealCaret(ta); }
  paintEdFull(p); clearTimeout(ta._t); ta._t = setTimeout(() => services.workspace!.refresh(true), 180); stPos();
  return true;
}
/** põe a linha do cursor à vista (o scroll é o do #ebody: a textarea tem a altura do texto) */
function revealCaret(ta: HTMLTextAreaElement): void {
  const sc = $('#ebody') as HTMLElement | null; if (!sc || !sc.clientHeight) return;
  const y = (ta.value.slice(0, ta.selectionStart).split('\n').length - 1) * LINE_PX;
  if (y < sc.scrollTop) sc.scrollTop = Math.max(0, y - 90); else if (y + LINE_PX > sc.scrollTop + sc.clientHeight) sc.scrollTop = y - sc.clientHeight + 90;
}

/* ───── corpo do renderer da tab `file` (era VIEW.file no monólito) ───── */
/** O ficheiro `p` de AGORA. A releitura do disco troca os objectos do store sem reconstruir o editor: um ouvinte que
 *  guardasse o objecto da abertura escrevia num que já ninguém lê, e a edição perdia-se (2026-12-26). */
const liveFile=(p:string):{content:string}=>({get content(){return workspaceStore.files[p]?.content??'';},set content(v:string){const f=workspaceStore.files[p];if(f)f.content=v;}});
function renderFileView(t:{path:string},host:HTMLElement){const f=liveFile(t.path);host.innerHTML=`<div class="ed"><div class="ed-gut" id="ed-gut"></div><div class="ed-wrap"><div class="ed-hl" id="ed-hl"></div><textarea id="ed-ta" class="ed-ta" spellcheck="false" wrap="off" autocomplete="off" autocapitalize="off"></textarea></div></div>`;
  const ta=$('#ed-ta') as (HTMLTextAreaElement & { _t?: ReturnType<typeof setTimeout> })|null;if(!ta)return;ta.dataset.path=t.path;ta.value=syncView(t.path);editHistory.observe(t.path,f.content);paintEd(t.path);
  ta.addEventListener('beforeinput',()=>{selBefore=[ta.selectionStart,ta.selectionEnd];});
  ta.oninput=()=>{codevUndo.forget(t.path);const v=VIEWS.get(t.path),ov=editorOverlay.get();
    if(v&&ov){const real=ov.edit(t.path,v,ta.value,f.content);
      if(real===null){const pos=Math.max(0,ta.selectionStart-1);ta.value=v.text;ta.setSelectionRange(Math.min(pos,v.text.length),Math.min(pos,v.text.length));toast(txt("proposalLines"));return;}
      f.content=real;setKeepingCaret(ta,syncView(t.path));}
    else f.content=ta.value;
    editHistory.observe(t.path,f.content,v?{typing:true}:{before:selBefore??undefined,after:[ta.selectionStart,ta.selectionEnd],typing:true});selBefore=null;
    /* bug 8 (RF-S03): the full painter — the base one left out breakpoints, the debugger line, the inline values and diagnostics */
    paintEdFull(t.path);clearTimeout(ta._t);ta._t=setTimeout(()=>services.workspace!.refresh(true),180);};
  ta.onkeydown=e=>{
    /* RF-E07: Ctrl+Z right after a Co-Dev block (nothing typed since) puts back the text from before it */
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='z'){e.preventDefault();const prev=codevUndo.take(t.path);if(prev!==null){f.content=prev;ta.value=syncView(t.path);editHistory.observe(t.path,f.content);paintEd(t.path);services.workspace!.refresh(true);toast('Desfeito o último bloco do Co-Dev');return;}undoRedo(false);return;}
    /* refazer: Ctrl+Shift+Z ou Ctrl+Y (o WebKitGTK não os liga sozinho) */
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&((e.shiftKey&&e.key.toLowerCase()==='z')||(!e.shiftKey&&e.key.toLowerCase()==='y'))){e.preventDefault();undoRedo(true);return;}
    /* Fase 4: snippets e toggle de comentário das extensões VS Code instaladas (feature `ext`). */
    if(e.key==='Tab'&&!e.shiftKey&&services.ext?.snippet(ta,t.path)){e.preventDefault();ta.oninput?.(new InputEvent('input'));return;}
    if((e.ctrlKey||e.metaKey)&&e.key==='/'&&services.ext?.toggleComment(ta,t.path)){e.preventDefault();ta.oninput?.(new InputEvent('input'));return;}
    /* LSP P5: Toggle Block Comment — Ctrl+Shift+A (o do VS Code no Linux; fora do editor continua a abrir o assistente) ou Shift+Alt+A */
    if(isBlockCommentKey(e)){e.preventDefault();if(services.ext?.toggleComment(ta,t.path,true))ta.oninput?.(new InputEvent('input'));else toast(fallbackCopy('noBlockComment',{lang:languageFor(t.path,ta.value)?.name||fallbackCopy('plainText')}));return;}
    /* pares e aspas, a indentação do Enter, o `}` no nível do `{`, o Tab com a unidade do ficheiro (feature `editing`) */
    if(autoEditKey(ta,e,{path:t.path}))return;
    if(e.key==='Tab'){e.preventDefault();if(!document.execCommand('insertText',false,'    '))ta.setRangeText('    ',ta.selectionStart,ta.selectionEnd,'end');ta.oninput?.(new InputEvent('input'));}};
  ta.onkeyup=ta.onclick=ta.onfocus=()=>stPos();
  bus.emit('editor:file-view',{path:t.path});/* quem decora a vista do ficheiro (p.ex. o aviso de servidor de linguagem em falta) repõe-se aqui */}

/** Ctrl+Shift+A ou Shift+Alt+A (Toggle Block Comment, LSP P5). */
export function isBlockCommentKey(e:KeyboardEvent):boolean{const a=e.key.toLowerCase()==='a'||e.code==='KeyA';return a&&e.shiftKey&&(((e.ctrlKey||e.metaKey)&&!e.altKey)||(e.altKey&&!e.ctrlKey&&!e.metaKey));}

/* ───── pintor do editor (gutter + realce + minimapa a partir dos diagnósticos) ─────
   P4 (2026-12-01): só as linhas que mudaram vão ao DOM. Recriar a margem e o realce inteiros a cada tecla custava
   0,5–1,5 s da thread da UI num ficheiro de 3366 linhas, na app desktop (o realce em si: 50–100 ms). Cada linha é
   um filho da `#ed-gut`/`#ed-hl` (quem marca uma linha procura-a pelo índice); `patchRows` compara com o que pôs
   da última vez e troca só o meio que mudou. As marcas postas por cima da pintura (breakpoints, a linha do
   depurador, os valores inline, os diagnósticos inline, o blame) tiram-se antes e voltam a pôr-se depois, como
   quando tudo era recriado. */
const ROWS=new WeakMap<Element,string[]>(),MM=new WeakMap<Element,string>();
function patchRows(box:HTMLElement,next:string[]):void{
  const prev=ROWS.get(box);ROWS.set(box,next);
  if(!prev||box.children.length!==prev.length){box.innerHTML=next.join('');return;}
  const max=Math.min(prev.length,next.length);let a=0;while(a<max&&prev[a]===next[a])a++;
  let b=0;while(b<max-a&&prev[prev.length-1-b]===next[next.length-1-b])b++;
  const gone=prev.length-b-a,mid=next.slice(a,next.length-b);
  if(!gone&&!mid.length)return;
  /* o mesmo número de linhas no meio (o scroll de um ficheiro grande, uma linha editada): troca-se só cada uma que mudou */
  if(gone===mid.length){const kids=box.children;let changed=0;for(let i=0;i<gone;i++)if(prev[a+i]!==mid[i])changed++;
    if(changed<=next.length/2){for(let i=0;i<gone;i++){const was=prev[a+i],now=mid[i];if(was===now)continue;
      /* a mesma etiqueta (só o conteúdo muda: uma linha que entra ou sai da vista, uma tecla): o elemento fica */
      const t=now.indexOf('>')+1;if(t>0&&was.startsWith(now.slice(0,t))&&now.endsWith('</div>')&&was.endsWith('</div>')){const inner=now.slice(t,-6);kids[a+i].innerHTML=inner;}
      else kids[a+i].outerHTML=now;}return;}}
  if(gone+mid.length>next.length/2){box.innerHTML=next.join('');return;}
  const kids=box.children;for(let i=a+gone-1;i>=a;i--)kids[i].remove();
  if(mid.length){const ref=kids[a];if(ref)ref.insertAdjacentHTML('beforebegin',mid.join(''));else box.insertAdjacentHTML('beforeend',mid.join(''));}}
/** tira o que se pôs por cima da última pintura (o paintEdFull e o annotateLine voltam a pô-lo) */
function clearMarks(gut:Element,hl:Element):void{
  hl.querySelectorAll('.dv-inline,.el,.bl-inline,.us-inline').forEach(n=>n.remove());
  [...gut.querySelectorAll('.bp,.dbg-cur'),...hl.querySelectorAll(':scope>.dbg-cur')].forEach(n=>{n.classList.remove('bp','dbg-cur');if(!n.classList.length)n.removeAttribute('class');});}
/** o realce de sempre é por linha e puro: guarda-se o de cada linha (o mesmo texto não se volta a analisar) */
const HL=new Map<string,string>();
function hlCached(l:string,ext:string,inBlock:boolean):string{const k=ext+(inBlock?'\x01':'\0')+l;let h=HL.get(k);if(h===undefined){if(HL.size>=40000)HL.clear();h=hlLine(l,ext,inBlock);HL.set(k,h);}return h;}
/** que linhas começam dentro de um comentário de bloco (o realce de sempre é por linha): o do último texto pintado */
let BS:{text:string;ext:string;starts:Uint8Array}|null=null;
function blockStartsOf(text:string,lines:string[],ext:string):Uint8Array{if(BS&&BS.ext===ext&&BS.text===text)return BS.starts;const starts=blockStarts(lines,ext);BS={text,ext,starts};return starts;}
/* P4b (2026-12-01): num ficheiro grande só as linhas à vista (e uma margem) levam o realce. Abrir um ficheiro de 3366
   linhas custava 0,2–0,3 s só no realce (as mesmas linhas vazias: 35–45 ms). As outras continuam lá — vazias, com as
   mesmas classes e a mesma altura —, por isso cada linha é ainda o filho de índice n e o scroll não muda. A linha mais
   larga desenha-se sempre (a largura da `.ed-wrap` é a da linha mais larga: a textarea tem de continuar a cobrir o
   texto). Sem layout (jsdom, separador escondido) desenha-se tudo. O scroll só ACRESCENTA: as linhas que entram ganham o
   conteúdo (sem refazer as outras nem tirar as marcas); as que saem ficam desenhadas até à pintura seguinte. Uma pintura
   completa no scroll custava ~100 ms num salto. */
const LINE_PX=22,BUF=80,SCROLL_BUF=30,SMALL=400;
/** por realce: que linhas têm conteúdo e como se faz o de uma linha (o texto e o realce da última pintura) */
const DRAWN=new WeakMap<Element,{path:string;lines:string[];drawn:Uint8Array;gRow:(i:number)=>string;hRow:(i:number)=>string}>();
/** as linhas [from,to) a desenhar com conteúdo, para um ficheiro de `n` linhas */
function drawRange(hl:HTMLElement,n:number,buf=BUF):{from:number;to:number}{
  const sc=$('#ebody') as HTMLElement|null;
  if(n<=SMALL||!sc||!sc.clientHeight||!hl.isConnected)return{from:0,to:n};
  /* onde o realce começa dentro do que faz scroll (a soma dos offsetTop até ao #ebody) */
  let off=0;for(let el:HTMLElement|null=hl;el&&el!==sc;el=el.offsetParent as HTMLElement|null)off+=el.offsetTop;
  const top=sc.scrollTop-off;
  return{from:Math.max(0,Math.floor(top/LINE_PX)-buf),to:Math.min(n,Math.ceil((top+sc.clientHeight)/LINE_PX)+buf)};}
/** a linha que ocupa mais colunas (os tabs contam até ao múltiplo de 8 seguinte, como o `tab-size` do realce) */
function widestLine(lines:string[]):number{let best=0,w=-1;
  for(let i=0;i<lines.length;i++){const l=lines[i];let c=l.length;if(l.includes('\t')){c=0;for(const ch of l)c=ch==='\t'?c+8-(c%8):c+1;}if(c>w){w=c;best=i;}}return best;}
/** as linhas que já tinham conteúdo continuam a tê-lo na pintura seguinte do mesmo ficheiro (esvaziá-las a cada tecla
 *  custava tanto como desenhá-las); com linhas a mais ou a menos, as que vêm depois da mudança seguem-na */
function keptRows(prev:{path:string;lines:string[];drawn:Uint8Array}|undefined,p:string,lines:string[]):Uint8Array{
  const drawn=new Uint8Array(lines.length);if(!prev||prev.path!==p)return drawn;
  const old=prev.lines,max=Math.min(old.length,lines.length);let a=0;while(a<max&&old[a]===lines[a])a++;
  const delta=lines.length-old.length;for(let i=0;i<lines.length;i++){const j=i<a?i:i-delta;if(j>=0&&j<old.length&&prev.drawn[j])drawn[i]=1;}
  return drawn;}
/* o scroll do editor: quando uma linha à vista ainda está vazia, as da janela nova que faltam ganham o conteúdo */
document.addEventListener('scroll',e=>{const sc=e.target as HTMLElement|null;if(!sc||sc.id!=='ebody')return;const hl=$('#ed-hl') as HTMLElement|null,gut=$('#ed-gut') as HTMLElement|null,ta=$('#ed-ta') as HTMLTextAreaElement|null;
  const p=ta?.dataset.path,d=hl&&DRAWN.get(hl);if(!hl||!gut||!p||!d||!workspaceStore.files[p]||p!==lastPainted||d.drawn.length!==hl.children.length)return;
  const seen=drawRange(hl,d.drawn.length,0);let miss=false;for(let i=seen.from;i<seen.to;i++)if(!d.drawn[i]){miss=true;break;}
  /* uma margem mais curta do que a da pintura: um salto para longe desenha ~70 linhas, não ~180 */
  const{from,to}=drawRange(hl,d.drawn.length,SCROLL_BUF);
  if(!miss)return;const gr=ROWS.get(gut),hr=ROWS.get(hl);if(!gr||!hr||gut.children.length!==gr.length)return;
  const add:number[]=[];for(let i=from;i<to;i++)if(!d.drawn[i]){d.drawn[i]=1;add.push(i);}
  /* um só parse para as linhas que entram (não um por linha); o conteúdo vai antes das
     marcas que a linha já tenha (o Error Lens, os valores inline), que ficam onde estavam */
  const fill=(box:HTMLElement,rows:string[],row:(i:number)=>string)=>{const tpl=document.createElement('template');
    tpl.innerHTML=add.map(i=>(rows[i]=row(i))).join('');const made=tpl.content.children,kids=box.children;
    for(let k=0;k<add.length;k++){const src=made[k];if(src?.firstChild)kids[add[k]].prepend(...src.childNodes);}};
  fill(gut,gr,d.gRow);fill(hl,hr,d.hRow);},{capture:true,passive:true});
/** o último ficheiro pintado: quando a gramática do dxtutor (ou o resto de um ficheiro grande) fica pronta, é ele que se repinta */
let lastPainted:string|null=null;
const repaintLater=(p:string)=>()=>{if(lastPainted===p&&workspaceStore.files[p]&&$('#ed-hl'))paintEdFull(p);};
function paintEd(p:string){lastPainted=p;editHistory.observe(p,workspaceStore.files[p].content);const f=workspaceStore.files[p],v=VIEWS.get(p)??null,text=v?v.text:f.content,lines=text.split('\n'),dgReal:Record<number,string>={},ext=services.workspace!.extOf(p);services.diagnostics!.diagnostics().forEach(d=>{if(d.p===p&&dgReal[d.line]!=='e')dgReal[d.line]=d.sev;});
  /* with an overlay, diagnostics follow the real line numbers; proposed lines have none */
  const dg:Record<number,string>={};lines.forEach((_,i)=>{const r=v?v.lines[i]?.real:i+1;if(r&&dgReal[r])dg[i+1]=dgReal[r];});
  const num=(i:number)=>{if(!v)return String(i+1);const m=v.lines[i];return m&&m.kind==='new'?'+':m&&m.real?String(m.real):'';};
  const hk=(i:number)=>{const m=v&&v.lines[i];return m&&m.kind!=='ctx'?` hk-${m.kind}${m.writing?' hk-writing':''}`:'';};
  /* o que se vê lê-se antes de qualquer escrita no DOM (senão força um layout a meio) */
  const gut=$('#ed-gut')!,hl=$('#ed-hl')!,{from,to}=drawRange(hl,lines.length),wide=to-from<lines.length?widestLine(lines):-1;
  const drawn=keptRows(DRAWN.get(hl),p,lines);drawn.fill(1,from,to);if(wide>=0)drawn[wide]=1;
  clearMarks(gut,hl);
  const gRow=(i:number)=>{const c=((dg[i+1]?`g-${dg[i+1]}`:'')+hk(i)).trim();return `<div${c?` class="${c}"`:''}>${drawn[i]?num(i):''}</div>`;};
  patchRows(gut,lines.map((_,i)=>gRow(i)));
  /* Fase 4: se uma extensão VS Code instalada traz a gramática TextMate da linguagem, o
     realce é do documento inteiro (com estado entre linhas); senão, a gramática que o dxtutor traz
     para a linguagem (LSP P5: incremental; uma linha ainda por fazer fica com o realce de sempre);
     senão, o realce de sempre. */
  const tm:Array<string|undefined>|null=(services.ext?services.ext.highlight(ext,lines,p):null)??fallbackHighlighter.highlight(p,lines,repaintLater(p));
  /* só se pergunta quando uma linha fica com o realce de sempre (com uma gramática, nunca) */
  let bsv:Uint8Array|null=null;const bs=()=>bsv??=blockStartsOf(text,lines,ext);
  const hRow=(i:number)=>`<div class="l${dg[i+1]?' d-'+dg[i+1]:''}${hk(i)}">${drawn[i]?(tm?.[i]??hlCached(lines[i],ext,bs()[i]===1))||' ':''}</div>`;
  patchRows(hl,lines.map((_,i)=>hRow(i)));DRAWN.set(hl,{path:p,lines,drawn,gRow,hRow});
  const mm=$('#minimap')!;mm.classList.remove('hidden');$('#ebody')!.classList.add('with-mm');
  const mmHtml='<div class="mm-view"></div>'+lines.slice(0,120).map((l,i)=>`<div class="mm-line${dg[i+1]==='e'?' err':''}" data-sty-w="${l.trim()?Math.max(6,Math.min(52,l.length*.9)):0}px"></div>`).join('');
  if(MM.get(mm)!==mmHtml){mm.innerHTML=mmHtml;applyDrawnStyles(mm);MM.set(mm,mmHtml);}
  const ov=editorOverlay.get(),wrap=$('#ed-hl')!.parentElement;if(ov&&wrap)ov.decorate(p,{wrap,hl:$('#ed-hl')!,gut:$('#ed-gut')!},v??null);drawLens(p,lines);annotateLine();}

/* ───── ajudantes da barra de estado ───── */
export function gotoLine(n:number){const ta=$('#ed-ta') as HTMLTextAreaElement|null;if(!ta)return;const ls=ta.value.split('\n');n=Math.max(1,Math.min(ls.length,n|0));let o=0;for(let i=0;i<n-1;i++)o+=ls[i].length+1;ta.focus({preventScroll:true});ta.setSelectionRange(o,o+ls[n-1].length);$('#ebody')!.scrollTop=Math.max(0,(n-1)*22-90);stPos();}
export function stPos(){const ta=$('#ed-ta') as HTMLTextAreaElement|null,el=$('#st-pos');if(!el)return;if(!ta){el.textContent='';return;}const b=ta.value.slice(0,ta.selectionStart).split('\n');el.textContent=`Ln ${b.length}, Col ${b[b.length-1].length+1}`;annotateLine();}
/* o nome da linguagem vem do registo de linguagens (pelo nome do ficheiro, a extensão ou o shebang) */
function stLang(){const t=services.tabs!.tabOf(editorStore.currentTabId);$('#st-lang')!.textContent=t&&t.path?(languageFor(t.path,workspaceStore.files[t.path]?.content)?.name||txt("plainText")):'';stFormat(t?.path);stPos();}
/* a indentação que o ficheiro usa (nada, se ainda não tem linhas indentadas) e a codificação: o IDE só abre texto UTF-8 */
function stFormat(p?:string){const f=p?workspaceStore.files[p]:undefined,st=f?detectIndent(f.content.split('\n')):null,i=$('#st-indent'),e=$('#st-enc');
  if(i)i.textContent=st?(st.kind==='tabs'?txt('tabs'):txt('spaces',{n:st.size})):'';if(e)e.textContent=f?'UTF-8':'';}
export function edCmd(c:string){const ta=$('#ed-ta') as HTMLTextAreaElement|null;if(!ta){toast(txt("openFileFirst"));return;}ta.focus();if(c==='selectAll')ta.select();else if(c==='line'){const b=ta.value.slice(0,ta.selectionStart).split('\n').length;gotoLine(b);}else if(c==='undo'||c==='redo')undoRedo(c==='redo');else{document.execCommand(c);ta.oninput?.(new InputEvent('input'));}}
export function selText(){const ta=$('#ed-ta') as HTMLTextAreaElement|null;return ta?ta.value.slice(ta.selectionStart,ta.selectionEnd):'';}

/* ── publicação no window: nomes que o resíduo (app.ts refresh/show, v6.ts error-lens,
   outline/diagnósticos/palette/menus) e os onclick inline resolvem como globais.
   VIEW.file (app.ts) delega em renderFileView (shim, no registo de kinds de tab). ── */
/* ───── o pintor publicado (ADR-0004, U4g5 — era a decoração do v6.ts) ─────
   Por cima da base: os breakpoints no gutter, a linha onde o gdb parou (ADR-0006, R4) e o
   Error Lens.
   BUG PRÉ-EXISTENTE (reportado, não corrigido aqui): as chamadas internas do editor
   (renderFileView/oninput) usam a base, por isso estas marcas só aparecem quando alguém
   chama o `services.editor.paintEd` (era `window.paintEd`) — desde a extracção do editor (923a2a5); antes, no app.ts, o
   paintEd era `window.paintEd` e as chamadas internas passavam pela versão decorada. */
export function paintEdFull(p: string): void {
  /* sem o editor de ficheiro no ecrã (um diff, que também tem `path`) não há nada para pintar */
  if (!$('#ed-gut') || !$('#ed-hl')) return;
  paintEd(p);
  const gut = $('#ed-gut'), hl = $('#ed-hl'); if (!gut || !hl) return;
  /* breakpoints, the debugger line and Error Lens use real line numbers: skipped while the overlay shows proposed lines */
  if (VIEWS.get(p)) return;
  const gs = gut.children, ls = hl.children;
  [...dbgBreaks].filter((b) => b.startsWith(p + ':')).forEach((b) => { const g = gs[+(b.split(':').pop() as string) - 1]; if (g) g.classList.add('bp'); });
  /* a linha onde o gdb parou (ADR-0006, R4) */
  const cur = dbgCurrent();
  if (cur && cur.path === p && ls[cur.line - 1]) { ls[cur.line - 1].classList.add('dbg-cur'); if (gs[cur.line - 1]) gs[cur.line - 1].classList.add('dbg-cur'); }
  /* A7: os valores das variáveis no fim das linhas acima da paragem (app/inline-values.ts) */
  const iv = inlineValues.of(p); if (iv) Object.entries(iv).forEach(([n, vs]) => { const l = ls[+n - 1]; if (l) for (const v of Array.isArray(vs) ? vs : [vs]) l.insertAdjacentHTML('beforeend', typeof v === 'string' ? `<span class="dv-inline">${esc(v)}</span>` : `<span class="dv-inline${v.cls ? ' ' + v.cls : ''}">${esc(v.text)}</span>`); });
  if (services.ext?.builtinOn('inline-diagnostics')) { /* «Inline diagnostics», do dxtutor (era o Error Lens a fingir — ADR-0006, R6b) */ const seen: Record<number, 1> = {}; services.diagnostics!.diagnostics().filter((x) => x.p === p).forEach((x) => { if (seen[x.line]) return; seen[x.line] = 1; const l = ls[x.line - 1]; if (l) l.insertAdjacentHTML('beforeend', `<span class="el ${x.sev}">  ${esc(x.msg)}</span>`); }); }
}

/* o último commit que tocou no ficheiro activo, na barra de estado (ADR-0004, U4j4a — era do app.ts). O stLang
   PUBLICADO acrescenta-o, como a decoração do app.ts fazia; as chamadas internas ao stLang local continuam sem ele. */
/* A4 (docs/v2/UI-AUDIT.md item 9): o que o blame diz da linha do cursor, no fim dessa linha (o registo
   app/line-annotation.ts; sem anotador — no browser — não há nada). Não se mostra sobre uma proposta do Co-Dev. */
function annotateLine(): void {
  const hl = $('#ed-hl'), ta = $('#ed-ta') as HTMLTextAreaElement | null;
  if (!hl) return;
  hl.querySelectorAll('.bl-inline').forEach((x) => x.remove());
  const la = lineAnnotation.get(), p = ta?.dataset.path;
  if (!la || !ta || !p || VIEWS.get(p)) return;
  const ln = ta.value.slice(0, ta.selectionStart).split('\n').length, txt = la.inline(p, ln), row = hl.children[ln - 1];
  if (txt && row) row.insertAdjacentHTML('beforeend', `<span class="bl-inline">${esc(txt)}</span>`);
  blame();
}
lineAnnotation.onRedraw(() => annotateLine());
/* ADR-0018 G2: as notas de várias linhas (quantas vezes se usa cada função). Antes das outras marcas do fim da linha, e
   nunca sobre uma proposta do Co-Dev, que tem outras linhas. */
function drawLens(p: string, lines: readonly string[]): void {
  const hl = $('#ed-hl');
  if (!hl || VIEWS.get(p)) return;
  for (const n of lineLens.of(p, lines)) {
    const row = hl.children[n.line - 1], mark = row?.querySelector(':scope>.el,:scope>.dv-inline,:scope>.bl-inline');
    const html = `<span class="us-inline" data-lens="${esc(n.id)}">${esc(n.text)}</span>`;
    if (mark) mark.insertAdjacentHTML('beforebegin', html); else row?.insertAdjacentHTML('beforeend', html);
  }
}
lineLens.onRedraw(() => {
  const hl = $('#ed-hl'), p = ($('#ed-ta') as HTMLTextAreaElement | null)?.dataset.path;
  if (!hl || !p || !workspaceStore.files[p] || p !== lastPainted) return;
  hl.querySelectorAll('.us-inline').forEach((x) => x.remove());
  drawLens(p, workspaceStore.files[p].content.split('\n'));
});
function blame(): void{const el=$('#st-blame'),t=services.tabs!.tabOf(editorStore.currentTabId);if(!el)return;if(!t||!t.path||t.kind!=='file'){el.textContent='';return;}const la=lineAnnotation.get();if(la){const ta=$('#ed-ta') as HTMLTextAreaElement|null,ln=ta&&ta.dataset.path===t.path?ta.value.slice(0,ta.selectionStart).split('\n').length:1,st=la.status(t.path,ln);if(st){el.textContent=st.text;el.title=st.title;el.onclick=st.open;return;}}const h=GIT.order.find(x=>GIT.c[x]&&GIT.c[x].files.includes(t.path!)),c=h?GIT.c[h]:null;if(!c){/* nenhum commit do espelho toca o ficheiro (o syncGit dá files:[]; sem repo não há commits): só o estado local — ADR-0006, R1d */el.textContent=stOf(t.path)?'Tu · alterações por commitar':'';el.onclick=null;return;}el.textContent=stOf(t.path)?'Tu · alterações por commitar':`${authorOf(c.a).n}, ${rel(c.t)} · ${c.m.slice(0,38)}`;el.onclick=()=>openGraph(c.h);}
function stLangWithBlame(): void { stLang(); blame(); }
/* e corre a cada mudança do workspace (era o fim do subscritor do app.ts) */
bus.on('workspace:changed',()=>{blame();});
/* quem avalia antes do editor, e as pontes, lêem-no pelo registo (ADR-0011, U7p14 — eram globais no window) */
services.editor = { paintEd: paintEdFull, gotoLine, stPos, selText };
/* registo da vista pela própria feature (ADR-0004, U4j2 — era um shim no app.ts) */
VIEW.file = (t, host) => renderFileView(t as { path: string }, host);

/* o stLang com o blame (o publicado antes): os separadores importam-no (ADR-0004, U7m) */
export { stLangWithBlame as stLang };
