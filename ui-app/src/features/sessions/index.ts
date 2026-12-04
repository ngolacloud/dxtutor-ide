/* ═════════ feature `sessions` — raiz de composição ═════════
   A barra lateral «Sessions» (vista `sessions` da barra de actividade): da pasta aberta, cada projecto do workspace,
   os checkouts onde se trabalha (a pasta principal e as worktrees dos Co-Devs e dos agentes) e, em cada um, as
   conversas do Co-Dev e os agentes externos, com o estado e a idade. Clicar abre a conversa ou o terminal. Lê os
   donos pelo registo de serviços NO ACTO (`services.codevWork`, `services.agents`: avaliam antes, mas podem não
   existir no browser) e os projectos por `app/workspace-projects.ts`. Não publica nada no `window`. */

import { registerActions } from "../../app/actions";
import { translator } from "../../app/i18n";
import { services } from "../../app/services";
import { RP } from "../../app/store/registry";
import { workspaceProjects } from "../../app/workspace-projects";
import { hd } from "../../core";
import { makeSessions } from "./application/sessions-service";
import type { AgentsPort, CodevWorkPort, WorkspacePort } from "./application/ports";
import { anyLive, waitingCount } from "./domain/tree";
import { currentBranch, desktopRoot } from "./infrastructure/legacy-bridge";
import { SESSIONS_MESSAGES, type SessionsKey } from "./ui/messages";
import { paintBadge, renderSessions } from "./ui/view";

const t = translator(SESSIONS_MESSAGES);
const tr = (k: string, p?: Record<string, string | number>): string => t(k as SessionsKey, p);

/* os donos chegam pelo registo; cada chamada pergunta-lhe no acto */
const codevPort: CodevWorkPort = {
  slots: () => services.codevWork?.slots() ?? [],
  queued: () => services.codevWork?.queued() ?? [],
  worktrees: () => services.codevWork?.worktrees() ?? [],
  show: (id) => services.codevWork?.show(id),
  onChange: (f) => services.codevWork?.onChange(f) ?? (() => undefined),
};
const agentsPort: AgentsPort = {
  runs: () => services.agents?.runs() ?? [],
  leftovers: () => services.agents?.leftovers() ?? [],
  open: (id) => services.agents?.open(id),
  start: () => services.agents?.start() ?? Promise.resolve(),
  onChange: (f) => services.agents?.onChange(f) ?? (() => undefined),
};
const workspacePort: WorkspacePort = {
  root: () => workspaceProjects.root() ?? desktopRoot(),
  branch: currentBranch,
  projects: () => workspaceProjects.list().map((p) => ({ name: p.name, path: p.path })),
  current: () => workspaceProjects.currentPath(),
  select: (path) => workspaceProjects.select(path),
  onChange: (f) => workspaceProjects.onChange(f),
};

export const sessions = makeSessions({ codev: codevPort, agents: agentsPort, workspace: workspacePort, now: () => Date.now() });

/* ───── o painel ───── */
const PANE = "sessions";
function host(): HTMLElement | null {
  let el = document.getElementById("pane-" + PANE);
  if (!el) {
    const side = document.querySelector(".side");
    if (!side) return null;
    el = document.createElement("div");
    el.className = "pane";
    el.id = "pane-" + PANE;
    side.appendChild(el);
  }
  return el;
}
const shown = (): boolean => !!document.getElementById("pane-" + PANE)?.classList.contains("show");

let tick: ReturnType<typeof setInterval> | null = null;
/* o mapa de agentes muda a cada evento de um turno: os pedidos de desenho juntam-se num só */
let pending: ReturnType<typeof setTimeout> | null = null;
function schedule(): void {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    draw();
  }, 50);
}
function draw(): void {
  const v = sessions.view();
  paintBadge(waitingCount(v.groups));
  const live = anyLive(v.groups);
  if (live && !tick) tick = setInterval(() => { if (shown()) draw(); }, 1000);
  if (!live && tick) { clearInterval(tick); tick = null; }
  if (!shown()) return;
  const el = host();
  if (el) el.innerHTML = renderSessions(v.groups.length ? v : null, tr, hd);
}
RP[PANE] = () => {
  // só é chamado quando o painel passa a estar à vista (o setPane da shell, ou o redesenho do painel actual)
  host()?.classList.add("show");
  draw();
};
sessions.onChange(schedule);
/* uma pasta aberta: o ramo e os projectos mudam (os projectos lêem-se num setTimeout(0) do workspace-projects) */
document.addEventListener("dx:workspace", () => setTimeout(draw, 0));

registerActions({
  "sessions:open": {
    click: (c) => {
      const id = c.on;
      const [kind, ...rest] = id.split(":");
      if (kind === "codev" || kind === "agent") sessions.open({ id, kind, target: rest.join(":") });
    },
  },
  "sessions:project": { click: (c) => sessions.project(c.on || ".") },
  "sessions:checkout": { click: (c) => sessions.checkout(c.on) },
  "sessions:filter": { click: () => sessions.toggleActiveOnly() },
  "sessions:startAgent": { click: () => void sessions.startAgent() },
});
