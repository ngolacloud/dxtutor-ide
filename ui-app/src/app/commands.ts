/* ═════════ comandos e menus do IDE (ADR-0004, U4j5c) ═════════
   A paleta de comandos (`CMD`), a barra de menus (`buildMenus`) que viviam
   no app.ts — movidos sem mudar, na mesma posição do main.ts (logo antes do app/boot-steps.ts). O `CMD`
   lê o `THEMES` e guarda várias acções por valor ao avaliar (como antes). Dissolvem-se quando cada
   feature registar os seus comandos (U7). */
import { getVar, sideOpen, goPane, setPanelTab, toggleSide, togglePanel } from "../features/shell";
import { short } from "../features/workspace";
import type { AppCmd, AppMenu } from "./ide-globals";
import { codevAsk } from "./codev-ask";
import { openWelcome, pickWalkthrough } from "../features/welcome/index";
import { openCodevRun } from "../features/codev/index";
import { GIT_COMMANDS } from "../features/scm/extras";
import { openLesson } from "../features/learn"; /* avalia antes (main.ts): o import não muda a ordem (U7p10) */
import { openHoodReal, openTrace } from "../features/hood/index";
import { openOps, openPlatform } from "../features/ops/index";
import { openVault } from "../features/vault/index";
import { openDeploy } from "../features/deploy/index";
import { openDeps, openOnboarding } from "../features/codebase/index";
import { dbgAttach, dbgTest, dbgRecordTest, dbgRestart, dbgRunToCursor, dbgStepOut } from "../features/debug";
import { openAnalysis, openSettings, MODES, CKPT, pickModel, assistantCenter, openManager, newChat, agCtl, toggleAgent, toggleChat } from "../features/codev";
import { edCmd } from "../features/editor";
import { stepTab, closeTab, openPath, openTab, tabOf } from "../features/tabs";
import { restoreCkpt } from "../features/checkpoint";
import { openStudio } from "../features/studio";
import { openBoard, genBacklog, newIssue, runSprint } from "../features/board";
import { palette } from "../features/palette"; /* U7p19: a paleta avalia antes (main.ts) — o import não muda a ordem */
import { translator } from "./i18n";
import { services } from "./services";
import { COMMANDS_MESSAGES, THEME_LABEL } from "./commands-messages";
import { MENUS_MESSAGES } from "./menus-messages";
import { agentStore, layoutStore } from "./store";
import { openTeam, pickAgent } from "../features/team";
import { nextProblem } from "../features/diagnostics";
import { THEMES, setTheme } from "../features/theme";
import { newFile, newFolder } from "../features/explorer";
import { termClear } from "../features/terminal";
import { gfPrompt, pickBranch, openGraph, gfFinish } from "../features/scm";

const tcm = translator(COMMANDS_MESSAGES);
/* ADR-0011 C2d: os rótulos da barra de menus por chave (os iguais nas duas línguas ficam literais) */
const tmn = translator(MENUS_MESSAGES);

/* O global MENUS (declarado em pair.ts) não conhece os separadores/submenus que se constroem aqui:
   neste módulo vê-se com o tipo completo. Declaração só de tipo: continua a resolver o global no acto. */
declare const MENUS: AppMenu[];

