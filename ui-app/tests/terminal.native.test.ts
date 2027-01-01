// O terminal como o do sistema: de quem é cada tecla, a saída que se acusa depois de desenhada, a medida que o programa
// recebe, o painel que se arrasta e maximiza, e os relógios que só andam com trabalho.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { terminalKey, type TerminalKeyEvent } from "../src/features/panel/domain/keys";
import { makeOutput } from "../src/features/panel/application/output";
import { makeTerminals } from "../src/features/panel/application/terminals";
import type { PtyPort, WorkspacePort } from "../src/features/panel/application/ports";

const key = (code: string, mods = ""): TerminalKeyEvent => ({
  code, key: code === "F1" ? "F1" : code.replace(/^Key/, "").toLowerCase(), type: "keydown",
  ctrlKey: mods.includes("c"), metaKey: mods.includes("m"), altKey: mods.includes("a"), shiftKey: mods.includes("s"),
} as TerminalKeyEvent);

describe("terminalKey", () => {
  it("on macOS every Ctrl key is the shell's, and the Cmd ones are the app's", () => {
    for (const k of ["KeyC", "KeyV", "KeyP", "KeyB", "KeyJ", "KeyK", "KeyF"]) expect([k, terminalKey(key(k, "c"), true, true)]).toEqual([k, null]);
    expect(terminalKey(key("KeyC", "m"), true, true)).toBe("native-copy");
    expect(terminalKey(key("KeyV", "m"), true, false)).toBe("native-paste");
    expect(terminalKey(key("KeyK", "m"), true, false)).toBe("clear");
    for (const k of ["KeyP", "KeyB", "KeyJ", "Comma"]) expect([k, terminalKey(key(k, "m"), true, false)]).toEqual([k, "app"]);
    expect(terminalKey(key("Backquote", "c"), true, false)).toBe("app");
    expect(terminalKey(key("Digit5", "cs"), true, false)).toBe("app");
  });
  it("elsewhere Ctrl+C interrupts, and copies only with a selection", () => {
    expect(terminalKey(key("KeyC", "c"), false, false)).toBeNull();
    expect(terminalKey(key("KeyC", "c"), false, true)).toBe("native-copy");
    expect(terminalKey(key("KeyC", "cs"), false, true)).toBe("copy");
    expect(terminalKey(key("KeyV", "cs"), false, false)).toBe("paste");
    expect(terminalKey(key("KeyP", "c"), false, false)).toBe("app");
    for (const k of ["KeyR", "KeyL", "KeyK", "KeyW"]) expect([k, terminalKey(key(k, "c"), false, false)]).toEqual([k, null]);
  });
  it("Alt keys are never the app's", () => {
    for (const mac of [true, false]) expect(terminalKey(key("KeyP", "ca"), mac, false)).toBeNull();
  });
});

describe("the output and the size", () => {
  const setup = () => {
    const acks: number[] = [], sizes: string[] = [], drawn: (() => void)[] = [];
    let onData: (id: string, d: string) => void = () => {}, spawned: () => void = () => {};
    const pty = {
      spawn: () => new Promise<void>((ok) => { spawned = ok; }), write: async () => {}, kill: async () => true, shells: async () => [],
      resize: async (_id: string, r: number, c: number) => { sizes.push(`${r}x${c}`); },
      info: async () => ({ shell: "zsh", shellPid: 1, process: "zsh", cwd: "/w" }),
      ack: async (_id: string, n: number) => { acks.push(n); },
      onData: async (cb: typeof onData) => { onData = cb; return () => {}; }, onExit: async () => () => {},
    } as unknown as PtyPort;
    const ws = { root: () => "/w", name: () => "w", home: () => "/h", env: () => ({}), hasFile: () => false, openFile() {}, openUrl() {} } as unknown as WorkspacePort;
    const t = makeTerminals({ pty, workspace: ws, output: makeOutput(Date.now), clock: { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (x: never) => clearTimeout(x), now: Date.now } as never });
    t.setSink({ data: (_id, _d, done) => drawn.push(done), exited: () => {} });
    return { t, acks, sizes, drawn, data: (id: string, d: string) => onData(id, d), spawned: () => spawned() };
  };
  it("tells the backend only what was drawn, in batches", () => {
    const s = setup(), m = s.t.create();
    for (let i = 0; i < 5; i++) s.data(m.id, "x".repeat(10_000));
    expect(s.acks).toEqual([]); // recebido não é desenhado
    s.drawn.forEach((f) => f());
    expect(s.acks).toEqual([40_000]);
  });
  it("a size asked for while the shell starts reaches it once it did", async () => {
    const s = setup(), m = s.t.create();
    const started = s.t.start(m.id, 24, 80);
    await Promise.resolve();
    s.t.resize(m.id, 40, 120);
    expect(s.sizes).toEqual([]);
    s.spawned();
    await started;
    expect(s.sizes).toEqual(["40x120"]);
  });
});

