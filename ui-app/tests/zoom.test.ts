/* O zoom da janela (app/zoom.ts) e a sua ligação ao desktop (platform/desktop/zoom.ts), com o IPC do Tauri falso. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { bootApp, store } from "./harness";
import { makeZoom, zoomFactor, zoomKey, zoomPercent, ZOOM_MAX, ZOOM_MIN } from "../src/app/zoom";

const key = (k: string, o: Partial<KeyboardEvent> = {}) => ({ key: k, code: "", ctrlKey: true, metaKey: false, altKey: false, ...o });

describe("as teclas", () => {
  it("aumenta, diminui e repõe em teclados ingleses e portugueses e no teclado numérico", () => {
    expect(zoomKey(key("="))).toBe("in"); // EUA: Ctrl+=
    expect(zoomKey(key("+"))).toBe("in"); // PT: a tecla + ; EUA: Ctrl+Shift+=
    expect(zoomKey(key("+", { code: "NumpadAdd" }))).toBe("in");
    expect(zoomKey(key("-"))).toBe("out");
    expect(zoomKey(key("_"))).toBe("out");
    expect(zoomKey(key("-", { code: "NumpadSubtract" }))).toBe("out");
    expect(zoomKey(key("0"))).toBe("reset");
    expect(zoomKey(key("Insert", { code: "Numpad0" }))).toBe("reset");
    // PT: Shift+0 escreve «=»
    expect(zoomKey(key("=", { shiftKey: true } as Partial<KeyboardEvent>))).toBe("in");
  });

  it("nada sem Ctrl, com AltGr (Ctrl+Alt) ou noutra tecla", () => {
    expect(zoomKey(key("=", { ctrlKey: false }))).toBeNull();
    expect(zoomKey(key("+", { altKey: true }))).toBeNull();
    expect(zoomKey(key("l"))).toBeNull();
    expect(zoomKey(key("=", { ctrlKey: false, metaKey: true }))).toBe("in"); // Cmd no macOS
  });

  it("cada nível é 20%, como o VS Code", () => {
    expect(zoomFactor(0)).toBe(1);
    expect(zoomFactor(1)).toBe(1.2);
    expect(zoomPercent(-1)).toBe(83);
    expect(zoomPercent(2)).toBe(144);
  });
});

describe("o controlador", () => {
  const make = (start = 0) => {
    const applied: number[] = [];
    const saved: number[] = [];
    let t = 0;
    const z = makeZoom({ apply: (f) => void applied.push(f), load: () => start, save: (l) => void saved.push(l), now: () => t });
    return { z, applied, saved, tick: (ms: number) => (t += ms) };
  };

  it("sobe e desce dentro dos limites e guarda cada mudança", async () => {
    const { z, applied, saved } = make();
    await z.step("in");
    await z.step("in");
    await z.step("out");
    expect(z.level()).toBe(1);
    expect(applied).toEqual([1.2, 1.44, 1.2]);
    expect(saved).toEqual([1, 2, 1]);
    for (let i = 0; i < 20; i++) await z.step("in");
    expect(z.level()).toBe(ZOOM_MAX);
    for (let i = 0; i < 40; i++) await z.step("out");
    expect(z.level()).toBe(ZOOM_MIN);
    await z.step("reset");
    expect(z.level()).toBe(0);
    // repor quando já está em 100% não faz nada
    const n = applied.length;
    await z.step("reset");
    expect(applied.length).toBe(n);
  });

  it("um nível guardado fora dos limites ou estragado é corrigido", () => {
    expect(make(42).z.level()).toBe(ZOOM_MAX);
    expect(make(Number.NaN).z.level()).toBe(0);
  });

  it("a roda: um clique é um nível; pedaços pequenos (touchpad) somam-se; uma pausa recomeça a soma", async () => {
    const { z, tick } = make();
    expect(await z.wheel(-100, 0)).toBe(true); // para cima: aproxima
    expect(z.level()).toBe(1);
    expect(await z.wheel(3, 1)).toBe(true); // 3 linhas para baixo: afasta
    expect(z.level()).toBe(0);
    expect(await z.wheel(-20, 0)).toBe(false);
    expect(await z.wheel(-20, 0)).toBe(false);
    expect(await z.wheel(-20, 0)).toBe(true);
    expect(z.level()).toBe(1);
    expect(await z.wheel(30, 0)).toBe(false);
    tick(1000);
    expect(await z.wheel(30, 0)).toBe(false); // a soma recomeçou depois da pausa
    expect(z.level()).toBe(1);
  });

  it("se a casca recusar, o nível fica onde estava e nada se guarda", async () => {
    const saved: number[] = [];
    const z = makeZoom({ apply: () => Promise.reject(new Error("no")), load: () => 0, save: (l) => void saved.push(l) });
    await z.step("in");
    expect(z.level()).toBe(0);
    expect(saved).toEqual([]);
  });
});

describe("no desktop", () => {
  afterEach(() => {
    delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
    localStorage.clear();
  });

  it("as teclas e a roda mudam o zoom da webview, a barra de estado mostra-o e um clique repõe", async () => {
    const w = (await bootApp()) as unknown as Record<string, any>;
    const calls: Array<[string, Record<string, unknown>]> = [];
    w.__TAURI__ = { core: { invoke: async (c: string, a: Record<string, unknown>) => void calls.push([c, a]) } };
    const { installZoom } = await import("../src/platform/desktop/zoom");
    const z = installZoom();
    const settle = () => new Promise((r) => setTimeout(r, 0));
    const press = (k: string, code = "") => {
      const e = new KeyboardEvent("keydown", { key: k, code, ctrlKey: true, bubbles: true, cancelable: true });
      document.body.dispatchEvent(e);
      return e;
    };
    const e = press("=");
    await settle();
    expect(e.defaultPrevented).toBe(true);
    expect(calls).toEqual([["plugin:webview|set_webview_zoom", { label: "main", value: 1.2 }]]);
    expect(localStorage.getItem("dx-zoom")).toBe("1");
    expect(document.getElementById("st-zoom")!.textContent).toBe("120%");
    const css = () => document.documentElement.style.getPropertyValue("--zoom");
    expect(css()).toBe("1.2");
    press("-");
    press("-");
    await settle();
    expect(z.level()).toBe(-1);
    expect(document.getElementById("st-zoom")!.textContent).toBe("83%");
    expect(css()).toBe("0.833");
    const wheel = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(wheel);
    await settle();
    expect(wheel.defaultPrevented).toBe(true);
    expect(z.level()).toBe(0);
    expect(document.getElementById("st-zoom")).toBeNull();
    expect(css()).toBe("1");
    expect(localStorage.getItem("dx-zoom")).toBeNull();
    // a roda sem Ctrl é do documento
    const plain = new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true });
    document.body.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(false);
    press("+");
    await settle();
    document.getElementById("st-zoom")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await settle();
    expect(z.level()).toBe(0);
    // os três comandos na paleta, com as teclas
    expect(store().CMD.filter((c: [string, string]) => ["Ctrl+=", "Ctrl+-", "Ctrl+0"].includes(c[1])).map((c: [string]) => c[0])).toEqual([
      "View: Zoom In",
      "View: Zoom Out",
      "View: Reset Zoom",
    ]);
  });

  it("um nível guardado volta ao arrancar", async () => {
    const w = (await bootApp()) as unknown as Record<string, any>;
    localStorage.setItem("dx-zoom", "2");
    const calls: unknown[] = [];
    w.__TAURI__ = { core: { invoke: async (c: string, a: unknown) => void calls.push([c, a]) } };
    const { installZoom } = await import("../src/platform/desktop/zoom");
    expect(installZoom().level()).toBe(2);
    expect(calls).toEqual([["plugin:webview|set_webview_zoom", { label: "main", value: 1.44 }]]);
    await new Promise((r) => setTimeout(r, 0));
    expect(document.documentElement.style.getPropertyValue("--zoom")).toBe("1.44");
    expect(document.getElementById("st-zoom")!.textContent).toBe("144%");
  });
});
