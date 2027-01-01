/* ═════════ comandos e menus do IDE (ADR-0004, U4j5c) ═════════
   A paleta de comandos (`CMD`), a barra de menus (`buildMenus`) que viviam
   no app.ts — movidos sem mudar, na mesma posição do main.ts (logo antes do app/boot-steps.ts). O `CMD`
   lê o `THEMES` e guarda várias acções por valor ao avaliar (como antes). Dissolvem-se quando cada
   feature registar os seus comandos (U7). */
import { getVar, sideOpen, goPane, setPanelTab, toggleSide, togglePanel } from "../features/shell";
import { short } from "../features/workspace";
import type { AppCmd, AppMenuItem } from "./ide-globals";
import { codevAsk } from "./codev-ask";
import { openWelcome, pickWalkthrough } from "../features/welcome/index";
import { openCodevRun } from "../features/codev/index";
import { GIT_COMMANDS } from "../features/scm/extras";
import { openCosts } from "../features/costs/index";
import { openWorkflow } from "../features/workflow/index";
import { openHelp, searchHelpDocs, openOnlineDocs } from "../features/help/index";
import { openHoodReal, openTrace } from "../features/hood/index";
import { openOps, openPlatform } from "../features/ops/index";
import { openVault } from "../features/vault/index";
import { openDeploy } from "../features/deploy/index";
import { openDeps, openOnboarding } from "../features/codebase/index";
import { dbgAttach, dbgTest, dbgRecordTest, dbgRestart, dbgRunToCursor, dbgStepOut } from "../features/debug";
import { openSettings, MODES, restoreFromCheckpoint, pickModel, assistantCenter, openManager, newChat, stopFromPalette, toggleAgent, toggleChat, focusAgent, setMode } from "../features/codev";
import { edCmd } from "../features/editor";
import { stepTab, closeCurrent, openPath, openTab, tabOf } from "../features/tabs";
import { openStudio } from "../features/studio";
import { openBoard, genBacklog, newIssue, openSprints } from "../features/board";
import { palette } from "../features/palette"; /* U7p19: a paleta avalia antes (main.ts) — o import não muda a ordem */
import { translator } from "./i18n";
import { services } from "./services";
import { buildLabel, currentBuild } from "./build-info";
import { COMMANDS_MESSAGES, THEME_LABEL } from "./commands-messages";
import { MENUS_MESSAGES } from "./menus-messages";
import { LABELS_MESSAGES, MODE_LABEL } from "./labels-messages";
import { agentStore, layoutStore } from "./store";
import { openTeam, pickAgent } from "../features/team";
import { nextProblem } from "../features/diagnostics";
import { THEMES, setTheme } from "../features/theme";
import { newFile, newFolder } from "../features/explorer";
import { termClear } from "../features/terminal";
import { gfPrompt, pickBranch, openGraph, finishFlow } from "../features/scm";
import { CMD, MENUS } from "./store/commands";
import { workspaceStore } from "./store/workspace";
import { $, toast } from "../core";

const tcm = translator(COMMANDS_MESSAGES);
/* ADR-0011 C2d: os rótulos da barra de menus por chave (os iguais nas duas línguas ficam literais) */
const tmn = translator(MENUS_MESSAGES);
/* ADR-0011 C2e: os rótulos da paleta e do arranque por chave */
const tlb = translator(LABELS_MESSAGES);

/* o que a paleta e a barra de menus partilham: por função, nunca à procura do comando pelo rótulo (que muda com a língua) */
const openSearch=()=>{goPane('search');$('#s-q')!.focus();};
/* uma conversa nova vê-se: com o painel fechado, abre-o */
const freshChat=()=>{newChat();focusAgent();};
const about=()=>toast(tcm('about',{version:buildLabel(currentBuild())}));
const openWelcomeTab=()=>openTab({id:'welcome',title:tmn('welcome'),kind:'welcome'});

