import { describe, expect, it, vi } from "vitest";
import { changedAt, fmtMs, heatByLine, isProgram, langOf, parseSizes, sparkPoints, spanAt, stackAt, stdoutAt, treeAt } from "../src/features/hood/domain/rules";
import { heapAt, heapView, shortType } from "../src/features/hood/domain/heap";
import { makeHood } from "../src/features/hood/application/hood-service";
import type { HoodPort } from "../src/features/hood/application/ports";
import type { HeapObject, Trace, TraceStep } from "../src/features/hood/domain/types";
import { renderHood } from "../src/features/hood/ui/hood-view";
import { applyDrawnStyles } from "../src/app/drawn-styles";
import { renderTrace } from "../src/features/hood/ui/trace-view";

/* A8 (docs/v2/UI-AUDIT.md item 7): o «Under the hood» real (código máquina por linha, bytecode Python,
 * estágios do compilador, execução medida, crescimento com N) e o traço de execução real, passo a passo. */

const step = (line: number, func: string, depth: number, locals: Array<[string, string]>, event = "line", stdoutLen = 0): TraceStep =>
  ({ line, event, func, depth, locals: locals.map(([name, value]) => ({ name, value, ty: "int" })), stdoutLen, thread: 0, tUs: 0 });

describe("domínio", () => {
  it("linguagem, programa completo, calor por linha, tamanhos e formatação", () => {
    expect([langOf("src/a.rs"), langOf("x.py"), langOf("a.ts"), langOf("A.java")]).toEqual(["rust", "python", null, "java"]);
    expect(isProgram("rust", "pub fn x() {}")).toBe(false);
    expect(isProgram("rust", "fn main() {}")).toBe(true);
    expect(isProgram("python", "x = 1")).toBe(true);
    const heat = heatByLine([{ line: 2, funcs: [], instructions: ["a", "b", "c", "d"] }, { line: 5, funcs: [], instructions: ["a"] }]);
    expect([heat.get(2), heat.get(5)]).toEqual([1, 0.25]);
    expect(parseSizes("1000, 2k  4000;8000 0 x 2000")).toEqual([1000, 2000, 4000, 8000]);
    expect([fmtMs(0.5), fmtMs(12.34), fmtMs(1500)]).toEqual(["500 µs", "12.3 ms", "1.50 s"]);
    expect(sparkPoints([{ tMs: 0, rssKb: 100 }, { tMs: 10, rssKb: 200 }], 100, 10)).toBe("0.0,5.0 100.0,0.0");
  });

  it("a pilha, o que mudou e a saída num passo do traço", () => {
    const steps = [step(1, "<module>", 0, []), step(5, "<module>", 0, [["n", "3"]]), step(2, "add", 1, [["a", "1"]], "call"), step(3, "add", 1, [["a", "1"], ["s", "4"]]), step(6, "<module>", 0, [["n", "3"], ["r", "4"]], "line", 2)];
    expect(stackAt(steps, 3)).toEqual(["<module>", "add"]);
    expect(stackAt(steps, 4)).toEqual(["<module>"]);
    expect([...changedAt(steps, 3)]).toEqual(["s"]);
    expect([...changedAt(steps, 4)]).toEqual(["r"]);
    expect(stdoutAt("4\nbye", steps, 4)).toBe("4\n");
  });
});

