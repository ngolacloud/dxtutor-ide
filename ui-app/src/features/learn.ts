/* ═════════ dxtutor IDE — feature: Learning Track (percurso multi-língua + conteúdo) ═════════
   Inversão de direcção (padrão Studio/SCM/Debug): o motor Learning Track, antes em `app.ts`
   (dados COURSES no topo + motor/vista em baixo), muda-se INTEIRO para cá. @ts-nocheck como
   as outras features-motor. DETÉM: COURSES (conteúdo), estado LTS/ONB/LT_SUB/LT_* , o motor
   (course/ltUnits/dk/ltDone/ltFind/ltPath/ltSeq/ltPts/stars/ltOnboard/ltStart/ltResume/
   ltOpen/openLesson/drillState/ltRes/ltGo/ltAsk) e o corpo da vista (renderLtView).
   CONSUMIDORES por global: features/tutor.ts (pane renderTutorPane lê LTS/course/ltPts/…),
   features/visualizer.ts (decora VIEW.lt + lê LTS), features/welcome.ts (chama ltResume), e em
   app.ts os shims `RP.tutor`(→renderTutorPane, já lá) e `VIEW.lt`(→renderLtView). A secção
   morta «Tutor: percursos» (LEARN/LP/lesson*) fica em app.ts e lê `LF` por window.
   Mecânica: avalia ANTES de app.ts → publica tudo no window no eval (nada lido ansiosamente
   além de LS, já publicado pelo boot). ONB/LT_HOOD window-puros (reatribuídos/escritos por
   onclicks inline); LTS é const mutado em sítio; LT_SUB é local (só a feature o escreve). */

import { $, esc, svg, mdFull, toast } from "../core";
import { fenceHl, hlLine, hlLines } from "./syntax";
import { VIEW, RP } from "../app/store/registry";
import type { Tab } from "../app/store/editor";
import { EVALUATION_LANGUAGES, LANGUAGE_CATALOG, findLanguage, findSubject, languageCards, subjectCards } from "./learn/domain/catalog";
import { baseName, isReadonly, projectPaths, projectSubmission } from "./learn/domain/project";
import { drillState as drillMatch } from "./learn/domain/drill";
import type { CardState, ClusterState, Course, PluginRow, PrepareStatus, Step, Unit } from "./learn/domain/types";
import type { Grade } from "./learn/application/ports";
import { gradeStep, installPlugin, loadCatalog, msg, removePlugin } from "./learn/application/catalog-service";
import { isNotPrepared, needsPreparing, prepareCourse } from "./learn/application/prepare-service";
import { isLiveUnavailable, memoryMiB, runClusterAction, type ClusterAction } from "./learn/application/cluster-service";
import { tauriCourseGateway, tauriLearnAudit } from "./learn/infrastructure/legacy-bridge";
import { requestApproval } from "../app/approval";
import { bindActions } from "./learn/ui/actions";
import { registerActions } from "../app/actions";
import { currentLocale, translator } from "../app/i18n";
import { LEARN_MESSAGES } from "./learn/ui/messages";
import { LEARN_TRACK_MESSAGES } from "./learn/ui/track-messages";
import { LESSON_MESSAGES } from "./learn/ui/lesson-messages";
import { blockHtml, challengeAids, codeLines, lessonHtml, programTail, type LessonView } from "./learn/ui/lesson-view";
import { makeLessons } from "./learn/application/lesson-session";
import { localizeCourse, type Block } from "./learn/domain/lesson";
import { codevAsk } from "../app/codev-ask";
import { services } from "../app/services";
import { agentStore } from "../app/store";
import { agentPill } from "./team";
import { autoEditKey } from "./editing/ui/keys";
import { asksToComplete, pointsOf, starterOf, stillOpen, type Completion, type Progress } from "./learn/domain/assist";
import { tutorContext } from "./learn/domain/tutor";
import { completeExercise } from "./learn/application/complete-exercise";
import { tauriLearnComplete } from "./learn/infrastructure/legacy-bridge";
import { LEARN_ASSIST_MESSAGES } from "./learn/ui/assist-messages";
import { editorOverlay } from "../app/editor-overlay";
import { applyDrawnStyles } from "../app/drawn-styles";
import { LS } from "../app/store/storage";
import { workspaceStore } from "../app/store/workspace";
import { editorStore } from "../app/store/editor";
import { layoutStore } from "../app/store/layout";
/** Os textos deste módulo vêm do catálogo (ADR-0004, U6c). */
const txt = translator(LEARN_MESSAGES);
const tt = translator(LEARN_TRACK_MESSAGES);
const tl = translator(LESSON_MESSAGES);
const ta = translator(LEARN_ASSIST_MESSAGES);

/* ───── conteúdo dos cursos ───── */
/* Conteúdo dos cursos: dados, não código. Nenhum vem com a app (ADR-0008): chegam como PLUGINS
   (github.com/ngolacloud/dxtutor-course-<id>, ver docs/plugins/README.md), servidos pelo backend no
   desktop, e avaliam-se no contentor do curso. No browser não há cursos (o selector diz onde se instalam).
   COURSES é mutado em sítio por `refreshCatalog` (nunca reatribuído). */
const COURSES: Record<string, Course> = {};
/** Plugins instalados (desktop). */
let PLUGINS: PluginRow[] = [];
/** Estado do catálogo: carregado do backend uma vez por sessão (ou após instalar/remover). */
let CATALOG: 'idle'|'loading'|'ready' = 'idle';
let CATALOG_P: Promise<void>|null = null;
/** Mensagem da caixa «Install a course plugin» no selector. */
let LT_PLUG: {busy:boolean; text:string; bad:boolean; id?:string} = {busy:false,text:'',bad:false};
/** Resultado da última avaliação real (backend) do desafio aberto. */
let LT_GRADE: (Grade & {step:string})|null = null;
let LT_GRADING = false;
/** Leitura dos conceitos do tópico aberta/fechada por unidade (por omissão aberta no 1.º passo). */
const LT_READ: Record<string, boolean> = {};
/** Passos de projecto: o ficheiro aberto de cada passo (id do passo → caminho relativo). */
const LT_FILE: Record<string, string> = {};
/** Cursos que se preparam uma vez (`prepare`): o estado de cada um (id do curso → estado), pedido
 *  ao backend na primeira vez que um passo do curso abre; e o que a última preparação disse. */
/* `null`: a pergunta falhou (o erro está no LT_PREP_MSG); não se repete até à próxima instalação do curso. */
const LT_PREP: Record<string, PrepareStatus | "loading" | null> = {};
let LT_PREPARING = false;
let LT_PREP_MSG: {text:string;bad:boolean;output?:string}|null = null;
/** O cluster de prática dos cursos de Kubernetes (Learn P3b): o estado por curso (pedido ao
 *  backend quando um passo ao vivo abre), a acção em curso e o que a última disse. */
const LT_CLUSTER: Record<string, ClusterState | "loading"> = {};
let LT_CLUSTER_BUSY: ClusterAction | "" = "";
let LT_CLUSTER_MSG: {text:string;bad:boolean}|null = null;

/* ───── estado + motor do Learning Track ───── */
/* LTS window-backed; hidrata de LS PREGUIÇOSAMENTE (como hydrateBps no debug.ts): a
   feature avalia ANTES de app.ts publicar LS → `LS.get()` ansioso no eval = ReferenceError
   que pára o chunk. Default eager-safe; Object.assign(LTS,…) hidrata em sítio (não reatribui,
   por isso o LTS que o tutor e o visualizer lêem pelo registo continua a mesma referência). */
/* `assisted`: o código que passou (ou que vai entregar) tem blocos do Co-Dev → 0 pontos; `redo`: «Tentar sozinho» depois
   de ter passado — aberto outra vez, sem os pontos até passar sem ajuda (os passos seguintes ficam desbloqueados). */
