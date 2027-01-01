/* ═════════ arranque do IDE: boot, boot3…boot6 (ADR-0004, U4j5c) ═════════
   Os passos de arranque que viviam no app.ts — movidos sem mudar, na mesma posição do main.ts (logo
   depois do app/commands.ts). O src/startup.ts chama-os por ordem (`boot();…boot7();i18nBoot()`)
   depois de todos os donos publicarem os seus. Ajustam ACTS/MENUS/CMD, que se dissolvem quando
   cada feature registar os seus comandos (U7). O CMD e o buildMenus importam-se do
   app/commands.ts: são as mesmas ligações locais que estes passos usavam no app.ts. */
import { show, stepTab, tabOf } from "../features/tabs";
import { setVar, hydrate, log, mkRz, badges, goPane, setPanelTab } from "../features/shell";
import { openArch } from "../features/arch/index";
import { openProject } from "../features/project/index";
import { showOnStartup as showWelcomeOnStartup, STORAGE_KEY as WELCOME_STORAGE_KEY } from "../features/welcome/domain/progress";
import { LS } from "./store/storage";
import { services } from "./services";
import { openCodevRun } from "../features/codev/index";
import { CMD, buildMenus } from "./commands";
import { buildDocker, ACTS } from "../boot";
import { openManageMenu } from "../features/manage-menu";
import type { AppCmd } from "./ide-globals";
import { translator } from "./i18n";
import { BOOT_MESSAGES } from "./boot-steps.messages";
import { MENUS_MESSAGES } from "./menus-messages";
import { LABELS_MESSAGES } from "./labels-messages";
import { applyFrameTexts } from "./frame-texts";
import { loadTeam, HT, applyTemplate, openTeam, agentPill, capModeToCeiling } from "../features/team";
import { ltResume, ltOnboard, openLesson } from "../features/learn";
import { loadSD, openStudio, setDrift } from "../features/studio";
import { openBoard, genBacklog } from "../features/board";
import { closePal, palDraw, palRun, PITEMS, palState } from "../features/palette";
import { loadCfg } from "./store/config";
import { resetWorkspace, refresh } from "../features/workspace";
import { buildActivity } from "../features/shell";
import { runLabel, assistantCenter, newChat, updateAgentUI } from "../features/codev";
import { layoutStore, editorStore, agentStore } from "./store";
import { syncTree } from "../features/explorer";
import { setTheme } from "../features/theme";
import { termClear } from "../features/terminal";
import { rtConnect, k8sConnect, dxDeploy, dcAttach, drawRemote, promote, openEnvs, ENVS } from "../features/infra";
import { gfPrompt, finishFlow, openGraph } from "../features/scm";
import { buildMenubar } from "../features/menus";
import { dbgStep, dbgStepInto, toggleBp, drawDbg } from "../features/debug";
import { explainCmd, reviewCmd, hoodCmd } from "../features/codereview";
import { dxStop, drawStack } from "../features/stack";
import { runProject, runOrDebug, stopRunOrDebug } from "./run-keys";
import { designStore } from "./store/design";
import { RP } from "./store/registry";
import { MENUS } from "./store/commands";
import { whileRunning } from "./run-clock";
import { $, svg, toast, $$ } from "../core";
/** Os textos deste módulo vêm do catálogo (ADR-0004, U6c). */
const txt = translator(BOOT_MESSAGES);
const tmn = translator(MENUS_MESSAGES);
const tlb = translator(LABELS_MESSAGES);


