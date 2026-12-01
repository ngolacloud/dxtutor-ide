/* ═════════ feature `titlebar` — acções e ponteiro ═════════
   Os três botões vão pelo despachante partilhado (`data-action="win:…"`, sem handlers inline — o CSP
   da app bloqueia-os). Arrastar e redimensionar são do rato: um `mousedown` na superfície de arrasto
   da barra começa a arrastar a janela (clique duplo maximiza/restaura, como no VS Code) e um
   `mousedown` numa pega começa a redimensionar por essa aresta. Um só listener de cada, com chave
   própria para uma reavaliação do módulo (testes) não ficar com dois. */

import { hasAction, registerActions } from "../../../app/actions";
import { CONTROLS, dragsFrame, EDGES, isDoubleClick } from "../domain/controls";
import type { FrameControls } from "../application/frame-controls";
import { tagsUpToTitlebar } from "./view";

const KEY = "__titlebarHooks__";

/** Os controlos em uso. A tabela de acções registou-se uma vez e lê-os daqui, por isso uma
 *  composição nova (os testes) fica com as acções a apontar para ELA, não para a anterior. */
let current: FrameControls | null = null;

export function bindFrameActions(controls: FrameControls): () => void {
  const doc = document as unknown as Record<string, (() => void) | undefined>;
  doc[KEY]?.();
  current = controls;

  if (!hasAction("win:minimize")) {
    registerActions({
      "win:minimize": { click: () => void current?.run("minimize") },
      "win:maximize": { click: () => void current?.run("maximize") },
      "win:close": { click: () => void current?.run("close") },
    });
  }

  const down = (e: MouseEvent): void => {
    if (e.button !== 0) return;
    const el = e.target instanceof HTMLElement ? e.target : null;
    const grip = el?.closest(".rz-grip") as HTMLElement | null;
    if (grip) {
      const edge = EDGES.find((x) => x === grip.dataset.edge);
      if (edge) {
        e.preventDefault();
        void controls.resize(edge);
      }
      return;
    }
    const tags = tagsUpToTitlebar(e.target);
    if (!tags || !dragsFrame(tags)) return;
    /* nada de selecção de texto nem foco a mudar enquanto se arrasta a janela */
    e.preventDefault();
    if (isDoubleClick(e.detail)) void controls.run("maximize");
    else void controls.drag();
  };

  document.addEventListener("mousedown", down);
  const off = (): void => {
    document.removeEventListener("mousedown", down);
    doc[KEY] = undefined;
  };
  doc[KEY] = off;
  return off;
}

/** Os nomes que esta feature registou (para o teste de cablagem). */
export const FRAME_ACTIONS = CONTROLS.map((c) => `win:${c}`);