interface LTState { lang: string|null; levels: string[]; done: Record<string,number>; open: Record<string,boolean>; show: Record<string,number>; cur: string|null; assisted: Record<string,number>; redo: Record<string,number>; }
const LTS: LTState = {lang:null,levels:[],done:{},open:{},show:{},cur:null,assisted:{},redo:{}};
let _ltHyd=false;
function hydrateLT(){if(_ltHyd)return;_ltHyd=true;try{const s=LS.get('lt3',null);if(s&&typeof s==='object')Object.assign(LTS,s);}catch{/* a gravação estragada: começa do zero */}LTS.assisted??={};LTS.redo??={};}
const saveLT=()=>LS.set('lt3',LTS);
/* LT_LANGS (forma antiga {id,n,g}) deriva do catálogo oficial de 10 linguagens; LT_EXT é
   preenchido do catálogo + manifestos dos plugins (mutado em sítio, como COURSES). */
/* os níveis e os tipos de passo; o texto de cada um vem do catálogo ao desenhar (`level_<id>`, `badge_<tipo>`) */
const LT_LEVELS=['basic','intermediate','advanced'] as const;
const LT_EXT:Record<string,string>=Object.fromEntries(LANGUAGE_CATALOG.concat(EVALUATION_LANGUAGES).map(l=>[l.id,l.extension])),LT_BADGE:Record<string,string>={get concept(){return txt('badge_concept');},get drill(){return txt('badge_drill');},get challenge(){return txt('badge_challenge');}};
/* a escolha do onboarding (língua e níveis): com dono aqui (U7j — era window.ONB) */
export let ONB:{lang:string|null;levels:string[]}={lang:null,levels:[]};
let LT_SUB:{ok:boolean;why:string;forbidden?:boolean;update?:boolean}|null=null;let LT_HOOD=false;
/* Os textos do curso na língua da IDE (que só se conhece depois do eval: localiza-se ao ler, uma vez por curso e língua). */
const LOCALIZED=new WeakMap<Course,Record<string,Course>>();
function localized(c:Course):Course{if(!c)return c;const lang=currentLocale();let by=LOCALIZED.get(c);if(!by)LOCALIZED.set(c,by={});return by[lang]??=localizeCourse(c,lang);}
const course=()=>{hydrateLT();return localized(COURSES[LTS.lang!]);},ltUnits=()=>{hydrateLT();return course().units.filter((u:Unit)=>LTS.levels.includes(u.level));},dk=(id:string)=>LTS.lang+':'+id,ltDone=(id:string)=>!!LTS.done[dk(id)];
export const ltFind=(id:string|null)=>{for(const u of course().units)for(const s of u.steps)if(s.id===id)return{u,s};return null;};
/* LTS.lang é a chave do PERCURSO: a linguagem, ou o subject de um framework/ferramenta. A linguagem
   em que o passo se escreve e se avalia é a do curso (`ltLang`). */
const ltLang=():string=>{const c=course();return (c&&c.language)||LTS.lang!;};
const ltExt=():string=>LT_EXT[ltLang()]||'txt';
/** O markdown de um curso (enunciado, leitura, dicas, justificações): os blocos de código com o realce da língua da cerca. */
const md=(s:unknown):string=>mdFull(s,fenceHl);
/** Um ficheiro de código inteiro (a solução de referência), com o realce da sua extensão. */
const codePre=(code:string,ext:string):string=>`<pre class="notr md-code">${hlLines(code.split('\n'),ext).join('\n')}</pre>`;
/** O ficheiro aberto de um passo de projecto (o principal por omissão). */
const ltCurFile=(s:Step):string=>{const f=LT_FILE[s.id];return f&&s.project&&f in s.project.files?f:s.project!.main;};
/** O caminho no workspace de um ficheiro de um passo de projecto. */
const ltFilePath=(s:Step,rel:string)=>services.workspace!.LF(`${LTS.lang}/${s.id}/${rel}`);
export const ltPath=(s:Step)=>s.project?ltFilePath(s,ltCurFile(s)):services.workspace!.LF(`${LTS.lang}/${s.id}.${ltExt()}`);
const ltTabTitle=(s:Step)=>s.project?`${s.id}/${ltCurFile(s)}`:`${s.id}.${ltExt()}`;
const ltSeq=()=>ltUnits().flatMap((u:Unit)=>u.steps);
/** O estado de um passo para os pontos (o Co-Dev completa o exercício: `domain/assist.ts`). */
const ltProg=(id:string):Progress=>({done:ltDone(id),assisted:!!LTS.assisted[dk(id)],redo:!!LTS.redo[dk(id)]});
const ltPts=()=>ltSeq().reduce((a:number,s:Step)=>a+pointsOf(ltProg(s.id),s.points),0);
function stars(d:number,kind?:string){if(kind==='concept'||!d)return'';const n=d<=3?1:d<=7?2:d<=12?3:d<=18?4:5;return `<span class="lt-stars" title="${tt("difficulty", {n})}">${'★'.repeat(n)}<i>${'★'.repeat(5-n)}</i></span>`;}
const onbHead=():string=>`<div class="onb-brand">${svg('sparkle')} ${tt("track")}<button class="ib onb-x" title="${tt("close")}" aria-label="${tt("close")}" data-action="learn:close">${svg('close')}</button></div>`;
const onbClose=():void=>{$('#onb')?.classList.remove('show');};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#onb')?.classList.contains('show')){e.preventDefault();onbClose();}});
function ltOnboard(step?:number){hydrateLT();let o=$('#onb');if(!o){document.body.insertAdjacentHTML('beforeend','<div id="onb"></div>');o=$('#onb')!;o.onclick=e=>{if(e.target===o)onbClose();};}
  /* redesenhar no mesmo passo (um curso a instalar, no fundo da lista) não volta ao topo */
  const at=o.classList.contains('show')&&ONB_STEP===(step===2?2:1)?o.querySelector('.onb-box')?.scrollTop||0:0;
  ONB_STEP=step===2?2:1;
  if(step===1||!step){ONB={lang:LTS.lang,levels:LTS.levels.slice()};if(CATALOG==='idle')refreshCatalog();
    const canInstall=tauriCourseGateway.available();
    const cards=languageCards(COURSES,PLUGINS,canInstall).map(cd=>onbCard(cd.language.id,cd.language.icon,cd.language.name,cd)).join('');
    /* Frameworks e ferramentas: categoria à parte, com o mesmo cartão das linguagens. */
    const fw=subjectCards(COURSES,PLUGINS,canInstall).map(cd=>onbCard(cd.subject.id,cd.subject.icon,cd.subject.name,cd)).join('');
    o.innerHTML=`<div class="onb-box">${onbHead()}<h2>${txt("whatDoYouWant")}</h2><p>${txt("pickALanguageAnd")}${canInstall?` ${tt("officialSource")}`:''}</p><div class="onb-langs">${cards}</div><h3 class="onb-sec">${tt("frameworksAndTools")}</h3><p class="onb-hint onb-sec-hint">${tt("frameworksHint")}</p><div class="onb-langs onb-fw">${fw}</div>${ltPluginPanel()}</div>`;}
  else o.innerHTML=`<div class="onb-box">${onbHead()}<h2>${txt("whatSYourLevel")}</h2><p>${txt("pickOneOrMore")}</p>${LT_LEVELS.map(l=>`<button class="onb-lvl${ONB.levels.includes(l)?' on':''}" data-action="learn:level" data-on="${esc(l)}"><span><b>${txt(`level_${l}`)}</b><small>${txt(`levelD_${l}`)}</small></span><i>${ONB.levels.includes(l)?'✓':''}</i></button>`).join('')}<div class="onb-foot"><button class="lnk" data-action="learn:back">${txt("back")}</button><button class="mini pri" ${ONB.levels.length?'':'disabled'} data-action="learn:start">${txt("start")}</button></div></div>`;
  o.classList.add('show');if(at)o.querySelector('.onb-box')!.scrollTop=at;}