function boot(){applyFrameTexts();loadCfg();resetWorkspace();syncTree();
  ACTS.length=0;ACTS.push({ic:'explorer',pane:'explorer',title:'Explorer'},{ic:'search',pane:'search',title:tmn('search')},{ic:'scm',pane:'scm',title:'Source Control'},{ic:'run',pane:'run',title:'Run and Debug'},{ic:'test',pane:'test',title:'Testing'},{ic:'ext',pane:'ext',title:'Extensions'},{ic:'sparkle',pane:'codev',title:'Co-Dev',acc:1},{ic:'account',pane:'account',title:tlb('account'),spacer:1},{ic:'settings',pane:'settings',title:tmn('settings')});
  $('#brand')!.innerHTML=svg('sparkle');buildMenus();buildMenubar();buildActivity();buildDocker();$('.act')!.classList.add('on');
  $$('.ptab').forEach(b=>b.onclick=()=>setPanelTab(b.dataset.pt!));
  mkRz($('#rsz-side')!,'--side-w',250,170,460,()=>services.layout?.sidebarRight()===true,'.mid>.side');mkRz($('#rsz-agent')!,'--agent-w',380,300,640,()=>services.layout?.sidebarRight()!==true,'.mid>.agent');
  const pi=$('#pal-in');pi!.oninput=()=>{palState.idx=0;palDraw();};pi!.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();palState.idx=Math.min(PITEMS.length-1,palState.idx+1);palDraw();}else if(e.key==='ArrowUp'){e.preventDefault();palState.idx=Math.max(0,palState.idx-1);palDraw();}else if(e.key==='Enter'){e.preventDefault();palRun(palState.idx);}};
  $('#pal')!.onclick=e=>{const it=(e.target as Element).closest<HTMLElement>('.pi');if(it)palRun(+it.dataset.i!);else if(!(e.target as Element).closest('.pal-box'))closePal();};
  /* teclado do #ag-input: dono agora o compositor (features/codev/ui/composer.ts) */
  $('#pc-terminal')!.onclick=()=>{if(!String(getSelection())){const c=$('#cmd');if(c)c.focus({preventScroll:true});}};
  $('#pc-output')!.innerHTML='';log('co-dev',tlb('ready',{n:agentStore.connectedProviders().length}));
  termClear();whileRunning(runLabel,1000);
  newChat();setTheme(layoutStore.theme);
  /* r23 F6: «Show welcome page on startup» (desligado, o arranque abre o editor vazio) */
  const wel=showWelcomeOnStartup(LS.get(WELCOME_STORAGE_KEY,null));editorStore.tabs=wel?[{id:'welcome',title:tmn('welcome'),kind:'welcome'}]:[];refresh(false,true);show(wel?'welcome':null);
  if(innerWidth<1000){setVar('--side-w','0px');}else $('#tgl-side')!.classList.add('on');$('#tgl-panel')!.classList.add('on');
  if(innerWidth<860){setVar('--panel-h','0px');$('#tgl-panel')!.classList.remove('on');assistantCenter();}
  hydrate();if(document.activeElement&&(document.activeElement as HTMLElement).blur)(document.activeElement as HTMLElement).blur();
  let tries=0;(function live(){if(window.claude&&typeof window.claude.use==='function'){window.claude.use('sample').then(s=>{agentStore.sampler=s||null;updateAgentUI();const t=tabOf(editorStore.currentTabId);if(t&&t.kind==='settings')show(editorStore.currentTabId);if(RP[layoutStore.pane])RP[layoutStore.pane]();}).catch(()=>{});}else if(++tries<25)setTimeout(live,300);})();}
function boot3(){loadTeam();designStore.current=loadSD();
  const i=ACTS.findIndex(a=>a.pane==='codev');ACTS.splice(i+1,0,{ic:'book',pane:'tutor',title:'Tutor'},{ic:'cube',run:openStudio,title:tlb('architectureStudio')},{ic:'split',run:openBoard,title:tlb('board')});buildActivity();$('.act')!.classList.add('on');
  $('.side')!.insertAdjacentHTML('beforeend','<div class="pane" id="pane-tutor"></div>');
  /* o #pill-agent nasce no compositor (features/codev/ui/composer.ts); só se cria aqui se faltar */
  if(!$('#pill-agent'))$('.comp-bar')!.insertAdjacentHTML('afterbegin',`<button class="pill" id="pill-agent" title="${txt("assistantForThisConversation")}" data-action="chrome:pickAgent"></button>`);agentPill();
  $('#st-pos')!.insertAdjacentHTML('beforebegin',`<button class="si opt" id="st-blame" title="${txt("lastCommitThatTouched")}"></button>`);
  MENUS.splice(7,0,{t:tlb('project'),items:[{l:tlb('architectureStudio'),act:openStudio},{l:tlb('boardKanban'),act:openBoard},{l:tlb('generateBacklogFromTheStudio'),act:genBacklog},{sep:1},{l:tlb('teamAndHarness'),act:()=>openTeam()},{l:tlb('commitGraph'),act:()=>openGraph()},{l:'Gitflow',sub:[{l:tlb('startFeature'),act:()=>gfPrompt('feature')},{l:tlb('startFix'),act:()=>gfPrompt('fix')},{l:tlb('startRelease'),act:()=>gfPrompt('release')},{l:tlb('finishCurrentBranch'),act:()=>void finishFlow()}]},{sep:1},{l:'Tutor',act:()=>{goPane('tutor');openLesson();}}]});$('#menubar')!.innerHTML='';buildMenubar();
  refresh(false,true);show(editorStore.currentTabId);badges();}
