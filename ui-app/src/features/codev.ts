/* ═════════ dxtutor IDE — feature: Co-Dev (pane lateral) ═════════
   Feature-folha da reestruturação por funcionalidade. Consome o `core` tipado por
   import real e detém o render do pane «Co-Dev» que vivia no monólito `app.ts`.

   No monólito este pane era DECORADO: uma base v3 (`RP.codev`, Missões/Conhecimento/
   Checkpoints/Routing) e uma decoração v4 (`const _codev=RP.codev;RP.codev=()=>{…}`)
   que injectava Equipa/Backlog/Studio no topo das `.sections`. Aqui as duas dobram-se
   num único `renderCodevPane()` — base primeiro, depois o `insertAdjacentHTML` — para
   que o resultado DOM seja idêntico.

   ADR-0002, Phase 1: toda a leitura de globais passa pelo
   `./codev/infrastructure/legacy-bridge` (único ficheiro autorizado a tocar `window.*`).
   Phase 2: o domínio puro (types/policy/scoring/scenarios) vive em `./codev/domain/`.
   Phase 3: o MOTOR (runMission/decideQ/council/execSteps/evaluate/reflect/doTool/
   liveChat) mudou-se para `./codev/application/` como casos de uso sem HTML, com
   dependências por argumento e `AbortSignal`; o DOM/HTML do transcript vive em
   `./codev/ui/chat-view.ts`; `./codev/index.ts` é a raiz de composição. Este ficheiro
   deixa de conter o motor: importa-o já ligado e publica o `window.*` que o resíduo
   `app.ts`, os `onclick` inline e `features/board.ts` ainda resolvem por global. O que
   fica aqui é a cola da UI do agente (modos/providers), as páginas e o pane — alvo da
   Phase 4. */

import { $, hd, svg, esc } from "../core";
import { RP, VIEW } from "../app/store/registry";
import { applyDrawnStyles } from "../app/drawn-styles";
import * as bridge from "./codev/infrastructure/legacy-bridge";
import { bindActions, type ActionTable } from "./codev/ui/actions";
import { bus } from "../app/bus";
import { registerActions } from "../app/actions";
import { desktopPorts } from "../app/desktop";
import { agentStore, setEndpoint } from "../app/store";
import { composerActions, composerAsk, mountComposer, refreshComposer, resetComposer, submit, type ComposerHost, type SpeechLike } from "./codev/ui/composer";
import { presenter } from "./codev/ui/chat-view";
import { CODEV_CHAT_VIEW_MESSAGES } from "./codev/ui/chat-view-messages";
import { composerText } from "./codev/ui/composer-messages";
import { makeAsk } from "./codev/application/ask";
import type { Sampler } from "./codev/application/ports";
import type { TrustKind } from "./codev/domain/agent-events";
import { replyRule } from "./codev/domain/reply-language";
import { hunkContext, selectionContext, type AskContext, type AskRequest } from "./codev/domain/ask";
import { codevAsk as codevAskRegistry } from "../app/codev-ask";
import { codevIssue } from "../app/codev-issue";
import { exportMarkdown, namedCommand, parseDictationLang, parseEffort } from "./codev/domain/composer";
import { workspaceProjects } from "../app/workspace-projects";
import { makeMentions } from "./codev/application/mentions";
import { mentionSources } from "./codev/infrastructure/mention-sources";
import { dictationGateway } from "./codev/infrastructure/dictation-gateway";
import { ollamaModels } from "../platform/tauri/assistant";
import { providersClient } from "../platform/tauri/providers";
import { isDesktop } from "../platform/tauri/core";
import { currentLocale, translator } from "../app/i18n";
import "./i18n"; /* lê a língua guardada ANTES de o compositor montar aqui em baixo: os textos por chave dele nasceriam em inglês (ADR-0011, C2f) */
import { CODEV_ENGINE_MESSAGES } from "./codev/application/messages";
import { CODEV_CHAT_MESSAGES } from "./codev/ui/chat-messages";
import { backlogLabel, plannedLabel, scopeLabel } from "./codev/ui/pane-view";
import { CODEV_ROLE_MESSAGES, CODEV_SETTINGS_MESSAGES } from "./codev/ui/settings-messages";
import { CODEV_INTRO_MESSAGES } from "./codev/ui/intro-messages";
import { SETTINGS_PAGE_MESSAGES } from "./codev/ui/settings-page-messages";
import { COST_SETTINGS_MESSAGES } from "./codev/ui/cost-settings-messages";
import { costSettingsHtml } from "./codev/ui/cost-settings";
import { PRESETS, withChoice, type CostSetup, type PresetId, type Tuning } from "./codev/domain/tuning";
import { filterShortcuts, settingsCat, settingsPageHtml, showProvider, showSettingsCat, type SettingsCat } from "./codev/ui/settings-view";
import { COMMANDS_MESSAGES, THEME_LABEL } from "../app/commands-messages";
import { shortcutList } from "../app/shortcut-table";
import { SHORTCUT_MESSAGES } from "../app/shortcut-messages";
import { HUNK_BAR_MESSAGES } from "./codev/ui/hunk-bar-messages";
import { CODEV_ROUTING_MESSAGES } from "./codev/ui/pane-messages";
import { backlogCommand } from "./codev/domain/backlog";
import { debugCommand } from "./codev/domain/debug";
import { pricingCommand } from "./codev/domain/pricing-command";
import { workflowCommand } from "./codev/domain/workflow-command";
import { cacheHitPercent } from "./codev/domain/pricing";
import {
  codevEngine,
  decisions as DECS_ARR,
  ctxPill,
  scrollMsgs,
  user,
  card,
  md,
  beat,
  runState,
  runLabel,
  agCtl,
  ask,
  tl,
  hunkReview,
  codevRun,
  agentMapView,
  codevsView,
  codevSessions,
  agentMapStore,
  worktrees as codevWorktrees,
} from "./codev/index";
import { issueLabel } from "./codev/application/codev-sessions";
import { services } from "../app/services";
import type { ChatMessage } from "../app/store/agent";

const tc = translator(CODEV_CHAT_MESSAGES);
const ti = translator(CODEV_INTRO_MESSAGES);
const ts = translator(CODEV_SETTINGS_MESSAGES);
const tRole = translator(CODEV_ROLE_MESSAGES);
const tv = translator(CODEV_CHAT_VIEW_MESSAGES);
const tp = translator(SETTINGS_PAGE_MESSAGES);
const tcm = translator(COMMANDS_MESSAGES);
const tHunkBar = translator(HUNK_BAR_MESSAGES);
const trt = translator(CODEV_ROUTING_MESSAGES);

