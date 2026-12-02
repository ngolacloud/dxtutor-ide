/* ═════════ feature `titlebar` — domínio: os controlos da janela ═════════
   Regras puras da barra de título quando a moldura do sistema está desligada (`decorations: false`):
   que botões existem e por que ordem, qual o ícone de cada um (o do meio troca quando a janela está
   maximizada), que parte da barra é superfície de arrasto, o que um clique duplo faz, e a geometria
   das pegas de redimensionar (8 arestas/cantos). PURO: sem DOM, sem IPC, sem globais. */

export type ControlId = "minimize" | "maximize" | "close";
export type FrameEdge = "North" | "South" | "East" | "West" | "NorthEast" | "NorthWest" | "SouthEast" | "SouthWest";

/** Os três controlos, pela ordem em que aparecem (à direita, como no Antigravity e no VS Code no Linux). */
export const CONTROLS: readonly ControlId[] = ["minimize", "maximize", "close"];

/** O ícone de cada controlo; o do meio depende do estado (maximizada → restaurar). */
export function iconOf(id: ControlId, maximized: boolean): string {
  if (id === "minimize") return "win-min";
  if (id === "close") return "win-close";
  return maximized ? "win-restore" : "win-max";
}

/** A chave do texto (título) de cada controlo, já com o estado. */
export function titleKeyOf(id: ControlId, maximized: boolean): "minimize" | "maximize" | "restore" | "close" {
  if (id === "minimize") return "minimize";
  if (id === "close") return "close";
  return maximized ? "restore" : "maximize";
}

/** Elementos que NUNCA arrastam a janela: quem já tem a sua acção ou recebe texto. */
const NEVER_DRAGS = ["button", "a", "input", "textarea", "select", "kbd", "label", "summary"];

/** A barra arrasta a janela quando o alvo (e os seus antepassados até à barra) não é um controlo.
 *  `tags` vem de fora já em minúsculas, do alvo para cima. */
export function dragsFrame(tags: readonly string[]): boolean {
  return !tags.some((t) => NEVER_DRAGS.includes(t));
}

/** Um clique duplo na superfície de arrasto maximiza/restaura (o `detail` do evento do rato). */
export const isDoubleClick = (detail: number): boolean => detail >= 2;

/** As 8 pegas, pela ordem em que se criam. */
export const EDGES: readonly FrameEdge[] = ["North", "South", "East", "West", "NorthWest", "NorthEast", "SouthWest", "SouthEast"];

/** A classe CSS de cada pega (`rz-n`, `rz-se`, …) — o domínio é o dono dos nomes. */
export function edgeClass(edge: FrameEdge): string {
  const map: Record<FrameEdge, string> = {
    North: "rz-n", South: "rz-s", East: "rz-e", West: "rz-w",
    NorthWest: "rz-nw", NorthEast: "rz-ne", SouthWest: "rz-sw", SouthEast: "rz-se",
  };
  return map[edge];
}

/** Maximizada, as pegas não servem (a janela não se redimensiona): só as escondemos. */
export const gripsUsable = (maximized: boolean): boolean => !maximized;
