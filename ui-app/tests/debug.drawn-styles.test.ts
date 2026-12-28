import { beforeEach, describe, expect, it } from "vitest";
import { applyDrawnStyles } from "../src/app/drawn-styles";
import type { VarNode } from "../src/features/debug/domain/dap";
import type { Session } from "../src/features/debug/domain/session";
import { dapStopped, type DapMore } from "../src/features/debug/ui/dap-view";

/* ADR-0012 B6k: o que o depurador desenha não leva `style="…"`: o recuo de cada nível das variáveis e a posição das marcas
 * na linha do tempo de uma gravação põem-se depois de desenhar. */

const t = ((k: string) => k) as never;
const v = (name: string, value: string, over: Partial<VarNode> = {}): VarNode => ({ name, value, type: "int", reference: 0, changed: false, path: name, ...over });
const session: Session = {
  id: "S1", program: "app", status: "stopped", stop: { stopped: true, reason: "breakpoint", func: "main", file: "/r/m.rs", line: 3, exited: false, exitCode: null }, locals: [],
  stack: [{ level: 0, func: "main", file: "/r/m.rs", line: 3 }], engine: "dap", frame: 0,
  caps: { stepBack: true, dataBreakpoints: false, readMemory: false, restartFrame: false, setVariable: false, exceptionFilters: [] },
  scopes: [v("Locals", "", { reference: 10 })],
  /* p.inner está aberto e os filhos dele ainda não chegaram */
  children: { 10: [v("total", "6", { changed: true }), v("p", "P", { reference: 11 })], 11: [v("x", "1"), v("inner", "I", { reference: 12 })] },
  replay: { trace: "/t", position: { event: 220, ticks: 600, startEvent: 20, startTicks: 100, endEvent: 420, endTicks: 1100 },
    marks: [{ event: 120, ticks: 350, kind: "write", file: "/r/m.rs", line: 3, label: "x = 1" }, { event: 420, ticks: 900, kind: "panic", file: "/r/m.rs", line: 9, label: "p" }] },
};
const more: DapMore = { tx: t, root: "/r", jmc: false, libOpen: new Set(), console: [] };

describe("o depurador sem estilos no markup", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("o recuo de cada nível, um nó ainda a carregar e a linha do tempo", () => {
    const h = document.body.appendChild(document.createElement("div"));
    h.id = "pane-debug";
    h.innerHTML = `<div class="sections">${dapStopped(t, session, { watches: [], output: [], stopOnPanic: false, expanded: new Set([10, 11, 12]) }, true, true, more)}</div>`;
    applyDrawnStyles(h);
    const rows = [...h.querySelectorAll<HTMLElement>(".dvx")].filter((e) => ["total", "p", "x", "inner"].includes(e.querySelector(".k")!.textContent!));
    expect(rows.map((e) => e.style.paddingLeft)).toEqual(["24px", "24px", "38px", "38px"]);
    expect([...h.querySelectorAll<HTMLElement>(".sec-empty")].find((e) => e.textContent === "…")!.style.paddingLeft).toBe("52px");
    expect([...h.querySelectorAll<HTMLElement>(".dbg-tl .mk, .dbg-tl .now")].map((e) => e.style.left)).toEqual(["25%", "100%", "50%"]);
    const bare = [...h.querySelectorAll("[style]")].filter((e) => ![...e.attributes].some((a) => a.name.startsWith("data-sty-")));
    expect(bare.map((e) => e.outerHTML.slice(0, 90))).toEqual([]);
  });
});