/* ───── dados de config/estado do Co-Dev: exportados; o config e a ponte (avaliam antes) lêem-nos pelo registo (U7j) ───── */
/** O nome de cada papel, na língua da interface (lido no acto; ADR-0011, C2g4g). */
export const ROLE: Readonly<Record<string, string>> = {
  get plan() { return tRole('plan'); }, get code() { return tRole('code'); }, get review() { return tRole('review'); },
  get judge() { return tRole('judge'); }, get local() { return tRole('local'); },
};
/** O que cada papel faz, na língua da interface (lido ao desenhar). */
const roleDesc = (r: string): string => { const k = ({ plan: 'rolePlanD', code: 'roleCodeD', review: 'roleReviewD', judge: 'roleJudgeD', local: 'roleLocalD' } as const)[r]; return k ? ts(k) : ''; };
export const ROUTE: Record<string, string> = { plan: 'claude', code: 'codex', review: 'gemini', judge: 'claude', local: 'ollama' };
export const MODES: Record<string, { l: string; d: string }> = {
  manual: { l: 'Manual', get d() { return ts('modeManualD'); } },
  assist: { get l() { return composerText('mode_assist'); }, get d() { return ts('modeAssistD'); } },
  auto: { l: 'Auto', get d() { return ts('modeAutoD'); } },
};
/* as decisões e os checkpoints: lidos por import (ADR-0004, U7j — eram window.DECS/window.CKPT) */
export const DECS = DECS_ARR;
/** Uma fotografia do workspace antes de uma missão ou correcção (`features/checkpoint.ts`): os ficheiros, o git e o
 *  ramo em JSON, a hora e o rótulo. */
export interface Checkpoint { id: number; label: string; t: string; fs: string; git: string; br: string }
export const CKPT: Checkpoint[] = [];

/* ───── interface do agente ───── */
function updateAgentUIBase(): void {
  const p = bridge.providers()[bridge.monolith.activeProvider];
  $('#ag-model-l')!.textContent = p.name + ' · ' + p.model;
  ($('#ag-model .live') as HTMLElement).style.background = p.on ? 'var(--green)' : 'var(--fg-muted)';
  $('#st-model-l')!.textContent = p.name; $('#st-mode')!.textContent = 'Co-Dev: ' + MODES[bridge.monolith.mode].l;
  $('#modebar')!.innerHTML = `<div class="seg">${Object.entries(MODES).map(([k, m]) => `<button class="${k === bridge.monolith.mode ? 'on' : ''}" data-action="set-mode" data-on="${esc(k)}">${m.l}</button>`).join('')}</div><div class="mode-d">${MODES[bridge.monolith.mode].d}</div>`;
  const n = $('#live-note'); if (n) n.innerHTML = bridge.sample() ? `<span class="tag live">${tc('liveTag')}</span> ${tc('liveNote')}` : `<span class="tag">${tc('offTag')}</span> ${tc('offNote')}`;
  ctxPill();
  refreshComposer();
}
/* ADR-0004, U4h5: o updateAgentUI consulta a porta desktop (`desktopPorts.codev`, injectada por
   platform/desktop/llm.ts). Quem avalia depois importa-o; antes, `services.codev` (ADR-0011, U7p24). */
export function updateAgentUI(): void { const d = desktopPorts.codev; if (d && d.updateAgentUI) d.updateAgentUI(updateAgentUIBase); else updateAgentUIBase(); }
/* U3b (ADR-0004): o Co-Dev reage às mudanças de estado pelo bus, venham de onde vierem
   (modebar, compositor, paleta, Definições, harness do projecto, restauro no arranque) —
   em vez de cada sítio que muda o modo/provedor/contexto chamar updateAgentUI/ctxPill. */
bus.on('agent:mode', ({ mode }) => { codevEngine.agentModeChanged(mode); updateAgentUI(); });
bus.on('agent:provider', () => updateAgentUI());
bus.on('agent:providers', () => updateAgentUI());
bus.on('agent:account', () => updateAgentUI());
bus.on('agent:context', () => ctxPill());
bus.on('editor:tab', () => ctxPill());
/* ───── políticas do harness do projecto sobre o Co-Dev (ADR-0004, U4g4) ─────
   Eram decorações do v5.ts, dobradas aqui no dono das funções (sem republicar no window):
   o tecto de autonomia no setMode e os direitos humanos no doTool (o «o código é teu» do
   runMission saiu com o motor de missões, ADR-0006 R1b). Os dados do harness (HARN/MORD/RIGHTS/RIGHT_RE/isHuman) são do
   features/team.ts e lêem-se no acto, como o v5 os lia por nome livre. NOTA (pré-existente,
   preservado): só o doTool PUBLICADO leva o gate de direitos — o chat usa o doTool local
   do motor (codev/index.ts), que nunca teve o gate do v5. */
