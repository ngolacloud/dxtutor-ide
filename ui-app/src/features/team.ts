/* ═════════ dxtutor IDE — feature: Team / harness (equipa de assistentes) ═════════
   Motor invertido de `app.ts` (3ª/4ª inversão, como scm/debug/ext). O mais entrelaçado:
   `AGENTS` é DECORADO por app.ts (Object.assign(AGENTS.be,…)) e LIDO por board.ts/codev.ts
   e pelo router. Desde a U7p13 do ADR-0004 o `AGENTS` já não está no window: é um export, e quem
   avalia antes deste módulo lê-o pelo `services.team` no acto (o objecto é um só, mudado no sítio). `agentStore.persona='lead'` (desde a U7i do ADR-0004 no dono, sem o window)
   inicializa o assistente activo. Globais do resíduo (short/norm/palette/$/esc/PROV/CAPL/
   CAP/TASKP/rankModels/show/cur) resolvem por window em runtime (@ts-nocheck, late-binding).

   CORRIGE um gap latente: board.ts chamava `inScope`/`ownerOf` por global mas app.ts não os
   publicava — aqui são publicados no window. Desde a U4g4 do ADR-0004 esta feature também
   é dona do `openTeam`, do `VIEW.team` (composto: `renderTeamView` + a linha «explain before
   validating», que era do v6) e do `VIEW.review` (era do v5); o shim do app.ts saiu. GOTCHA
   C: os símbolos saíram do Object.assign de app.ts.

   Motor do harness de projecto MIGRADO de v5.ts (RIGHTS/RIGHT_RE/ALWAYS/MORD/HT/HARN/isHuman/
   harnessToml/applyTemplate/toggleRight/authorship/reviewIssue), fundido com `renderTeamView`:
   a secção "Project harness"/"Who decides"/"Who did the work" que v5.ts inseria por fora
   (DOM insertAdjacentHTML sobre o resultado de VIEW.team) passa a fazer parte do corpo único
   de renderTeamView — o wrapper `_team5`/`VIEW.team=` em v5.ts desapareceu. As políticas que
   o v5/v6 aplicavam com estes dados vivem agora nos donos das funções (U4g3/U4g4): o board.ts
   (revisão/explicação/codeGuard no runner) e o codev.ts (tecto do setMode, direitos no doTool;
   o codeGuard no runMission saiu com o motor de missões, ADR-0006 R1b); o `codeGuard` e o arranque do `explain` vivem aqui. O
   `applyTemplate` é um export (base + o acerto do `explain`, que
   era a decoração do v6). ALWAYS/AG0 ficam léxicos (só usados
   aqui dentro). `RUN`/`DECS` não tinham contrato ambiente em pair.ts — acrescentados; `BL`
   lê-se via `window.BL` como tasks.ts já fazia (sem novo ambiente). */

import { esc, S, log, $, toast } from "../core";
import { VIEW } from "../app/store/registry";
import { registerActions } from "../app/actions";
import { applyDrawnStyles } from "../app/drawn-styles";
import type { Tab } from "../app/store/editor";
import { CAPL, CAP, TASKP, type Capability, type TaskKind } from "./router/domain/model-routing";
import { rankModels } from "./router";
import { deriveScopes, parseTeamJson, teamJsonKeeping } from "./team-scopes";
import { translator } from "../app/i18n";
import { TEAM_MESSAGES, TEAM_NEW_MESSAGES } from "./team.messages";
import { TEAM_NOTICE_MESSAGES } from "./team-notice-messages";
import { services } from "../app/services";
import { diffLines } from "./diff/domain/diff";
import { hlLine } from "./syntax";
import { TEAM_DESKTOP_MESSAGES } from "./team.desktop-messages";
import { agentStore } from "../app/store";
import { MODES, DECS, card, focusAgent, handlePrompt, user, updateAgentUI } from "./codev";
import { GIT } from "../app/store/git";
import { save as saveConfig } from "../app/store/config";
import { LS } from "../app/store/storage";
import { workspaceStore } from "../app/store/workspace";
import { editorStore } from "../app/store/editor";
/** Os textos deste módulo vêm do catálogo (ADR-0004, U6c). */
const msg = translator({ en: { ...TEAM_MESSAGES.en, ...TEAM_NEW_MESSAGES.en }, ptAO: { ...TEAM_MESSAGES.ptAO, ...TEAM_NEW_MESSAGES.ptAO } });
const notice = translator(TEAM_NOTICE_MESSAGES);
const mdk = translator(TEAM_DESKTOP_MESSAGES);