function boot4(){CMD.push([tlb('learningTrackContinue'),'',()=>{goPane('tutor');ltResume();}],[tlb('learningTrackChange'),'',()=>ltOnboard(1)],[tlb('projectRunWholeStack'),'Ctrl+F5',runProject],[tlb('projectStopTheStack'),'',dxStop],[tlb('preferencesLanguageEnglish'),'',()=>services.i18n!.setLocale('en')],[tlb('preferencesLanguagePortuguese'),'',()=>services.i18n!.setLocale('ptAO')]);
  const pm=MENUS.find(m=>m.t===tlb('project'));if(pm){pm.items!.unshift({l:tlb('runWholeStack'),k:'Ctrl+F5',act:runProject},{l:tlb('stopTheStack'),act:dxStop},{sep:1});const ti=pm.items!.findIndex(i=>i.l==='Tutor');if(ti>=0)pm.items![ti]={l:tlb('learningTrack'),act:ltResume};}
  const rm=MENUS.find(m=>m.t==='Run');if(rm)rm.items!.unshift({l:tlb('runWholeStack'),k:'Ctrl+F5',act:runProject},{l:tlb('stopTheStack'),act:dxStop},{sep:1});$('#menubar')!.innerHTML='';buildMenubar();
  const ta=ACTS.find(a=>a.pane==='tutor');if(ta){ta.title=tlb('learningTrack');buildActivity();$('.act')!.classList.add('on');}
  $('.panel-tabs .panel-tools')!.insertAdjacentHTML('beforebegin','<button class="ptab" data-pt="services">Services</button>');$('.panel-body')!.insertAdjacentHTML('beforeend','<div class="pcontent" id="pc-services"></div>');$$('.ptab').forEach(b=>b.onclick=()=>setPanelTab(b.dataset.pt!));
  $('#st-tests')!.insertAdjacentHTML('afterend',`<button class="si u-green" id="st-stack" title="${txt("runningStack")}" data-action="chrome:setPanelTab" data-on="services"></button>`);$('#st-stack')!.style.display='none';
  designStore.current=loadSD();/* o desenho do projecto (ou vazio) — o semeado saiu (ADR-0006, R6a) */
  drawStack();refresh(false,true);show(editorStore.currentTabId);}
/* boot5/boot6: os passos de arranque das camadas v5/v6 (ADR-0004, U4g7), verbatim, junto do
   boot/boot3/boot4 — a mesma natureza. Os nomes livres resolvem como no módulo de origem: o CMD
   é o mesmo objecto publicado (só mutado). */