/* o harness do features/team.ts, que avalia depois deste módulo: pelo registo, no acto (ADR-0004, U7h) */
const HS = () => services.team!;
type DoToolArgs = Parameters<typeof codevEngine.doTool>;
async function harnessDoTool(t: DoToolArgs[0], host: DoToolArgs[1], role?: DoToolArgs[2]): Promise<unknown> {
  if (t.t === 'edit') {
    const p = String((t as { p?: unknown }).p);
    if (HS().isHuman('code') && !/\/learn\//.test(p)) { (tl(host, 'harness', services.workspace!.short(p)).querySelector('.tr') as HTMLElement).innerHTML = '<span class="bad">✖ writing code is yours in this project</span>'; services.shell!.log('harness', 'edit blocked: code is human-only'); return false; }
    const r = Object.keys(HS().RIGHT_RE).find((k) => HS().isHuman(k) && HS().RIGHT_RE[k].test(p));
    if (r && agentStore.mode !== 'manual') { const d = tl(host, 'your call', HS().RIGHTS[r] + ' · ' + services.workspace!.short(p)); const v = await ask(d, [{ l: tv('approve'), v: 1, pri: 1, done: tv('approvedByYou') }, { l: tHunkBar('reject'), v: 0, done: tHunkBar('rejectedByYou') }]); if (!v) { services.shell!.log('humano', 'rejected ' + services.workspace!.short(p)); return false; } }
  }
  return codevEngine.doTool(t, host, role);
}
export function setMode(m: string): void { if (HS().MORD.indexOf(m) > HS().MORD.indexOf(HS().HARN.ceiling)) { bridge.toast(ts('ceilingToast', { mode: MODES[HS().HARN.ceiling].l })); return; } bridge.monolith.mode = m; bridge.save(); bridge.toast(composerText('modeToast', { mode: MODES[m].l })); const t = bridge.tabOf(bridge.monolith.currentTabId); if (t && t.kind === 'settings') bridge.show(bridge.monolith.currentTabId!); }
function cycleMode() { const k = Object.keys(MODES); setMode(k[(k.indexOf(bridge.monolith.mode) + 1) % k.length]); }
function pickModel() { bridge.palette('', { ph: ts('pickModel'), items: Object.entries(bridge.providers()).map(([k, p]) => ({ l: `${p.name} — ${p.model}`, d: p.on ? bridge.provState(k) : tv('off'), run: () => { if (!p.on) { bridge.toast(tc('providerOffToast', { name: p.name })); return; } bridge.monolith.activeProvider = k; bridge.save(); } })) }); }
function toggleProv(k: string) { const p = bridge.providers(); p[k].on = !p[k].on; bridge.save(); agentStore.providerChanged(k); const panes = bridge.panes(); if (panes[bridge.monolith.pane]) panes[bridge.monolith.pane](); const t = bridge.tabOf(bridge.monolith.currentTabId); if (t && t.kind === 'settings') bridge.show(bridge.monolith.currentTabId!); }
function newChat() {
  if (bridge.run().active) { bridge.toast(ts('stopFirst')); return; }
  bridge.chat().length = 0;
  codevEngine.agentReset();
  resetComposer();
  $('#ag-msgs')!.innerHTML = `<div class="intro" id="ag-intro"><div class="i-t">Co-Dev</div><div class="i-s">${ti('lead')}</div>
  <button class="chip" data-action="handle-prompt" data-on="Explica o ficheiro activo e aponta riscos de arquitectura."><b>${ti('explain')}</b><small>${ti('explainSub')}</small></button>
  <div class="i-n" id="live-note"></div></div>`; updateAgentUI();
}

/* ───── `ctx` da barra de estado: o uso real da conversa (ADR-0006, R2e1) ─────
   O backend devolve, no fim de cada volta, os tokens que o provider reportou
   (platform/desktop/llm.ts anuncia-os em `dx:llm-usage`). O `ctx` mostra o tamanho do último
   contexto enviado (tokens de entrada da última volta) e o título dá a soma da conversa; antes
   da primeira volta (e no browser, sem backend) fica vazio. «Nova conversa» repõe-no.
   O agente v2 também diz quanto da entrada veio da cache e o custo de cada pedido: o `ctx`
   mostra a percentagem lida da cache na conversa e o título a cache e o custo acumulados. */
const CTX = { turns: 0, last: 0, lastOut: 0, inTotal: 0, outTotal: 0, cacheIn: 0, cacheRead: 0, cacheWrite: 0, cost: 0, priced: false };
const fmtTok = (n: number): string => (n >= 10000 ? Math.round(n / 1000) + "k" : n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n));
function drawCtx(): void {
  const st = $('#st-ctx');
  if (!st) return;
  const hit = CTX.cacheIn ? cacheHitPercent(CTX.cacheIn, CTX.cacheRead) : null;
  st.textContent = CTX.turns && CTX.last ? 'ctx ' + fmtTok(CTX.last) + (hit !== null ? ' · ' + tc('ctxCacheShort', { pct: hit }) : '') : '';
  let title = !CTX.turns ? ts('ctxUsed') : CTX.last
    ? tc('ctxLast', { in: CTX.last, out: CTX.lastOut, inTotal: CTX.inTotal, outTotal: CTX.outTotal, turns: CTX.turns })
    : tc('ctxNoUsage');
  if (hit !== null) title += '\n' + tc('ctxCache', { pct: hit, read: CTX.cacheRead, write: CTX.cacheWrite });
  if (CTX.priced) title += '\n' + tc('ctxCost', { cost: CTX.cost.toFixed(CTX.cost < 0.01 ? 4 : CTX.cost < 1 ? 3 : 2) });
  st.title = title;
}
document.addEventListener('dx:llm-usage', (e) => {
  const d = (e as CustomEvent<{ input?: number; output?: number; cacheRead?: number; cacheWrite?: number; cost?: number | null }>).detail || {};
  const i = Number(d.input) || 0, o = Number(d.output) || 0;
  CTX.turns++; CTX.last = i; CTX.lastOut = o; CTX.inTotal += i; CTX.outTotal += o;
  /* só o agente v2 diz a cache (os outros caminhos não a mandam: o ctx fica como era) */
  if (typeof d.cacheRead === 'number') {
    CTX.cacheIn += i; CTX.cacheRead += Number(d.cacheRead) || 0; CTX.cacheWrite += Number(d.cacheWrite) || 0;
  }
  if (typeof d.cost === 'number' && Number.isFinite(d.cost)) { CTX.cost += d.cost; CTX.priced = true; }
  drawCtx();
});
const _newChatBase = newChat;
function newChatWithCtx() { _newChatBase(); Object.assign(CTX, { turns: 0, last: 0, lastOut: 0, inTotal: 0, outTotal: 0, cacheIn: 0, cacheRead: 0, cacheWrite: 0, cost: 0, priced: false }); drawCtx(); }

/* os helpers do transcript (donos: o chat-view): por import, ou `services.codev` para quem avalia antes (ADR-0011, U7p24) */
export { user, card, ask };

/* o doTool com o gate de direitos do harness acima: exportado (ADR-0004, U7k — era publicado no window, que só os
   testes liam). O motor de missões guionadas e os cenários de demonstração foram removidos (ADR-0006, R1b). */
export { harnessDoTool as doTool };
/* os helpers do transcript que o board, os separadores e o arranque usam: por import (ADR-0004, U7l — eram publicados no window) */
export { ctxPill, scrollMsgs, beat, runState, runLabel, tl, md, agSend };
/* os botões da moldura (app/chrome-actions.ts), os comandos e o arranque importam-nos (ADR-0004, U7n — eram publicados no window) */
export { cycleMode, pickModel, newChatWithCtx as newChat, agCtl, assistantCenter, toggleAgent, openManager };

/** A paleta: «Stop execution» pára a corrida, ou diz que não há nenhuma. */
export function stopFromPalette(): void { if (bridge.run().active) agCtl('stop'); else bridge.toast(ts('nothingToStop')); }

/** A paleta: «Restore files from a checkpoint…» é o `/revert` do Co-Dev; sem ele, diz porquê na conversa. */
export function restoreFromCheckpoint(): void {
  focusAgent(true);
  if (!codevEngine.agentRewind()) card('co-dev', codevEngine.whyNot('/revert'));
}

/* ───── conversa livre: ponto de entrada (o motor liveChat vive em application/) ───── */
function handlePrompt(q: string, images?: Array<{ name: string; data: string }>) {
  if (bridge.run().active) { bridge.toast(tc('runActive')); return; } focusAgent(true);
  const named = namedCommand(q), name = q.split(/\s/)[0]; // `/plan` or `/plano`: both languages always work
  if (named?.id === 'plan') {
    const pedido = named.rest;
    if (!pedido) { user(q); card('co-dev', tc('planUsage', { example: `<code>${esc(tc('planExample'))}</code>` })); return; }
    if (!codevEngine.agentPlan(pedido) && !codevEngine.autoProject(q, () => handlePrompt(q))) { user(q); card('co-dev', codevEngine.whyNot(name)); }
    return;
  }
  if (backlogCommand(q)) {
    // /backlog and /project (toolset 11): a backlog session; the backend expands the command. ADR-0017: with no
    // folder open the Co-Dev makes the project's folder first and runs the command again
    if (!codevEngine.agentBacklog(q) && !codevEngine.autoProject(q, () => handlePrompt(q))) { user(q); card('co-dev', codevEngine.whyNot(q.trim().split(/\s/)[0])); }
    return;
  }
  if (debugCommand(q)) {
    // /debug (A1, toolset 22): a debugging session with the real debugger; the backend expands the command
    if (!codevEngine.agentDebug(q) && !codevEngine.autoProject(q, () => handlePrompt(q))) { user(q); card('co-dev', codevEngine.whyNot('/debug')); }
    return;
  }
  if (workflowCommand(q)) {
    // /workflow (ADR-0022): a conversation that draws the project's workflows; the drawing opens in its own tab
    if (!codevEngine.agentWorkflow(q) && !codevEngine.autoProject(q, () => handlePrompt(q))) { user(q); card('co-dev', codevEngine.whyNot('/workflow')); }
    return;
  }
  if (pricingCommand(q)) {
    // /pricing (A2, toolset 23): a pricing session with the host's arithmetic; the backend expands the command
    if (!codevEngine.agentPricing(q) && !codevEngine.autoProject(q, () => handlePrompt(q))) { user(q); card('co-dev', codevEngine.whyNot('/pricing')); }
    return;
  }
  if (named?.id === 'commands' && !named.rest) {
    user(q);
    if (!codevEngine.agentCommands()) card('co-dev', codevEngine.whyNot(q));
    return;
  }
  if (named?.id === 'rewind' && !named.rest) {
    user(q);
    if (!codevEngine.agentRewind()) card('co-dev', codevEngine.whyNot(q));
    return;
  }
  if ((named?.id === 'resume' && !named.rest) || q === '/sessoes' || q === '/sessões') {
    user(q);
    if (!codevEngine.agentResume()) card('co-dev', codevEngine.whyNot(q));
    return;
  }
  if (q === '/test' || q === '/lint') {
    user(q);
    const k = q === '/test' ? 'test' : 'lint', real = bridge.realExec();
    if (real) {
      // pasta real: o comando detectado do projecto, a correr a sério
      const v = bridge.projectCommand(k);
      if (!v) { card('co-dev', tc('noProjectCmd', { kind: tc(k === 'test' ? 'kindTests' : 'kindLint'), file: '<code>.dxtutor/commands.json</code>' })); return; }
      bridge.setPanelTab('terminal', true);
      void real(v.cmd).then(r => card('co-dev', `<code>${esc(v.cmd)}</code> → ${r.ok ? '✓' : '✖'} ${esc(r.sum)}`));
      return;
    }
    card('co-dev', tc('openFolderToRun', { what: tc(k === 'test' ? 'whatTests' : 'whatLint') }));
    return;
  }
  // the Learning Track (2026-12-07): with the exercise open, «complete it» goes to the Co-Dev completing it in the
  // exercise editor (the backend never gives the model the hidden tests nor the solution; a pass this way earns 0 points)
  if (!images?.length && services.learn?.wantsCompletion(q)) {
    user(q);
    void services.learn.completeOpen((text) => card('co-dev', esc(text)));
    return;
  }
  void codevEngine.chat(q, images);
}
/* Enter/enviar: o compositor junta anexos, modo Plano e fila, e chama handlePrompt */
function agSend() { submit(); }

