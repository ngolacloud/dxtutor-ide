/* ═════════ feature `titlebar` — vista: os botões e as pegas ═════════
   Os controlos nascem AQUI, não no `index.html`: no browser não há janela para minimizar, por isso
   não deve haver botões (e nenhum golden muda — a moldura não entra neles). O grupo entra no fim da
   `.tb-right`, depois dos interruptores de layout; as oito pegas de redimensionar ficam na `.app`,
   finas e por cima de tudo, para a janela se poder agarrar pelas arestas sem a moldura do sistema. */

import { svg } from "../../../core";
import { translator } from "../../../app/i18n";
import { CONTROLS, EDGES, edgeClass, iconOf, titleKeyOf } from "../domain/controls";
import { TITLEBAR_MESSAGES } from "./messages";

const t = translator(TITLEBAR_MESSAGES);

const GROUP_ID = "win-ctl";

const group = (): HTMLElement | null => document.getElementById(GROUP_ID);

/** Desenha um botão do grupo (o ícone e o título seguem o estado). */
function paintButton(el: HTMLElement, maximized: boolean): void {
  const id = CONTROLS.find((c) => c === el.dataset.ctl);
  if (!id) return;
  el.title = t(titleKeyOf(id, maximized));
  el.innerHTML = svg(iconOf(id, maximized));
}

/** Põe o grupo de controlos na barra de título e as pegas na moldura. Idempotente. */
export function mountFrame(maximized: boolean): void {
  document.body.classList.add("frameless");
  const right = document.querySelector(".tb-right");
  if (right && !group()) {
    const g = document.createElement("div");
    g.id = GROUP_ID;
    g.className = "win-ctl";
    for (const id of CONTROLS) {
      const b = document.createElement("button");
      b.className = `win-b win-${id}`;
      b.dataset.ctl = id;
      b.dataset.action = `win:${id}`;
      paintButton(b, maximized);
      g.appendChild(b);
    }
    right.appendChild(g);
  }
  const app = document.querySelector(".app");
  if (app && !document.querySelector(".rz-grip")) {
    for (const edge of EDGES) {
      const h = document.createElement("div");
      h.className = `rz-grip ${edgeClass(edge)}`;
      h.dataset.edge = edge;
      app.appendChild(h);
    }
  }
  setFrameMaximized(maximized);
}

/** macOS: os semáforos são do sistema e ficam por cima da ponta esquerda da barra; a barra abre-lhes espaço
 *  (`body.frame-native` no shell.css) e não leva botões nem pegas nossas. */
export function mountNative(): void {
  document.body.classList.add("frame-native");
}

/** O estado mudou: o botão do meio troca de ícone e as pegas saem (maximizada não se redimensiona). */
export function setFrameMaximized(maximized: boolean): void {
  document.body.classList.toggle("win-is-max", maximized);
  const g = group();
  if (!g) return;
  for (const el of Array.from(g.children)) paintButton(el as HTMLElement, maximized);
}

/** A cadeia de etiquetas (minúsculas) do alvo até à barra de título — o domínio decide se arrasta. */
export function tagsUpToTitlebar(target: EventTarget | null): string[] | null {
  let el = target instanceof HTMLElement ? target : null;
  const tags: string[] = [];
  while (el) {
    if (el.classList.contains("titlebar")) return tags;
    tags.push(el.tagName.toLowerCase());
    el = el.parentElement;
  }
  return null;
}
