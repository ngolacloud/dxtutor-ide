// feature `titlebar`: as regras puras dos controlos da janela, o caso de uso com uma janela falsa,
// e a feature ligada na cadeia real de módulos com o IPC do Tauri falso (os botões, o arrasto da
// barra, as pegas de redimensionar). No browser (sem `__TAURI__`) não aparece nenhum botão.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import { CONTROLS, dragsFrame, EDGES, edgeClass, gripsUsable, iconOf, isDoubleClick, titleKeyOf } from "../src/features/titlebar/domain/controls";
import { makeFrameControls } from "../src/features/titlebar/application/frame-controls";
import type { FramePort } from "../src/features/titlebar/application/ports";

/* eslint-disable @typescript-eslint/no-explicit-any */
let w: any;
let calls: Array<[string, Record<string, unknown>]>;

function fakeTauri(handlers: Record<string, (a: Record<string, unknown>) => unknown>): void {
  w.__TAURI__ = {
    core: {
      invoke: async (cmd: string, args: Record<string, unknown>) => {
        calls.push([cmd, args]);
        if (!handlers[cmd]) throw new Error("comando inesperado: " + cmd);
        return handlers[cmd](args);
      },
    },
    event: { listen: async () => () => {} },
  };
}

const down = (el: Element, detail = 1): MouseEvent => {
  const e = new window.MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, detail });
  el.dispatchEvent(e);
  return e;
};
const click = (el: Element): void => void el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
const named = (name: string): Array<Record<string, unknown>> => calls.filter(([c]) => c === name).map(([, a]) => a);

beforeEach(async () => {
  w = await bootApp();
  calls = [];
});
afterEach(() => {
  delete w.__TAURI__;
  document.querySelectorAll(".rz-grip, #win-ctl").forEach((e) => e.remove());
  document.body.classList.remove("frameless", "win-is-max");
  vi.restoreAllMocks();
});

describe("domínio: os controlos da janela", () => {
  it("três controlos, pela ordem, e o do meio troca de ícone quando está maximizada", () => {
    expect([...CONTROLS]).toEqual(["minimize", "maximize", "close"]);
    expect(iconOf("maximize", false)).toBe("win-max");
    expect(iconOf("maximize", true)).toBe("win-restore");
    expect(iconOf("minimize", true)).toBe("win-min");
    expect(titleKeyOf("maximize", true)).toBe("restore");
    expect(titleKeyOf("maximize", false)).toBe("maximize");
    expect(titleKeyOf("close", false)).toBe("close");
  });

  it("a barra arrasta a janela, menos onde há um controlo ou um campo", () => {
    expect(dragsFrame(["div", "div"])).toBe(true);
    expect(dragsFrame([])).toBe(true);
    expect(dragsFrame(["svg", "button"])).toBe(false);
    expect(dragsFrame(["input"])).toBe(false);
    expect(isDoubleClick(1)).toBe(false);
    expect(isDoubleClick(2)).toBe(true);
  });

  it("oito pegas, cada uma com a sua classe; maximizada não há o que redimensionar", () => {
    expect(EDGES.length).toBe(8);
    expect(new Set(EDGES.map(edgeClass)).size).toBe(8);
    expect(edgeClass("SouthEast")).toBe("rz-se");
    expect(gripsUsable(false)).toBe(true);
    expect(gripsUsable(true)).toBe(false);
  });
});

