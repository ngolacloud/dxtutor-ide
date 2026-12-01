/* ═════════ feature `layout` — portas do caso de uso ═════════ */
import type { LayoutState } from "../domain/layout";

/** As partes que já têm dono (a shell): alternar e ler no acto. */
export interface ShellPort {
  sidebarOpen(): boolean;
  toggleSidebar(): void;
  panelOpen(): boolean;
  togglePanel(): void;
  secondaryOpen(): boolean;
  toggleSecondary(): void;
  /** a pesquisa da barra de título (o pane Search) */
  openSearch(): void;
  /** a barra de menus mudou de tamanho/estado: há quem a redesenhe */
  refreshMenubar(): void;
}

/** O ecrã inteiro: a janela da app, ou o ecrã inteiro do browser. */
export interface FullscreenPort {
  available(): boolean;
  isOn(): Promise<boolean>;
  set(on: boolean): Promise<void>;
}

export interface StorePort {
  read(): unknown;
  write(state: LayoutState): void;
}

export interface LayoutViewPort {
  /** põe na página exactamente estas classes (e tira as outras do domínio) */
  apply(classes: readonly string[]): void;
  /** o painel inferior justificado sai da zona do editor para uma faixa da moldura (e volta) */
  placePanel(inFrame: boolean): void;
}

export interface LayoutDeps {
  shell: ShellPort;
  fullscreen: FullscreenPort;
  store: StorePort;
  view: LayoutViewPort;
  notifier: { toast(message: string): void };
}