it("the folder is the one the shell says, not the system's name for it", async () => {
  const pty = {
    spawn: async () => {}, write: async () => {}, kill: async () => true, shells: async () => [], resize: async () => {}, ack: async () => {},
    info: async () => ({ shell: "zsh", shellPid: 1, process: "zsh", cwd: "/private/tmp" }), onData: async () => () => {}, onExit: async () => () => {},
  } as unknown as PtyPort;
  const ws = { root: () => "/w", name: () => "w", home: () => "/h", env: () => ({}), hasFile: () => false, openFile() {}, openUrl() {} } as unknown as WorkspacePort;
  const t = makeTerminals({ pty, workspace: ws, output: makeOutput(Date.now), clock: { setTimeout: () => 0, clearTimeout() {}, now: Date.now } as never });
  const m = t.create();
  await t.start(m.id, 24, 80);
  await t.refreshInfo(m.id);
  expect(t.get(m.id)?.cwd).toBe("/private/tmp"); // sem integração de shell, o que o sistema diz
  t.shellEvent(m.id, { kind: "cwd", path: "/tmp" });
  await t.refreshInfo(m.id);
  expect(t.get(m.id)?.cwd).toBe("/tmp");
});

describe("the panel handle", () => {
  let mod: typeof import("../src/features/panel-size"), el: HTMLElement;
  const closed = vi.fn();
  const h = () => document.body.style.getPropertyValue("--panel-h");
  const pointer = (type: string, y: number) => el.dispatchEvent(Object.assign(new MouseEvent(type, { clientY: y, button: 0, bubbles: true, cancelable: true }), { pointerId: 1 }));
  const press = (k: string, shiftKey = false) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, cancelable: true }));
  beforeEach(async () => {
    vi.resetModules();
    localStorage.clear();
    closed.mockClear();
    document.body.className = "";
    document.body.innerHTML = '<div id="panel"><div id="rsz-panel"></div></div>';
    mod = await import("../src/features/panel-size");
    el = document.getElementById("rsz-panel")!;
    mod.bindPanelHandle(el, closed);
  });
  it("drags, remembers the height, and closes when dropped at the bottom", () => {
    pointer("pointerdown", 600);
    pointer("pointermove", 500);
    pointer("pointerup", 500);
    expect(h()).toBe("330px");
    expect(mod.panelHeight()).toBe(330);
    pointer("pointerdown", 500);
    pointer("pointermove", 780);
    pointer("pointerup", 780);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(mod.panelHeight()).toBe(330); // reabre com a altura que tinha
  });
  it("a double click maximises and restores; a click alone changes nothing", () => {
    pointer("pointerdown", 600);
    pointer("pointerup", 600);
    expect(mod.panelHeight()).toBe(mod.PANEL_DEFAULT);
    const seen = vi.fn();
    mod.onPanelMax(seen);
    el.dispatchEvent(new MouseEvent("dblclick"));
    expect(mod.panelMaximized()).toBe(true);
    el.dispatchEvent(new MouseEvent("dblclick"));
    expect(mod.panelMaximized()).toBe(false);
    expect(seen).toHaveBeenCalledTimes(2);
  });
  it("works with the keyboard", () => {
    press("ArrowUp");
    expect(mod.panelHeight()).toBe(254);
    press("ArrowDown", true);
    expect(mod.panelHeight()).toBe(158);
    press("Home");
    expect(mod.panelHeight()).toBe(mod.PANEL_MIN);
    press("Enter");
    expect(mod.panelMaximized()).toBe(true);
    press("ArrowDown");
    expect(mod.panelMaximized()).toBe(false);
    expect(mod.panelHeight()).toBe(mod.PANEL_MIN); // volta-se à altura que tinha
  });
});

describe("a clock runs only with work", () => {
  afterEach(() => vi.useRealTimers());
  it("the elapsed time of a run", async () => {
    vi.useFakeTimers();
    const { whileRunning } = await import("../src/app/run-clock");
    const { bus } = await import("../src/app/bus");
    const tick = vi.fn(), before = vi.getTimerCount();
    whileRunning(tick, 1000);
    expect(vi.getTimerCount()).toBe(before);
    bus.emit("agent:run", { active: true, label: "" });
    bus.emit("agent:run", { active: true, label: "" });
    vi.advanceTimersByTime(3000);
    expect(tick).toHaveBeenCalledTimes(3);
    bus.emit("agent:run", { active: false, label: "" });
    expect(vi.getTimerCount()).toBe(before);
  });
});