function fakes() {
  const calls: Array<[string, unknown[]]> = [];
  const asked: Array<{ text: string; context: Array<{ text: string }> }> = [];
  const toasts: string[] = [];
  let file: { path: string; text: string } | null = { path: "/R/src/main.rs", text: "fn add(a: u64, b: u64) -> u64 {\n    a ^ b\n}\nfn main() {\n    println!(\"{}\", add(1, 2));\n}\n" };
  const port: HoodPort = {
    lineAsm: async (...a) => { calls.push(["lineAsm", a]); return { ok: true, profile: a[1] ? "release" : "debug", total: a[1] ? 3 : 9, lines: [{ line: 2, funcs: ["main::add"], instructions: a[1] ? ["xor %rsi,%rax"] : ["mov %rdi,%rax", "xor %rsi,%rax", "ret"] }], notes: "" }; },
    pipeline: async (...a) => { calls.push(["pipeline", a]); return { mir: "", llvmIr: "define i64 @add", asm: "add:\n xor", binaryBytes: 4000, disasm: "", notes: "MIR não disponível" }; },
    bytecode: async () => ({ ok: true, version: "3.12.3", lines: [{ line: 2, scope: "add", ops: ["LOAD_FAST a", "BINARY_OP +"] }], notes: "" }),
    javaBytecode: async (...a) => { calls.push(["javaBytecode", a]); return { ok: true, version: "21.0.1", lines: [{ line: 2, scope: "Till.total(int)", ops: ["0: iload_0", "1: ireturn"] }], notes: "" }; },
    syntax: async (...a) => { calls.push(["syntax", a]); return { ok: true, notes: "", tokens: [{ line: 2, kind: "ident", text: "a" }, { line: 2, kind: "op", text: "<" }], nodes: [{ line: 1, endLine: 3, depth: 0, kind: "Fn", name: "add" }, { line: 2, endLine: 2, depth: 1, kind: "Binary", name: "<" }, { line: 4, endLine: 6, depth: 0, kind: "Fn", name: "main" }] }; },
    measured: async () => ({ run: { ok: true, stdout: "3\n", stderr: "" }, telemetry: { wallMs: 2.5, cpuUserMs: 1, cpuSysMs: 0.5, peakRssKb: 2048, ioReadBlocks: 0, ioWriteBlocks: 0, exitCode: 0, samples: [{ tMs: 0, rssKb: 1000 }, { tMs: 2, rssKb: 2048 }] } }),
    growth: async (_c, sizes) => { calls.push(["growth", [sizes]]); return { ok: true, samples: sizes.map((n) => ({ n, ms: (n * n) / 1e6 })), bigO: "O(n²)", rSquared: 0.99, confidence: "high", ranking: [], baselineMs: 1.2, notes: "" }; },
    trace: async (lang) => ({ supported: true, notes: "", stdout: "3\n", threads: [], steps: [step(4, "main", 0, [], "call"), step(5, "main", 0, [["x", "3"]], "line", 2)].map((s) => ({ ...s, func: lang === "rust" ? s.func : s.func })) }),
  };
  let tick: (() => void) | null = null;
  const h = makeHood({
    hood: port,
    source: { current: () => file, open: vi.fn() },
    codev: { available: () => true, ask: (r) => asked.push(r) },
    tabs: { open: vi.fn() },
    notifier: { toast: (m) => toasts.push(m) },
    say: (k) => k,
    timer: { every: (_ms, f) => { tick = f; return () => { tick = null; }; } },
  });
  return { h, calls, asked, toasts, setFile: (f: typeof file) => { file = f; }, tick: () => tick?.() };
}

describe("o serviço", () => {
  it("o código máquina por linha, debug e release, e os estágios do compilador", async () => {
    const f = fakes();
    await f.h.openHood();
    expect(f.h.hood()!.lineAsm?.total).toBe(9);
    f.h.selectLine(2);
    await f.h.setRelease(true);
    expect(f.calls.filter(([c]) => c === "lineAsm").map(([, a]) => a[1])).toEqual([false, true]);
    expect(f.h.hood()!.lineAsm?.total).toBe(3);
    await f.h.setStage("llvm");
    expect(f.h.hood()!.pipeline?.llvmIr).toContain("@add");
    await f.h.setStage("asm");
    expect(f.calls.filter(([c]) => c === "pipeline")).toHaveLength(1);
    f.h.askLine();
    expect(f.asked[0].context[0].text).toContain("xor %rsi,%rax");
  });

  it("recusa ficheiros que não são programas; Python dá bytecode", async () => {
    const f = fakes();
    f.setFile({ path: "/R/src/lib.rs", text: "pub fn x() {}" });
    await f.h.openHood();
    expect(f.toasts).toEqual(["needMain"]);
    f.setFile({ path: "/R/a.txt", text: "x" });
    await f.h.openTrace();
    expect(f.toasts.at(-1)).toBe("needFile");
    f.setFile({ path: "/R/a.py", text: "def add(a, b):\n    return a + b\n" });
    await f.h.openHood();
    expect(f.h.hood()!.bytecode?.lines[0].ops).toContain("BINARY_OP +");
    expect(f.calls.some(([c]) => c === "lineAsm")).toBe(false);
  });

  it("Java dá o bytecode da JVM com o nome do ficheiro; não tem traço, tokens nem corrida medida", async () => {
    const f = fakes();
    f.setFile({ path: "/R/src/Till.java", text: "class Till {\n  static int total(int a) { return a; }\n}\n" });
    await f.h.openHood();
    expect(f.calls).toEqual([["javaBytecode", ["Till.java", "class Till {\n  static int total(int a) { return a; }\n}\n"]]]);
    f.h.selectLine(2);
    const d = document.createElement("div");
    d.innerHTML = renderHood((k, p) => (p ? `${k} ${Object.values(p).join(" ")}` : k), f.h.hood(), true);
    expect(d.textContent).toContain("javaVersion 21.0.1");
    expect(d.textContent).toContain("Till.total(int)");
    expect([...d.querySelectorAll(".hd-tab")].map((x) => (x as HTMLElement).dataset.on)).toEqual(["machine"]);
    expect(d.querySelector(".hd-cards")).toBeNull();
    f.h.askLine();
    expect(JSON.stringify(f.asked.at(-1))).toContain("JVM bytecode, javac 21.0.1");
    await f.h.openTrace();
    expect(f.toasts.at(-1)).toBe("noTrace"); expect(f.h.trace()).toBeNull();
  });

  it("a execução medida e o crescimento com N (pelo menos quatro tamanhos)", async () => {
    const f = fakes();
    await f.h.openHood();
    await f.h.runMeasured();
    expect(f.h.hood()!.measured?.telemetry.peakRssKb).toBe(2048);
    await f.h.measureGrowth("1000, 2000");
    expect(f.toasts.at(-1)).toBe("needSizes");
    await f.h.measureGrowth("1k 2k 4k 8k");
    expect(f.calls.find(([c]) => c === "growth")?.[1]).toEqual([[1000, 2000, 4000, 8000]]);
    expect(f.h.hood()!.growth?.bigO).toBe("O(n²)");
    f.h.askGrowth();
    expect(f.asked[0].context[0].text).toContain("fit: O(n²)");
  });

  it("o traço: passos, reproduzir até ao fim, e o Co-Dev com o passo", async () => {
    const f = fakes();
    await f.h.openTrace();
    expect(f.h.trace()!.trace?.steps).toHaveLength(2);
    f.h.togglePlay();
    expect(f.h.trace()!.playing).toBe(true);
    f.tick();
    expect(f.h.trace()!.i).toBe(1);
    f.tick();
    expect(f.h.trace()!.playing).toBe(false);
    f.h.askStep();
    expect(f.asked[0].context[0].text).toContain("x: int = 3");
  });
});