/** Um cartão do selector: com curso, escolhe-o; um oficial por instalar instala-o do seu repositório (desktop); no
 *  browser, diz que os cursos se instalam na app (ADR-0008: nenhum vem com ela, e o browser não avalia). */
function onbCard(id:string,icon:string,name:string,cd:{state:CardState;summary:string;community:boolean}):string{
  const head=`<span class="g">${icon}</span><b>${esc(name)}</b>`;
  if(cd.state==='available')return `<button class="onb-lang" data-action="lt-pick" data-on="${esc(id)}">${head}<small class="notr" title="${esc(cd.summary)}">${esc(cd.summary)}</small><span class="tag live">${cd.community?tt("community"):txt("available")}</span></button>`;
  if(cd.state==='install'){const busy=LT_PLUG.busy;return `<button class="onb-lang get" data-action="lt-get" data-on="${esc(id)}" ${busy?'disabled':''}>${head}<span class="tag">${busy&&LT_PLUG.id===id?tt("installing"):tt("install")}</span></button>`;}
  return `<button class="onb-lang soon" disabled>${head}<span class="tag">${tt("desktopOnly")}</span></button>`;
}
/* ───── plugins de curso: carregar, instalar, remover (casos de uso em learn/application) ───── */
let ONB_STEP=0;
const onbOpenAt1=()=>{const o=$('#onb');return !!o&&o.classList.contains('show')&&ONB_STEP===1;};
function refreshCatalog(force=false):Promise<void>{
  if(CATALOG_P&&!force)return CATALOG_P;
  CATALOG='loading';
  CATALOG_P=loadCatalog(tauriCourseGateway).then(st=>{
    for(const k of Object.keys(COURSES))if(!(k in st.courses))delete COURSES[k];
    Object.assign(COURSES,st.courses);PLUGINS=st.plugins;
    for(const p of PLUGINS)if(p.language&&!LT_EXT[p.language.id])LT_EXT[p.language.id]=p.language.extension;
    if(st.problems.length)console.warn('[learn] '+st.problems.join('\n'));
  }).catch(e=>console.warn('[learn] catalog: '+msg(e))).finally(()=>{CATALOG='ready';if(onbOpenAt1())ltOnboard(1);if(typeof layoutStore.pane!=='undefined'&&layoutStore.pane==='tutor')RP.tutor();});
  return CATALOG_P;
}
function ltPluginPanel():string{
  if(!tauriCourseGateway.available())return `<div class="onb-plug"><p class="onb-hint">${tt("pluginsInDesktop")}</p></div>`;
  const rows=PLUGINS.map(p=>`<div class="onb-prow"><span class="g">${p.language?p.language.icon:'⚠'}</span><span class="nm"><b>${esc(p.name)}</b> <small>${esc(p.version)}</small><small class="src notr">${esc(p.error||p.source)}</small></span><button class="lnk" data-action="lt-remove" data-on="${esc(p.id)}" ${LT_PLUG.busy?'disabled':''}>${txt("remove")}</button></div>`).join('');
  return `<div class="onb-plug"><h3>${tt("coursePlugins")}</h3><div class="onb-pin"><input id="onb-src" class="notr" placeholder="python · owner/repo · https://github.com/owner/repo · ./folder" spellcheck="false" ${LT_PLUG.busy?'disabled':''}><button class="mini pri" data-action="lt-install" ${LT_PLUG.busy?'disabled':''}>${LT_PLUG.busy?tt("working"):tt("install")}</button></div>${LT_PLUG.text?`<p class="onb-msg${LT_PLUG.bad?' bad':''}">${esc(LT_PLUG.text)}</p>`:''}${CATALOG==='loading'?`<p class="onb-hint">${tt("loadingCourses")}</p>`:''}${rows?`<div class="onb-plist">${rows}</div>`:''}<p class="onb-hint">${tt("anyoneCanPublish",{cmd:"<code>dxt plugin new</code>"})}</p></div>`;
}
async function ltInstall(source:string){
  LT_PLUG={busy:true,text:tt("installingSource",{source:source.trim()}),bad:false,id:source.trim()};if(onbOpenAt1())ltOnboard(1);
  try{const r=await installPlugin(tauriCourseGateway,source);
    LT_PLUG={busy:false,bad:false,text:`${r.replaced?tt("pluginUpdated",{name:r.languageName,from:r.replaced,version:r.version}):tt("pluginInstalled",{name:r.languageName,version:r.version})}${r.warnings.length?` · ${tt("contentWarnings",{n:r.warnings.length})}`:''}`};
    /* Uma versão nova do curso é outra imagem: o estado da preparação e o erro da última avaliação já não valem. */
    for(const k of Object.keys(LT_PREP))delete LT_PREP[k];
    LT_SUB=null;
    await refreshCatalog(true);
  }catch(e){LT_PLUG={busy:false,bad:true,text:msg(e)};}
  if(onbOpenAt1())ltOnboard(1);
  if(LTS.lang&&COURSES[LTS.lang])ltRes();
}
async function ltRemove(id:string){
  LT_PLUG={busy:true,text:tt("removing", {id}),bad:false};if(onbOpenAt1())ltOnboard(1);
  try{await removePlugin(tauriCourseGateway,id);LT_PLUG={busy:false,bad:false,text:tt("removed", {id})};await refreshCatalog(true);}
  catch(e){LT_PLUG={busy:false,bad:true,text:msg(e)};}
  if(onbOpenAt1())ltOnboard(1);
}
bindActions({
  'lt-onboard':{on:'click',run:()=>{ltOnboard(1);}},
  'lt-pick':{on:'click',run:e=>{ONB.lang=e.on;ltOnboard(2);}},
  'lt-install':{on:'click',run:()=>{const i=$('#onb-src') as HTMLInputElement|null;if(i)ltInstall(i.value);}},
  /* Um curso oficial por instalar: o id do catálogo é a fonte (`python` → ngolacloud/dxtutor-course-python). */
  'lt-get':{on:'click',run:e=>{void ltInstall(e.on);}},
  'lt-remove':{on:'click',run:e=>{ltRemove(e.on);}},
  'lt-read':{on:'click',run:e=>{const f=ltFind(LTS.cur);LT_READ[e.on]=!ltReadOpen(e.on,f);ltRes();}},
  'lt-file':{on:'click',run:e=>{ltPickFile(e.on);}},
  'lt-complete':{on:'click',run:()=>{void ltComplete();}},
  'lt-try':{on:'click',run:()=>{ltTryYourself();}},
  'lt-prepare':{on:'click',run:()=>{void ltPrepare();}},
  'lt-cluster-start':{on:'click',run:()=>{void ltCluster('start');}},
  'lt-cluster-delete':{on:'click',run:()=>{void ltCluster('delete');}},
  'lb-run':{on:'click',run:e=>{lbWith(e.on,(s,b)=>{void LESSONS.run(s.id,b,ltLang());});}},
  'lb-code':{on:'input',run:e=>{lbWith(e.on,(s,b)=>lbEdit(s,b,e.el as HTMLTextAreaElement));}},
  'lb-reset':{on:'click',run:e=>{lbWith(e.on,(s,b)=>LESSONS.reset(s.id,b));}},
  'lb-fixed':{on:'click',run:e=>{lbWith(e.on,(s,b)=>LESSONS.toggleFixed(s.id,b));}},
  'lb-answer':{on:'click',run:e=>{const[id,i]=lbArg(e.on);lbWith(id,(s,b)=>LESSONS.answer(s.id,b,i));}},
  'lb-frame':{on:'click',run:e=>{const[id,i]=lbArg(e.on);lbWith(id,(s,b)=>LESSONS.frame(s.id,b,i));}},
  'lb-explain':{on:'click',run:e=>{lbWith(e.on,lbExplain);}},
  'lb-goto':{on:'click',run:e=>{document.getElementById('lb-'+e.on)?.scrollIntoView({block:'start'});}},
  'lb-hint':{on:'click',run:()=>{const f=ltFind(LTS.cur);if(f){LESSONS.moreHints(f.s.id,(f.s.hintTexts||[]).length);ltRes();}}},
});

