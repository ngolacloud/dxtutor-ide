// jsdom não implementa estas APIs de browser; os módulos reais chamam-nas em
// caminhos que não fazem parte do comportamento a caracterizar (scroll, resize).
// Stubs no-op aqui, nunca no código-fonte.
if (!("scrollIntoView" in Element.prototype)) {
  Element.prototype.scrollIntoView = function () {};
}
if (typeof (globalThis as any).ResizeObserver === "undefined") {
  (globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
if (typeof window.matchMedia === "undefined") {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  })) as any;
}

// Um temporizador da app que ainda está por disparar quando o ficheiro de teste acaba (o `setTimeout`
// do editor que relê o workspace, o redesenho de 50 ms da barra «Sessions»…) disparava depois de o
// jsdom ser desmontado e dava «window/document is not defined» como erro não tratado — a corrida
// inteira falhava com todos os testes verdes (CI do #254 e do #260). Guardam-se os temporizadores
// criados a partir daqui e os que ficaram pendentes cancelam-se no fim do ficheiro, antes da
// desmontagem. Os testes com relógio falso (`vi.useFakeTimers`) trocam estas funções e não são afectados.
import { afterAll } from "vitest";

type Id = ReturnType<typeof setTimeout>;
const pendingTimeouts = new Set<Id>();
const pendingIntervals = new Set<Id>();
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const realSetInterval = globalThis.setInterval;
const realClearInterval = globalThis.clearInterval;

globalThis.setTimeout = ((fn: (...a: unknown[]) => void, ms?: number, ...args: unknown[]) => {
  const id: Id = realSetTimeout(
    (...a: unknown[]) => {
      pendingTimeouts.delete(id);
      if (typeof fn === "function") fn(...a);
    },
    ms,
    ...args,
  );
  pendingTimeouts.add(id);
  return id;
}) as unknown as typeof setTimeout;
globalThis.clearTimeout = ((id?: Id) => {
  if (id !== undefined) pendingTimeouts.delete(id);
  realClearTimeout(id);
}) as typeof clearTimeout;
globalThis.setInterval = ((fn: (...a: unknown[]) => void, ms?: number, ...args: unknown[]) => {
  const id: Id = realSetInterval(fn, ms, ...args);
  pendingIntervals.add(id);
  return id;
}) as unknown as typeof setInterval;
globalThis.clearInterval = ((id?: Id) => {
  if (id !== undefined) pendingIntervals.delete(id);
  realClearInterval(id);
}) as typeof clearInterval;

afterAll(() => {
  for (const id of pendingTimeouts) realClearTimeout(id);
  for (const id of pendingIntervals) realClearInterval(id);
  pendingTimeouts.clear();
  pendingIntervals.clear();
});
