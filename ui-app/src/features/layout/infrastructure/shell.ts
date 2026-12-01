/* ═════════ feature `layout` — adaptadores: a shell, o armazenamento e o ecrã inteiro ═════════
   As partes que já têm dono leem-se e alternam-se onde vivem: a barra lateral e o painel inferior são da
   `features/shell`, o painel do Co-Dev é da `features/codev`, os separadores da `features/tabs` — todos
   avaliados ANTES desta feature no `main.ts`, por isso entram por import (nada de globais).

   O ecrã inteiro é da janela na app (o cliente IPC do plugin) e do próprio ecrã no browser (a API de ecrã
   inteiro da página): o browser também o sabe fazer, por isso não se finge que não existe. */

import { getVar, goPane, sideOpen, togglePanel, toggleSide } from "../../shell";
import { toggleAgent } from "../../codev";
import { tabOf } from "../../tabs";
import { buildMenubar } from "../../menus";
import { frameClient, hasFrame, type FrameClient } from "../../../platform/tauri/frame";
import { defaults, type LayoutState } from "../domain/layout";
import type { FullscreenPort, ShellPort, StorePort } from "../application/ports";

export const shellPort: ShellPort = {
  sidebarOpen: () => sideOpen(),
  toggleSidebar: () => toggleSide(),
  panelOpen: () => getVar("--panel-h") !== "0px",
  togglePanel: () => togglePanel(),
  /* como o menu View: o painel do Co-Dev conta como aberto também quando está num separador do centro */
  secondaryOpen: () => getVar("--agent-w") !== "0px" || !!tabOf("agent"),
  toggleSecondary: () => toggleAgent(),
  openSearch: () => goPane("search"),
  refreshMenubar: () => {
    const mb = document.getElementById("menubar");
    if (!mb) return;
    mb.innerHTML = "";
    buildMenubar();
  },
};

const KEY = "dx-layout";

export const localStore: StorePort = {
  read() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as unknown) : null;
    } catch {
      return null;
    }
  },
  write(state: LayoutState) {
    try {
      const d = defaults();
      const same = (Object.keys(d) as Array<keyof LayoutState>).every((k) => d[k] === state[k]);
      if (same) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* sem armazenamento, a escolha vale até fechar */
    }
  },
};

export function fullscreenPort(client: FrameClient = frameClient()): FullscreenPort {
  const pageApi = (): boolean => typeof document.documentElement.requestFullscreen === "function";
  return {
    available: () => hasFrame() || pageApi(),
    async isOn() {
      if (hasFrame()) return client.isFullscreen();
      return !!document.fullscreenElement;
    },
    async set(on: boolean) {
      if (hasFrame()) return client.setFullscreen(on);
      if (on) await document.documentElement.requestFullscreen();
      else if (document.fullscreenElement) await document.exitFullscreen();
    },
  };
}