/* ───── posicionamento do painel ───── */
const renderAgentView = (_t: unknown, host: HTMLElement): void => { host.innerHTML = `<div class="agent-center"><div class="ac-head"><div class="ag-mark">${svg('sparkle')}</div><div class="ag-name">Co-Dev</div><button class="ac-dock" data-action="assistant-dock">${svg('dock-right')} ${tv('dock')}</button></div><div class="ac-body"><div id="agent-slot"></div></div></div>`; $('#agent-slot')!.appendChild($('#ag-body')!); bridge.setVar('--agent-w', '0px'); $('#tgl-agent')!.classList.remove('on'); scrollMsgs(); };
function assistantCenter() { bridge.openTab({ id: 'agent', title: 'Co-Dev', kind: 'agent' }); }
function assistantDock() { bridge.closeTab('agent'); }
function toggleAgent() { if (bridge.tabOf('agent')) { bridge.closeTab('agent'); return; } const show = bridge.getVar('--agent-w') === '0px'; bridge.setVar('--agent-w', show ? '380px' : '0px'); $('#tgl-agent')!.classList.toggle('on', show); }
/** Ctrl+L: abre a conversa do Co-Dev (e põe o cursor no compositor) ou fecha-a se já estiver à vista; ao fechar, o
 *  foco volta ao editor. Em separador, «à vista» é ser o separador actual. */
export function toggleChat(): void {
  const shown = bridge.tabOf('agent') ? bridge.monolith.currentTabId === 'agent' : bridge.getVar('--agent-w') !== '0px';
  if (!shown) { focusAgent(); return; }
  toggleAgent();
  (document.getElementById('ed-ta') as HTMLTextAreaElement | null)?.focus();
}
function focusAgent(nofocus?: boolean) { if (bridge.tabOf('agent')) { if (bridge.monolith.currentTabId !== 'agent') bridge.show('agent'); } else if (bridge.getVar('--agent-w') === '0px') toggleAgent(); if (!nofocus) ($('#ag-input') as HTMLElement)!.focus(); }
export { handlePrompt, focusAgent };
export const liveChat = codevEngine.liveChat;
/* Board (opção 2 do ADR-0003): o Board pede ao Co-Dev por `services.codev`, no seu legacy-bridge */
export const agentAvailable = codevEngine.agentAvailable;
/** Os agentes ACP conversam aqui, não num chat à parte: põe o agente `id` como motor e mostra a conversa. */
export const useAccount = (id: string, label: string): boolean => codevEngine.useAccount(id, label, {
  busy: () => !!bridge.run()?.active,
  fresh: newChatWithCtx,
  focus: () => focusAgent(),
});

/* ───── codev.ask (A2.4): the one way other features ask Co-Dev ─────
   `explain` answers straight away in the chat; the rest lands in the composer as chips +
   text (sent at once with `send`). Registered in app/codev-ask for the other features. */
const codevAsk = makeAsk({
  copy: translator(CODEV_ENGINE_MESSAGES),
  replyLanguage: currentLocale,
  sample: () => bridge.sample() as unknown as Sampler | null,
  presenter,
  speaker: () => bridge.agents()[bridge.monolith.activeAgent].n.toLowerCase() + " · " + tc("explanation"),
  focus: () => focusAgent(true),
  remember: codevEngine.remember,
  conversation: codevEngine.conversation,
  compose: (text, context, send, images) => composerAsk(text, context, send, images),
});
/** Ctrl+I / «Enviar selecção ao Co-Dev»: the editor's selection (or the file) as context. */
function codevAskFromEditor(): void {
  const t = bridge.tabOf(bridge.monolith.currentTabId);
  const ta = document.getElementById('ed-ta') as HTMLTextAreaElement | null;
  const rel = t && t.path ? (t.path.startsWith(bridge.root()) ? t.path.slice(bridge.root().length) : t.path) : null;
  const sel = ta ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : '';
  const ctx: AskContext[] = !rel ? [] : sel
    ? [selectionContext(rel, ta!.value.slice(0, ta!.selectionStart).split('\n').length, sel)]
    : [{ kind: 'file', label: rel.split('/').pop() || rel, path: rel }];
  void codevAsk({ intent: 'chat', context: ctx, send: false });
}
codevAskRegistry.register((r: AskRequest) => codevAsk(r), codevAskFromEditor);
/* ADR-0014 P6: an answer for another feature's own view, in the interface language */
codevAskRegistry.registerAnswerer((prompt) => {
  const sample = bridge.sample() as unknown as Sampler | null;
  return sample ? sample(`${prompt}\n\n${replyRule(currentLocale())}`, { cache: false }).then((r) => r.text ?? '') : null;
});
/* ADR-0020 L3: «Co-Dev, investigate from here» — a `/debug` conversation on the open F5 session (only the desktop app) */
codevAskRegistry.registerInvestigator({
  available: () => codevEngine.agentAvailable(),
  start: (q) => { const run = codevEngine.agentInvestigate(q); if (run) focusAgent(true); return run; },
});
/* F4: the Project sends an issue with the prompt assembled from the template (no window global) */
codevIssue.register((r) => codevEngine.agentIssue(r));