describe("as vistas", () => {
  it("o hood real desenha a fonte com calor, a linha seleccionada e os cartões; o traço desenha o passo", async () => {
    const f = fakes();
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    await f.h.openHood();
    f.h.selectLine(2);
    await f.h.runMeasured();
    await f.h.measureGrowth("1k 2k 4k 8k");
    const host = document.createElement("div");
    host.innerHTML = renderHood(t as never, f.h.hood(), true);
    expect(host.querySelector('.hd-l.sel[data-on="2"]')).not.toBeNull();
    expect(host.querySelector(".hd-l.has")?.getAttribute("data-sty-heat")).toBe("1.00");
    expect(host.querySelector(".hd-code")?.textContent).toContain("xor %rsi,%rax");
    expect(host.querySelectorAll(".hd-bar")).toHaveLength(4);
    expect(host.querySelector(".hd-spark polyline")).not.toBeNull();
    expect(host.querySelector(".hd-kv")?.textContent).toContain("2.0 MB");
    // in the sandbox container CPU and memory come back as 0: shown as not measured, not as 0 MB
    f.h.hood()!.measured = { run: { ok: true, stdout: "", stderr: "" }, telemetry: { wallMs: 3, cpuUserMs: 0, cpuSysMs: 0, peakRssKb: 0, ioReadBlocks: 0, ioWriteBlocks: 0, exitCode: 0, samples: [] } };
    host.innerHTML = renderHood(t as never, f.h.hood(), true);
    expect(host.querySelector(".hd-kv")?.textContent).not.toContain("MB");
    expect(host.textContent).toContain("inContainer");
    await f.h.openTrace();
    f.h.goStep(1);
    host.innerHTML = renderTrace(t as never, f.h.trace(), true);
    expect(host.querySelector(".hd-l.sel")?.getAttribute("data-on")).toBe("5");
    expect(host.querySelector(".hd-var.chg")?.textContent).toContain("x");
  });
});

