/* ═════════ feature `preview` — domain: a captura de uma região ═════════
   A pessoa desenha um rectângulo por cima da pré-visualização (na própria app: a camada fica por cima da moldura) e
   a app fotografa essa região (`preview_snapshot`). Aqui: o rectângulo de dois pontos do rato, cortado à moldura;
   um clique sem arrastar é a moldura inteira; o nome da imagem. PURO. */

export interface Box { x: number; y: number; width: number; height: number }

/** Menos do que isto (px CSS) é um clique, não um rectângulo. */
export const DRAG_MIN = 6;

/** O rectângulo entre dois pontos, cortado à `frame`; um clique (ou um rectângulo que fica vazio dentro dela) dá a
 *  moldura inteira. Coordenadas inteiras. */
export function captureBox(a: { x: number; y: number }, b: { x: number; y: number }, frame: Box): Box {
  const whole = { x: Math.round(frame.x), y: Math.round(frame.y), width: Math.round(frame.width), height: Math.round(frame.height) };
  if (Math.abs(b.x - a.x) < DRAG_MIN && Math.abs(b.y - a.y) < DRAG_MIN) return whole;
  const x0 = Math.max(Math.min(a.x, b.x), frame.x);
  const y0 = Math.max(Math.min(a.y, b.y), frame.y);
  const x1 = Math.min(Math.max(a.x, b.x), frame.x + frame.width);
  const y1 = Math.min(Math.max(a.y, b.y), frame.y + frame.height);
  if (x1 - x0 < DRAG_MIN || y1 - y0 < DRAG_MIN) return whole;
  // arredondam-se as arestas (não a largura): o rectângulo cobre os mesmos píxeis que se viram
  const l = Math.round(x0), tp = Math.round(y0);
  return { x: l, y: tp, width: Math.round(x1) - l, height: Math.round(y1) - tp };
}

/** O nome do ficheiro da captura: `preview-localhost-3000-admin-640x400.png` (só letras, números e `-`). */
export function captureName(label: string, width: number, height: number): string {
  const base = label.replace(/^https?:\/\//, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `preview-${base || "page"}-${width}x${height}.png`;
}