/* ───── páginas: boas-vindas, definições, gestor, análise ───── */
/** Abre as Definições, na categoria pedida (sem ela, na primeira). */
export function openSettings(cat?: unknown) { settingsOpen = settingsCat(cat); bridge.openTab({ id: 'settings', title: tv('settings'), kind: 'settings' }); }
const tcs = translator(COST_SETTINGS_MESSAGES);
const costSetup = (): CostSetup => ({ effort: parseEffort(bridge.effort()), lightSubagents: bridge.lightSubagents(), tuning: bridge.tuning() });
/** Grava as escolhas de custo e desempenho e mostra-as (nas Definições e no compositor). */
function setCost(c: CostSetup): void {
  bridge.setEffort(c.effort);
  bridge.setLightSubagents(c.lightSubagents);
  bridge.setTuning(c.tuning);
  refreshComposer();
  openSettings('cost');
}
function openManager() { bridge.openTab({ id: 'manager', title: tv('manager'), kind: 'manager' }); }
export function openAnalysis() { bridge.openTab({ id: 'analysis', title: tc('analysisTitle'), kind: 'analysis' }); }
function testProvBase(k: string, btn: HTMLElement): void { btn.textContent = ts('testing'); setTimeout(() => { btn.textContent = ts('test'); const o = btn.parentElement!.querySelector('.pd')!; const PROV = bridge.providers(); o.innerHTML = k === 'claude' ? (bridge.sample() ? `<span class="u-green">✓ ${tc('live')}</span> ` + tc('testLive') : tc('testLiveOff')) : `<span class="u-yellow">${tv('simulated')}</span> ${tc('testSimulated', { ep: esc(PROV[k].ep) })}`; }, 500); }
const testProv = function (k: string, btn: HTMLElement): unknown { const d = desktopPorts.codev; return d && d.testProv ? d.testProv(k, btn, testProvBase) : testProvBase(k, btn); };
/* a tabela da autonomia: a acção e quem decide em cada modo (as chaves do catálogo) */
const POLICY = [['polClarify', 'polYou', 'polIfSure', 'polAssume'], ['polProposals', 'polYouJudge', 'polJudge', 'polJudge'], ['polPlan', 'polYou', 'polAuto', 'polAuto'], ['polEdit', 'polEachEdit', 'polAutoDiff', 'polAutoDiff'], ['polTests', 'polApprove', 'polAuto', 'polAuto'], ['polCommands', 'polApprove', 'polApprove', 'polAuto'], ['polFix', 'polApprove', 'polAutoMax', 'polAutoMax'], ['polCommit', 'polApprove', 'polApprove', 'polAuto'], ['polPush', 'polApprove', 'polApprove', 'polAlways']] as const;
/* as Definições (ui/settings-view.ts): a categoria aberta sobrevive a um redesenho (ligar um fornecedor, mudar o tema) */
let settingsOpen: SettingsCat = 'general';
/* os fornecedores abertos em «Modelos»: também sobrevivem a um redesenho (gravar uma chave redesenha a página) */
const provOpen = new Set<string>();
const SWATCH: Record<string, string> = { 'Grafite laranja': 'grafite', 'Slate índigo': 'slate', 'Papel claro': 'papel', 'VS Code escuro': 'vscode' };
export const renderSettingsPage = (_t: unknown, host: HTMLElement): void => {
  const PROV = bridge.providers();
  host.innerHTML = settingsPageHtml(tp, {
    cat: settingsOpen, desktop: bridge.isDesktop(),
    locales: services.i18n!.LOCALES.map((l) => ({ id: l[0], label: l[1], on: currentLocale() === l[0] })),
    themes: Object.keys(bridge.themes()).map((n) => ({ id: n, label: THEME_LABEL[n] ? tcm(THEME_LABEL[n]) : n, swatch: SWATCH[n] ?? '', on: n === bridge.monolith.theme })),
    providers: Object.entries(PROV).map(([id, p]) => ({ id, name: p.name, vendor: p.vendor ?? '', model: p.model, ep: p.ep, on: !!p.on, local: !!p.local, col: p.col, state: bridge.provState(id), ready: id === 'claude' && !!bridge.sample(), open: provOpen.has(id) })),
    modes: Object.entries(MODES).map(([id, m]) => ({ id, label: m.l, desc: m.d, on: id === bridge.monolith.mode })),
    policy: POLICY.map((r) => r.map((k) => ts(k))),
    roles: Object.keys(ROUTE).map((r) => ({ id: r, label: ROLE[r], desc: roleDesc(r), col: PROV[bridge.provFor(r)].col, provider: ROUTE[r] })),
    cost: costSettingsHtml(tcs, costSetup()),
    shortcuts: shortcutList(bridge.commands(), bridge.isDesktop(), translator(SHORTCUT_MESSAGES)),
  });
  applyDrawnStyles(host);
  if (!bridge.isDesktop()) return;
  // ADR-0017 D3: a pasta dos projectos do Co-Dev; ADR-0010 A2: o interruptor «Agentes da tua conta (experimental)»
  codevEngine.projectsHome(host.querySelector<HTMLElement>('.cdv-projects-home-host')!);
  codevEngine.acpSettings(host.querySelector<HTMLElement>('.cdv-acp-engine-host')!);
  // ADR-0010 C1: cada agente ACP — estado, instalar, entrar, testar, o modelo (features/agents); o host é só dele
  services.agents?.config(host.querySelector<HTMLElement>('.cdv-agents-config-host')!);
};
export const renderManagerPage = (_t: unknown, host: HTMLElement): void => {
  const PROV = bridge.providers(); const usage = bridge.usage();
  host.innerHTML = `<div class="page"><h1>${ts('managerH')}</h1><div class="sub">${ts('managerSub')}</div>
  <h2>Checkpoints</h2><div class="tbl-wrap">${CKPT.map((c) => `<div class="rowline"><span class="cd-ckt">${c.t}</span><span>${esc(c.label)}</span><span class="sp"></span><button class="mini" data-action="restore-ckpt" data-on="${c.id}">${ts('restoreFiles')}</button></div>`).join('') || `<div class="rowline u-muted">${ts('noCkpt')}</div>`}</div>
  <h2>${ts('usageH')} <span class="cd-est">${ts('estimate')}</span></h2><div class="tbl-wrap">${Object.entries(PROV).map(([k, p]) => `<div class="rowline"><span class="pdot${p.on ? '' : ' off'}" data-sty-bg="${p.col}"></span><b>${p.name}</b><span class="u-muted">${Object.keys(ROUTE).filter(r => ROUTE[r] === k).map(r => ROLE[r]).join(', ') || ts('noRole')}</span><span class="sp"></span><span>${ts('calls', { n: usage[k].calls, k: (usage[k].tok / 1000).toFixed(1) })}</span></div>`).join('')}</div></div>`;
  applyDrawnStyles(host);
};
/* A antiga página estática
   `renderAnalysisPage` («O que mudou e porquê» = comparação auto-elogiosa com VS Code/
   Antigravity) foi SUBSTITUÍDA pelo harvest da ui-next: VIEW.analysis delega agora em
   `features/changelog.ts` (timeline git real). `openAnalysis` (o ponto de entrada do
   menu Help + paleta) mantém-se e passa a abrir o changelog. */
/* publica openManager/openSettings/openAnalysis (testProv é window.* acima); os VIEW.* ficam shims em app.ts */

/** Renderiza o pane «Co-Dev»: base (conhecimento, checkpoints, routing) e,
 *  por cima, a camada v4 (equipa, backlog, studio). */
