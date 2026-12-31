/* ═════════ o relógio de uma execução do agente ═════════
   O tempo decorrido só anda enquanto há uma execução: parado, não há relógio nenhum a acordar a página. */

import { bus } from "./bus";

export function whileRunning(tick: () => void, ms: number): void {
  let timer: ReturnType<typeof setInterval> | undefined;
  bus.on("agent:run", ({ active }) => {
    if (!active) { clearInterval(timer); timer = undefined; }
    else timer ??= setInterval(tick, ms);
  });
}