export const CMD: AppCmd[]=[
  /* r23 F6: a página de boas-vindas e os walkthroughs (features/welcome) */
  ['Help: Welcome','',()=>openWelcome()],['Help: Walkthroughs','',()=>pickWalkthrough()],
  ['Ir para ficheiro…','Ctrl+P',()=>palette('')],['Mostrar todos os comandos','Ctrl+Shift+P',()=>palette('>')],['Ir para a linha…','Ctrl+G',()=>palette(':')],['Ir para o próximo problema','F8',()=>nextProblem()],
  ['Ficheiro: Novo ficheiro…','',newFile],['Ficheiro: Nova pasta…','',newFolder],
  ['Ver: Explorer','Ctrl+Shift+E',()=>goPane('explorer')],['Ver: Pesquisa','Ctrl+Shift+F',()=>{goPane('search');$('#s-q')!.focus();}],['Ver: Source Control','Ctrl+Shift+G',()=>goPane('scm')],['Ver: Run and Debug','',()=>goPane('run')],['Ver: Testing','',()=>goPane('test')],['Ver: Extensions','',()=>goPane('ext')],
  ['Ver: Alternar barra lateral','Ctrl+B',toggleSide],['Ver: Alternar painel','Ctrl+J',togglePanel],['Ver: Terminal','Ctrl+`',()=>setPanelTab('terminal')],['Ver: Problemas','Ctrl+Shift+M',()=>setPanelTab('problems')],['Ver: Output do Co-Dev','',()=>setPanelTab('output')],
  [tcm('toggleChat'),'Ctrl+L',()=>toggleChat()],['Co-Dev: Focar a conversa','',()=>focusAgent()],['Co-Dev: Abrir no centro','',()=>assistantCenter()],['Co-Dev: Painel de conhecimento','Ctrl+Shift+A',()=>goPane('codev')],['Co-Dev: Gestor de missões','',()=>openManager()],['Co-Dev: Nova conversa','',()=>newChat()],['Co-Dev: Escolher modelo…','',()=>pickModel()],
  ['Co-Dev: Modo Manual','',()=>setMode('manual')],['Co-Dev: Modo Assistido','',()=>setMode('assist')],['Co-Dev: Modo Auto','',()=>setMode('auto')],
  ['Co-Dev: Parar execução','',()=>agCtl('stop')],['Co-Dev: Restaurar último checkpoint','',()=>CKPT.length?restoreCkpt(CKPT[0].id):toast('Sem checkpoints')],
  ['Git: Commit…','',()=>{goPane('scm');$('#scm-msg')!.focus();}],['Git: Mudar de ramo…','',pickBranch],
  ['Run: Projectos e comandos…','',()=>goPane('run')],['Run: Testes do projecto','',()=>goPane('test')],/* eram cargo test/build e dx lint fixos do workspace de demonstração (ADR-0006, R2d) */
  ['Preferências: Definições','Ctrl+,',()=>openSettings()],...Object.keys(THEMES).map((n): AppCmd=>[tcm('theme',{name:THEME_LABEL[n]?tcm(THEME_LABEL[n]):n}),'',()=>setTheme(n)]),
  ['Ajuda: Bem-vindo','',()=>openTab({id:'welcome',title:'Bem-vindo',kind:'welcome'})],['Ajuda: O que mudou e porquê','',()=>openAnalysis()]];
const cmd=(l: string)=>()=>CMD.find(c=>c[0]===l)![2]();
export function buildMenus(){MENUS.length=0;MENUS.push(
  {t:'File',get items(){return[{l:tmn('newFileDots'),act:newFile},{l:tmn('newFolderDots'),act:newFolder},{sep:1},{l:tmn('openFileDots'),k:'Ctrl+P',act:()=>palette('')},{l:tmn('openRecent'),sub:Object.keys(FS).filter(p=>/\.(rs|ts|sql)$/.test(p)).slice(0,6).map(p=>({l:short(p),act:()=>openPath(p)}))},{sep:1},{l:tmn('save'),k:'Ctrl+S',act:()=>toast('Auto Save activo — já está guardado')},{sep:1},{l:tmn('preferences'),sub:[{l:tmn('settings'),k:'Ctrl+,',act:openSettings},{l:tmn('theme'),sub:Object.keys(THEMES).map(n=>({l:n,on:n===layoutStore.theme,act:()=>setTheme(n)}))}]},{sep:1},{l:tmn('closeTab'),act:()=>cur&&closeTab(cur)}];}},
  {t:'Edit',items:[{l:tmn('undo'),k:'Ctrl+Z',act:()=>edCmd('undo')},{l:tmn('redo'),k:'Ctrl+Y',act:()=>edCmd('redo')},{sep:1},{l:tmn('searchInFiles'),k:'Ctrl+Shift+F',act:cmd('Ver: Pesquisa')},{l:tmn('replaceInFiles'),act:()=>{goPane('search');$('#s-r')!.focus();}}]},
  {t:'Selection',items:[{l:tmn('selectAll'),k:'Ctrl+A',act:()=>edCmd('selectAll')},{l:tmn('selectLine'),act:()=>edCmd('line')},{sep:1},{l:tmn('sendSelectionToCoDev'),k:'Ctrl+I',act:()=>codevAsk.fromEditor()}]},
  {t:'View',get items(){return[{l:tmn('commandPaletteDots'),k:'Ctrl+Shift+P',act:()=>palette('>')},{sep:1},{l:'Explorer',k:'Ctrl+Shift+E',act:()=>goPane('explorer')},{l:tmn('search'),k:'Ctrl+Shift+F',act:cmd('Ver: Pesquisa')},{l:'Source Control',k:'Ctrl+Shift+G',act:()=>goPane('scm')},{l:'Testing',act:()=>goPane('test')},{l:'Co-Dev',k:'Ctrl+Shift+A',act:()=>goPane('codev')},{sep:1},{l:tmn('sidebar'),k:'Ctrl+B',on:sideOpen(),act:toggleSide},{l:tmn('bottomPanel'),k:'Ctrl+J',on:getVar('--panel-h')!=='0px',act:togglePanel},{l:tmn('coDevPanel'),on:getVar('--agent-w')!=='0px'||!!tabOf('agent'),act:toggleAgent},{sep:1},{l:'Terminal',k:'Ctrl+`',act:()=>setPanelTab('terminal')},{l:tmn('problems'),k:'Ctrl+Shift+M',act:()=>setPanelTab('problems')},{l:tmn('coDevOutput'),act:()=>setPanelTab('output')}];}},
  {t:'Go',items:[{l:tmn('goToFileDots'),k:'Ctrl+P',act:()=>palette('')},{l:tmn('goToLineDots'),k:'Ctrl+G',act:()=>palette(':')},{l:tmn('nextProblem'),k:'F8',act:()=>nextProblem()},{sep:1},{l:tmn('nextTab'),act:()=>stepTab(1)},{l:tmn('previousTab'),act:()=>stepTab(-1)}]},
  {t:'Run',items:[{l:'Run Project…',act:()=>goPane('run')},{l:'Run Tests',act:()=>goPane('test')}]},
  {t:'Co-Dev',get items(){return[{l:tcm('toggleChatMenu'),k:'Ctrl+L',act:()=>toggleChat()},{l:tmn('focusTheConversation'),act:()=>focusAgent()},{l:tmn('newConversation'),act:newChat},{l:tmn('runCheckpointsAndPermissions'),act:openCodevRun},{l:tmn('chooseModelDots'),act:pickModel},{sep:1},...Object.entries(MODES).map(([k,m])=>({l:'Modo '+m.l,on:k===agentStore.mode,act:()=>setMode(k)})),{sep:1},{l:tmn('missionManager'),act:openManager},{l:tmn('projectKnowledge'),act:()=>goPane('codev')},{l:tmn('coDevSettings'),act:openSettings}];}},
  {t:'Terminal',items:[{l:tmn('showTerminal'),k:'Ctrl+`',act:()=>setPanelTab('terminal')},{l:tmn('clear'),act:()=>termClear()}]},
  {t:'Help',items:[{l:tmn('welcome'),act:cmd('Ajuda: Bem-vindo')},{l:'O que mudou e porquê',act:openAnalysis},{l:tmn('keyboardShortcuts'),act:()=>openSettings('shortcuts')},{sep:1},{l:tmn('about'),act:()=>toast(tcm('about'))}]});}