export function renderCodevPane(): void {
  const fs = bridge.files(), PROV = bridge.providers(), agents = bridge.agents(), backlog = bridge.backlog(), studio = bridge.studioDesign();
  // ── base v3 ──
  const kn = Object.keys(fs).filter(p => p.includes("/.dxtutor/")).sort();
  const el = $("#pane-codev");
  if (!el) return;
  el.innerHTML = hd("Co-Dev", `<button title="${ts('managerH')}" data-action="open-manager">${svg("graph")}</button><button title="${ts('settingsH')}" data-action="open-settings">${svg("settings")}</button>`) + `<div class="sections">
   ${kn.length ? `<div class="scm-grp">${ts('knowledgeH')}<span class="cnt">${kn.length}</span></div>` : ""}${kn.map(p => `<div class="scm-row" data-action="open-path" data-on="${esc(p)}">${bridge.fIcon(p)}<span class="nm u-mwn">${esc((p.split("/").pop() as string).replace(".md", ""))}</span></div>`).join("")}
   <div class="scm-grp">Checkpoints${CKPT.length ? `<span class="cnt">${CKPT.length}</span>` : ""}</div>${CKPT.slice(0, 6).map((c) => `<div class="scm-row u-default"><span class="ic">${svg("history")}</span><span class="nm">${esc(c.label)}</span><span class="ra u-flex"><button title="${ts('restore')}" data-action="restore-ckpt" data-on="${c.id}">↶</button></span></div>`).join("") || `<div class="sec-empty">${ts('noCkptAuto')}</div>`}
   <div class="scm-grp">${trt("routing")}</div>${Object.keys(ROUTE).map(r => `<div class="kv"><span class="pdot" data-sty-bg="${PROV[bridge.provFor(r)].col}"></span>${ROLE[r]}<span class="v">${PROV[bridge.provFor(r)].name}</span></div>`).join("")}</div>`;
  // ── decoração v4 (Equipa / Backlog / Studio) ──
  const sec = $("#pane-codev .sections");
  if (sec) sec.insertAdjacentHTML("afterbegin", `<div class="scm-grp">${tv("team")}<span class="cnt">${Object.keys(agents).length}</span></div>${Object.entries(agents).map(([, a]) => `<div class="scm-row" data-action="open-team" title="${esc(a.d)}"><span class="pdot" data-sty-bg="${a.col}"></span><span class="nm">${a.n}</span><span class="pth"${a.paths.length ? ` title="${esc(a.paths.join(", "))}"` : ""}>${esc(scopeLabel(a.paths))}</span></div>`).join("")}<div class="scm-grp">Backlog</div><div class="scm-row" data-action="open-board"><span class="ic">${svg("split")}</span><span class="nm">${tv("board")}</span><span class="pth">${esc(backlogLabel(backlog.issues.map((i) => i.stage)))}</span></div><div class="scm-row" data-action="open-studio"><span class="ic">${svg("cube")}</span><span class="nm">Studio</span><span class="pth">${esc(plannedLabel(studio.nodes.filter((n) => n.st === "plan").length))}</span></div>`);
  applyDrawnStyles(el);
}

/* registo da vista pela própria feature (ADR-0004, U4j2 — era um shim no app.ts) */
RP.codev = renderCodevPane;
VIEW.agent = renderAgentView;
VIEW.manager = renderManagerPage;

/* ───── tabela de acções (ADR-0002, Fase 4) ─────
   O único sítio que liga o nome de acção (emitido como `data-action` pelos
   componentes) ao efeito. É aqui porque só este ficheiro tem à mão tanto as
   funções locais do Co-Dev (toggleProv/…) como o bridge para os nomes que
   vivem noutras features (restoreCkpt/openPath/goPane/openTeam/openBoard/
   openStudio/palette/setTheme). `on` é o `data-on` já descodificado pelo
   browser; `el`/`value` servem os handlers que liam `this`/`this.value`.
   Cada entrada declara o evento DOM a que responde — `click` ou `change` (os selects/
   inputs de texto, como era `onchange`). */