/* o nome e o papel de cada assistente na língua da interface, lidos no acto (ADR-0011, C2g4a) */
interface Agent { readonly n: string; readonly d: string; /** a letra do avatar: a inicial do nome na língua da interface (o Co-Dev é «C») */ readonly av: string; col: string; paths: string[]; cmds: string[]; task: string; model: string; max: number }
// cores em var(--token) do tema (theme.ts) em vez de hex fixo — mudam ao trocar de tema;
// excepção: `be` fica no hex de marca do Rust (cor da linguagem no GitHub), não é um token de tema.
export const AGENTS: Record<string, Agent> = {
  lead:{get n(){return msg('agent_lead');},get d(){return msg('agentD_lead');},av:'C',col:'var(--accent)',paths:[],cmds:[],task:'arch',model:'auto',max:20},
  arq:{get n(){return msg('agent_arq');},get d(){return msg('agentD_arq');},av:'A',col:'var(--accent-hover)',paths:[],cmds:[],task:'arch',model:'auto',max:4},
  be:{get n(){return msg('agent_be');},get d(){return msg('agentD_be');},av:'B',col:'#dea584',paths:[],cmds:[],task:'code',model:'auto',max:6},
  db:{get n(){return msg('agent_db');},get d(){return msg('agentD_db');},get av(){return msg('agent_db')[0];},col:'var(--green)',paths:[],cmds:[],task:'db',model:'auto',max:3},
  fe:{get n(){return msg('agent_fe');},get d(){return msg('agentD_fe');},av:'F',col:'var(--blue)',paths:[],cmds:[],task:'ui',model:'auto',max:6},
  qa:{get n(){return msg('agent_qa');},get d(){return msg('agentD_qa');},av:'Q',col:'var(--yellow)',paths:[],cmds:[],task:'test',model:'auto',max:6},
  ops:{get n(){return msg('agent_ops');},get d(){return msg('agentD_ops');},av:'P',col:'var(--purple)',paths:[],cmds:[],task:'ops',model:'auto',max:4},
  tutor:{get n(){return msg('agent_tutor');},get d(){return msg('agentD_tutor');},av:'T',col:'var(--cyan)',paths:[],cmds:[],task:'teach',model:'auto',max:0}};
/* os escopos (onde escreve, que comandos corre) vêm do projecto (ADR-0006, R3c): sem pasta, os
   padrões genéricos; ao abrir uma pasta, derivados da estrutura dela (applyProjectTeam) e o
   `.dxtutor/team.json` do projecto por cima. Eram os do projecto de demonstração. */
{ const D = deriveScopes([], null, null); Object.keys(AGENTS).forEach((k) => { if (D[k]) { AGENTS[k].paths = D[k].paths; AGENTS[k].cmds = D[k].cmds; } }); }
/* os limites de ficheiros por tarefa da camada v4 (Backend 8, Plataforma 12) ficam — a R3c tirou-os sem
   querer com os caminhos de demonstração */
AGENTS.be.max = 8; AGENTS.ops.max = 12;
agentStore.persona='lead';
const globRe=(g:string)=>new RegExp('^'+g.split('**').map(s=>s.split('*').map(x=>x.replace(/[.+^${}()|[\]\\]/g,'\\$&')).join('[^/]*')).join('.*')+'$');
export const inScope=(a:string,p:string)=>AGENTS[a].paths.some(g=>globRe(g).test(services.workspace!.short(p)));
const canRun=(a:string,cmd:string)=>AGENTS[a].cmds.some(c=>c==='*'||cmd.startsWith(c));
const ownerOf=(p:string)=>Object.keys(AGENTS).find(k=>k!=='lead'&&inScope(k,p))||'lead';
export function harnessCheck(p:string){if(!inScope(agentStore.persona,p)){const o=ownerOf(p);throw new Error(mdk('outOfScope',{name:AGENTS[agentStore.persona].n,paths:AGENTS[agentStore.persona].paths.join(', ')||mdk('nothing'),owner:AGENTS[o].n}));}}
export function harnessCmd(c:string){if(!canRun(agentStore.persona,c))throw new Error(mdk('noPermission',{name:AGENTS[agentStore.persona].n,cmd:c}));}
/* o pedido ao modelo e o harness.toml ficam em português, seja qual for a língua da interface */
const ptMsg={...TEAM_MESSAGES.ptAO,...TEAM_NEW_MESSAGES.ptAO},ptName=(k:string):string=>ptMsg[`agent_${k}` as keyof typeof ptMsg],ptRole=(k:string):string=>ptMsg[`agentD_${k}` as keyof typeof ptMsg];
export const agentSys=()=>{const a=AGENTS[agentStore.persona];return `\nÉs o assistente «${ptName(agentStore.persona)}» (${ptRole(agentStore.persona)}). Harness: só podes escrever em [${a.paths.join(', ')||'nenhum caminho'}] e correr [${a.cmds.join(', ')||'nenhum comando'}]. Se a tarefa exigir sair deste escopo, não o faças: diz que assistente da equipa (${Object.keys(AGENTS).map(ptName).join(', ')}) deve tratar dessa parte.`+(agentStore.persona==='tutor'?'\nComo Tutor: não dês a solução completa. Faz perguntas, explica o conceito, dá pistas graduais e pede ao aluno que tente. Se o aluno pedir que completes o exercício do Learning Track, diz-lhe que o botão «✦ Completar com o Co-Dev» do passo (ou escrever «completa o exercício» com o exercício aberto) escreve o que falta no editor para ele aceitar, e que passar assim vale 0 pontos.':'');};
/** A equipa da pasta aberta: os escopos derivados da estrutura dela e dos comandos detectados, e
 *  o `.dxtutor/team.json` por cima (ADR-0006, R3c). Passam a ser os defaults que os templates
 *  de harness repõem (AG0). */