/* ADR-0018 G9c: as threads do programa ao longo do tempo */
describe("as threads", () => {
  const at = (line: number, func: string, depth: number, thread: number, tUs: number, locals: Array<[string, string]> = []): TraceStep => ({ ...step(line, func, depth, locals), thread, tUs });
  const steps = [at(1, "<module>", 0, 0, 0), at(7, "work", 0, 1, 1000, [["n", "1"]]), at(2, "<module>", 0, 0, 2000), at(8, "work", 0, 1, 3000, [["n", "2"]]), at(20, "help", 1, 1, 4000)];
  const span = (line: number, fromUs: number, toUs: number, idle: boolean | null, s: number, extra = {}) => ({ line, fromUs, toUs, idle, unfinished: false, step: s, count: 1, ...extra });
  const threads = [
    { id: 0, name: "MainThread", spans: [span(1, 0, 2000, false, 0), span(2, 2000, 10000, true, 2)] },
    { id: 1, name: "<w>", spans: [span(7, 1000, 3000, null, 1, { count: 4 }), span(8, 3000, 10000, null, 3, { unfinished: true })] },
  ];
  const trace: Trace = { supported: true, notes: "", stdout: "", steps, threads };

  it("a pilha e o que mudou são da thread do passo", () => {
    expect(stackAt(steps, 4)).toEqual(["work", "help"]);
    expect(stackAt(steps, 2)).toEqual(["<module>"]);
    expect([...changedAt(steps, 3)]).toEqual(["n"]);
    expect([spanAt(threads[1], 500), spanAt(threads[1], 1000)?.line, spanAt(threads[1], 10000)]).toEqual([null, 7, null]);
  });

  it("uma faixa por thread, um clique leva ao passo, e uma só thread não mostra nada", async () => {
    const t = (k: string, p?: Record<string, unknown>): string => (p ? `${k}(${Object.values(p).join()})` : k);
    const state = { path: "/R/a.py", lang: "python" as const, text: "a\nb", trace, i: 3, loading: false, playing: false, error: "" };
    const host = document.createElement("div");
    host.innerHTML = renderTrace(t as never, state, true);
    applyDrawnStyles(host);
    expect([...host.querySelectorAll(".tr-name")].map((n) => n.textContent)).toEqual(["MainThread", "<w>"]);
    expect(host.querySelector(".tr-name.on")?.textContent).toBe("<w>");
    expect([...host.querySelectorAll(".tr-span")].map((b) => [b.className, b.getAttribute("data-on")])).toEqual([["tr-span run", "0"], ["tr-span idle", "2"], ["tr-span unknown", "1"], ["tr-span stuck", "3"]]);
    expect([...host.querySelectorAll(".tr-at")].map((n) => n.textContent)).toEqual(["laneLine(2)", "laneLine(8)"]);
    expect(host.querySelector<HTMLElement>(".tr-now")?.style.left).toBe("30%");
    expect(host.querySelectorAll(".tr-legend .tr-key")).toHaveLength(4);
    host.innerHTML = renderTrace(t as never, { ...state, trace: { ...trace, threads: threads.slice(0, 1) } }, true);
    expect(host.querySelector(".tr-threads")).toBeNull();
  });

  it("o Co-Dev recebe onde está cada thread nesse momento", async () => {
    const asked: string[] = [];
    const h = makeHood({
      hood: { trace: async () => trace } as unknown as HoodPort,
      source: { current: () => ({ path: "/R/a.py", text: "a\nb" }), open: vi.fn() },
      codev: { available: () => true, ask: (r) => { asked.push(r.context[0].text); } },
      tabs: { open: vi.fn() }, notifier: { toast: vi.fn() }, say: (k) => k,
    });
    await h.openTrace();
    h.goStep(3);
    h.askStep();
    expect(asked[0]).toContain("MainThread: line 2, idle");
    expect(asked[0]).toContain("<w> (this step): line 8, stuck");
  });
});