const ACTIONS: ActionTable = {
  /* click */
  "set-mode": { on: "click", run: (e) => setMode(e.on) },
  "handle-prompt": { on: "click", run: (e) => handlePrompt(e.on) },
  "toggle-prov": {
    on: "click",
    run: (e) => {
      if (bridge.providers()[e.on].on) provOpen.delete(e.on); else provOpen.add(e.on); // ligá-lo abre-o
      toggleProv(e.on);
    },
  },
  "test-prov": { on: "click", run: (e) => testProv(e.on, e.el as HTMLElement) },
  "set-theme": { on: "click", run: (e) => bridge.setTheme(e.on) },
  "restore-ckpt": { on: "click", run: (e) => bridge.restoreCkpt(+e.on) },
  "open-path": { on: "click", run: (e) => bridge.openPath(e.on) },
  "go-pane": { on: "click", run: (e) => bridge.goToPane(e.on) },
  palette: { on: "click", run: (e) => bridge.palette(e.on) },
  "open-manager": { on: "click", run: () => openManager() },
  "set-cost-preset": { on: "click", run: (e) => setCost(PRESETS[e.on as PresetId]) },
  "set-effort": { on: "change", run: (e) => setCost({ ...costSetup(), effort: parseEffort((e.el as HTMLSelectElement).value) }) },
  "set-light": { on: "click", run: () => setCost({ ...costSetup(), lightSubagents: !bridge.lightSubagents() }) },
  "set-tuning": { on: "change", run: (e) => setCost({ ...costSetup(), tuning: withChoice(bridge.tuning(), e.on as keyof Tuning, (e.el as HTMLSelectElement).value) }) },
  "open-costs": { on: "click", run: () => services.costs?.open() },
  "open-settings": { on: "click", run: (e) => openSettings(e.on) },
  "set-cat": { on: "click", run: (e) => { settingsOpen = settingsCat(e.on); showSettingsCat(e.el.closest<HTMLElement>(".set")!, settingsOpen); } },
  "open-analysis": { on: "click", run: () => openAnalysis() },
  "assistant-dock": { on: "click", run: () => assistantDock() },
  "open-team": { on: "click", run: () => bridge.openTeam() },
  "open-board": { on: "click", run: () => bridge.openBoard() },
  "open-studio": { on: "click", run: () => bridge.openStudio() },
  /* ADR-0017 D3: the reason the Co-Dev answers without tools, and what solves it; /backlog first; the projects folder */
  "engine-fix": { on: "click", run: (e) => codevEngine.fixEngine(e.on, pickModel) },
  "project-size": { on: "click", run: (e) => codevEngine.projectSize(e.on) },
  "project-phase": { on: "click", run: (e) => void codevEngine.projectPhase(e.on) },
  "project-start": { on: "click", run: (e) => void codevEngine.projectStart(e.on) },
  "engine-prefill": { on: "click", run: (e) => codevEngine.prefill(e.on) },
  "engine-home-pick": { on: "click", run: () => codevEngine.pickProjectsHome() },
  "engine-home-reset": { on: "click", run: () => codevEngine.resetProjectsHome() },
  /* ADR-0010 A2: the agents of the person's account (experimental) */
  "engine-acp-toggle": { on: "change", run: (e) => codevEngine.toggleAcp((e.el as HTMLInputElement).checked) },
  /* ADR-0010 G1: quem faz cada papel (Coder, Planner) */
  "engine-role-code": { on: "change", run: (e) => codevEngine.setRole("code", (e.el as HTMLSelectElement).value) },
  "engine-role-plan": { on: "change", run: (e) => codevEngine.setRole("plan", (e.el as HTMLSelectElement).value) },
  /* ADR-0010 G2a: o papel Issues (o ⚡ Agente do Project na própria pasta) */
  "engine-role-issue": { on: "change", run: (e) => codevEngine.setRole("issue", (e.el as HTMLSelectElement).value) },
  "engine-role-review": { on: "change", run: (e) => codevEngine.setRole("review", (e.el as HTMLSelectElement).value) },
  /* live hunks in the editor (RF-CODEV-STREAM §8) */
  "hunk-accept": { on: "click", run: (e) => hunkReview.decide(e.on, true) },
  "hunk-reject": { on: "click", run: (e) => hunkReview.decide(e.on, false) },
  /* a change with several blocks: all at once (data-on = the call), or the next one still to decide (data-on = a hunk) */
  "hunk-accept-all": { on: "click", run: (e) => hunkReview.decideAll(e.on, true) },
  "hunk-reject-all": { on: "click", run: (e) => hunkReview.decideAll(e.on, false) },
  "hunk-next": { on: "click", run: (e) => { if (!hunkReview.next(e.on)) bridge.toast(tHunkBar("nextGone")); } },
  "hunk-accept-rest": { on: "click", run: (e) => hunkReview.decideRest(e.on, true) },
  "hunk-reject-rest": { on: "click", run: (e) => hunkReview.decideRest(e.on, false) },
  /* RF-A03/A04: the architect's override (data-on = the hunk; the review is its call's) */
  "hunk-override": { on: "click", run: (e) => { const h = hunkReview.state().hunks.find((x) => x.id === e.on); if (h) void hunkReview.override(h.call); } },
  "hunk-pause": { on: "click", run: () => hunkReview.togglePause() },
  "hunk-faster": { on: "click", run: () => hunkReview.faster() },
  "hunk-stop": { on: "click", run: () => hunkReview.stop() },
  "hunk-back": { on: "click", run: () => hunkReview.backToCodev() },
  /* the «Co-Dev run» tab (A3) */
  "hx-open": { on: "click", run: (e) => { const [p, l] = e.on.split('|'); codevRun.open(p, l ? Number(l) : undefined); } },
  "hx-rewind": { on: "click", run: (e) => { const [id, c] = e.on.split('|'); void codevRun.rewind(Number(id), c === '1'); } },
  "hx-perm-save": {
    on: "click",
    run: (e) => {
      const form = e.el.closest('.hx-sec')?.querySelector('.hx-form');
      const lines = (n: string) => ((form?.querySelector(`[name="${n}"]`) as HTMLTextAreaElement | null)?.value ?? '').split('\n');
      void codevRun.savePermissions(lines('allow'), lines('deny'));
    },
  },
  "hx-trust": { on: "click", run: (e) => void codevRun.trust(e.on as TrustKind) },
  "hx-refresh": { on: "click", run: () => void codevRun.refresh() },
  /* MCP: sign in to a remote server, sign out, review a tool's changed definition (data-on = server|tool) */
  "hx-mcp-signin": { on: "click", run: (e) => void codevRun.mcpSignIn(e.on) },
  "hx-mcp-signout": { on: "click", run: (e) => void codevRun.mcpSignOut(e.on) },
  // H7: the person's plugins
  "hx-plugin-fetch": { on: "click", run: () => void codevRun.pluginFetch((document.getElementById("hx-plugin-src") as HTMLInputElement | null)?.value ?? "") },
  "hx-plugin-offer": { on: "click", run: (e) => void codevRun.pluginOffer(Number(e.on)) },
  "hx-plugin-remove": { on: "click", run: (e) => void codevRun.pluginRemove(e.on) },
  "hx-mcp-review": { on: "click", run: (e) => { const i = e.on.indexOf('|'); if (i > 0) void codevRun.mcpReview(e.on.slice(0, i), e.on.slice(i + 1)); } },
  "hunk-explain": {
    on: "click",
    run: (e) => {
      const h = hunkReview.state().hunks.find((x) => x.id === e.on);
      if (h) void codevAsk({ intent: 'explain', text: tv('explainHunk'), context: [hunkContext(h.path, h.anchor, h.old, h.text)], send: true });
    },
  },
  "set-find": { on: "input", run: (e) => filterShortcuts(e.el.closest<HTMLElement>(".set-cat")!, e.value) },
  /* change — espelha os antigos onchange */
  "set-prov-model": {
    on: "change",
    run: (e) => { bridge.providers()[e.on].model = e.value; const m = e.el.closest('.set-prov')?.querySelector('.set-model'); if (m) m.textContent = e.value; bridge.save(); agentStore.providerChanged(e.on); },
  },
  "set-prov-open": {
    on: "click",
    run: (e) => {
      const open = !provOpen.has(e.on);
      if (open) provOpen.add(e.on); else provOpen.delete(e.on);
      showProvider(e.el.closest<HTMLElement>(".set-prov")!, open);
    },
  },
  "set-prov-ep": { on: "change", run: (e) => {
    const typed = e.value.trim(), ep = setEndpoint(e.on, typed);
    (e.el as HTMLInputElement).value = ep;
    void desktopPorts.codev?.saveEndpoint?.(e.on, typed ? ep : "");
  } },
  "set-route": {
    on: "change",
    run: (e) => { ROUTE[e.on] = e.value; bridge.save(); bridge.show(bridge.monolith.currentTabId as string); },
  },
};
bindActions({ ...ACTIONS, ...composerActions(), ...agentMapView.actions(), ...codevsView.actions() });

