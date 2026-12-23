/* ═════════ dxtutor IDE — feature: RUN, a stack executável (docker-compose) ═════════
   Motor «RUN: one command for the whole stack» invertido de `app.ts`. DISTINTO do
   pane «Run and Debug» (features/run.ts, launch configs) — só partilham a palavra run.
   Detém: STACK (estado), composeServices (parse do docker-compose.yml em FS), dxRun,
   dxStop (com o guard do runtime de contentores, vindo do v5 — U4g2), drawStack.

   Desde a U7p6 do ADR-0004 nada daqui vai ao window: o dxRun/dxStop/drawStack/composeServices e o estado dos serviços
   (`stackState()`/`setStackState`) são exports; o painel real instala o seu desenho dos serviços por
   `setDrawStackOverride`, e o desktop entra pela porta `desktopPorts.stack` (U4h4). */

import { esc, $, toast } from "../core";
import { desktopPorts } from "../app/desktop";
import { registerActions } from "../app/actions";
import { translator } from "../app/i18n";
import { STACK_MESSAGES } from "./stack.messages";
import { services } from "../app/services";
import { gitStore } from "../app/store/git";
import { workspaceStore } from "../app/store/workspace";
/** Os textos deste módulo vêm do catálogo (ADR-0004, U6c). */
const txt = translator(STACK_MESSAGES);

interface Svc { name: string; deps: string[]; image?: string; build?: string; port?: string; route?: string; hc?: boolean }

/* os serviços a correr (o compose): deste módulo desde a U7p6 do ADR-0004 (era window.STACK); a infra, o painel, o
   desktop e os testes lêem e escrevem por stackState()/setStackState() */
