// ADR-0020 L4 — o depurador interactivo: o valor ao passar o rato, mudar uma variável na paragem, e o Restart que
// recompila antes de lançar. A prova no lldb real é o passo `debugInteractive` do auto-teste.
import { describe, expect, it } from "vitest";
import { makeDebugEngine } from "../src/features/debug/application/debug-engine";
import type { DebugPort } from "../src/features/debug/application/ports";
import type { SessionCaps, VarNode } from "../src/features/debug/domain/dap";
import { hoverExpression, hoverText } from "../src/features/debug/domain/hover";
import type { Session, Stop } from "../src/features/debug/domain/session";
import { varActions } from "../src/features/debug/ui/dbgx-view";
import { editValue } from "../src/features/debug/ui/var-edit";
import { hoverValue } from "../src/app/hover-value";

const at = (line: string, mark = "§") => { const o = line.indexOf(mark); return hoverExpression("fn f() {\n" + line.replace(mark, "") + "\n}", 9 + o)?.expression ?? null; };

describe("a expressão debaixo do rato", () => {
  it("nomes e campos, até ao nome apontado", () => {
    expect(at("  let n = §total + 1;")).toBe("total");
    expect(at("  self.order.§head += 1;")).toBe("self.order.head");
    expect(at("  self.§order.head += 1;")).toBe("self.order");
    expect(at("  §self.order.head")).toBe("self");
    expect(at("  p->§x = 2;")).toBe("p->x");
    expect(at("  println!(\"{}\", §x);")).toBe("x");
    expect(at("  m(&§a, 'b')")).toBe("a");
    expect(at("  if a == '\"' && §b {")).toBe("b");
  });
  it("nunca uma chamada, uma macro, um caminho, um número, uma palavra da linguagem, texto ou comentário", () => {
    for (const l of ["  §f(1)", "  self.§pop()", "  §println!(\"a\")", "  §std::mem", "  std::§mem", "  f().§x", "  v[0].§x", "  let a = §42;", "  t.§0", "  §let a", "  \"um §nome\"", "  a // §nota", "  * §doc", "  a §+ b"]) expect(at(l), l).toBeNull();
  });
  it("o cartão diz o tipo, o valor e os primeiros campos", () => {
    expect(hoverText("total", { type: "int", value: "3" }, [])).toBe("total: int = 3");
    expect(hoverText("p", { type: "P", value: "P" }, [{ name: "x", value: "1" }, { name: "y", value: "2" }, { name: "z", value: "3" }], 2)).toBe("p: P\n  x = 1\n  y = 2\n  … +1");
    expect(hoverText("c", { type: "Lru<int>", value: "Lru<int> @ 0x1700065c8" }, [{ name: "cap", type: "unsigned long", value: "2" }, { name: "order", type: "Deque", value: "Deque @ 0x17" }])).toBe("c: Lru<int>\n  cap = 2\n  order = {…}");
    expect(hoverText("s", { type: "", value: "a".repeat(400) }, []).length).toBeLessThan(310);
  });
});

const CAPS: SessionCaps = { stepBack: false, dataBreakpoints: false, readMemory: false, restartFrame: false, setVariable: true, exceptionFilters: [] };
const v = (name: string, value: string, over: Partial<VarNode> = {}): VarNode => ({ name, value, type: "int", reference: 0, changed: false, path: name, ...over });
const STOP: Stop = { stopped: true, reason: "breakpoint", func: "main", file: "/root/src/main.rs", line: 5, exited: false, exitCode: null, thread: 1 };
const TEST = "lru::tests::evicts";