/* ───── o compositor da conversa (ui/composer.ts): o mundo chega por este host ───── */
function exportConversation() {
  const turns = Array.from(document.querySelectorAll('#ag-msgs .m')).map((m) => ({
    who: m.querySelector('.br2')?.textContent || '',
    text: (m.querySelector('.bd') as HTMLElement | null)?.innerText ?? m.querySelector('.bd')?.textContent ?? '',
  })).filter((t) => t.text.trim());
  if (!turns.length) { bridge.toast(tv('emptyChat')); return; }
  const when = new Date().toLocaleString('pt-PT');
  const blob = new Blob([exportMarkdown('Conversa Co-Dev', turns, when)], { type: 'text/markdown' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `co-dev-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const mentions = makeMentions(mentionSources);
const composerHost: ComposerHost = {
  send: (q, images) => handlePrompt(q, images),
  // C4: um comando do agente da conta vai-lhe tal como está, mesmo com o nome de um do dxtutor
  sendToAgent: (q) => { if (bridge.run().active) { bridge.toast(tc('runActive')); return; } focusAgent(true); void codevEngine.chat(q); },
  interject: (q) => codevEngine.agentInterject(q),
  takesMessages: () => codevEngine.agentTakesMessages(),
  stop: () => agCtl('stop'),
  // o compositor monta antes de o app.ts criar RUN/PROV: tolera-os ainda por definir
  running: () => !!bridge.run()?.active,
  mode: () => bridge.monolith.mode,
  setMode: (m) => setMode(m),
  provider: () => bridge.monolith.activeProvider,
  model: () => bridge.providers()?.[bridge.monolith.activeProvider]?.model ?? '',
  providers: () => Object.entries(bridge.providers() ?? {}).map(([key, p]) => ({ key, name: p.name, model: p.model, on: !!p.on })),
  selectModel: (p, m) => { const all = bridge.providers(); all[p].model = m; bridge.monolith.activeProvider = p; bridge.save(); codevEngine.selectAccount(''); agentStore.providerChanged(p); },
  // ADR-0010 A2: the agents of the person's account (only with the «experimental» switch on, in the desktop app)
  account: () => codevEngine.account(),
  selectAccount: (id) => { codevEngine.selectAccount(id); refreshComposer(); },
  chooseOption: (option, value) => codevEngine.chooseAccountOption(option, value),
  askOptions: () => codevEngine.askAccountOptions(),
  effort: () => parseEffort(bridge.effort()),
  setEffort: (e) => { bridge.setEffort(e); refreshComposer(); },
  ctxOn: () => bridge.monolith.contextEnabled,
  toggleCtx: () => { bridge.monolith.contextEnabled = !bridge.monolith.contextEnabled; },
  projectFiles: () => Object.keys(bridge.files() ?? {}).map((p) => bridge.shortPath(p)),
  shortPath: (k) => bridge.shortPath(k),
  mentions: { desktop: () => isDesktop() && !!workspaceProjects.root(), list: (k) => mentions.list(k) },
  palette: (ph, items) => bridge.palette('', { ph, items }),
  newChat: () => newChatWithCtx(),
  exportConversation,
  toast: (m) => bridge.toast(m),
  speech: () => bridge.speechRecognition() as (new () => SpeechLike) | null,
  pickPersona: () => bridge.pickPersona(),
  refreshPersona: () => bridge.refreshPersona(),
  openModelSettings: () => openSettings('models'),
  switchProvider: () => pickModel(),
  dictation: () => dictationGateway,
  dictationLang: () => parseDictationLang(bridge.dictationLang(), currentLocale() === "ptAO" ? "pt" : "en"),
  writePace: () => bridge.writePace() ?? "normal",
  setWritePace: (id) => bridge.setWritePace(id),
  webSearch: () => bridge.webSearch(),
  setWebSearch: (on) => bridge.setWebSearch(on),
  longContext: () => bridge.longContext(),
  setLongContext: (on) => bridge.setLongContext(on),
  lightSubagents: () => bridge.lightSubagents(),
  setLightSubagents: (on) => bridge.setLightSubagents(on),
  setDictationLang: (l) => bridge.setDictationLang(l),
  // o gateway: as rotas da chave dele (o backend usa a pasta aberta que o desktop lhe deu)
  localModels: (p) => (!isDesktop() ? Promise.resolve([]) : p === "gateway" ? providersClient().gatewayRoutes(null) : ollamaModels()),
};
mountComposer(composerHost);

/* ═════════ o estado do Co-Dev que vivia no app.ts (ADR-0004, U4j4b) ═════════
   Os provedores (`PROV`), a conversa (`CHAT`), a execução (`RUN`) e o sampler (`SAMPLE`) criam-se aqui, DEPOIS
   do `mountComposer` acima: o compositor monta com eles ainda por definir, como antes (o app.ts avaliava no
   fim); o agentStore adopta os objectos ao publicá-los. O MODE/ACTIVE/THRESH/CTX_ON nascem no agentStore
   com os mesmos valores que o app.ts lhes voltava a atribuir. Seguem o STOP/SAFE/DANGER, o provFor/who, o
   provState com a porta desktop e o VIEW.settings com a porta. */
const PROV: Record<string, { name: string; vendor: string; model: string; ep: string; on: boolean; local?: boolean; col: string }>={
  claude:{name:'Claude',vendor:'Anthropic',model:'claude-opus-5-5',ep:'https://api.anthropic.com',on:true,col:'var(--accent-hover)'},
  gemini:{name:'Gemini',vendor:'Google',model:'gemini-pro',ep:'https://generativelanguage.googleapis.com',on:true,col:'var(--blue)'},
  codex:{name:'Codex',vendor:'OpenAI',model:'gpt-codex',ep:'https://api.openai.com',on:true,col:'var(--green)'},
  ollama:{name:'Ollama',vendor:'local',model:'qwen3.5:9b',ep:'http://localhost:11434',on:true,local:true,col:'var(--purple)'},
};
const CHAT: unknown[]=[];
const RUN={active:false,paused:false,stop:false,pend:null,abort:null,label:'',t0:0};
export const STOP='__STOP__',SAFE=/^(cargo (test|build|clippy)|dx lint|npm run lint)/,DANGER=/git push|rm -rf|drop table|--force/i;
agentStore.providers = PROV;
/* a conversa e a execução vão para o dono, sem o window (ADR-0004, U7i) */
agentStore.chat = CHAT as ChatMessage[];
agentStore.run = RUN;
agentStore.sampler = null;
export const provFor=(r: string): string=>PROV[ROUTE[r]].on?ROUTE[r]:(agentStore.connectedProviders()[0]||ROUTE[r]);
export const who=(r: string): string=>`${ROLE[r].split(' ')[0].toLowerCase()} · ${PROV[provFor(r)].name.toLowerCase()}`;
const provStateBase=(k: string): string=>k==='claude'?(agentStore.sampler?tc('live'):tv('liveUnavailable')):PROV[k].local?tv('localSimulated'):tv('simulated');
export const provState=(k: string): string=>{const d=desktopPorts.codev;return d&&d.provState?d.provState(k,provStateBase):provStateBase(k);};
VIEW.settings=(t,host)=>{const d=desktopPorts.codev;if(d&&d.settings)d.settings(t,host,renderSettingsPage);else renderSettingsPage(t,host);};
/* o que a ponte do Co-Dev e a conta lêem (ADR-0004, U7h): avaliam antes deste módulo, por isso usam o registo */
services.codev = {
  STOP, SAFE, DANGER, provFor, who, openSettings, MODES, ROUTE, provState, agCtl, openManager,
  user, card, ask, handlePrompt, liveChat, focusAgent, updateAgentUI, setMode, agentAvailable, useAccount,
};
/* a barra lateral «Sessions» (features/sessions): as conversas abertas com o que o mapa de agentes sabe delas
   (pedido, modelo, quando), as issues à espera e as worktrees do Co-Dev; «show» mostra a conversa no painel */
services.codevWork = {
  slots: () => {
    const map = agentMapStore.snapshot().sessions;
    return codevSessions.slots().map((s) => {
      const m = s.session ? map.find((x) => x.id === s.session) : undefined;
      const state = s.waiting ? "waiting" : s.running || m?.status === "running" ? "working" : !m ? "idle" : m.status === "failed" ? "failed" : "done";
      return { id: s.id, session: s.session, issue: s.issue ? issueLabel(s.issue, s.project) : null, project: s.project || ".", request: m?.request ?? "", model: m?.model ?? "", started: m?.started ?? null, ended: m?.ended ?? null, state, asks: s.asks, selected: s.selected, worktree: s.worktree?.key ?? null };
    });
  },
  queued: () => codevSessions.queued(),
  worktrees: () => codevWorktrees.listed().map((w) => ({ key: w.key, branch: w.branch, path: w.path, project: w.project ?? ".", dirty: w.dirty.length, gone: w.prunable })),
  show: (id) => { codevSessions.select(id); focusAgent(); },
  onChange: (f) => {
    const offs = [codevSessions.onChange(f), agentMapStore.onChange(f), codevWorktrees.onChange(f)];
    return () => offs.forEach((off) => off());
  },
};
/* a escolha da língua nas Definições chama o setLocale publicado, no acto (era `onclick` inline — ADR-0004, U5c) */
registerActions({ "codev:setLocale": { click: (c) => services.i18n!.setLocale(c.on) } });