CMD.push(
  /* r23 F6: a página de boas-vindas e os walkthroughs (features/welcome) */
  [tlb('helpWelcome'),'',()=>openWelcome()],['Help: Walkthroughs','',()=>pickWalkthrough()],
  [tlb('helpSearch'),'',searchHelpDocs],[tlb('helpTips'),'',()=>openHelp({kind:'tips'})],[tlb('helpShortcuts'),'',()=>openSettings('shortcuts')],[tlb('helpOnline'),'',()=>openOnlineDocs()],[tlb('helpAbout'),'',about],
  [tlb('viewNextTab'),'Ctrl+Tab',()=>stepTab(1)],[tlb('viewPreviousTab'),'Ctrl+Shift+Tab',()=>stepTab(-1)],[tlb('viewCloseTab'),'Ctrl+W',()=>closeCurrent()],
  [tlb('goToFile'),'Ctrl+P',()=>palette('')],[tlb('showAllCommands'),'Ctrl+Shift+P',()=>palette('>')],[tlb('goToLine'),'Ctrl+G',()=>palette(':')],[tlb('goToNextProblem'),'F8',()=>nextProblem()],
  [tlb('fileNewFile'),'',newFile],[tlb('fileNewFolder'),'',newFolder],
  [tlb('viewExplorer'),'Ctrl+Shift+E',()=>goPane('explorer')],[tlb('viewSearch'),'Ctrl+Shift+F',openSearch],[tlb('viewSourceControl'),'Ctrl+Shift+G',()=>goPane('scm')],[tlb('viewRunAndDebug'),'',()=>goPane('run')],[tlb('viewTesting'),'',()=>goPane('test')],[tlb('viewExtensions'),'',()=>goPane('ext')],
  [tlb('viewToggleSidebar'),'Ctrl+B',toggleSide],[tlb('viewTogglePanel'),'Ctrl+J',togglePanel],[tlb('viewTerminal'),'Ctrl+`',()=>setPanelTab('terminal')],[tlb('viewProblems'),'Ctrl+Shift+M',()=>setPanelTab('problems')],[tlb('viewCoDevOutput'),'',()=>setPanelTab('output')],
  [tcm('toggleChat'),'Ctrl+L',()=>toggleChat()],[tlb('coDevFocusTheConversation'),'',()=>focusAgent()],[tlb('coDevOpenInTheCentre'),'',()=>assistantCenter()],[tlb('coDevKnowledgePanel'),'Ctrl+Shift+A',()=>goPane('codev')],[tlb('coDevMissionManager'),'',()=>openManager()],[tlb('coDevNewConversation'),'',freshChat],[tlb('coDevChooseModel'),'',()=>pickModel()],
  [tlb('coDevManualMode'),'',()=>setMode('manual')],[tlb('coDevAssistedMode'),'',()=>setMode('assist')],[tlb('coDevAutoMode'),'',()=>setMode('auto')],
  [tlb('coDevStopExecution'),'',stopFromPalette],[tlb('coDevRestoreFromCheckpoint'),'',restoreFromCheckpoint],
  ['Git: Commit…','',()=>{goPane('scm');$('#scm-msg')!.focus();}],[tlb('gitSwitchBranch'),'',pickBranch],
  [tcm('runProjects'),'',()=>goPane('run')],[tcm('runTests'),'',()=>goPane('test')],/* eram cargo test/build e dx lint fixos do workspace de demonstração (ADR-0006, R2d) */
  [tlb('preferencesSettings'),'Ctrl+,',()=>openSettings()],...Object.keys(THEMES).map((n): AppCmd=>[tcm('theme',{name:THEME_LABEL[n]?tcm(THEME_LABEL[n]):n}),'',()=>setTheme(n)]),
  [tlb('helpWelcome'),'',openWelcomeTab]);
