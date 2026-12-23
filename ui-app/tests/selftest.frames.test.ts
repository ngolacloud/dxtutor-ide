import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { framesWithoutPaint } from "../src/platform/desktop/frames";

/* uma janela cujas frames só chegam quando o teste as pinta */
function fakeWindow() {
  const waiting = new Map<number, FrameRequestCallback>();
  let n = 0;
  const w = {
    requestAnimationFrame: (cb: FrameRequestCallback) => { waiting.set(++n, cb); return n; },
    cancelAnimationFrame: (id: number) => { waiting.delete(id); },
  };
  return { w, waiting, paint: () => [...waiting.values()].forEach((cb) => cb(1)) };
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("uma frame que não se pinta chega na mesma, uma vez", () => {
  const f = fakeWindow(), seen = vi.fn();
  framesWithoutPaint(f.w);
  f.w.requestAnimationFrame(seen);
  vi.advanceTimersByTime(99);
  expect(seen).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  f.paint();
  expect(seen).toHaveBeenCalledTimes(1);
  expect(f.waiting.size).toBe(0);
});

it("uma frame pintada vem a tempo e não se repete; a cancelada nunca vem", () => {
  const f = fakeWindow(), seen = vi.fn(), gone = vi.fn();
  framesWithoutPaint(f.w);
  f.w.requestAnimationFrame(seen);
  f.w.cancelAnimationFrame(f.w.requestAnimationFrame(gone));
  f.paint();
  vi.advanceTimersByTime(500);
  expect(seen).toHaveBeenCalledTimes(1);
  expect(gone).not.toHaveBeenCalled();
});
