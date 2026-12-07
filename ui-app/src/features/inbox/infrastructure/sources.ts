/* ═════════ feature `inbox` — adaptadores: os donos, a preferência e o foco ═════════
   Cada dono regista-se em `services` quando avalia (o Co-Dev, os agentes, as worktrees, a integração); esta feature
   avalia depois de todos e lê-os NO ACTO — um que não exista (no browser, sem a integração) é uma lista vazia.
   A preferência da notificação fica nesta máquina (`dx-inbox-notify`; ligada por omissão). Sem `window`. */
import { services } from "../../../app/services";
import type { ActionsPort, FocusPort, SettingsPort, SourcesPort } from "../application/ports";

export const servicesSources: SourcesPort = {
  codev: () => services.codevWork?.slots() ?? [],
  agents: () => services.agents?.runs() ?? [],
  worktrees: () => services.worktrees?.failures() ?? [],
  stops: () => services.integration?.stops() ?? [],
  onChange(f) {
    const offs = [services.codevWork?.onChange(f), services.agents?.onChange(f), services.worktrees?.onChange(f), services.integration?.onChange(f)];
    return () => offs.forEach((off) => off?.());
  },
};

export const servicesActions: ActionsPort = {
  showCodev: (id) => services.codevWork?.show(id),
  openAgent: (id) => services.agents?.open(id),
  showWorktrees: () => document.getElementById("wt-progress")?.scrollIntoView({ block: "nearest" }),
  retryWorktree: (id) => services.worktrees?.retry(id),
  cancelWorktree: (id) => services.worktrees?.cancel(id),
  openIntegration: (ref) => {
    const at = ref.indexOf("@");
    if (at < 0) services.integration?.open(ref);
    else services.integration?.open(ref.slice(0, at), ref.slice(at + 1));
  },
  clearStop: (ref) => services.integration?.clearStop(ref),
};

const KEY = "dx-inbox-notify";

export const localSettings: SettingsPort = {
  notifyOn: () => {
    try {
      return localStorage.getItem(KEY) !== "off";
    } catch {
      return true;
    }
  },
  setNotify: (on) => {
    try {
      localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
      /* sem armazenamento, fica a de omissão */
    }
  },
};

export const documentFocus: FocusPort = {
  focused: () => document.visibilityState === "visible" && document.hasFocus(),
};