/** Os temas como linhas de um menu, com o visto no actual (menu Ficheiro e engrenagem). */
export const themeItems=():AppMenuItem[]=>Object.keys(THEMES).map(n=>({l:THEME_LABEL[n]?tcm(THEME_LABEL[n]):n,on:n===layoutStore.theme,act:()=>setTheme(n)}));
export function buildMenus(){MENUS.length=0;MENUS.push(
  {t:'File',get items(){return[{l:tmn('newFileDots'),act:newFile},{l:tmn('newFolderDots'),act:newFolder},{sep:1},{l:tmn('openFileDots'),k:'Ctrl+P',act:()=>palette('')},{l:tmn('openRecent'),sub:Object.keys(workspaceStore.files).filter(p=>/\.(rs|ts|sql)$/.test(p)).slice(0,6).map(p=>({l:short(p),act:()=>openPath(p)}))},{sep:1},{l:tmn('save'),k:'Ctrl+S',act:()=>toast(tlb('alreadySaved'))},{sep:1},{l:tmn('preferences'),sub:[{l:tmn('settings'),k:'Ctrl+,',act:openSettings},{l:tmn('theme'),sub:themeItems()}]},{sep:1},{l:tmn('closeTab'),k:'Ctrl+W',act:()=>closeCurrent()}];}},
  {t:'Edit',items:[{l:tmn('undo'),k:'Ctrl+Z',act:()=>edCmd('undo')},{l:tmn('redo'),k:'Ctrl+Y',act:()=>edCmd('redo')},{sep:1},{l:tmn('searchInFiles'),k:'Ctrl+Shift+F',act:openSearch},{l:tmn('replaceInFiles'),act:()=>{goPane('search');$('#s-r')!.focus();}}]},
  {t:'Selection',items:[{l:tmn('selectAll'),k:'Ctrl+A',act:()=>edCmd('selectAll')},{l:tmn('selectLine'),act:()=>edCmd('line')},{sep:1},{l:tmn('sendSelectionToCoDev'),k:'Ctrl+I',act:()=>codevAsk.fromEditor()}]},
  {t:'View',get items(){return[{l:tmn('commandPaletteDots'),k:'Ctrl+Shift+P',act:()=>palette('>')},{sep:1},{l:'Explorer',k:'Ctrl+Shift+E',act:()=>goPane('explorer')},{l:tmn('search'),k:'Ctrl+Shift+F',act:openSearch},{l:'Source Control',k:'Ctrl+Shift+G',act:()=>goPane('scm')},{l:'Testing',act:()=>goPane('test')},{l:'Co-Dev',k:'Ctrl+Shift+A',act:()=>goPane('codev')},{sep:1},{l:tmn('sidebar'),k:'Ctrl+B',on:sideOpen(),act:toggleSide},{l:tmn('bottomPanel'),k:'Ctrl+J',on:getVar('--panel-h')!=='0px',act:togglePanel},{l:tmn('coDevPanel'),on:getVar('--agent-w')!=='0px'||!!tabOf('agent'),act:toggleAgent},{sep:1},{l:'Terminal',k:'Ctrl+`',act:()=>setPanelTab('terminal')},{l:tmn('problems'),k:'Ctrl+Shift+M',act:()=>setPanelTab('problems')},{l:tmn('coDevOutput'),act:()=>setPanelTab('output')}];}},
  {t:'Go',items:[{l:tmn('goToFileDots'),k:'Ctrl+P',act:()=>palette('')},{l:tmn('goToLineDots'),k:'Ctrl+G',act:()=>palette(':')},{l:tmn('nextProblem'),k:'F8',act:()=>nextProblem()},{sep:1},{l:tmn('nextTab'),k:'Ctrl+Tab',act:()=>stepTab(1)},{l:tmn('previousTab'),k:'Ctrl+Shift+Tab',act:()=>stepTab(-1)}]},
  {t:'Run',items:[{l:'Run Project…',act:()=>goPane('run')},{l:'Run Tests',act:()=>goPane('test')}]},
  {t:'Co-Dev',get items(){return[{l:tcm('toggleChatMenu'),k:'Ctrl+L',act:()=>toggleChat()},{l:tmn('focusTheConversation'),act:()=>focusAgent()},{l:tmn('newConversation'),act:freshChat},{l:tmn('runCheckpointsAndPermissions'),act:openCodevRun},{l:tmn('chooseModelDots'),act:pickModel},{sep:1},...Object.entries(MODES).map(([k,m])=>({l:MODE_LABEL[k]?tlb(MODE_LABEL[k]):m.l,on:k===agentStore.mode,act:()=>setMode(k)})),{sep:1},{l:tmn('missionManager'),act:openManager},{l:tmn('projectKnowledge'),act:()=>goPane('codev')},{l:tmn('coDevSettings'),act:openSettings}];}},
  {t:'Terminal',items:[{l:tmn('showTerminal'),k:'Ctrl+`',act:()=>setPanelTab('terminal')},{l:tmn('clear'),act:()=>termClear()}]},
  {t:'Help',get items(){const up=services.update;return[{l:tmn('welcome'),act:openWelcomeTab},{l:tmn('walkthroughs'),act:()=>pickWalkthrough()},{sep:1},{l:tmn('searchDocs'),act:searchHelpDocs},{l:tmn('tips'),act:()=>openHelp({kind:'tips'})},{l:tmn('keyboardShortcuts'),act:()=>openSettings('shortcuts')},{l:tmn('onlineDocs'),act:()=>openOnlineDocs()},{sep:1},...(up?[{l:tcm('checkUpdates'),act:()=>up.check()}]:[]),{l:tmn('about'),act:about}];}});}

