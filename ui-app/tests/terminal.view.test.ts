// A vista do terminal: o programa recebe uma medida só quando ela muda e fica, um terminal fechado não deixa nada a
// observar a página, e a tecla Option escreve os caracteres do teclado até a pessoa a tornar Meta.
import { beforeEach, expect, it, vi } from "vitest";
import { makeOutput } from "../src/features/panel/application/output";
import { makeTerminals } from "../src/features/panel/application/terminals";
import type { PtyPort, WorkspacePort } from "../src/features/panel/application/ports";

const terms: FakeTerm[] = [];
class FakeTerm {
  rows = 24; cols = 80;
  buffer = { active: { baseY: 0, cursorY: 0, length: 0, getLine: () => undefined } };
  parser = { registerOscHandler() {} };
  written: [string, (() => void) | undefined][] = [];
  constructor(public options: Record<string, unknown>) { terms.push(this); }
  loadAddon() {} open() {} onData() {} attachCustomKeyEventHandler() {} registerLinkProvider() {} dispose() {} focus() {}
  write(s: string, f?: () => void) { this.written.push([s, f]); }
}
vi.mock("@xterm/xterm", () => ({ Terminal: FakeTerm }));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit() {} } }));

class Observer {
  static live = new Set<Observer>();
  constructor(public run: () => void) {}
  observe() { Observer.live.add(this); }
  unobserve() {}
  disconnect() { Observer.live.delete(this); }
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  terms.length = 0;
  Observer.live.clear();
  localStorage.clear();
  document.body.innerHTML = '<div id="t"></div>';
  vi.stubGlobal("ResizeObserver", Observer);
  for (const k of ["clientWidth", "clientHeight"]) Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => 400 });
});

async function mount() {
  const sizes: string[] = [];
  let onData: (id: string, d: string) => void = () => {}, onExit: (id: string, code: number) => void = () => {};
  const pty = {
    spawn: async () => {}, write: async () => {}, kill: async (id: string) => { onExit(id, 0); return true; }, shells: async () => [], ack: async () => {},
    resize: async (_id: string, r: number, c: number) => { sizes.push(`${r}x${c}`); },
    info: async () => ({ shell: "zsh", shellPid: 1, process: "zsh", cwd: "/w" }),
    onData: async (cb: typeof onData) => { onData = cb; return () => {}; }, onExit: async (cb: typeof onExit) => { onExit = cb; return () => {}; },
  } as unknown as PtyPort;
  const workspace = { root: () => "/w", name: () => "w", home: () => "/h", env: () => ({}), hasFile: () => false, openFile() {}, openUrl() {} } as unknown as WorkspacePort;
  const terminals = makeTerminals({ pty, workspace, output: makeOutput(Date.now), clock: { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (x: never) => clearTimeout(x), now: Date.now } as never });
  const { mountTerminalView } = await import("../src/features/panel/ui/terminal-view");
  const view = mountTerminalView({ host: document.getElementById("t")!, legacy: null, terminals, workspace, pairLive: () => false, icons: { terminal: "", task: "", split: "", trash: "" }, onState() {} });
  const id = terminals.create().id;
  await vi.advanceTimersByTimeAsync(100);
  return { terminals, view, id, sizes, data: (d: string) => onData(id, d) };
}

it("a drag gives the program one size, and the same size none", async () => {
  const s = await mount();
  for (const rows of [25, 26, 27, 28]) { terms[0].rows = rows; Observer.live.forEach((o) => o.run()); }
  expect(s.sizes).toEqual([]);
  await vi.advanceTimersByTimeAsync(100);
  expect(s.sizes).toEqual(["28x80"]);
  Observer.live.forEach((o) => o.run());
  await vi.advanceTimersByTimeAsync(100);
  expect(s.sizes).toEqual(["28x80"]);
});

it("a closed terminal leaves no observer behind", async () => {
  const s = await mount(), before = Observer.live.size;
  const other = s.terminals.create().id;
  expect(Observer.live.size).toBe(before + 1);
  void s.terminals.kill(other);
  await vi.advanceTimersByTimeAsync(3000);
  expect(s.terminals.list().map((m) => m.id)).toEqual([s.id]);
  expect(Observer.live.size).toBe(before);
});

it("the output goes to xterm with who to tell once it is drawn", async () => {
  const s = await mount();
  s.data("hello");
  expect(terms[0].written.map((w) => [w[0], typeof w[1]])).toContainEqual(["hello", "function"]);
});

it("Option types characters until the person makes it Meta, and the open terminals follow", async () => {
  const s = await mount();
  expect(terms[0].options.macOptionIsMeta).toBe(false);
  (await import("../src/features/panel/ui/terminal-options")).setOptionIsMeta(true);
  s.view.options();
  expect(terms[0].options.macOptionIsMeta).toBe(true);
});
