/* ═════════ dxtutor IDE — feature: personalizar o layout ═════════
   Os controlos de layout na barra de título (pesquisa · interruptores · «Personalizar o layout…») e o diálogo
   com o que a moldura mostra, onde fica cada parte e os modos de ecrã — como o «Customize Layout» do VS Code
   e do Antigravity. O que é nosso fica guardado nesta máquina; o que já tem dono (barra lateral, painel do
   Co-Dev, painel inferior, ecrã inteiro) é lido e alternado onde vive, para não haver duas verdades.

   Raiz de composição: o caso de uso recebe a shell, o armazenamento e o ecrã inteiro; a UI liga as acções, o
   diálogo e o Ctrl+Alt+B. Registamos a API em `services.layout` porque quem precisa dela — os atalhos globais
   (F11, Ctrl+K Z) e os redimensionadores da moldura (que invertem com a barra lateral à direita) — avalia
   antes desta feature. Corre no browser e na app. */

import { toast } from "../../core";
import { translator } from "../../app/i18n";
import { services } from "../../app/services";
import { CMD } from "../../app/commands";
import { buildMenubar } from "../menus";
import { makeLayout } from "./application/layout-service";
import { ALL_CLASSES, PANEL_ALIGNMENTS } from "./domain/layout";
import { fullscreenPort, localStore, shellPort } from "./infrastructure/shell";
import { bindLayout } from "./ui/actions";
import { LAYOUT_MESSAGES } from "./ui/messages";
import type { AppMenu } from "../../app/ide-globals";
import { MENUS } from "../../app/store/commands";


const t = translator(LAYOUT_MESSAGES);

export const layout = makeLayout({
  shell: shellPort,
  fullscreen: fullscreenPort(),
  store: localStore,
  view: {
    apply: (classes) => {
      const b = document.body.classList;
      for (const c of ALL_CLASSES) b.toggle(c, classes.includes(c));
    },
  },
  notifier: { toast },
});

const ui = bindLayout(layout);
void layout.start();

/** A barra lateral primária está à direita? (os redimensionadores da moldura invertem o arrasto) */
export const sidebarRight = (): boolean => layout.sidebarRight();
/** O F11 dos atalhos globais, quando não há sessão de depuração. */
export const toggleFullscreen = (): void => void layout.toggleFullscreen();
/** O Ctrl+K Z dos atalhos globais. */
export const toggleZen = (): void => layout.toggle("zen");
export const fullscreenAvailable = (): boolean => layout.fullscreenAvailable();

services.layout = { sidebarRight, toggleFullscreen, toggleZen, fullscreenAvailable, customize: () => ui.toggleDialog() };

/* ───── a paleta e o menu View (o padrão do zoom: a feature acrescenta as suas entradas) ───── */
const entries: Array<[string, string, () => void]> = [
  [t("cmdCustomize"), "", () => ui.toggleDialog()],
  [t("cmdMenubar"), "", () => layout.toggle("menubar")],
  [t("cmdActivity"), "", () => layout.toggle("activity")],
  [t("cmdStatus"), "", () => layout.toggle("status")],
  [t("cmdSide"), "", () => layout.setSide(layout.state().side === "left" ? "right" : "left")],
  ...PANEL_ALIGNMENTS.map((a): [string, string, () => void] => [t(`cmdPanel.${a}`), "", () => layout.setPanelAlign(a)]),
  [t("cmdCentered"), "", () => layout.toggle("centered")],
  [t("cmdZen"), "Ctrl+K Z", () => layout.toggle("zen")],
  [t("cmdFullscreen"), "F11", () => { if (layout.fullscreenAvailable()) toggleFullscreen(); else toast(t("noFullscreen")); }],
];
CMD.push(...entries);

const view = MENUS.find((m) => m.t === "View");
if (view) {
  const d = Object.getOwnPropertyDescriptor(view, "items")!;
  const base = (): NonNullable<AppMenu["items"]> => (d.get ? d.get.call(view) : d.value);
  Object.defineProperty(view, "items", {
    configurable: true,
    get: () => [
      ...base(),
      { sep: 1 },
      { l: t("zen"), k: "Ctrl+K Z", on: layout.state().zen, act: () => layout.toggle("zen") },
      { l: t("centered"), on: layout.state().centered, act: () => layout.toggle("centered") },
      { l: t("customize"), act: () => ui.toggleDialog() },
    ],
  });
  try {
    document.getElementById("menubar")!.innerHTML = "";
    buildMenubar();
  } catch {
    /* a menubar ainda não está montada: o boot desenha-a depois */
  }
}