/* ───── Tutor ───── */

/* comandos da camada v3 (Projecto, Git, Gitflow, Tutor) */
CMD.push([tlb('projectArchitectureStudio'),'',openStudio],[tlb('projectBoardKanban'),'',openBoard],[tlb('projectGenerateBacklogFromTheStudio'),'',genBacklog],[tlb('projectSprint'),'',openSprints],[tlb('projectNewIssue'),'',newIssue],[tlb('teamAssistantsAndHarness'),'',()=>openTeam()],[tlb('teamChooseTheConversationAssistant'),'',pickAgent],
  [tlb('coDevAgentsCostAndQuality'),'',openCosts],[tlb('coDevWorkflow'),'',openWorkflow],[tlb('gitCommitGraph'),'',()=>openGraph()],...GIT_COMMANDS.map(([l,f])=>[l,'',f] as [string,string,()=>void]),['Hood: Machine Code per Line (real)','',openHoodReal],['Visualize: Trace the Real Execution','',openTrace],['Ops: IaC Plan, Kubernetes and Cloud','',openOps],['Platform: My Queue','',()=>openPlatform('home')],['Platform: Review an Infrastructure PR…','',()=>openPlatform('review')],['Platform: Incidents','',()=>openPlatform('incidents')],['Vault: Secrets, Sign-in and Dynamic Credentials','',openVault],['Protect: Install the Pre-commit Hook…','',()=>{if(services.protect)void services.protect.installHook();else toast(tcm('hookDesktopOnly'));}],['Deploy: Guided Deploy to Staging or Production','',()=>openDeploy()],['Project: Dependencies (outdated and vulnerable)','',openDeps],['Project: Onboarding Map','',openOnboarding],['Debug: Attach to a Process…','',()=>{void dbgAttach();}],['Debug: Debug Test…','',()=>{void dbgTest();}],['Debug: Record and Replay Test…','',()=>{void dbgRecordTest();}],['Debug: Run to Cursor','Ctrl+F10',()=>{void dbgRunToCursor();}],['Debug: Step Out','Shift+F11',()=>{void dbgStepOut();}],['Debug: Restart','Ctrl+Shift+F5',()=>{void dbgRestart();}],[tlb('gitflowStartFeature'),'',()=>gfPrompt('feature')],[tlb('gitflowStartFix'),'',()=>gfPrompt('fix')],[tlb('gitflowStartRelease'),'',()=>gfPrompt('release')],[tlb('gitflowFinishCurrentBranch'),'',()=>void finishFlow()]);

export { CMD };