/* ───── Tutor ───── */

/* comandos da camada v3 (Projecto, Git, Gitflow, Tutor) */
CMD.push(['Projecto: Studio de arquitectura','',openStudio],['Projecto: Quadro (kanban)','',openBoard],['Projecto: Gerar backlog a partir do Studio','',genBacklog],['Projecto: Executar Sprint 1','',()=>runSprint(0)],['Projecto: Executar Sprint 2','',()=>runSprint(1)],['Projecto: Nova issue…','',newIssue],['Equipa: Assistentes e harness','',()=>openTeam()],['Equipa: Escolher assistente da conversa…','',pickAgent],
  ['Git: Grafo de commits','',()=>openGraph()],...GIT_COMMANDS.map(([l,f])=>[l,'',f] as [string,string,()=>void]),['Hood: Machine Code per Line (real)','',openHoodReal],['Visualize: Trace the Real Execution','',openTrace],['Ops: IaC Plan, Kubernetes and Cloud','',openOps],['Platform: My Queue','',()=>openPlatform('home')],['Platform: Review an Infrastructure PR…','',()=>openPlatform('review')],['Platform: Incidents','',()=>openPlatform('incidents')],['Vault: Secrets, Sign-in and Dynamic Credentials','',openVault],['Protect: Install the Pre-commit Hook…','',()=>{if(services.protect)void services.protect.installHook();else toast(tcm('hookDesktopOnly'));}],['Deploy: Guided Deploy to Staging or Production','',()=>openDeploy()],['Project: Dependencies (outdated and vulnerable)','',openDeps],['Project: Onboarding Map','',openOnboarding],['Debug: Attach to a Process…','',()=>{void dbgAttach();}],['Debug: Debug Test…','',()=>{void dbgTest();}],['Debug: Record and Replay Test…','',()=>{void dbgRecordTest();}],['Debug: Run to Cursor','',()=>{void dbgRunToCursor();}],['Debug: Step Out','',()=>{void dbgStepOut();}],['Debug: Restart','',()=>{void dbgRestart();}],['Gitflow: Iniciar feature…','',()=>gfPrompt('feature')],['Gitflow: Iniciar fix…','',()=>gfPrompt('fix')],['Gitflow: Iniciar release…','',()=>gfPrompt('release')],['Gitflow: Finalizar ramo actual','',()=>gfFinish()?toast('Ramo finalizado'):toast('Não estás num ramo de gitflow')],['Tutor: Continuar a aprender','',()=>{goPane('tutor');openLesson();}]);

Object.assign(window, { CMD });