/* ───── a lição interactiva (blocos): o caso de uso e o redesenho de um bloco de cada vez ───── */
const LESSONS=makeLessons({gw:tauriCourseGateway,changed:(step,block)=>lbRedraw(step,block)});
/** Um passo com lição abre num leitor a toda a largura, sem editor. */
const ltIsLesson=(s:Step):s is Step&{blocks:Block[]}=>s.kind==='concept'&&!!s.blocks?.length;
const lbArg=(on:string):[string,number]=>{const i=on.lastIndexOf('|');return[on.slice(0,i),Number(on.slice(i+1))];};
function lbWith(id:string,run:(s:Step,b:Block)=>void):void{const f=ltFind(LTS.cur),b=f&&ltIsLesson(f.s)?f.s.blocks.find((x:Block)=>x.id===id):null;if(b)run(f!.s,b);}
const lbView=(s:Step):LessonView=>({state:LESSONS.state(s.id),canRun:LESSONS.canRun(),canExplain:codevAsk.available(),codeOf:b=>LESSONS.codeOf(s.id,b),t:tl,esc,md,hl:l=>hlLine(l,ltExt())});
function lbRedraw(step:string,block:string):void{
  if(LTS.cur!==step)return;const el=document.getElementById('lb-'+block);if(!el)return;
  lbWith(block,(s,b)=>{
    /* o foco volta ao mesmo controlo (o teclado anda pelos passos da memória sem o perder) */
    const on=document.activeElement as HTMLElement|null,act=on&&el.contains(on)?on.dataset.action:undefined;
    const same=()=>[...el.querySelectorAll<HTMLElement>('[data-action]')].filter(x=>x.dataset.action===act),at=act?same().indexOf(on!):-1;
    el.innerHTML=blockHtml(lbView(s),b);
    if(at>=0){const now=same(),to=now[at];(to&&!(to as HTMLButtonElement).disabled?to:now.find(x=>!(x as HTMLButtonElement).disabled))?.focus();}
  });
}
/** Escrever num programa redesenha o realce e o que está por baixo: a `textarea` fica, com o cursor onde está. */
function lbEdit(s:Step,b:Block,ta:HTMLTextAreaElement):void{
  LESSONS.edit(s.id,b,ta.value);ta.rows=ta.value.split('\n').length;
  const hl=ta.parentElement?.querySelector('.lb-hl');if(hl)hl.innerHTML=codeLines(lbView(s),ta.value);
  const tail=document.getElementById('lb-'+b.id)?.querySelector('.lb-tail');if(tail&&(b.kind==='run'||b.kind==='fail'))tail.outerHTML=programTail(lbView(s),b);
}
function lbExplain(s:Step,b:Block):void{
  const run=LESSONS.state(s.id).runs[b.id],said=run?.phase==='done'?(run.ok?run.stdout:run.error):'';
  const title=s.title,bad=b.kind==='fail'&&!LESSONS.state(s.id).fixed[b.id];
  void codevAsk.ask({intent:'explain',text:tl(bad?'askExplainError':'askExplain',{title}),send:true,
    context:[{kind:'lesson',label:title,text:'```'+ltLang()+'\n'+LESSONS.codeOf(s.id,b)+'\n```'+(said?'\n\n```text\n'+said+'\n```':b.kind==='fail'&&bad?'\n\n'+b.error:'')}]});
}

/* ───── preparar um curso: construir o seu contentor (ADR-0008), a única ida à rede, aprovada e auditada ───── */
/** O estado da preparação do curso aberto (pede-o ao backend uma vez): todo o curso com `.devcontainer/` se prepara,
 *  com ou sem `[build] prepare` no TOML. */
