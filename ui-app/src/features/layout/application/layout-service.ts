/* ═════════ feature `layout` — caso de uso: a disposição da janela ═════════
   Guarda o que é nosso (visibilidades da moldura, lado da barra lateral, caixa de comandos, centrado, Zen),
   aplica-o à página por classes e grava-o. O que já tem dono — barra lateral, painel do Co-Dev, painel
   inferior e ecrã inteiro — alterna-se pelas portas e LÊ-SE no acto, para o diálogo nunca mostrar um estado
   diferente do que se vê. Entrar em Zen pede ecrã inteiro (e sair devolve-o), como no VS Code. Sem DOM. */

import {
  classesFor, defaults, isDefault, panelInFrame, parseLayout, sections, toggled, withPanelAlign, withQuick, withSide,
  type LayoutState, type LiveParts, type PanelAlignment, type QuickInputPosition, type Section, type SideBarSide,
  type ToggleKey,
} from "../domain/layout";
import type { LayoutDeps } from "./ports";

export function makeLayout(deps: LayoutDeps) {
  const { shell, fullscreen, store, view } = deps;
  let state: LayoutState = parseLayout(store.read());
  let full = false;
  const listeners = new Set<() => void>();
  const emit = (): void => listeners.forEach((f) => f());

  function paint(persist: boolean): void {
    /* a árvore primeiro: justificado, o painel é uma faixa da moldura, e as classes contam com ele lá */
    view.placePanel(panelInFrame(state.panelAlign));
    view.apply(classesFor(state));
    if (persist) store.write(state);
    emit();
  }

  /** O ecrã inteiro é da janela: pergunta-se, nunca se adivinha. */
  async function readFullscreen(): Promise<boolean> {
    if (!fullscreen.available()) return false;
    try {
      full = await fullscreen.isOn();
    } catch {
      /* fica o último que se sabia */
    }
    return full;
  }

  async function setFullscreen(on: boolean): Promise<void> {
    if (!fullscreen.available()) return;
    try {
      await fullscreen.set(on);
      full = on;
      emit();
    } catch {
      await readFullscreen();
      emit();
    }
  }

  return {
    /** Aplica o que estava guardado (sem gravar outra vez) e pergunta o ecrã inteiro. */
    async start(): Promise<void> {
      paint(false);
      await readFullscreen();
      emit();
    },

    state: (): LayoutState => ({ ...state }),
    /** O que é da shell e da janela, lido AGORA. */
    live: (): LiveParts => ({
      sidebar: shell.sidebarOpen(),
      secondary: shell.secondaryOpen(),
      panel: shell.panelOpen(),
      fullscreen: full,
    }),
    sections: (): Section[] => sections(state, {
      sidebar: shell.sidebarOpen(),
      secondary: shell.secondaryOpen(),
      panel: shell.panelOpen(),
      fullscreen: full,
    }, fullscreen.available()),
    sidebarRight: (): boolean => state.side === "right",
    canReset: (): boolean => !isDefault(state),
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },

    /** Um dos nossos interruptores (a barra de menus muda a altura da barra: a menubar redesenha-se). */
    toggle(key: ToggleKey): void {
      const wasZen = state.zen;
      state = toggled(state, key);
      paint(true);
      if (key === "menubar") shell.refreshMenubar();
      if (key === "zen" && fullscreen.available() && state.zen !== wasZen) void setFullscreen(state.zen);
    },

    /** As partes da shell: alternam-se onde já vivem (os atalhos Ctrl+B/Ctrl+J continuam a ser os dela). */
    toggleShell(part: "sidebar" | "secondary" | "panel"): void {
      if (part === "sidebar") shell.toggleSidebar();
      else if (part === "panel") shell.togglePanel();
      else shell.toggleSecondary();
      emit();
    },

    setSide(side: SideBarSide): void {
      if (state.side === side) return;
      state = withSide(state, side);
      paint(true);
    },
    setQuick(quick: QuickInputPosition): void {
      if (state.quick === quick) return;
      state = withQuick(state, quick);
      paint(true);
    },
    /** Onde fica o painel inferior (centro · justificado · esquerda · direita). */
    setPanelAlign(align: PanelAlignment): void {
      if (state.panelAlign === align) return;
      state = withPanelAlign(state, align);
      paint(true);
    },
    panelAlign: (): PanelAlignment => state.panelAlign,

    fullscreenAvailable: (): boolean => fullscreen.available(),
    fullscreenOn: (): boolean => full,
    toggleFullscreen: (): Promise<void> => setFullscreen(!full),
    refreshFullscreen: async (): Promise<void> => {
      await readFullscreen();
      emit();
    },

    openSearch: (): void => shell.openSearch(),

    /** Repõe o que é nosso (o que é da shell fica onde o utilizador o deixou). */
    reset(): void {
      const wasZen = state.zen;
      state = defaults();
      paint(true);
      shell.refreshMenubar();
      if (wasZen && fullscreen.available()) void setFullscreen(false);
    },
  };
}

export type Layout = ReturnType<typeof makeLayout>;