function applyProjectTeam(): void {
  const dxr = (window as unknown as { DXR?: { root?: string | null; projectCmd?: (k: string) => { cmd: string } | null } }).DXR;
  if (!dxr || !dxr.root) return;
  const files = Object.keys(workspaceStore.files).filter((k) => k.startsWith(workspaceStore.root)).map((k) => k.slice(workspaceStore.root.length));
  const pc = (k: string) => (dxr.projectCmd ? dxr.projectCmd(k)?.cmd ?? null : null);
  const D = deriveScopes(files, pc('test'), pc('lint'));
  const tj = workspaceStore.files[workspaceStore.root + '.dxtutor/team.json'] ? parseTeamJson(workspaceStore.files[workspaceStore.root + '.dxtutor/team.json'].content) : null;
  Object.keys(AGENTS).forEach((k) => {
    const a = AGENTS[k], d = D[k], o = (tj && tj[k]) || {};
    if (d) { a.paths = d.paths; a.cmds = d.cmds; }
    if (o.paths) a.paths = o.paths; if (o.cmds) a.cmds = o.cmds; if (o.max != null) a.max = o.max; if (o.model) a.model = o.model;
  });
  Object.keys(AGENTS).forEach((k) => { AG0[k] = scopeOf(AGENTS[k]); });
  if (workspaceStore.files[workspaceStore.root + '.dxtutor/team.json'] && !tj) log('team', mdk('teamJsonInvalid'));
  try { agentPill(); services.tabs!.rerender('team'); } catch { /* ainda sem UI */ }
}
document.addEventListener('dx:workspace', () => applyProjectTeam());
/** Grava a equipa: com pasta aberta, no projecto (`.dxtutor/team.json`, versionável); sem pasta, no LS. */
export function saveTeam(){const dxr=(window as unknown as {DXR?:{root?:string|null}}).DXR;if(dxr&&dxr.root){services.workspace!.writeFile(workspaceStore.root+'.dxtutor/team.json',teamJsonKeeping(AGENTS,workspaceStore.files[workspaceStore.root+'.dxtutor/team.json']?.content));return;}LS.set('team3',Object.fromEntries(Object.entries(AGENTS).map(([k,a])=>[k,{paths:a.paths,cmds:a.cmds,model:a.model,max:a.max}])));}
export function loadTeam(){const t=LS.get<Record<string,{paths?:string[];cmds?:string[];model?:string;max?:number}>|null>('team3',null);if(t)Object.keys(AGENTS).forEach(k=>{if(t[k]){(['paths','cmds'] as const).forEach(f=>{if(Array.isArray(t[k][f]))AGENTS[k][f]=t[k][f];});if(t[k].model)AGENTS[k].model=t[k].model;if(t[k].max!=null)AGENTS[k].max=t[k].max;}});}
export function pickAgent(){services.palette!.open('',{ph:msg('pickAssistant'),items:Object.entries(AGENTS).map(([k,a])=>({l:a.n,d:a.d,run:()=>{agentStore.persona=k;agentPill();toast(msg('assistantIs',{name:a.n}));}}))});}
export function agentPill(){const p=$('#pill-agent');if(p){p.innerHTML=`<span class="pdot" data-sty-bg="${AGENTS[agentStore.persona].col}"></span>${AGENTS[agentStore.persona].n}`;applyDrawnStyles(p);}}
function scopeProbe(v:string){const o=$('#probe-out');if(!o)return;if(!v.trim()){o.textContent='';return;}const who=Object.keys(AGENTS).filter(k=>k!=='lead'&&inScope(k,services.workspace!.norm(v)));o.innerHTML=who.length?mdk('canWrite',{who:who.map(k=>`<b data-sty-fg="${AGENTS[k].col}">${AGENTS[k].n}</b>`).join(', ')}):mdk('noSpecialist');applyDrawnStyles(o);}
/* ───── harness de projecto: templates, decision rights, mode ceiling (migrado de
   v5.ts, fundido com renderTeamView) ─────
   A secção "Project harness"/"Who decides"/"Who did the work" que v5.ts inseria por
   fora (DOM insertAdjacentHTML sobre o resultado de VIEW.team) passa a fazer parte do
   corpo único de renderTeamView. HARN é window-backed como AGENTS (lido no acto pelas
   políticas do board.ts/codev.ts e pelo boot5 do v5.ts) e hidrata do LS logo ao carregar
   (fim do ficheiro). Os restantes publicam-se no Object.assign final para o resíduo
   (boot5/CMD.push em v5.ts) continuar a lê-los por nome livre. ALWAYS/AG0
   ficam léxicos (só usados aqui dentro). RUN/DECS não tinham contrato ambiente
   (pair.ts) — acrescentados; BL lê-se via `window.BL` como tasks.ts já fazia. */