function boot5(){ENVS.rtOn=false;ENVS.k8sOn=false;const capped=capModeToCeiling();if(capped){toast(capped);log('harness',capped);}
  for(let i=ACTS.length-1;i>=0;i--)if(['run','ext','account'].includes(ACTS[i].pane!))ACTS.splice(i,1);const bi=ACTS.findIndex(a=>a.run===openBoard);ACTS.splice(bi+1,0,{ic:'container',pane:'infra',title:'Infra'});const st=ACTS.find(a=>a.pane==='settings');if(st)st.spacer=1;buildActivity();$('.act')!.classList.add('on');
  $('.side')!.insertAdjacentHTML('beforeend','<div class="pane" id="pane-infra"></div>');const tm=$('.tmux');if(tm)tm.remove();
  const drop=['Selection','Go','Terminal'],ed=MENUS.find(m=>m.t==='Edit'),sel=MENUS.find(m=>m.t==='Selection'),go=MENUS.find(m=>m.t==='Go');if(ed&&sel&&go)ed.items!.push({sep:1},...go.items!.filter(i=>!i.sep).slice(0,3),{sep:1},...sel.items!.filter(i=>!i.sep));
  for(let i=MENUS.length-1;i>=0;i--)if(drop.includes(MENUS[i].t))MENUS.splice(i,1);const pm=MENUS.find(m=>m.t===tlb('project'));if(pm)pm.items!.splice(1,0,{l:'System architecture',act:openArch});if(pm)pm.items!.splice(3,0,{l:'⎈ Deploy to Kubernetes',act:dxDeploy},{l:tlb('attachProjectToAContainer'),act:dcAttach},{l:'Infra: socket and KUBECONFIG',act:()=>goPane('infra')});if(pm)pm.items!.unshift({l:tlb('boardBacklogAndSprints'),act:()=>openProject()});$('#menubar')!.innerHTML='';buildMenubar();
  for(let i=CMD.length-1;i>=0;i--)if(/Run and Debug|Extensions/.test(CMD[i][0]))CMD.splice(i,1);
  CMD.push(['Project: Deploy to Kubernetes','',dxDeploy],['Infra: Connect container socket','',()=>{goPane('infra');if(!ENVS.rtOn)rtConnect();}],['Infra: Connect cluster (KUBECONFIG)','',()=>{goPane('infra');if(!ENVS.k8sOn)k8sConnect();}],['Infra: Attach project to a container','',dcAttach],...Object.entries(HT).map(([k,h]): AppCmd=>['Harness: Apply template — '+h.n,'',()=>{applyTemplate(k);openTeam();}]));
  const tt=tabOf('team');if(tt)tt.title=tlb('teamAndHarness');updateAgentUI();drawRemote();refresh(false,true);show(editorStore.currentTabId);}
