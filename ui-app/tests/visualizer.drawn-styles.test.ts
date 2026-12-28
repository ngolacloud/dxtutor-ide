import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";

/* ADR-0012 B6i: o que o visualizador desenha não leva `style="…"`. As cenas que o golden não tem: a pergunta do modo de
 * previsão, os dados só de leitura, um buffer ainda vazio e o botão no «Under the hood». */

let VM: typeof import("../src/features/visualizer");

beforeEach(async () => {
  vi.useFakeTimers();
  await bootApp();
  VM = await import("../src/features/visualizer");
});
afterEach(() => { vi.useRealTimers(); document.getElementById("viz")?.remove(); });

const viz = (): HTMLElement => document.getElementById("viz")!;
/** os elementos com um atributo de estilo que não veio de um valor calculado (`data-sty-*`) */
const styled = (h: Element): string[] => [...h.querySelectorAll("[style]")].filter((e) => ![...e.attributes].some((a) => a.name.startsWith("data-sty-"))).map((e) => e.outerHTML.slice(0, 90));
/** avança até o passo mostrar `sel` */
const until = (sel: string): Element | null => {
  for (let i = 0; i < VM.VZ.res!.steps.length; i++) {
    VM.vzGo(i);
    const e = viz().querySelector(sel);
    if (e) return e;
  }
  return null;
};

describe("o visualizador sem estilos no markup", () => {
  it("a pergunta do modo de previsão", () => {
    VM.vizOpen(VM.VZS.sum[1], VM.VZS.sum[0]);
    VM.VZ.predict = true;
    for (let i = 0; i < 40 && !VM.VZ.pending; i++) VM.vzGo(VM.VZ.i + 1);
    expect(viz().querySelector("#vz-guess")).not.toBeNull();
    expect(styled(viz())).toEqual([]);
  });

  it("os dados só de leitura e um buffer com capacidade 0", () => {
    VM.vizOpen('fn main() {\n    let s = "hi";\n    let mut v: Vec<i32> = Vec::new();\n    v.push(1);\n    println!("{} {}", s, v.len());\n}\n', "ro");
    expect(until(".vz-blk.ro")).not.toBeNull();
    const ro = styled(viz());
    const empty = [...Array(VM.VZ.res!.steps.length).keys()].some((i) => { VM.vzGo(i); return viz().textContent!.includes("no buffer yet"); });
    expect(empty).toBe(true);
    expect([...ro, ...styled(viz())]).toEqual([]);
  });

  it("as barras têm a largura e a posição do passo", () => {
    VM.vizOpen(VM.VZS.grow[1], VM.VZS.grow[0]);
    VM.vzGo(VM.VZ.res!.steps.length - 1);
    expect(viz().querySelector<HTMLElement>(".vz-prog>i")!.style.width).toBe("100%");
    const marks = [...viz().querySelectorAll<HTMLElement>(".vz-prog b")].map((b) => parseFloat(b.style.left));
    expect(marks.length).toBeGreaterThan(1);
    expect(marks).toEqual([...marks].sort((a, b) => a - b));
    expect([...viz().querySelectorAll<HTMLElement>(".vh i")].some((i) => i.style.width === "100%")).toBe(true);
  });

  it("o botão no «Under the hood» de um ficheiro Rust", async () => {
    const { VIEW } = await import("../src/app/store/registry");
    const { workspaceStore } = await import("../src/app/store/workspace");
    const path = Object.keys(workspaceStore.files).find((p) => p.endsWith(".rs"))!;
    const old = VIEW.hood;
    VIEW.hood = (_t, h) => { h.innerHTML = '<div class="page"><h1>Under the hood</h1><p>text</p></div>'; };
    try {
      VM.boot7();
      const h = document.body.appendChild(document.createElement("div"));
      VIEW.hood({ path } as Parameters<typeof VIEW.hood>[0], h);
      expect(h.querySelector('[data-action="vz-hood"]')).not.toBeNull();
      expect(styled(h)).toEqual([]);
    } finally { VIEW.hood = old; }
  });
});