function harness(o: { caps?: Partial<SessionCaps>; build?: () => { ok: boolean; out: string }; tests?: () => string[]; exe?: string } = {}) {
  const calls: Array<[string, ...unknown[]]> = [];
  const toasts: string[] = [], messages: string[] = [];
  let session: Session | null = null, total = "3", busyRun: Promise<Stop> | null = null, builds = 0;
  const dbg: DebugPort = {
    available: async () => true,
    launch: async (...a) => { calls.push(["launch", ...a]); return { engine: "dap", adapter: "lldb-dap", caps: { ...CAPS, ...o.caps } }; },
    breakAt: async () => 1,
    run: async () => STOP,
    cont: async () => busyRun ?? STOP,
    step: async () => STOP,
    locals: async () => [{ name: "total", value: total }],
    stack: async () => [{ level: 0, func: "main", file: "/root/src/main.rs", line: 5 }],
    stop: async () => { calls.push(["stop"]); },
    setBreakpoints: async () => [],
    stopOnPanic: async () => true,
    threads: async () => [],
    variables: async (_i, _f, ref) => ref === undefined ? [v("Locals", "", { reference: 10, path: "main.Locals" })]
      : ref === 10 ? [v("total", total, { path: "main.Locals.total" }), v("p", "P", { reference: 11, path: "main.Locals.p" })]
        : ref === 20 ? [v("order", "O", { reference: 21 })] : ref === 21 ? [v("head", "9")] : [v("x", "1"), v("y", "2")],
    evaluate: async (_i, e, f, c) => {
      calls.push(["evaluate", e, f, c]);
      if (e === "total") return v(e, total);
      if (e === "p") return v(e, "P", { type: "P", reference: 11 });
      if (e === "self") return v(e, "0x10", { type: "S *", reference: 20 });
      throw new Error("no");
    },
    setVariable: async (_i, ref, name, value) => { calls.push(["setVariable", ref, name, value]); if (value === "bad") throw new Error("not a value"); total = value; return value; },
    targets: async () => [{ id: "bin:app", label: "app", program: "/root/target/debug/app", cwd: "/root", build: ["cargo", "build", "--bin", "app"] }] as never,
    build: async (_r, id) => { calls.push(["build", id]); builds++; return builds === 1 ? { ok: true, out: "" } : (o.build?.() ?? { ok: true, out: "" }); },
    testTargets: async () => { calls.push(["testTargets"]); const n = calls.filter((c) => c[0] === "testTargets").length; return [{ target: "store", kind: "lib", executable: n > 1 && o.exe ? o.exe : "/root/target/debug/deps/store-1", cwd: "/root/store", tests: n > 1 && o.tests ? o.tests() : [TEST] }]; },
    onOutput: () => undefined,
  };
  const engine = makeDebugEngine({
    store: { session: () => session, setSession: (s) => { session = s; }, breakpoints: () => new Set(["/R/src/main.rs:5"]), hydrate: () => undefined, save: () => undefined, setMessage: (m: string) => { if (m) messages.push(m); } },
    dbg,
    workspace: { root: () => "/root", fsRoot: () => "/R/", content: () => "fn main(){}\n", keys: () => ["/R/Cargo.toml"], exec: async () => ({ ok: true, out: "" }) } as never,
    editor: { currentTab: () => null, openPath: () => undefined, paintEd: () => undefined } as never,
    shell: { goPane: () => undefined, setPanelTab: () => undefined } as never,
    picker: { choose: async () => TEST, ask: async () => null },
    view: { refresh: () => undefined },
    notifier: { toast: (m) => toasts.push(m) },
    newId: () => "S1",
    say: (k, p) => (p ? `${k}:${Object.values(p).join(",")}` : k),
  } as Parameters<typeof makeDebugEngine>[0]);
  return { engine, calls, toasts, messages, session: () => session, of: (n: string) => calls.filter((c) => c[0] === n).map((c) => c.slice(1)), hold: (p: Promise<Stop>) => { busyRun = p; } };
}

describe("o valor ao passar o rato", () => {
  const TEXT = "let t = total;\nself.order.head;\np;\nf(1);";
  it("avalia no frame com o contexto hover, com os campos por baixo", async () => {
    const h = harness();
    await h.engine.startDebug();
    expect(await h.engine.hoverValue("/R/src/main.rs", TEXT, 9)).toEqual({ text: "total: int = 3", func: "main" });
    expect(h.of("evaluate")).toEqual([["total", 0, "hover"]]);
    expect((await h.engine.hoverValue("/R/src/main.rs", TEXT, TEXT.indexOf("p;")))!.text).toBe("p: P\n  x = 1\n  y = 2");
  });
  it("um campo através de uma referência segue-se pela árvore", async () => {
    const h = harness();
    await h.engine.startDebug();
    expect((await h.engine.hoverValue("/R/src/main.rs", TEXT, TEXT.indexOf("head")))!.text).toBe("self.order.head: int = 9");
  });
  it("noutro ficheiro, numa chamada ou sem paragem não pergunta nada", async () => {
    const h = harness();
    expect(await h.engine.hoverValue("/R/src/main.rs", TEXT, 9)).toBeNull();
    await h.engine.startDebug();
    expect(await h.engine.hoverValue("/R/src/lib.rs", TEXT, 9)).toBeNull();
    expect(await h.engine.hoverValue("/R/src/main.rs", TEXT, TEXT.indexOf("f(1)"))).toBeNull();
    expect(h.of("evaluate")).toEqual([]);
  });
  it("o registo devolve vazio sem depurador e quando ele falha", async () => {
    hoverValue.set(null);
    expect(await hoverValue.at(0, "")).toEqual([]);
    hoverValue.set(() => Promise.reject(new Error("x")));
    expect(await hoverValue.at(0, "")).toEqual([]);
    hoverValue.set(null);
  });
});

