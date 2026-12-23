/* ═══════════ feature `hood` — domain: the heap graph of a step (ADR-0018 G9d) ═══════════
   The objects a step's variables lead to (a step without them has those of the previous step of its thread), placed in
   columns: the variables first, then each object one column after the first one that points to it. Sizes in px, so the
   drawing needs no layout from the browser. PURE: no DOM, no window. */

import type { HeapObject, TraceStep, TraceVar } from "./types";

/** The objects at step `i`: its own, or the last ones its thread had. */
export function heapAt(steps: TraceStep[], i: number): HeapObject[] {
  const thread = steps[i]?.thread;
  for (let k = i; k >= 0; k--) if (steps[k].thread === thread && steps[k].heap) return steps[k].heap!;
  return [];
}

export const ROW = 18, HEAD = 20, WIDTH = 190;
const GAP_X = 56, GAP_Y = 14;

export interface Box { id: string; x: number; y: number; h: number; ty: string; note: string; rows: string[]; more: number; shared: boolean }
export interface Edge { from: string; to: string; x1: number; y1: number; x2: number; y2: number }
export interface HeapView { vars: Array<{ name: string; y: number }>; boxes: Box[]; edges: Edge[]; width: number; height: number }

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** `alloc::vec::Vec<alloc::string::String>` → `Vec<String>` */
export const shortType = (ty: string): string => ty.replace(/\b(?:\w+::)+(?=\w)/g, "");

export function heapView(vars: TraceVar[], objects: HeapObject[]): HeapView {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const roots = vars.filter((v) => v.at && byId.has(v.at));
  const col = new Map<string, number>();
  let level = [...new Set(roots.map((v) => v.at!))];
  for (let c = 0; level.length; c++) {
    level.forEach((id) => col.set(id, c));
    level = [...new Set(level.flatMap((id) => byId.get(id)!.items.map((i) => i.to ?? "")))].filter((id) => byId.has(id) && !col.has(id));
  }
  const varsW = roots.length ? 110 : 0;
  const bottom: number[] = [];
  const incoming = new Map<string, number>();
  const count = (id: string): void => { incoming.set(id, (incoming.get(id) ?? 0) + 1); };
  roots.forEach((v) => count(v.at!));
  col.forEach((_, id) => byId.get(id)!.items.forEach((i) => { if (i.to && col.has(i.to)) count(i.to); }));
  const boxes: Box[] = [...col].map(([id, c]) => {
    const o = byId.get(id)!, rows = o.items.map((i) => clip(i.key ? `${i.key}: ${i.to ? shortType(i.value) : i.value}` : i.to ? shortType(i.value) : i.value, 25));
    const h = HEAD + (o.note ? ROW : 0) + (rows.length + (o.more ? 1 : 0)) * ROW + 6;
    const y = bottom[c] ?? 0;
    bottom[c] = y + h + GAP_Y;
    return { id, x: varsW + c * (WIDTH + GAP_X), y, h, ty: clip(shortType(o.ty), 24), note: o.note, rows, more: o.more, shared: (incoming.get(id) ?? 0) > 1 };
  });
  const at = new Map(boxes.map((b) => [b.id, b]));
  const names = roots.map((v, i) => ({ name: clip(v.name, 11), y: i * (ROW + 6) + HEAD / 2 }));
  const edges: Edge[] = roots.map((v, i) => { const b = at.get(v.at!)!; return { from: v.name, to: b.id, x1: varsW - GAP_X + 22, y1: names[i].y, x2: b.x, y2: b.y + HEAD / 2 }; });
  boxes.forEach((b) => byId.get(b.id)!.items.forEach((i, k) => {
    const t = i.to ? at.get(i.to) : undefined;
    if (t) edges.push({ from: b.id, to: t.id, x1: b.x + WIDTH, y1: b.y + HEAD + (b.note ? ROW : 0) + k * ROW + ROW / 2, x2: t.x > b.x ? t.x : t.x + WIDTH, y2: t.y + HEAD / 2 });
  }));
  const cols = boxes.length ? Math.max(...col.values()) + 1 : 0;
  return {
    vars: names, boxes, edges,
    width: varsW + cols * (WIDTH + GAP_X),
    height: Math.max(0, ...bottom.filter((b) => b !== undefined).map((b) => b - GAP_Y), names.length * (ROW + 6)),
  };
}