describe("caso de uso: os controlos da janela", () => {
  const port = (over: Partial<FramePort> = {}): FramePort => ({
    available: () => true,
    minimize: async () => {},
    toggleMaximize: async () => {},
    close: async () => {},
    startDrag: async () => {},
    startResize: async () => {},
    maximized: async () => false,
    onGeometryChange: async () => () => {},
    ...over,
  });
  const deps = (p: FramePort, toast = vi.fn()) => ({
    frame: p,
    view: { mount: vi.fn(), setMaximized: vi.fn() },
    notifier: { toast },
    copy: ((k: string, pr?: Record<string, string | number>) => `${k}:${pr?.error ?? ""}`) as never,
  });

  it("no browser não monta nada", async () => {
    const d = deps(port({ available: () => false }));
    const c = makeFrameControls(d);
    expect(await c.mount()).toBe(false);
    expect(d.view.mount).not.toHaveBeenCalled();
  });

  it("macOS: os controlos são do sistema — abre-se espaço na barra, sem botões nem pegas nossas", async () => {
    const maximized = vi.fn(async () => false);
    const d = { ...deps(port({ nativeControls: () => true, maximized })), view: { mount: vi.fn(), setMaximized: vi.fn(), mountNative: vi.fn() } };
    const c = makeFrameControls(d);
    expect(await c.mount()).toBe(true);
    expect(d.view.mountNative).toHaveBeenCalledTimes(1);
    expect(d.view.mount).not.toHaveBeenCalled();
    expect(maximized).not.toHaveBeenCalled();
  });

  it("monta com o estado que a janela diz, e maximizar volta a perguntar", async () => {
    let max = true;
    const d = deps(port({ maximized: async () => max, toggleMaximize: async () => { max = !max; } }));
    const c = makeFrameControls(d);
    expect(await c.mount()).toBe(true);
    expect(d.view.mount).toHaveBeenCalledWith(true);
    await c.run("maximize");
    expect(c.maximized()).toBe(false);
    expect(d.view.setMaximized).toHaveBeenLastCalledWith(false);
    c.stop();
  });

  it("uma janela que recusa (permissão em falta) avisa, em vez de um botão que não faz nada", async () => {
    const toast = vi.fn();
    const c = makeFrameControls(deps(port({ minimize: async () => { throw new Error("not allowed"); } }), toast));
    await c.mount();
    await c.run("minimize");
    expect(toast).toHaveBeenCalledWith("failed:not allowed");
  });

  it("maximizada, as pegas não redimensionam", async () => {
    const startResize = vi.fn(async () => {});
    const c = makeFrameControls(deps(port({ maximized: async () => true, startResize })));
    await c.mount();
    await c.resize("SouthEast");
    expect(startResize).not.toHaveBeenCalled();
    c.stop();
  });

  it("a janela a mudar de tamanho só faz UM pedido depois de parar", async () => {
    vi.useFakeTimers();
    try {
      let fire: () => void = () => {};
      const maximized = vi.fn(async () => false);
      const c = makeFrameControls(deps(port({ maximized, onGeometryChange: async (h) => { fire = h; return () => {}; } })));
      await c.mount();
      expect(maximized).toHaveBeenCalledTimes(1); // o do mount
      fire(); fire(); fire();
      await vi.advanceTimersByTimeAsync(400);
      expect(maximized).toHaveBeenCalledTimes(2);
      c.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a feature ligada (IPC falso)", () => {
  const load = async (): Promise<void> => {
    const M = await import("../src/features/titlebar/index");
    await M.frameControls.mount();
  };

  it("sem Tauri (browser) a barra de título não ganha botões nem pegas", async () => {
    await load();
    expect(document.getElementById("win-ctl")).toBe(null);
    expect(document.querySelectorAll(".rz-grip").length).toBe(0);
    expect(document.body.classList.contains("frameless")).toBe(false);
  });

  it("na app, os três botões entram na barra e cada um chama o comando da janela", async () => {
    fakeTauri({
      "plugin:window|is_maximized": () => false,
      "plugin:window|minimize": () => null,
      "plugin:window|toggle_maximize": () => null,
      "plugin:window|close": () => null,
    });
    await load();
    const g = document.getElementById("win-ctl")!;
    expect(g.parentElement!.className).toBe("tb-right");
    expect(Array.from(g.children).map((c) => (c as HTMLElement).dataset.ctl)).toEqual(["minimize", "maximize", "close"]);
    expect(document.querySelectorAll(".rz-grip").length).toBe(8);
    expect(g.querySelector(".win-maximize")!.innerHTML).toContain("<svg");

    click(g.querySelector(".win-minimize")!);
    click(g.querySelector(".win-maximize")!);
    click(g.querySelector(".win-close")!);
    await Promise.resolve();
    await Promise.resolve();
    expect(named("plugin:window|minimize").length).toBe(1);
    expect(named("plugin:window|toggle_maximize").length).toBe(1);
    expect(named("plugin:window|close").length).toBe(1);
    expect(named("plugin:window|minimize")[0]).toEqual({ label: null });
  });

  it("arrastar a barra arrasta a janela; um clique duplo maximiza; um botão da barra não arrasta", async () => {
    fakeTauri({
      "plugin:window|is_maximized": () => false,
      "plugin:window|start_dragging": () => null,
      "plugin:window|toggle_maximize": () => null,
    });
    await load();
    const bar = document.querySelector(".titlebar")!;
    const e = down(bar);
    expect(e.defaultPrevented).toBe(true);
    expect(named("plugin:window|start_dragging").length).toBe(1);

    down(bar, 2);
    expect(named("plugin:window|toggle_maximize").length).toBe(1);
    expect(named("plugin:window|start_dragging").length).toBe(1);

    const menu = document.querySelector(".menu-top") ?? document.querySelector(".tb-right button")!;
    down(menu);
    expect(named("plugin:window|start_dragging").length).toBe(1);
  });

  it("cada pega redimensiona pela sua aresta, e fora da barra não se arrasta", async () => {
    fakeTauri({
      "plugin:window|is_maximized": () => false,
      "plugin:window|start_resize_dragging": () => null,
      "plugin:window|start_dragging": () => null,
    });
    await load();
    down(document.querySelector(".rz-se")!);
    down(document.querySelector(".rz-n")!);
    expect(named("plugin:window|start_resize_dragging").map((a) => a.value)).toEqual(["SouthEast", "North"]);
    down(document.getElementById("activity") ?? document.body);
    expect(named("plugin:window|start_dragging").length).toBe(0);
  });
});