/* ADR-0018 G9d: o heap real de um passo */
describe("o heap", () => {
  const obj = (id: string, ty: string, items: HeapObject["items"], extra = {}): HeapObject => ({ id, ty, note: "", items, more: 0, ...extra });
  // a → b → a (a cycle), and `xs` holds `b` too
  const objects = [
    obj("0xa", "Node", [{ key: "v", value: "1" }, { key: "next", value: "Node", to: "0xb" }]),
    obj("0xc", "list", [{ key: "0", value: "Node", to: "0xb" }], { note: "len 9", more: 8 }),
    obj("0xb", "Node", [{ key: "next", value: "Node", to: "0xa" }]),
  ];
  const vars = [{ name: "a", value: "", ty: "Node", at: "0xa" }, { name: "n", value: "3", ty: "int", at: null }, { name: "xs", value: "", ty: "list", at: "0xc" }];
  const at = (thread: number, heap: HeapObject[] | null): TraceStep => ({ ...step(1, "f", 0, []), thread, heap });

  it("um passo sem heap tem o do passo anterior da mesma thread", () => {
    const steps = [at(0, objects), at(1, []), at(0, null), at(2, null)];
    expect(heapAt(steps, 2)).toBe(objects);
    expect(heapAt(steps, 1)).toEqual([]);
    expect(heapAt(steps, 3)).toEqual([]);
  });

  it("as colunas, as setas e o que é partilhado", () => {
    const v = heapView(vars, objects);
    expect(v.vars.map((n) => n.name)).toEqual(["a", "xs"]);
    const box = (id: string) => v.boxes.find((b) => b.id === id)!;
    expect(box("0xa").x).toBe(box("0xc").x);
    expect(box("0xb").x).toBeGreaterThan(box("0xa").x);
    expect(box("0xc").y).toBeGreaterThanOrEqual(box("0xa").y + box("0xa").h);
    expect(v.edges).toHaveLength(5);
    expect([box("0xa").shared, box("0xb").shared, box("0xc").shared]).toEqual([true, true, false]);
    expect(v.boxes.every((b) => b.x + 190 <= v.width && b.y + b.h <= v.height)).toBe(true);
    expect(heapView([], [])).toEqual({ vars: [], boxes: [], edges: [], width: 0, height: 0 });
    expect(shortType("alloc::rc::Rc<core::cell::RefCell<main::Node>>")).toBe("Rc<RefCell<Node>>");
  });

  it("a vista desenha-o, escapado, e sem objectos não mostra nada", () => {
    const t = (k: string, p?: Record<string, unknown>): string => (p ? `${k}(${Object.values(p).join()})` : k);
    const evil = [obj("0xa", "<b>", [{ key: "", value: "<img src=x>" }])];
    const show = (locals: TraceStep["locals"], heap: HeapObject[]): HTMLElement => {
      const host = document.createElement("div");
      host.innerHTML = renderTrace(t as never, { path: "/R/a.py", lang: "python", text: "a", trace: { supported: true, notes: "", stdout: "", threads: [], steps: [{ ...at(0, heap), locals }] }, i: 0, loading: false, playing: false, error: "" }, true);
      return host;
    };
    const full = show(vars, objects);
    expect(full.querySelectorAll(".hp-box")).toHaveLength(3);
    expect(full.querySelectorAll(".hp-edges path")).toHaveLength(5);
    expect(full.querySelector(".hp")?.textContent).toContain("heapMore(8)");
    const hostile = show([{ name: "x", value: "", ty: "", at: "0xa" }], evil);
    expect(hostile.querySelector("img, b.x")).toBeNull();
    expect(hostile.querySelector(".hp")?.textContent).toContain("<img src=x>");
    expect(show([{ name: "n", value: "3", ty: "int" }], []).querySelector(".hp")).toBeNull();
  });
});

describe("os tokens e a árvore sintáctica (ADR-0018 G9a)", () => {
  it("a árvore vista de uma linha: o que começa nela, por baixo do que a contém", () => {
    const nodes = [{ line: 1, endLine: 5, depth: 0, kind: "Fn", name: "f" }, { line: 2, endLine: 2, depth: 1, kind: "Let", name: "" }, { line: 3, endLine: 4, depth: 1, kind: "If", name: "" }];
    expect(treeAt(nodes, 4).map((x) => [x.node.kind, x.here])).toEqual([["Fn", false], ["If", false]]);
    expect(treeAt(nodes, 2).map((x) => [x.node.kind, x.here])).toEqual([["Fn", false], ["Let", true]]);
    expect(treeAt(nodes, 9)).toEqual([]);
  });

  it("pede-se uma vez, só quando se abre; a linha mostra os tokens e o seu lugar na árvore, com o código escapado", async () => {
    const f = fakes();
    const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${Object.values(p).join(",")}` : k);
    const draw = (): HTMLElement => { const d = document.createElement("div"); d.innerHTML = renderHood(t as never, f.h.hood(), true); return d; };
    await f.h.openHood();
    expect(f.calls.filter(([c]) => c === "syntax")).toHaveLength(0);
    await f.h.setStage("syntax");
    await f.h.setStage("machine");
    await f.h.setStage("syntax");
    expect(f.calls.filter(([c]) => c === "syntax")).toEqual([["syntax", ["rust", f.h.hood()!.text]]]);
    expect(draw().textContent).toContain("syntaxTotal:2,3");
    expect(draw().textContent).toContain("pickSyntax");
    f.h.selectLine(2);
    const d = draw();
    expect([...d.querySelectorAll(".hd-tok")].map((e) => e.textContent)).toEqual(["a", "<"]);
    expect([...d.querySelectorAll(".hd-node")].map((e) => [e.textContent, e.classList.contains("up")])).toEqual([["Fn add 1–3", true], ["  Binary <", false]]);
    f.h.selectLine(7);
    expect(draw().textContent).toContain("noTokens");
    expect(draw().textContent).toContain("noNodes");
  });
});