/** O que cada direito é, na língua da interface (lido ao desenhar, como os templates). */
export const RIGHTS: Record<string, string> = { get code() { return msg('right_code'); }, get arch() { return msg('right_arch'); }, get schema() { return msg('right_schema'); }, get deps() { return msg('right_deps'); }, get merge() { return msg('right_merge'); }, get release() { return msg('right_release'); }, get deploy() { return msg('right_deploy'); }, get push() { return msg('right_push'); } };
export const RIGHT_RE: Record<string, RegExp> = { arch: /\.dxtutor\/arquitectura\//, schema: /db\/migrations\/|\/migrations\//, deps: /(Cargo\.toml|package\.json|go\.mod|requirements\.txt)$/ };
const ALWAYS = ['merge', 'release', 'deploy', 'push'];
export const MORD = ['manual', 'assist', 'auto'];
/** Um template de harness: o tecto e o modo, a nota mínima, os direitos do humano e, se os tiver, os escopos dos assistentes. */
interface HarnessTemplate { n: string; d: string; ceiling: string; mode: string; thresh: number; human: string[]; agents?: Record<string, Partial<Pick<Agent, 'paths' | 'cmds'>>> }
export const HT: Record<string, HarnessTemplate> = {
  study: { get n() { return msg('tpl_study'); }, get d() { return msg('tplD_study'); }, ceiling: 'manual', mode: 'manual', thresh: 85, human: ['code', 'arch', 'schema', 'deps'] },
  pair: { get n() { return msg('tpl_pair'); }, get d() { return msg('tplD_pair'); }, ceiling: 'assist', mode: 'assist', thresh: 85, human: ['arch', 'schema', 'deps'] },
  cloud: { get n() { return msg('tpl_cloud'); }, get d() { return msg('tplD_cloud'); }, ceiling: 'auto', mode: 'assist', thresh: 85, human: ['arch'] },
  critical: { get n() { return msg('tpl_critical'); }, get d() { return msg('tplD_critical'); }, ceiling: 'manual', mode: 'manual', thresh: 95, human: ['arch', 'schema', 'deps'] },
  erp: { get n() { return msg('tpl_erp'); }, get d() { return msg('tplD_erp'); }, ceiling: 'assist', mode: 'assist', thresh: 90, human: ['arch', 'schema', 'deps'], agents: { be: { paths: ['addons/*/models/**', 'addons/*/controllers/**', 'addons/*/wizard/**'], cmds: ['pytest'] }, fe: { paths: ['addons/*/views/**', 'addons/*/static/**', 'addons/*/report/**'] }, db: { paths: ['addons/*/migrations/**', 'addons/*/security/**', 'addons/*/data/**'] }, qa: { paths: ['addons/*/tests/**'], cmds: ['pytest'] }, ops: { paths: ['docker-compose.yml', 'deploy/**', '.devcontainer/**'] } } },
};
/** O harness do projecto: o template, o tecto da autonomia, o que é do humano, a revisão do diff e o «explain before validating». */
interface ProjectHarness { tpl: string; ceiling: string; human: string[]; review: boolean; explain?: boolean }
export const HARN: ProjectHarness = { tpl: 'pair', ceiling: 'assist', human: ['arch', 'schema', 'deps'], review: true };
/* o que um template repõe: os escopos e os limites, sem o nome nem o papel (são só de leitura) */
const scopeOf = (a: Agent): Partial<Agent> => { const { n: _n, d: _d, av: _av, ...scope } = a; return JSON.parse(JSON.stringify(scope)); };
const AG0: Record<string, Partial<Agent>> = Object.fromEntries(Object.entries(AGENTS).map(([k, a]) => [k, scopeOf(a)]));
/* HARN nasce com os defaults; `LS.get` só é chamado DENTRO de hydrateHarn (guard-once),
   porque team.ts avalia ANTES de app.ts — que é quem define `LS` (padrão hidratação
   preguiçosa das features-folha, como BPS em debug.ts / tasks.ts). */
let harnHydrated = false;
function hydrateHarn() {
  if (harnHydrated) return; harnHydrated = true; Object.assign(HARN, LS.get('harn5', {}));
  /* «explain before validating»: sem escolha guardada, ligado nos templates Study e Critical
     systems (era o arranque do v6.ts — ADR-0004, U4g4) */
  if (HARN.explain == null) HARN.explain = ['study', 'critical'].includes(HARN.tpl);
}
/** The project's harness caps the autonomy mode (`ceiling`): a saved mode above it falls to it. Said, not silent — the
 *  person chose that mode and would otherwise see Co-Dev ask for approvals it should not (2026-12-22). Returns the
 *  notice, or `null` when the mode fits. */
export function capModeToCeiling(): string | null {
  hydrateHarn();
  const mode = agentStore.mode;
  if (MORD.indexOf(mode) <= MORD.indexOf(HARN.ceiling)) return null;
  agentStore.mode = HARN.ceiling;
  const name = (k: string) => MODES[k]?.l ?? k;
  return notice("modeCapped", { tpl: HT[HARN.tpl]?.n ?? HARN.tpl, ceiling: name(HARN.ceiling), mode: name(mode) });
}
export function isHuman(r: string): boolean { hydrateHarn(); return ALWAYS.includes(r) || HARN.human.includes(r); }
function harnessToml(): string {
  hydrateHarn();
  return `# Project harness — the contract between this project's humans and its assistants.
# Applied on every tool call. Edit here or in Team & harness.
template = "${HARN.tpl}"
mode_ceiling = "${HARN.ceiling}"
review_before_merge = ${HARN.review}
self_evaluation_threshold = ${S.THRESH}

[human_only]
${Object.keys(RIGHTS).map(r => `${r} = ${isHuman(r)}`).join('\n')}

${Object.entries(AGENTS).filter(([k]) => k !== 'lead').map(([k, a]) => `[assistant.${k}]
role = "${ptRole(k)}"
write = [${a.paths.map(p => `"${p}"`).join(', ')}]
run = [${a.cmds.map(p => `"${p}"`).join(', ')}]
max_files = ${a.max}
model = "${a.model}"`).join('\n\n')}
`;
}
function applyTemplateBase(id: string) {
  hydrateHarn();
  if (agentStore.run.active) { toast(msg('waitRun')); return; }
  const t = HT[id];
  Object.keys(AGENTS).forEach(k => Object.assign(AGENTS[k], JSON.parse(JSON.stringify(AG0[k]))));
  if (t.agents) Object.entries(t.agents).forEach(([k, o]) => Object.assign(AGENTS[k], o));
  Object.assign(HARN, { tpl: id, ceiling: t.ceiling, human: t.human.slice(), review: true });
  S.THRESH = t.thresh; S.MODE = t.mode; LS.set('harn5', HARN);
  saveTeam(); saveConfig(); updateAgentUI(); services.workspace!.writeFile(workspaceStore.root + '.dxtutor/harness.toml', harnessToml());
  toast(msg('harnessApplied', { name: t.n })); log('harness', `template ${id} applied · ceiling ${t.ceiling}`); services.tabs!.rerender('team');
}
/* Aplicar um template também acerta o «explain before validating» (mesmo quando a base
   recusa por haver uma execução a correr). Era a decoração do v6.ts (ADR-0004, U4g4). */
export const applyTemplate = function (id: string): void {
  applyTemplateBase(id);
  HARN.explain = ['study', 'critical'].includes(id); LS.set('harn5', HARN); services.tabs!.rerender('team');
};
function toggleRight(r: string) {
  hydrateHarn();
  if (ALWAYS.includes(r)) return;
  const i = HARN.human.indexOf(r);
  if (i < 0) HARN.human.push(r); else HARN.human.splice(i, 1);
  LS.set('harn5', HARN);
  if (workspaceStore.files[workspaceStore.root + '.dxtutor/harness.toml']) services.workspace!.writeFile(workspaceStore.root + '.dxtutor/harness.toml', harnessToml());
  services.tabs!.rerender('team');
}
function authorship() {
  let h = 0, a = 0;
  GIT.order.forEach((x: string) => { const c = GIT.c[x]; if (!c.files.length) return; if (c.a === 'w') h++; else a++; });
  const dh = DECS.filter((d) => d.by === 'humano').length;
  return { h, a, dh, da: DECS.length - dh };
}
export function reviewIssue(id: string) {
  const it = services.board!.BL.issues.find((i) => i.id === id);
  if (!it) return;
  it.reviewed = true;
  services.tabs!.openTab({ id: 'review', title: 'Review ' + it.id, kind: 'review', issue: id });
  services.tabs!.rerender('board');
}

function renderTeamView(_t:unknown,host:HTMLElement){
  hydrateHarn();
  const cx=services.infra!.projectContext() as Array<[string, string]>,rec=cx.some(c=>c[0]==='odoo')?'erp':cx.some(c=>c[0]==='k8s'||c[0]==='compose')?'cloud':'pair';
  const au=authorship(),tot=Math.max(1,au.h+au.a);
  host.innerHTML=`<div class="page"><h1>${msg("teamOfAssistants")}</h1><div class="sub">${msg("eachAssistantHasOne")} <b>harness</b>${msg("thePathsItMay")}</div>
  <h2>${msg("projectHarness")}</h2><div class="sub">${msg("harnessIntro")} <code>.dxtutor/harness.toml</code>${msg("harnessVersioned")}</div>
  <div class="rowline hx"><b>${msg("detectedContext")}</b>${cx.map(c=>`<span class="tag">${c[1]}</span>`).join('')}<span class="sp"></span>${workspaceStore.files[workspaceStore.root+'.dxtutor/harness.toml']?`<button class="mini" data-action="team:openHarness">${msg("openToml")}</button>`:''}</div>
  <div class="pgrid u-mt10">${Object.entries(HT).map(([k,h])=>`<div class="pcard${HARN.tpl===k?' sel':''}"><div class="ph">${h.n}${HARN.tpl===k?`<span class="tag acc">${msg("applied")}</span>`:rec===k?`<span class="tag live">${msg("suggested")}</span>`:''}</div><div class="pd">${h.d}</div><div class="hx-meta"><span>${msg("ceiling")} <b>${MODES[h.ceiling].l}</b></span><span>${msg("threshold")} <b>${h.thresh}</b></span></div><button class="mini${HARN.tpl===k?'':' pri'}" data-action="team:applyTemplate" data-on="${esc(k)}">${msg(HARN.tpl===k?"reapply":"applyTpl")}</button></div>`).join('')}</div>
  <h2>${msg("whoDecides")}</h2><div class="sub">${msg("theAssistantsAccelerateThe")}</div><div class="tbl-wrap">${Object.entries(RIGHTS).map(([r,l])=>`<div class="rowline"><span>${l}</span><span class="sp"></span><span class="tm-note">${msg(isHuman(r)?"youDecide":"assistantInScope")}</span><button class="sw${isHuman(r)?' on':''}${ALWAYS.includes(r)?' tm-always':''}" ${ALWAYS.includes(r)?'disabled':''} data-action="team:toggleRight" data-on="${esc(r)}"></button></div>`).join('')}<div class="rowline"><span>${msg("reviewTheDiffBefore")}</span><span class="sp"></span><button class="sw${HARN.review?' on':''}" data-action="team:review"></button></div></div>
  <h2>${msg("whoDidTheWork")}</h2><div class="tbl-wrap"><div class="rowline"><b class="tm-k">Commits</b><span class="hx-bar"><i data-sty-w="${au.h/tot*100}%"></i></span><span>${msg("youAndAssistants",{h:au.h,a:au.a})}</span></div><div class="rowline"><b class="tm-k">${msg("decisions")}</b><span class="hx-bar"><i data-sty-w="${au.dh/Math.max(1,au.dh+au.da)*100}%"></i></span><span>${msg("youAndAssistants",{h:au.dh,a:au.da})}</span></div></div>
  <h2>${msg("testTheScope")}</h2><div class="tbl-wrap"><div class="rowline"><input class="inp tm-probe" placeholder="ex.: db/migrations/0005_x.sql" data-action="team:probe"><span id="probe-out" class="u-dim"></span></div></div>
  <h2>${msg("assistants")}</h2><div class="pgrid tm-agents">${Object.entries(AGENTS).map(([k,a])=>`<div class="pcard"><div class="ph"><span class="av" data-sty-bg="${a.col}">${a.av}</span>${a.n}${agentStore.persona===k?`<span class="tag acc">${msg("inTheConversation")}</span>`:`<button class="mini u-mla" data-action="team:talk" data-on="${esc(k)}">${msg("talk")}</button>`}</div><div class="pd">${a.d}</div>
    <div><label>${msg("mayWriteToOne")}</label><textarea rows="2" data-action="team:paths" data-on="${esc(k)}">${esc(a.paths.join('\n'))}</textarea></div>
    <div><label>${msg("allowedCommands")}</label><textarea rows="2" data-action="team:cmds" data-on="${esc(k)}">${esc(a.cmds.join('\n'))}</textarea></div>
    <div class="tm-model"><div><label>${msg("model")}</label><select data-action="team:model" data-on="${esc(k)}"><option value="auto"${a.model==='auto'?' selected':''}>${msg("automaticRouter")}</option>${Object.entries(agentStore.providers).map(([p,v])=>`<option value="${p}"${a.model===p?' selected':''}>${v.name}</option>`).join('')}</select></div><div><label>${msg("maxFiles")}</label><input type="number" min="0" max="50" value="${a.max}" data-action="team:max" data-on="${esc(k)}"></div></div></div>`).join('')}</div>
  <h2>${msg("modelRouter")}</h2><div class="sub">${msg("withTheModelSet")}</div><div class="tbl-wrap"><table class="tbl"><tr><th>${msg("provider")}</th>${(Object.keys(CAPL) as Capability[]).map(c=>`<th>${msg(`cap_${c}`)}</th>`).join('')}</tr>${Object.entries(agentStore.providers).map(([p,v])=>`<tr><td><span class="pdot${v.on?'':' off'}" data-sty-bg="${v.col}"></span> ${v.name}</td>${(Object.keys(CAPL) as Capability[]).map(c=>`<td class="c">${CAP[p][c]}</td>`).join('')}</tr>`).join('')}</table></div>
  <div class="tbl-wrap u-mt10">${Object.entries(TASKP).map(([k,p])=>{const r=rankModels(k);return `<div class="rowline"><b class="tm-kw">${msg(`task_${k as TaskKind}`)}</b><span class="u-muted">${Object.entries(p.w).map(([c,w])=>msg(`cap_${c as Capability}`)+' ×'+w).join(' · ')}</span><span class="sp"></span>${r.length?`<span class="pdot" data-sty-bg="${agentStore.providers[r[0].p].col}"></span>${agentStore.providers[r[0].p].name}`:'—'}</div>`;}).join('')}</div></div>`;}

/** «Escrever código é teu» (o direito `code` é humano neste harness): em vez de delegar,
 *  correr um sprint ou uma missão, o Co-Dev explica que não edita ficheiros e oferece os
 *  testes ou o harness. Devolve `true` quando bloqueou. Era do v5.ts (ADR-0004, U4g3). */
/* ───── vistas do harness (ADR-0004, U4g4 — viviam no v5.ts/v6.ts e no app.ts) ───── */
/** O separador «Team & harness»: o corpo + a linha «explain before validating» (era a
 *  decoração do v6) logo a seguir à linha da revisão do diff. */
function teamView(t: unknown, host: HTMLElement): void {
  renderTeamView(t, host);
  applyDrawnStyles(host);
  // a linha da revisão encontra-se pelo seu texto na língua actual (vem do catálogo desde a U6c)
  const row = [...host.querySelectorAll('.rowline')].find((r) => (r.textContent || '').includes(msg("reviewTheDiffBefore")));
  if (row) row.insertAdjacentHTML('afterend', `<div class="rowline"><span>${msg("explainFirst")}</span><span class="sp"></span><span class="tm-note">${msg("explainOn")}</span><button class="sw${HARN.explain ? ' on' : ''}" data-action="team:explain"></button></div>`);
}
/** A revisão de uma issue: o diff do ramo contra o develop, com «Validate and merge». */
function reviewView(t: Tab, host: HTMLElement): void {
  const it = services.board!.BL.issues.find((i) => i.id === t.issue), tr = it && GIT.trees[it.branch as string], dv = GIT.trees.develop, files = tr ? Object.keys(tr).filter((p) => tr[p] !== dv[p]) : [];
  host.innerHTML = `<div class="diff"><div class="diff-h"><b class="notr u-fg">${it ? esc(it.id + ' · ' + it.title) : ''}</b><span class="tag notr">${it ? esc(it.branch || '') : ''} → develop</span><span class="sp u-grow"></span>${it && it.stage === 'func' ? `<button class="mini pri" data-action="team:approve" data-on="${esc(it.id)}">${msg("validateAndMerge")}</button><button class="mini" data-action="team:reject" data-on="${esc(it.id)}">${msg("reject")}</button>` : ''}</div>${files.length ? files.map((p) => { const d = diffLines(dv[p] || '', (tr as Record<string, string>)[p]), ext = services.workspace!.extOf(p); return `<div class="diff-h tm-file"><b class="u-accent-h">${esc(services.workspace!.short(p))}</b><span class="u-green">+${d.filter((x) => x[0] === '+').length}</span><span class="u-red">−${d.filter((x) => x[0] === '-').length}</span></div>` + d.map((x) => `<div class="dl ${x[0] === '+' ? 'add' : x[0] === '-' ? 'del' : ''}"><span class="n">${x[2]}</span><span class="n">${x[3]}</span><span class="s">${x[0]}</span><span>${hlLine(x[1], ext) || ' '}</span></div>`).join(''); }).join('') : `<div class="sec-empty">${msg("nothingToReview")}</div>`}</div>`;
}
VIEW.team = teamView;
VIEW.review = reviewView;
/** Abre o separador «Team & harness». */
export function openTeam(): void { services.tabs!.openTab({ id: 'team', title: 'Team & harness', kind: 'team' }); }

export function codeGuard(what: string): boolean {
  if (!isHuman('code')) return false;
  focusAgent(true); user(what);
  card('co-dev', `<p>In this project <b>writing code is yours</b> (harness: ${HT[HARN.tpl].n}). I will not edit files.</p><p>I can explain the problem, review what you write, and run the tests when you are ready. Ask in the box below, or change the harness in <b>Team &amp; harness</b>.</p><div class="gate"><button class="gb" data-action="team:runTests">${msg("runTheTests")}</button><button class="gb" data-action="team:openTeam">${msg("openHarness")}</button></div>`);
  return true;
}

/* o harness que o Co-Dev e as tarefas lêem (ADR-0004, U7h): avaliam antes deste módulo, por isso usam o registo */
services.team = { AGENTS, HARN, MORD, RIGHTS, RIGHT_RE, isHuman, harnessCheck, harnessCmd, agentSys, agentPill, openTeam, reviewIssue, pickAgent };

/* O HARN hidrata do LS logo ao carregar (o LS nasce em app/store, antes de tudo): quem o lê
   directamente — o tecto no setMode, o boot5, as políticas do board — vê já os valores
   guardados. Era a chamada `window.hydrateHarn()` do v5.ts (ADR-0004, U4g4). */
hydrateHarn();

/* ── acções do harness, da revisão e do aviso «writing code is yours» (ADR-0004, U5b) ── eram
   handlers inline, que resolviam o HARN/LS/AGENT/AGENTS/ROOT/cur e as funções no window ao clicar;
   as acções fazem o mesmo, no acto. */
const lines = (v: string): string[] => v.split('\n').map((s) => s.trim()).filter(Boolean);
registerActions({
  "team:openHarness": { click: () => void services.tabs!.openPath(workspaceStore.root + '.dxtutor/harness.toml') },
  "team:applyTemplate": { click: (c) => applyTemplate(c.on) },
  "team:toggleRight": { click: (c) => void toggleRight(c.on) },
  "team:review": { click: () => { HARN.review = !HARN.review; LS.set('harn5', HARN); services.tabs!.rerender('team'); } },
  "team:explain": { click: () => { HARN.explain = !HARN.explain; LS.set('harn5', HARN); services.tabs!.rerender('team'); } },
  "team:probe": { input: (c) => void scopeProbe(c.value) },
  "team:talk": { click: (c) => { agentStore.persona = c.on; agentPill(); services.tabs!.show(editorStore.currentTabId); } },
  "team:paths": { change: (c) => { AGENTS[c.on].paths = lines(c.value); saveTeam(); } },
  "team:cmds": { change: (c) => { AGENTS[c.on].cmds = lines(c.value); saveTeam(); } },
  "team:model": { change: (c) => { AGENTS[c.on].model = c.value; saveTeam(); } },
  "team:max": { change: (c) => { AGENTS[c.on].max = +c.value; saveTeam(); } },
  "team:approve": { click: (c) => { services.board!.approveIssue(c.on); services.tabs!.closeTab('review'); } },
  "team:reject": { click: (c) => void services.board!.rejectIssue(c.on) },
  "team:runTests": { click: () => handlePrompt('/test') },
  "team:openTeam": { click: () => openTeam() },
});
