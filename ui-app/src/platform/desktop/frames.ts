/* ═════════ as frames do auto-teste ═════════
   Com o ecrã bloqueado (ou a janela tapada) o WebKit não pinta, e o `requestAnimationFrame` não chama ninguém: um passo
   que espera por uma frame, ou uma vista da app que desenha numa, ficava à espera para sempre. Na página do auto-teste,
   e só nela, uma frame que não chega em `limit` ms conta como chegada. */

export function framesWithoutPaint(w: Pick<Window, "requestAnimationFrame" | "cancelAnimationFrame">, limit = 100): void {
  const raf = w.requestAnimationFrame.bind(w), caf = w.cancelAnimationFrame.bind(w);
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const drop = (id: number) => { clearTimeout(timers.get(id)); timers.delete(id); caf(id); };
  const request = (cb: FrameRequestCallback): number => {
    const id = raf((t) => { drop(id); cb(t); });
    timers.set(id, setTimeout(() => { drop(id); cb(performance.now()); }, limit));
    return id;
  };
  Object.defineProperty(w, "requestAnimationFrame", { configurable: true, writable: true, value: request });
  Object.defineProperty(w, "cancelAnimationFrame", { configurable: true, writable: true, value: drop });
}
