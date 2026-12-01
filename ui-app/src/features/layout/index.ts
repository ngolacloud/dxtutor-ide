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
import { ALL_CLASSES, PANEL_ALIGNMENTS } from "./domain/layout";
import { makeLayout } from "./application/layout-service";
import { fullscreenPort, localStore, shellPort } from "./infrastructure/shell";
import { bindLayout } from "./ui/actions";
import { LAYOUT_MESSAGES } from "./ui/messages";
import type { AppMenu } from "../../app/ide-globals";

declare const MENUS: AppMenu[];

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
    /* o painel justificado atravessa a janela inteira: para isso tem de SAIR da zona do editor e passar a
       uma faixa da moldura, por baixo do meio. É a única mudança na árvore da página — as outras três
       posições são o mesmo nó, posto pelo CSS. O terminal real observa o seu tamanho (ResizeObserver), por
       isso ajusta-se sozinho; os ids não mudam, logo quem procura `#panel` continua a encontrá-lo. */
    placePanel: (inFrame) => {
      const panel = document.getElementById("panel");
      const app = document.querySelector(".app");
      const edit = document.querySelector(".edit");
      const status = document.querySelector(".status");
      if (!panel || !app || !edit) return;
      if (inFrame) {
        if (panel.parentElement !== app) app.insertBefore(panel, status ?? null);
      } else if (panel.parentElement !== edit) {
        /* volta como ÚLTIMO filho: a grelha do editor coloca os filhos por ordem (tabs, migalhas, corpo, painel) */
        edit.appendChild(panel);
      }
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

services.layout = { sidebarRight, toggleFullscreen, toggleZen, fullscreenAvailable };

/* ───── a paleta e o menu View (o padrão do zoom: a feature acrescenta as suas entradas) ───── */
const entries: Array<[string, string, () => void]> = [
  [t("cmdCustomize"), "", () => ui.toggleDialog()],
  [t("cmdMenubar"), "", () => layout.toggle("menubar")],
  [t("cmdActivity"), "", () => layout.toggle("activity")],
  [t("cmdStatus"), "", () => layout.toggle("status")],
  [t("cmdSide"), "", () => layout.setSide(layout.state().side === "left" ? "right" : "left")],
  [t("cmdCentered"), "", () => layout.toggle("centered")],
  [t("cmdZen"), "Ctrl+K Z", () => layout.toggle("zen")],
  [t("cmdFullscreen"), "F11", () => void layout.toggleFullscreen()],
  ...PANEL_ALIGNMENTS.map((a): [string, string, () => void] => [
    t(`cmdPanel${a[0].toUpperCase()}${a.slice(1)}` as never),
    "",
    () => layout.setPanelAlign(a),
  ]),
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