describe("mudar uma variável", () => {
  it("muda no âmbito dela e relê o que se mostra", async () => {
    const h = harness();
    await h.engine.startDebug();
    await h.engine.setVariable("main.Locals.total", "40");
    expect(h.of("setVariable")).toEqual([[10, "total", "40"]]);
    expect(h.session()!.children![10]![0]!.value).toBe("40");
    expect(h.session()!.locals).toEqual([{ name: "total", value: "40" }]);
  });
  it("um valor recusado diz porquê e deixa o que estava; sem suporte não tenta", async () => {
    const h = harness();
    await h.engine.startDebug();
    await h.engine.setVariable("main.Locals.total", "bad");
    expect(h.toasts).toEqual(["setVarFailed:total,not a value"]);
    expect(h.session()!.children![10]![0]!.value).toBe("3");
    const old = harness({ caps: { setVariable: false } });
    await old.engine.startDebug();
    await old.engine.setVariable("main.Locals.total", "4");
    expect(old.toasts).toEqual(["noSetVar"]);
    expect(old.of("setVariable")).toEqual([]);
  });
  it("o ✎ só aparece num valor simples, com suporte e fora de uma gravação", () => {
    const t = ((k: string) => k) as never, has = (c: SessionCaps, n: VarNode, replay = false) => varActions(t, c, n, replay).includes("dbg-set");
    expect(has(CAPS, v("a", "1"))).toBe(true);
    expect(has(CAPS, v("a", "1", { reference: 3 }))).toBe(false);
    expect(has(CAPS, v("a", "1"), true)).toBe(false);
    expect(has({ ...CAPS, setVariable: undefined }, v("a", "1"))).toBe(false);
  });
  it("o campo na linha: Enter grava, Escape e o mesmo valor não", () => {
    const got: string[] = [];
    const open = () => {
      document.body.innerHTML = `<div class="dvx"><span class="k">a</span><span class="v">1</span></div>`;
      editValue(document.querySelector<HTMLElement>(".dvx")!, "Novo valor", (x) => got.push(x), () => got.push("cancel"));
      return document.querySelector<HTMLInputElement>(".dbg-var-in")!;
    };
    const key = (i: HTMLInputElement, k: string) => i.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    let i = open(); expect(i.value).toBe("1"); expect(document.activeElement).toBe(i);
    i.value = " 2 "; key(i, "Enter"); i.dispatchEvent(new Event("blur"));
    i = open(); key(i, "Enter");
    i = open(); i.value = "5"; key(i, "Escape");
    expect(got).toEqual(["2", "cancel", "cancel"]);
  });
});

describe("Restart recompila", () => {
  it("um programa: constrói o mesmo alvo antes de lançar", async () => {
    const h = harness();
    await h.engine.startDebug();
    h.calls.length = 0;
    await h.engine.restart();
    expect(h.calls.map((c) => c[0]).filter((n) => ["stop", "build", "launch"].includes(n))).toEqual(["stop", "build", "launch"]);
    expect(h.of("build")).toEqual([["bin:app"]]);
  });
  it("se não compila, não lança o binário antigo e diz o erro", async () => {
    const h = harness({ build: () => ({ ok: false, out: "error[E0425]" }) });
    await h.engine.startDebug();
    await h.engine.restart();
    expect(h.of("launch")).toHaveLength(1);
    expect(h.messages.at(-1)).toContain("error[E0425]");
    expect(h.session()).toBeNull();
  });
  it("um teste: reconstrói os testes e lança o mesmo, mesmo que o binário mude de nome", async () => {
    const h = harness({ exe: "/root/target/debug/deps/store-2" });
    await h.engine.debugTest();
    await h.engine.restart();
    expect(h.of("launch").map((l) => l[1])).toEqual(["/root/target/debug/deps/store-1", "/root/target/debug/deps/store-2"]);
    expect(h.of("launch")[1]![3]).toEqual(["--exact", TEST, "--nocapture"]);
  });
  it("um teste que já não existe não se lança", async () => {
    const h = harness({ tests: () => ["outro"] });
    await h.engine.debugTest();
    await h.engine.restart();
    expect(h.of("launch")).toHaveLength(1);
    expect(h.messages.at(-1)).toBe(`restartTestGone:${TEST}`);
  });
  it("com o programa a correr, espera que a operação em curso acabe e lança", async () => {
    const h = harness();
    await h.engine.startDebug();
    let end: (s: Stop) => void = () => undefined;
    h.hold(new Promise((r) => { end = r; }));
    const going = h.engine.dbgContinue();
    const again = h.engine.restart();
    setTimeout(() => end({ ...STOP, stopped: false, exited: true, exitCode: 0 }), 30);
    await Promise.all([going, again]);
    expect(h.of("launch")).toHaveLength(2);
    expect(h.session()?.status).toBe("stopped");
  });
});