type StackRow = { name: string; src: string; url: string; state: string };
let STACK: StackRow[] | null = null;
export const stackState = (): StackRow[] | null => STACK;
export const setStackState = (v: StackRow[] | null): void => { STACK = v; };
function composeServices(){const c=workspaceStore.files[workspaceStore.root+'docker-compose.yml'];if(!c)return null;const out: Svc[]=[];let cur: Svc|null=null,on=false,dep=false;c.content.split('\n').forEach(l=>{if(/^services:/.test(l)){on=true;return;}if(/^\S/.test(l)&&!/^services:/.test(l))on=false;if(!on)return;let m;if(/^ {4}\S/.test(l))dep=/^ {4}depends_on:/.test(l);
    if((m=l.match(/^ {2}([a-z0-9][\w-]*):\s*$/))){cur={name:m[1],deps:[]};out.push(cur);}else if(cur){if((m=l.match(/^ {4}image:\s*(.+)/)))cur.image=m[1];if((m=l.match(/^ {4}build:\s*\.\/(.+)/)))cur.build=m[1];if((m=l.match(/^ {6}- "(\d+):\d+"/)))cur.port=m[1];if((m=l.match(/PathPrefix\(`([^`]+)`\)/)))cur.route=m[1];if(dep&&(m=l.match(/^ {6}(?:- )?([a-z0-9][\w-]*):?\s*$/)))cur.deps.push(m[1]);if(/healthcheck:/.test(l))cur.hc=true;}});return out;}
const dxRunBase = function(term?: unknown){if(term!==true){services.shell!.setPanelTab('terminal',true);services.terminal!.echoCmd('docker compose up --build -d');}const sv=composeServices();
  if(!sv){services.terminal!.echo(`<span class="er">no configuration file provided: not found</span>\n<span class="dim">docker-compose.yml does not exist on ${esc(gitStore.branch)}. Generate the backlog from the Studio, run the sprints and validate the issues — the merge into develop brings the artefacts.</span>`);services.terminal!.newInput(true);toast(txt("nothingToRun"));return{ok:false,sum:'no compose file'};}
  const miss=sv.filter(s=>s.build&&!workspaceStore.files[workspaceStore.root+s.build+'/Dockerfile']);if(miss.length){services.terminal!.echo(miss.map(s=>`<span class="er">failed to solve: failed to read dockerfile: open ${s.build}/Dockerfile: no such file or directory</span>`).join('\n')+`\n<span class="dim">Validate the pending issues on the board so their branches are merged.</span>`);services.terminal!.newInput(true);return{ok:false,sum:'missing Dockerfile'};}
  /* o compose up a sério (build, pull, arranque, portas) só existe na app desktop com a pasta aberta —
     a porta `desktopPorts.stack` faz isso; aqui já não se finge (ADR-0006, R5a) */
  services.terminal!.echo(`<span class="dim">${sv.length} serviço(s) em docker-compose.yml.</span>\n<span class="er">Correr a stack precisa da app desktop com a pasta aberta (docker/podman compose reais).</span>`);services.terminal!.newInput(true);return{ok:false,sum:'needs desktop'};};
const dxStopBase = function(term?: unknown){toast('Nada a correr');if(term===true)services.terminal!.echo('<span class="dim">no containers</span>');};
/** O que a barra de estado mostra com a stack de pé (também no desenho real do painel). */
export const stackCount = (n: number): string => txt("count", { n });
function drawStackBase(): void {const el=$('#pc-services'),st=$('#st-stack'),stk=STACK;if(st){st.textContent=stk?stackCount(stk.length):'';st.style.display=stk?'':'none';}if(!el)return;
  el.innerHTML=stk?`<div class="svc-h"><b>${txt("servicesRunning",{n:stk.length})}</b><span class="tag live">live</span><span class="sp"></span><button class="mini" data-action="stack:dxStop">${txt("stop")}</button></div><table class="tbl">${stk.map(s=>`<tr><td><span class="pdot u-bg-green"></span> <span class="notr">${esc(s.name)}</span></td><td class="c notr">${esc(s.src)}</td><td class="notr">${s.url==='internal'?'<span class="u-muted">internal</span>':esc(s.url)}</td><td class="c">${s.state==="running"?txt("running"):s.state}</td></tr>`).join('')}</table>`
    :`<div class="sec-empty">${txt("nothingIsRunning")} <b>▶ RUN</b> ${txt("buildsEveryDockerfileAnd")} <code>docker-compose.yml</code>.</div><button class="mini pri svc-run" data-action="stack:dxRun">▶ RUN</button>`;}
/* o painel real (desktop) instala o seu desenho dos serviços por cima (era a reatribuição do window.drawStack — U7p6) */
let drawStackOverride: (() => void) | null = null;
export const setDrawStackOverride = (f: (() => void) | null): void => { drawStackOverride = f; };
export const drawStack = function(): void { if (drawStackOverride) { drawStackOverride(); return; } const d=desktopPorts.stack;if(d)d.drawStack(drawStackBase);else drawStackBase();};

/* Sem runtime de contentores ligado (pane Infra), o RUN recusa; depois de correr/parar, o
   pane Infra e o indicador remoto redesenham. Era a decoração da camada v5 (ADR-0004, U4g2);
   a parte desktop entra pela porta (abaixo). */
const dxRunGuarded = function(term?: unknown){if(!services.infra!.needRt()){if(term===true)services.terminal!.echo('<span class="er">Cannot connect to the container runtime. Point the socket in Infra.</span>');return{ok:false,sum:'no runtime'};}const r=dxRunBase(term);services.infra!.infraDraw();return r;};
const dxStopGuarded = function(t?: unknown){dxStopBase(t);services.infra!.infraDraw();};
/* ADR-0004, U4h4: o dxRun/dxStop/drawStack PUBLICADOS consultam a porta desktop
   (`desktopPorts.stack`, injectada por platform/desktop/infra.ts na app Tauri: docker compose
   real na pasta aberta); antes o desktop reatribuía-os no `window`. As chamadas internas (o
   drawStack no fim do dxRunBase/dxStopBase) já resolviam o global, por isso passam pela porta. */
export const dxRun = function(term?: unknown): { ok: boolean; sum?: string } {const d=desktopPorts.stack;return d?d.dxRun(term,dxRunGuarded):dxRunGuarded(term);};
export const dxStop = function(t?: unknown): void {const d=desktopPorts.stack;if(d)d.dxStop(t,dxStopGuarded);else dxStopGuarded(t);};

/** A parte desktop do stack (ADR-0004, U4h4), injectada pela app Tauri em `desktopPorts.stack`:
 *  com uma pasta aberta que tem compose, o RUN/Stop correm o docker compose real e o pane
 *  Services marca a stack como «live». Cada operação recebe a versão simulada (`virtual`). */
export interface StackDesktop {
  dxRun(term: unknown, virtual: (term?: unknown) => { ok: boolean; sum?: string }): { ok: boolean; sum?: string };
  dxStop(term: unknown, virtual: (term?: unknown) => void): void;
  drawStack(virtual: () => void): void;
}

/* lido por import desde a U7p6 (as pontes do codereview e da infra) */
export { composeServices };

/* acções do pane (ADR-0004, U5b): eram `onclick="…"` inline, que resolviam os nomes no window ao clicar; as acções chamam o mesmo, no acto. */
/* os botões do pane chamam as funções deste módulo (ADR-0004, U7p6 — eram o dxRun/dxStop publicados) */
registerActions({ "stack:dxStop": { click: () => void dxStop() }, "stack:dxRun": { click: () => void dxRun() } });