function ltPrepState(c:Course):PrepareStatus|"loading"|null{
  if(!c)return null;
  if(!(c.id in LT_PREP)){LT_PREP[c.id]='loading';
    tauriCourseGateway.prepareStatus(c.id).then(st=>{LT_PREP[c.id]=st;})
      .catch(e=>{LT_PREP[c.id]=null;LT_PREP_MSG={text:tt("prepareError",{e:msg(e)}),bad:true};}).finally(()=>ltRes());}
  return LT_PREP[c.id];
}
/** O cartão «Prepare this course» enquanto o curso não está pronto (e o resultado da última vez). */
function ltPrepareCard(c:Course):string{
  const st=ltPrepState(c);
  const note=LT_PREP_MSG?`<p class="lt-note${LT_PREP_MSG.bad?' bad':''}">${esc(LT_PREP_MSG.text)}</p>${LT_PREP_MSG.output?`<pre class="notr">${esc(LT_PREP_MSG.output.slice(-4000))}</pre>`:''}`:'';
  if(!st||st==='loading'||!needsPreparing(st))return note?`<div class="lt-card">${note}</div>`:'';
  return `<div class="lt-card lt-prep"><h3>${esc(tt("prepareHeading"))}</h3><p>${esc(tt("prepareBodyContainer"))}</p>${note}<button class="mini pri" data-action="lt-prepare" ${LT_PREPARING?'disabled':''}>${esc(LT_PREPARING?tt("preparingContainer"):tt("prepareButton"))}</button></div>`;
}
async function ltPrepare(){
  const c=course();if(!c||LT_PREPARING)return;
  LT_PREPARING=true;LT_PREP_MSG=null;ltRes();
  try{
    const r=await prepareCourse({gw:tauriCourseGateway,human:{approve:req=>requestApproval(req)},audit:tauriLearnAudit,title:tt("prepareTitleContainer",{course:c.title}),
      packagesText:()=>({heading:tt("preparePackages"),note:tt("preparePackagesContainer")})},c.id);
    if(r.kind==='refused')LT_PREP_MSG={text:tt("prepareRefused"),bad:true};
    else{LT_PREP[c.id]=r.status;
      if(r.kind==='failed')LT_PREP_MSG={text:tt("prepareFailed"),bad:true,output:r.output};
      else if(r.kind==='prepared'){LT_PREP_MSG={text:tt("prepareDoneContainer"),bad:false};delete LT_CLUSTER[c.id];}}
  }catch(e){LT_PREP_MSG={text:`${tt("prepareFailed")} ${msg(e)}`,bad:true};}
  finally{LT_PREPARING=false;ltRes();}
}
/* ───── o cluster de prática dos cursos de Kubernetes: o delonix da máquina, servido pela IDE ───── */
/** O estado do cluster do curso aberto (pede-o ao backend uma vez por abertura). */
function ltClusterState(c:Course):ClusterState|"loading"|null{
  if(!c)return null;
  if(!(c.id in LT_CLUSTER)){LT_CLUSTER[c.id]='loading';
    tauriCourseGateway.clusterStatus(c.id).then(st=>{LT_CLUSTER[c.id]=st;})
      .catch(e=>{delete LT_CLUSTER[c.id];LT_CLUSTER_MSG={text:tt("clusterError",{e:msg(e)}),bad:true};}).finally(()=>ltRes());}
  return LT_CLUSTER[c.id];
}
/** O cartão do cluster num passo ao vivo: porque não corre aqui, ou o seu estado e as acções. */
function ltClusterCard(c:Course,s:Step):string{
  if(!s?.project?.live)return '';
  const st=ltClusterState(c);if(!st||st==='loading'||!st.live)return '';
  const note=LT_CLUSTER_MSG?`<p class="lt-note${LT_CLUSTER_MSG.bad?' bad':''}">${esc(LT_CLUSTER_MSG.text)}</p>`:'';
  if(!st.support.ok)return `<div class="lt-card lt-cluster bad"><h3>${esc(tt("clusterHeading"))}</h3><p>${esc(tt("clusterUnavailable",{reason:st.support.reason??''}))}</p>${st.support.fix?`<p class="lt-note">${esc(tt("clusterFix",{fix:st.support.fix}))}</p>`:''}<p class="lt-note">${esc(tt("clusterOfflineStill"))}</p>${note}</div>`;
  if(!st.prepared||!st.status)return note?`<div class="lt-card lt-cluster">${note}</div>`:'';
  const k=st.status,busy=LT_CLUSTER_BUSY;
  const at=k.idleDeadline?new Date(k.idleDeadline*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'';
  const line=k.running?(at?tt("clusterRunningAt",{name:k.name,memory:memoryMiB(k.memoryBytes)||'—',time:at}):tt("clusterRunning",{name:k.name,memory:memoryMiB(k.memoryBytes)||'—',minutes:st.idleMinutes})):tt("clusterStopped",{name:k.name});
  const btn=k.running||k.exists
    ?`<button class="mini" data-action="lt-cluster-delete" ${busy?'disabled':''}>${esc(busy==='delete'?tt("clusterDeleting"):tt("clusterDelete"))}</button>`
    :`<button class="mini" data-action="lt-cluster-start" ${busy?'disabled':''}>${esc(busy==='start'?tt("clusterStarting"):tt("clusterStart"))}</button>`;
  return `<div class="lt-card lt-cluster"><h3>${esc(tt("clusterHeading"))}</h3><p class="notr">${esc(line)}</p>${note}${btn}</div>`;
}
async function ltCluster(action:ClusterAction){
  const c=course();if(!c||LT_CLUSTER_BUSY)return;
  LT_CLUSTER_BUSY=action;LT_CLUSTER_MSG=null;ltRes();
  try{
    const r=await runClusterAction({gw:tauriCourseGateway,human:{approve:req=>requestApproval(req)},audit:tauriLearnAudit,
      title:a=>tt(a==='start'?"clusterStartTitle":"clusterDeleteTitle",{course:c.title})},c.id,action);
    if(r.kind==='refused')LT_CLUSTER_MSG={text:tt("clusterRefused"),bad:true};
    else{LT_CLUSTER[c.id]=r.state;if(r.kind==='done')LT_CLUSTER_MSG={text:tt(action==='start'?"clusterStarted":"clusterDeleted"),bad:false};}
  }catch(e){LT_CLUSTER_MSG={text:tt("clusterError",{e:msg(e)}),bad:true};}
  finally{LT_CLUSTER_BUSY="";ltRes();}
}

/** Um curso instalado antes do seu `.devcontainer/` não se avalia (`COURSE_NEEDS_UPDATE`): instalá-lo outra vez, da
 *  mesma fonte, traz a versão que se avalia no contentor. */
const needsUpdate=(m:string):boolean=>m.includes('COURSE_NEEDS_UPDATE');
function ltUpdateButton():string{
  const p=PLUGINS.find(x=>!x.error&&(x.subject?.id??x.language?.id)===LTS.lang);
  if(!p)return '';
  return `<button class="mini pri" data-action="lt-get" data-on="${esc(p.source)}" ${LT_PLUG.busy?'disabled':''}>${esc(LT_PLUG.busy?tt("installing"):tt("updateCourse"))}</button>${LT_PLUG.text?`<p class="lt-note${LT_PLUG.bad?' bad':''}">${esc(LT_PLUG.text)}</p>`:''}`;
}

/** A leitura (visão geral da linguagem / conceitos do tópico) abre sozinha no 1.º passo. */
function ltReadOpen(key:string,f:{u:Unit;s:Step}|null):boolean{
  if(key in LT_READ)return LT_READ[key];
  if(!f)return false;
  return key==='__overview'?ltSeq()[0]===f.s:f.u.id===key&&f.u.steps[0]===f.s;
}

/** Cartões de leitura: a visão geral da linguagem (1.º passo do curso) e os conceitos do
 *  tópico (unidade). Abrem sozinhos no 1.º passo; o aluno pode abrir/fechar a qualquer altura. */
function ltReading(f:{u:Unit;s:Step}):string{
  const c=course(),card=(key:string,title:string,body:string,extra='')=>{const open=ltReadOpen(key,f);
    return `<div class="lt-card lt-read"><button class="lt-read-h" data-action="lt-read" data-on="${esc(key)}"><span>📖 ${esc(title)}</span><small>${open?tt("hide"):tt("read")}</small></button>${open?`<div class="notr lt-read-b">${md(body)}${extra}</div>`:''}</div>`;};
  let h='';
  if(c.overview&&ltSeq()[0]===f.s)h+=card('__overview',tt("aboutCourse", {title:c.title}),c.overview,ltSubjectInfo(c));
  if(f.u.concepts)h+=card(f.u.id,tt("conceptsOf", {title:f.u.title}),f.u.concepts);
  return h;
}

/** Um desafio com pistas: o que se pede (corrigir/completar), o que a resposta não usa e as pistas, uma a uma. */
function ltAids(s:Step):string{
  if(!s.task&&!s.hintTexts?.length&&!s.forbid?.length)return '';
  return challengeAids({t:tl,esc,md},s.hintTexts||[],LESSONS.state(s.id).hints,s.forbid||[]);
}

/** Num curso de framework/ferramenta: a documentação oficial e o que instalar (do catálogo, ou
 *  do manifesto do plugin da comunidade). Vazio num curso de linguagem. */
function ltSubjectInfo(c:Course):string{
  if(c.category==='language')return '';
  const sub=findSubject(c.subject,PLUGINS);if(!sub)return '';
  let h='';
  if(/^https:\/\//.test(sub.docs))h+=`<p class="lt-sub"><b>${tt("officialDocs")}:</b> <a href="${esc(sub.docs)}" target="_blank" rel="noopener">${esc(sub.docs)}</a></p>`;
  if(sub.install)h+=`<p class="lt-sub"><b>${tt("beforeYouStart")}:</b> ${esc(sub.install)}</p>`;
  return h;
}

/** Passo de projecto: abre outro ficheiro do passo no mesmo separador. */
function ltPickFile(rel:string){const f=ltFind(LTS.cur);if(!f||!f.s.project||!(rel in f.s.project.files))return;
  LT_FILE[f.s.id]=rel;const tab=services.tabs!.tabOf('lt');if(tab){Object.assign(tab,{title:ltTabTitle(f.s),path:ltPath(f.s)});services.tabs!.show('lt');}}

function ltStart(){hydrateLT();LTS.lang=ONB.lang;LTS.levels=LT_LEVELS.filter(l=>ONB.levels.includes(l));LTS.cur=null;saveLT();const o=$('#onb');if(o)o.classList.remove('show');services.shell!.goPane('tutor');ltResume();}
export function ltResume(){hydrateLT();if(!LTS.lang){services.shell!.goPane('tutor');ltOnboard(1);return;}
  if(!COURSES[LTS.lang]){if(CATALOG!=='ready'){refreshCatalog().then(()=>{if(COURSES[LTS.lang!])ltResume();else{services.shell!.goPane('tutor');ltOnboard(1);}});return;}
    toast(tt("notInstalled", {name:findLanguage(LTS.lang,PLUGINS)?.name||findSubject(LTS.lang,PLUGINS)?.name||LTS.lang}));services.shell!.goPane('tutor');ltOnboard(1);return;}
  const s=ltSeq(),id=LTS.cur&&ltFind(LTS.cur)&&s.some((x:Step)=>x.id===LTS.cur)?LTS.cur:(s.find((x:Step)=>!ltDone(x.id))||s[0]).id;ltOpen(id);}
function ltOpen(id:string){hydrateLT();const f=ltFind(id);if(!f)return;const{u,s}=f,i=u.steps.indexOf(s);if(i>0&&!ltDone(u.steps[i-1].id)){toast(txt("finishPrevious"));return;}
  LTS.cur=id;LTS.open[u.id]=true;saveLT();LT_HOOD=false;LT_SUB=null;LT_GRADE=null;if(LT_ASSIST&&LT_ASSIST.step!==id&&!LT_ASSIST.busy)LT_ASSIST=null;
  /* Passo de projecto: cada ficheiro do passo entra no workspace com o seu conteúdo inicial
     (uma só vez: o que o aluno escreveu fica). */
  if(s.project)for(const rel of projectPaths(s.project)){const fp=ltFilePath(s,rel);if(!workspaceStore.files[fp])workspaceStore.files[fp]={content:s.project.files[rel],orig:null};}
  const p=ltPath(s);
  if(!workspaceStore.files[p])workspaceStore.files[p]={content:s.kind==='concept'?`// ${s.title}\n//\n// Read the concept on the right, then press Continue.\n`:s.kind==='challenge'?s.starter.replace(/^\n/,''):'',orig:null};
  const old=services.tabs!.tabOf('lt');if(old&&editorStore.currentTabId==='lt'){Object.assign(old,{title:ltTabTitle(s),path:p});services.tabs!.show('lt');}else services.tabs!.openTab({id:'lt',title:ltTabTitle(s),kind:'lt',path:p});if(layoutStore.pane==='tutor')RP.tutor();}
export function openLesson(){ltResume();}

/* ───── corpo da vista (editor + painel do passo); app.ts mantém o shim VIEW.lt ───── */
export function renderLtView(t:Tab,host:HTMLElement){hydrateLT();const f=ltFind(LTS.cur);if(!f){host.innerHTML='<div class="empty">Open a step from the Learning Track.</div>';return;}const p=t.path!;
  /* Passo de projecto: a lista de ficheiros do passo por cima do editor; o só de leitura abre
     sem se poder mudar (a avaliação usa sempre a cópia do curso). */
  const pj=f.s.project,curRel=pj?ltCurFile(f.s):'',ro=!!pj&&isReadonly(pj,curRel);
  const files=pj?`<div class="lt-files" role="tablist" aria-label="${esc(tt("projectFiles"))}">${projectPaths(pj).map(rel=>{const r=isReadonly(pj,rel);return `<button class="lt-fbtn notr${rel===curRel?' on':''}${r?' ro':''}" role="tab" aria-selected="${rel===curRel}" data-action="lt-file" data-on="${esc(rel)}" title="${esc(rel)}${r?' · '+esc(tt("readOnlyTitle")):''}">${esc(baseName(rel))}<small>${esc(rel.includes('/')?rel.slice(0,rel.lastIndexOf('/')):'')}</small>${r?`<i>${esc(tt("readOnly"))}</i>`:''}</button>`;}).join('')}</div>`:'';
  if(ltIsLesson(f.s)){host.innerHTML=`<div class="lt lt-read-only"><div class="lt-ed"><div class="lt-bar"><span class="lt-file notr">${esc(f.s.title)}</span><span class="sp"></span><button class="mini pri" id="lt-go" data-action="learn:go"></button></div></div><div class="lt-res" id="lt-res"></div></div>`;services.tabs!.miniOff();ltRes();return;}
  host.innerHTML=`<div class="lt"><div class="lt-ed">${files}<div class="lt-bar"><span class="lt-file notr">● ${esc(t.title)}</span><span class="sp"></span><button class="mini" data-action="learn:hood">${txt("underTheHood")}</button><button class="mini pri" id="lt-go" data-action="learn:go"></button></div><div class="lt-scroll"><div class="ed"><div class="ed-gut" id="ed-gut"></div><div class="ed-wrap"><div class="ed-hl" id="ed-hl"></div><textarea id="ed-ta" class="ed-ta" spellcheck="false" wrap="off" autocomplete="off" autocapitalize="off"></textarea></div></div></div></div><div class="lt-res" id="lt-res"></div></div>`;
  /* o texto e as escritas passam pelo editor: com blocos do Co-Dev por decidir, a textarea mostra-os (e não os deixa mudar) */
  const ta=$('#ed-ta') as HTMLTextAreaElement;ta.dataset.path=p;ta.value=editorOverlay.textOf(p,workspaceStore.files[p].content);ta.readOnly=ro;services.editor!.paintEd(p);services.tabs!.miniOff();ta.oninput=()=>{const real=editorOverlay.editOf(p,ta);if(real===null)return;workspaceStore.files[p].content=real;services.editor!.paintEd(p);services.tabs!.miniOff();LT_SUB=null;ltRes();};
  ta.onkeydown=e=>{const ind=findLanguage(ltLang(),PLUGINS)?.indent??'    ';if(autoEditKey(ta,e,{path:p,fallbackUnit:ind}))return;if(e.key==='Tab'){e.preventDefault();if(!document.execCommand('insertText',false,ind))ta.setRangeText(ind,ta.selectionStart,ta.selectionEnd,'end');(ta.oninput as ()=>void)();}};ta.onkeyup=ta.onclick=()=>services.editor!.stPos();ltRes();}
const tgt=(s:Step)=>s.target.replace(/^\n/,'').replace(/\n+$/,'').split('\n');
function drillState(s:Step){return drillMatch(tgt(s),workspaceStore.files[ltPath(s)]?workspaceStore.files[ltPath(s)].content:'');}
function ltRes(){hydrateLT();const f=ltFind(LTS.cur),el=$('#lt-res'),go=$('#lt-go');if(!f||!el||!go)return;const{s}=f,done=ltDone(s.id),pr=ltProg(s.id),open=stillOpen(pr);let h=`<div class="lt-kind"><span>${s.kind==='concept'?txt("concept"):s.kind==='drill'?txt("drill"):s.hintTexts?.length?`<span class="notr">${esc(tl(s.task||'write'))}</span>`:txt("challenge")}</span><b>${done&&!pr.redo?'✓ ':''}${s.kind==='challenge'&&pr.assisted?esc(ta("withHelp")):`+${s.points} pts`}</b></div>`;
  h+=ltReading(f);
  h+=ltPrepareCard(course());
  h+=ltClusterCard(course(),s);
  if(LT_HOOD)h+=`<div class="lt-card hood"><h3>${txt("underTheHood")}</h3><div class="notr">${md(s.intro)}</div><p class="lt-note">${tt("hoodNote")}</p></div>`;
  if(ltIsLesson(s)){h+=lessonHtml(lbView(s),s.title,s.intro,s.blocks)+`<div><button class="mini pri" data-action="learn:go">${txt("continue")}</button></div>`;go.textContent=txt("continue");}
  else if(s.kind==='concept'){h+=`<div class="lt-card notr"><h2>${esc(s.title)}</h2>${md(s.body)}</div>`;go.textContent=txt("continue");}
  else if(s.kind==='drill'){const d=drillState(s),hide=s.placeholder_policy!=='shown'&&!LTS.show[dk(s.id)]&&!done;if(d.all&&!done){LTS.done[dk(s.id)]=1;saveLT();if(layoutStore.pane==='tutor')RP.tutor();}const fin=ltDone(s.id);
    h+=`<div class="lt-card"><h2 class="notr">${esc(s.title)}</h2><div class="notr">${md(s.prompt)}</div><div class="lt-prog"><span class="lp-bar u-grow u-m0"><i data-sty-w="${d.total?d.n/d.total*100:0}%"></i></span><span>${tt("linesDone", {n:d.n,total:d.total})}</span>${hide?`<button class="mini" data-action="learn:showTarget" data-on="${esc(dk(s.id))}">${tt("showTarget")}</button>`:''}</div>
      <div class="lt-target notr">${d.T.map((l:string,i:number)=>{if(d.blank[i])return '<div class="tl gap"></div>';const cur=d.cur===i;return `<div class="tl${d.ok[i]?' ok':cur?' cur':''}"><span class="n">${d.ok[i]?'✓':d.num[i]}</span><div><code>${hide&&!d.ok[i]?'· · ·':hlLine(l,ltExt())||'&nbsp;'}</code>${(d.ok[i]||cur)&&s.line_comments&&s.line_comments[i]?`<small>${md(s.line_comments[i]).replace(/^<p>|<\/p>$/g,'')}</small>`:''}</div></div>`;}).join('')}</div></div>`;
    if(fin)h+=`<div class="lt-card ok"><h3>${tt("matches")}</h3><div class="notr">${md(s.explanation)}</div><p class="lt-note">${tt("matchesNote")}</p></div>`;go.textContent=fin?txt("continue"):txt("check");}
  else{
    /* Os testes ocultos ficam no backend e a avaliação é real, no contentor do curso (`submit_step`, ADR-0008).
       Sem simulação: o erro do backend aparece tal como vem. */
    const g=LT_GRADE&&LT_GRADE.step===s.id?LT_GRADE:null;
    h+=`<div class="lt-card"><h2 class="notr">${esc(s.title)}</h2><div class="notr">${md(s.instructions)}</div>${ltAids(s)}${s.project?`<p class="lt-note">${tt(s.project.live?"liveNote":"projectNote")}</p>`:''}</div>`;
    if(LT_SUB&&!LT_SUB.ok)h+=`<div class="lt-card bad"><h3>${LT_SUB.forbidden?txt("notYet"):tt("couldNotGrade")}</h3><p class="notr">${LT_SUB.why}</p>${LT_SUB.update?ltUpdateButton():''}</div>`;
    /* O resumo do avaliador vem em português (`testes falharam`, de todos os runners); a UI do
       Learning Track é em inglês, por isso o título é nosso e a saída crua mostra o detalhe. */
    if(g&&!g.passed)h+=`<div class="lt-card bad"><h3>${tt("hiddenFailed")}</h3><pre class="notr">${esc(g.raw.slice(0,4000))}</pre></div>`;
    if(open)h+=ltAssistCard(s,pr);
    if(!open){h+=pr.assisted?`<div class="lt-card ok assisted"><h3>${esc(ta("passedWithHelp"))}</h3><p>${esc(ta("passedWithHelpText",{points:String(s.points)}))}</p><div class="lt-assist-row"><button class="mini" data-action="lt-try" title="${esc(ta("tryYourselfHint"))}">${esc(ta("tryYourself"))}</button></div></div>`:`<div class="lt-card ok"><h3>${tt("passed")}</h3><p>${tt("hiddenPassed")}</p></div>`;
      if(g&&g.gabarito){const gb=g.gabarito,gf=gb.files||{};
        /* Num projecto a solução são ficheiros e não há complexidade a mostrar. */
        h+=`<div class="lt-card"><h3>${txt("referenceSolution")}</h3>${gb.time||gb.space?`<div class="lt-cx"><span>${tt("timeCx")} <b>${esc(gb.time)}</b></span><span>${tt("spaceCx")} <b>${esc(gb.space)}</b></span></div>`:''}${gb.solution?codePre(gb.solution.replace(/\n$/,''),ltExt()):''}${Object.keys(gf).map(rel=>`<div class="lt-gfile notr">${esc(rel)}</div>${codePre(gf[rel].replace(/^\n/,'').replace(/\n$/,''),(rel.split('.').pop()||'').toLowerCase())}`).join('')}<div class="notr">${md((currentLocale()==='ptAO'&&gb.justification_pt)||gb.justification)}</div></div>`;}}
    go.textContent=!open?txt("continue"):LT_GRADING?tt("grading"):txt("submit");}
  h+=`<div class="lt-help"><button class="mini" data-action="learn:ask">${txt("askTheTutor")}</button><span>${txt("theTutorExplainsAnd")}</span></div>`;const top=el.scrollTop;el.innerHTML=h;applyDrawnStyles(el);el.scrollTop=top;}
function ltGo(){const{s}=ltFind(LTS.cur)!,seq=ltSeq(),nx=seq[seq.findIndex((x:Step)=>x.id===s.id)+1];
  if(s.kind==='concept'&&!ltDone(s.id)){LTS.done[dk(s.id)]=1;saveLT();}
  else if(s.kind==='drill'&&!ltDone(s.id)){const d=drillState(s);toast(tt("linesMatch", {n:d.n,total:d.total}));ltRes();return;}
  else if(s.kind==='challenge'&&stillOpen(ltProg(s.id))){if(LT_GRADING)return;
    /* Projecto: vão os ficheiros editáveis (os só de leitura nunca); `code` é o principal. */
    const files=s.project?projectSubmission(s.project,rel=>workspaceStore.files[ltFilePath(s,rel)]?.content):undefined;
    const code=files?files[s.project!.main]:workspaceStore.files[ltPath(s)].content;
    LT_GRADING=true;LT_SUB=null;LT_GRADE=null;ltRes();
    gradeStep(tauriCourseGateway,s.id,code,ltLang(),files).then(g=>{LT_GRADE={...g,step:s.id};if(g.passed){LTS.done[dk(s.id)]=1;delete LTS.redo[dk(s.id)];saveLT();if(layoutStore.pane==='tutor')RP.tutor();}})
      .catch(e=>{const ban=/ANSWER_FORBIDDEN: (.+)/.exec(msg(e));
        LT_SUB=ban?{ok:false,forbidden:true,why:md(tl("forbidden",{what:ban[1]})).replace(/^<p>|<\/p>$/g,'')}:{ok:false,why:esc(msg(e)),update:needsUpdate(msg(e))};
        /* O cluster de prática não pode correr aqui: o cartão diz porquê e o que fazer. */
        if(isLiveUnavailable(msg(e)))delete LT_CLUSTER[course().id];
        /* Um curso por preparar: o backend recusa antes de compilar; volta a perguntar o estado
           para o cartão «Prepare this course» aparecer. */
        if(isNotPrepared(msg(e)))delete LT_PREP[course().id];}).finally(()=>{
        /* Um passo ao vivo pode ter criado o cluster: o cartão volta a perguntar o estado. */
        if(s.project?.live)delete LT_CLUSTER[course().id];
        LT_GRADING=false;ltRes();});return;}
  if(nx)ltOpen(nx.id);else{toast(txt("trackComplete"));if(layoutStore.pane==='tutor')RP.tutor();}}
/* ───── o Co-Dev completa o exercício (2026-12-07): o backend pede ao modelo (sem os testes nem a solução), os blocos
   aparecem no editor do exercício pela revisão de hunks do Co-Dev, e um passo que passa com algum aceite vale 0 pontos ───── */
let LT_ASSIST:{step:string;busy:boolean;text:string;bad:boolean;extra?:string}|null=null;
function ltAssistCard(s:Step,pr:Progress):string{
  if(!tauriCourseGateway.available()||!services.proposals)return '';
  const a=LT_ASSIST&&LT_ASSIST.step===s.id?LT_ASSIST:null,busy=!!a?.busy;
  return `<div class="lt-card lt-assist">${pr.assisted?`<p class="lt-note">${esc(ta("pendingHelp"))}</p>`:''}<div class="lt-assist-row"><button class="mini" data-action="lt-complete"${busy?' disabled':''}>${esc(busy&&!a?.text?ta("completing"):ta("complete"))}</button>${pr.assisted?`<button class="mini" data-action="lt-try" title="${esc(ta("tryYourselfHint"))}"${busy?' disabled':''}>${esc(ta("tryYourself"))}</button>`:''}</div><p class="lt-note">${esc(ta("completeHint"))}</p>${a&&a.text?`<p class="lt-assist-msg${a.bad?' bad':''}">${esc(a.text)}</p>`:''}${a&&a.extra?`<p class="lt-note notr">${esc(a.extra)}</p>`:''}</div>`;}
const ltKey=(s:Step,rel:string)=>rel?ltFilePath(s,rel):ltPath(s);
async function ltComplete(say?:(text:string)=>void):Promise<void>{
  hydrateLT();const f=ltFind(LTS.cur);if(!f||f.s.kind!=='challenge')return;const s=f.s,propose=services.proposals?.proposeInEditor;
  if(!propose||(LT_ASSIST&&LT_ASSIST.busy))return;
  if(editorStore.currentTabId!=='lt')services.tabs!.show('lt');
  LT_ASSIST={step:s.id,busy:true,text:'',bad:false};ltRes();
  const g=LT_GRADE&&LT_GRADE.step===s.id&&!LT_GRADE.passed?LT_GRADE.raw:undefined;
  const out=await completeExercise({
    complete:tauriLearnComplete.complete,
    model:()=>services.codevReview?.reviewer()??null,
    propose:(rel,content,reason)=>{LT_ASSIST={step:s.id,busy:true,text:ta("proposed"),bad:false};ltRes();return propose(ltKey(s,rel),content,reason);},
    show:rel=>{if(rel!==ltCurFile(s))ltPickFile(rel);},
  },{stepId:s.id,language:ltLang(),locale:currentLocale(),project:s.project,current:rel=>workspaceStore.files[ltKey(s,rel)]?.content??(rel?s.project!.files[rel]:''),grader:g},c=>c.note||ta("reason"));
  const usage=(c:Completion)=>[c.ignored.length?ta("ignored",{files:c.ignored.join(', ')}):'',ta("cost",{model:c.model,tokens:String(c.inputTokens+c.outputTokens),cost:c.costUsd!=null?` · US$ ${c.costUsd.toFixed(4)}`:''})].filter(Boolean).join(' · ');
  let text:string,bad=false,extra='';
  if(out.kind==='no-model'){text=ta("noModel");bad=true;}
  else if(out.kind==='error'){text=ta("failed",{e:out.message});bad=true;}
  else if(out.kind==='nothing'){text=ta("nothing");extra=usage(out.completion);}
  else{extra=usage(out.completion);if(out.applied>0){LTS.assisted[dk(s.id)]=1;saveLT();text=ta("accepted",{applied:String(out.applied),total:String(out.total)});}else text=ta("rejected");}
  LT_ASSIST={step:s.id,busy:false,text,bad,extra};if(LTS.cur===s.id)ltRes();if(layoutStore.pane==='tutor')RP.tutor();
  say?.(text);}
/** «Tentar sozinho»: volta ao código inicial e tira a ajuda; um passo que já tinha passado fica aberto sem os pontos. */
function ltTryYourself(){hydrateLT();const f=ltFind(LTS.cur);if(!f||f.s.kind!=='challenge'||LT_ASSIST?.busy)return;const s=f.s,k=dk(s.id);
  for(const p of starterOf(s.starter||'',s.project)){const key=ltKey(s,p.rel);workspaceStore.files[key]={...(workspaceStore.files[key]||{orig:null}),content:p.content};}
  delete LTS.assisted[k];if(ltDone(s.id))LTS.redo[k]=1;saveLT();LT_GRADE=null;LT_SUB=null;
  LT_ASSIST={step:s.id,busy:false,text:ta("tryAgainNote",{points:String(s.points)}),bad:false};
  if(editorStore.currentTabId==='lt')services.tabs!.show('lt');else ltRes();if(layoutStore.pane==='tutor')RP.tutor();}
/** O chat: com o exercício aberto e por passar, um pedido para o completar segue este caminho em vez do modelo. */
function wantsCompletion(q:string):boolean{hydrateLT();if(editorStore.currentTabId!=='lt'||!LTS.lang||!COURSES[LTS.lang]||!tauriCourseGateway.available()||!services.proposals)return false;
  const f=ltFind(LTS.cur);return !!f&&f.s.kind==='challenge'&&stillOpen(ltProg(f.s.id))&&asksToComplete(q);}
/** Completa o exercício aberto a pedido do chat; `say` recebe o que se diz ao começar e no fim. */
function completeOpen(say:(text:string)=>void):Promise<void>{const f=ltFind(LTS.cur);if(f)say(ta("chatStarted",{title:f.s.title}));return ltComplete(say);}
/** «Perguntar ao Tutor»: o modelo em uso responde na conversa, só com palavras — nada se propõe no editor (P7a). */
function ltAsk():void{const{s}=ltFind(LTS.cur)!;agentStore.persona='tutor';agentPill();
  const g=LT_GRADE&&LT_GRADE.step===s.id&&!LT_GRADE.passed?LT_GRADE.raw:undefined;
  void codevAsk.ask({intent:'explain',text:ta(g?"askTutorFailed":"askTutorHelp",{title:s.title,course:course().title}),send:true,remember:true,
    context:tutorContext(s,ltLang(),rel=>workspaceStore.files[ltKey(s,rel)]?.content,g).map(c=>({kind:'lesson' as const,...c}))});}

/* ── publicar no window: tutor.ts/visualizer.ts/v5.ts e os shims de app.ts lêem por global ── */
/* o `openLesson` já não se publica (U7p10): a paleta e o menu importam-no; o `nextLesson` (devolvia sempre [0,0]) saiu. */
/* a API que o pane do tutor lê (ADR-0004, U7g): o tutor avalia antes deste módulo, por isso não o importa — usa o registo */
services.learn = { LTS, saveLT, LT_BADGE, course, ltUnits, ltDone, ltSeq, ltPts, stars, ltOnboard, ltOpen, wantsCompletion, completeOpen };
export { LTS, saveLT, LT_BADGE, course, ltUnits, ltDone, ltSeq, ltPts, stars, ltOnboard, ltOpen, wantsCompletion, completeOpen };
/* registo da vista pela própria feature (ADR-0004, U4j2 — era um shim no app.ts; o visualizer decora-a no boot7) */
VIEW.lt = renderLtView;

/* acções do onboarding e do editor de exercícios (ADR-0004, U5c): eram `onclick="…"` inline, que liam e
   escreviam o ONB/LT_HOOD/LTS no window e chamavam as funções publicadas, ao clicar; vão pelo
   despachante partilhado, que faz o mesmo no acto. */
registerActions({
  "learn:level": { click: (c) => { const o = ONB.levels; if (o.includes(c.on)) o.splice(o.indexOf(c.on), 1); else o.push(c.on); ltOnboard(2); } },
  "learn:close": { click: onbClose },
  "learn:back": { click: () => void ltOnboard(1) },
  "learn:start": { click: () => void ltStart() },
  "learn:hood": { click: () => { LT_HOOD = !LT_HOOD; ltRes(); } },
  "learn:showTarget": { click: (c) => { LTS.show[c.on] = 1; saveLT(); ltRes(); } },
  "learn:ask": { click: () => void ltAsk() },
  "learn:go": { click: () => void ltGo() },
});