function boot6(){ACTS.length=0;ACTS.push({ic:'explorer',pane:'explorer',title:'Explorer (Ctrl+Shift+E)'},{ic:'search',pane:'search',title:'Search (Ctrl+Shift+F)'},{ic:'scm',pane:'scm',title:'Source Control (Ctrl+Shift+G)'},{ic:'run-debug',pane:'debug',title:'Run and Debug (Ctrl+Shift+D)'},{ic:'remote-explorer',pane:'remote',title:'Remote Explorer'},{ic:'ext',pane:'ext',title:'Extensions (Ctrl+Shift+X)'},{ic:'test',pane:'test',title:'Testing'},
   {ic:'sparkle',pane:'codev',title:'Co-Dev (Ctrl+Shift+A)',acc:1},{ic:'layers',pane:'sessions',title:'Sessions and worktrees'},{ic:'tasks',pane:'tasks',title:'Tasks (Ctrl+Shift+T)'},{ic:'kanban',run:()=>openProject(),title:tlb('project')},{ic:'cube',run:openStudio,title:'Studio'},{ic:'container',pane:'infra',title:'Infra and environments'},{ic:'book',pane:'tutor',title:tlb('learningTrack')},{ic:'account',pane:'account',title:tlb('account'),spacer:1},{ic:'gear',pane:'settings',title:tlb('manage'),menu:openManageMenu});buildActivity();
  ['debug','ext','tasks','sessions'].forEach(p=>{if(!$('#pane-'+p))$('.side')!.insertAdjacentHTML('beforeend',`<div class="pane" id="pane-${p}"></div>`);});const a=$(`.act[data-pane="${layoutStore.pane}"]`);if(a)a.classList.add('on');
  $('.panel-tabs .panel-tools')!.insertAdjacentHTML('beforebegin','<button class="ptab" data-pt="dbg">Debug assistant</button>');$('.panel-body')!.insertAdjacentHTML('beforeend','<div class="pcontent" id="pc-dbg"></div>');$$('.ptab').forEach(b=>b.onclick=()=>{setPanelTab(b.dataset.pt!);if(b.dataset.pt==='dbg')drawDbg();});drawDbg();
  $('#st-lang')!.insertAdjacentHTML('beforebegin','<span class="si opt u-accent-h" id="st-chord"></span>');
  const rm=MENUS.find(m=>m.t==='Run');if(rm)rm.items=[{l:'Start Debugging',k:'F5',act:runOrDebug},{l:tlb('runWholeStack'),k:'Ctrl+F5',act:runProject},{l:tlb('stopTheStack'),act:dxStop},{l:'Select Run Configuration…',act:()=>{void services.runner?.select();}},{sep:1},{l:'Step Over',k:'F10',act:dbgStep},{l:'Step Into',k:'F11',act:()=>dbgStepInto()},{l:'Stop Debugging',k:'Shift+F5',act:stopRunOrDebug},{l:'Toggle Breakpoint',k:'F9',act:()=>{const t=tabOf(editorStore.currentTabId),ta=$('#ed-ta') as HTMLTextAreaElement|null;if(t&&t.path&&ta)toggleBp(t.path,ta.value.slice(0,ta.selectionStart).split('\n').length);}},{sep:1},{l:'⎈ Deploy to Kubernetes',act:dxDeploy},{l:'Environments and promotion',act:openEnvs},{sep:1},{l:'Run Project…',act:()=>goPane('run')},{l:'Run Tests',act:()=>goPane('test')}];
  const cm=MENUS.find(m=>m.t==='Co-Dev');if(cm){const ds=Object.getOwnPropertyDescriptor(cm,'items'),its=()=>ds!.get?ds!.get.call(cm):ds!.value;Object.defineProperty(cm,'items',{configurable:true,get:()=>[{l:tlb('explain'),k:'Ctrl+K E',act:()=>explainCmd()},{l:'Code Review',k:'Ctrl+K R',act:reviewCmd},{l:'Debug',k:'F5',act:runOrDebug},{l:'Under the Hood',k:'Ctrl+K U',act:hoodCmd},{sep:1},...its()]});}
  const vm=MENUS.find(m=>m.t==='View');if(vm){const ds=Object.getOwnPropertyDescriptor(vm,'items'),g=()=>ds!.get?ds!.get.call(vm):ds!.value;Object.defineProperty(vm,'items',{configurable:true,get:()=>[...g(),{sep:1},{l:tlb('tasks'),k:'Ctrl+Shift+T',act:()=>goPane('tasks')},{l:'Run and Debug',k:'Ctrl+Shift+D',act:()=>goPane('debug')},{l:'Extensions',k:'Ctrl+Shift+X',act:()=>goPane('ext')},{l:'Debug assistant',act:()=>setPanelTab('dbg')},{sep:1},{l:tmn('nextTab'),k:'Ctrl+Tab',act:()=>stepTab(1)},{l:tmn('previousTab'),k:'Ctrl+Shift+Tab',act:()=>stepTab(-1)}]});}
  $('#menubar')!.innerHTML='';buildMenubar();
  CMD.push(['Co-Dev: Explain','Ctrl+K E',()=>explainCmd()],['Co-Dev: Code Review','Ctrl+K R',reviewCmd],['Co-Dev: Under the Hood','Ctrl+K U',hoodCmd],['Debug: Start Debugging','F5',runOrDebug],['Debug: Step Over','F10',dbgStep],['Debug: Step Into','F11',()=>dbgStepInto()],['Debug: Stop','Shift+F5',stopRunOrDebug],['Debug: Toggle Breakpoint','F9',()=>{const t=tabOf(editorStore.currentTabId),ta=$('#ed-ta') as HTMLTextAreaElement|null;if(t&&t.path&&ta)toggleBp(t.path,ta.value.slice(0,ta.selectionStart).split('\n').length);}],
   ['View: Tasks','Ctrl+Shift+T',()=>goPane('tasks')],[tlb('viewRunAndDebug'),'Ctrl+Shift+D',()=>goPane('debug')],[tlb('viewExtensions'),'Ctrl+Shift+X',()=>goPane('ext')],['Extensions: Install from VSIX…','',()=>{goPane('ext');$('#vsix-in')!.click();}],['Environments: Open','',openEnvs],['Environments: Promote Local → Staging','',()=>promote('staging')],['Environments: Promote Staging → Production','',()=>promote('production')],['Studio: Compare design with Local','',()=>{setDrift('local');openStudio();}],['Project: System architecture','',openArch],['Co-Dev: Run, checkpoints and permissions','',openCodevRun],['Project: Board','',()=>openProject('board')],['Project: Backlog','',()=>openProject('backlog')],['Project: Reports','',()=>openProject('reports')]);
  CMD.forEach(c=>{if(c[0]===tlb('projectRunWholeStack'))c[1]='Ctrl+F5';});services.ext?.cmds();refresh(false,true);show(editorStore.currentTabId);badges();}

export { boot, boot3, boot4, boot5, boot6 };
