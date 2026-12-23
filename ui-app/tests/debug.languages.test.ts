import { describe, expect, it } from "vitest";
import { makeDebugEngine } from "../src/features/debug/application/debug-engine";
import type { DebugPort } from "../src/features/debug/application/ports";
import { pickTestByName, type AgentRequest } from "../src/features/debug/domain/agent";
import { launchedOf, sameLaunch } from "../src/features/debug/domain/agent-runs";
import { testArgs, testErrors, testPicks, type TestBinary } from "../src/features/debug/domain/console";
import type { Language, SessionCaps, VarNode } from "../src/features/debug/domain/dap";
import { failureAt, panicText } from "../src/features/debug/domain/exception";
import { isUserFrame } from "../src/features/debug/domain/frames";
import { hoverExpression, pythonField } from "../src/features/debug/domain/hover";
import type { Frame, Session, Stop } from "../src/features/debug/domain/session";
import { exceptionCardHtml, exceptionsBlock } from "../src/features/debug/ui/dbgx-view";

/* ADR-0020 L5: Python e Go no F5 e no Co-Dev — os argumentos do teste vêm do backend, a falha vem do depurador (e não da
 * saída, como o panic do Rust), e a pasta aberta vai no lançamento quando o teste corre noutra. */

const PY: TestBinary = { target: "api", kind: "pytest", executable: "python:pytest", cwd: "/w/api", tests: ["test_lru.py::TestLru::test_evicts", "test_lru.py::test_plain"], language: "python", args: ["{test}", "-s", "-q"] };
const go = (target: string): TestBinary => ({ target, kind: "go", executable: `/bin/${target}.test`, cwd: `/w/${target}`, tests: ["TestEvicts"], language: "go", args: ["-test.run", "^{test}$", "-test.v"] });
const req = (action: AgentRequest["action"], o: Partial<AgentRequest> = {}): AgentRequest => ({ request: "r", action, ...o });

describe("domínio", () => {
  it("cada linguagem corre um teste com os seus argumentos; o que não carregou diz-se", () => {
    const [a] = testPicks([PY]), [g] = testPicks([go("lru")]);
    expect(testArgs(a!)).toEqual(["test_lru.py::TestLru::test_evicts", "-s", "-q"]);
    expect(testArgs(g!)).toEqual(["-test.run", "^TestEvicts$", "-test.v"]);
    expect(testArgs({ ...g!, binary: { ...g!.binary, args: undefined }, name: "a::b" })).toEqual(["--exact", "a::b", "--nocapture"]);
    expect(testErrors([PY, { ...go("x"), tests: [], error: "go test -c x failed" }])).toEqual(["go test -c x failed"]);
  });
  it("o teste pelo fim do nome, e pelo pacote quando dois pacotes Go têm o mesmo", () => {
    expect(pickTestByName(testPicks([PY]), "test_evicts")).toMatchObject({ pick: { name: "test_lru.py::TestLru::test_evicts" } });
    expect(pickTestByName(testPicks([{ ...PY, tests: ["test_lru.TestLru.test_evicts"] }]), "test_evicts")).toMatchObject({ pick: { name: "test_lru.TestLru.test_evicts" } });
    const two = testPicks([go("a"), go("b")]);
    expect(pickTestByName(two, "TestEvicts")).toEqual({ error: "several tests end in TestEvicts: a::TestEvicts, b::TestEvicts — give the full name" });
    expect(pickTestByName(two, "b::TestEvicts")).toMatchObject({ pick: { binary: { executable: "/bin/b.test" } } });
    const what = (test: string) => launchedOf(req("start", { test }));
    expect(sameLaunch(what("test_lru.TestLru.test_evicts"), what("test_evicts"))).toBe(true);
    expect(sameLaunch(what("a::TestEvicts"), what("b::TestEvicts"))).toBe(false);
  });
  it("a falha é a que o depurador diz; o Rust continua a ler-se da saída", () => {
    const st = { reason: "exception", description: "AssertionError: wrong key" }, at = { file: "lru.py", line: 9 };
    const p = failureAt(st, "python", at)!;
    expect(panicText(p)).toBe("AssertionError: wrong key\n  at lru.py:9");
    expect(failureAt(st, "native", at)).toBeNull();
    expect(failureAt({ reason: "breakpoint", description: "x" }, "go", at)).toBeNull();
    const card = exceptionCardHtml((k: string) => k, p, [], false);
    expect(card).toContain("<b>exception</b>");
    expect(card).not.toContain("panicThread");
    expect(exceptionCardHtml((k: string) => k, { ...p, language: "go" }, [], false)).toContain("<b>panic</b>");
    expect(exceptionsBlock((k: string) => k, true, [], new Set(), "python")).toContain("excFailure");
    expect(exceptionsBlock((k: string) => k, true, [], new Set())).toContain("excPanic");
  });
  it("o ambiente virtual dentro da pasta não é código da pessoa", () => {
    expect(isUserFrame("/w/lru.py", "/w")).toBe(true);
    for (const f of ["/w/.venv/lib/x.py", "/w/venv/x.py", "/w/env/lib/python3.12/site-packages/x.py", "venv/x.py"]) expect(isUserFrame(f, "/w")).toBe(false);
  });
  it("passar o rato em Python: `#` é comentário, as plicas são texto e `//` é uma divisão", () => {
    const at = (line: string, word: string, py = true) => hoverExpression(line, line.lastIndexOf(word), py)?.expression ?? null;
    expect(at("self.order.append(k)", "k")).toBe("k");
    expect(at("if len(self.order) == n:", "order")).toBe("self.order");
    expect(at("x = 1  # total", "total")).toBeNull();
    expect(at("print('total')", "total")).toBeNull();
    expect(at("half = total // size", "size")).toBe("size");
    expect(at("half = total // size", "size", false)).toBeNull();
  });
  it("um campo em Python lê-se do que o objecto guarda: `a.b` podia ser uma property, que corre código", () => {
    expect(pythonField(["k"])).toBe("k");
    expect(pythonField(["self", "order"])).toBe('object.__getattribute__(self, "__dict__")["order"]');
    expect(pythonField(["a", "b", "c"])).toBe('object.__getattribute__(object.__getattribute__(a, "__dict__")["b"], "__dict__")["c"]');
  });
});

const CAPS = { exceptionFilters: [] } as unknown as SessionCaps;
const v = (name: string, value: string, o: Partial<VarNode> = {}): VarNode => ({ name, value, type: "int", reference: 0, changed: false, path: name, ...o });

function harness(o: { language: Language; bins: TestBinary[]; stops: Stop[]; stack: Frame[] }) {
  const calls: Array<[string, unknown[]]> = [], toasts: string[] = [], BPS = new Set<string>();
  const rec = (n: string) => (...a: unknown[]) => { calls.push([n, a]); };
  let session: Session | null = null;
  const next = async (): Promise<Stop> => o.stops.shift()!;
  const dbg: DebugPort = {
    available: async () => true,
    launch: async (...a) => { rec("launch")(...a); return { engine: "dap", adapter: o.language === "go" ? "dlv" : "debugpy", caps: CAPS, language: o.language }; },
    targets: async () => [{ id: "python:app.py", kind: "python", label: "app.py", program: "/w/app.py", cwd: "/w", build: null }],
    breakAt: async () => 1, run: next, cont: next, step: next, locals: async () => [], stack: async () => o.stack,
    stop: async () => undefined, setBreakpoints: async () => [],
    stopOnPanic: async (...a) => { rec("stopOnPanic")(...a); return true; },
    threads: async () => [], variables: async () => [], evaluate: async (_i, e) => v(e, "['a', 'c']", { type: "list" }),
    testTargets: async () => o.bins,
  };
  const engine = makeDebugEngine({
    store: { session: () => session, setSession: (s) => { session = s; }, breakpoints: () => BPS, hydrate: () => undefined, save: () => undefined, setMessage: rec("message") },
    dbg,
    workspace: { root: () => "/w", fsRoot: () => "/R/", content: () => "x\n", keys: () => [], exec: async () => ({ ok: true, out: "" }) },
    editor: { currentTab: () => null, openPath: rec("openPath"), paintEd: () => undefined },
    shell: { goPane: () => undefined, setPanelTab: () => undefined },
    picker: { choose: async (_t, opts) => opts[0]!, ask: async () => null },
    view: { refresh: () => undefined }, notifier: { toast: (m) => { toasts.push(m); } },
    newId: () => "S1", bpMeta: new Map(), say: (k) => k, copy: (k) => k, clock: () => 0,
  });
  return { engine, session: () => session, toasts, named: (n: string) => calls.filter((c) => c[0] === n).map((c) => c[1]) };
}
const failed = (description: string, file: string, line: number, func: string): Stop => ({ stopped: true, reason: "exception", description, func, file, line, exited: false, exitCode: null, thread: 1 });
const ended = (exitCode: number): Stop => ({ stopped: false, reason: "exited", func: "", file: "", line: 0, exited: true, exitCode });

describe("o motor", () => {
  it("Debug Test em Python: corre na pasta do projecto, com a pasta aberta, e o cartão diz a excepção onde ela saiu", async () => {
    const h = harness({ language: "python", bins: [PY, { ...go("x"), tests: [], error: "go test -c x failed:\nboom" }], stops: [failed("AssertionError: wrong key", "/w/api/test_lru.py", 9, "test_evicts")], stack: [{ level: 0, func: "test_evicts", file: "/w/api/test_lru.py", line: 9 }] });
    await h.engine.debugTest();
    expect(h.named("launch")).toEqual([["S1", "python:pytest", "/w/api", ["test_lru.py::TestLru::test_evicts", "-s", "-q"], "/w"]]);
    expect(h.toasts).toEqual(["go test -c x failed:"]);
    expect(h.session()).toMatchObject({ language: "python", test: "test_lru.py::TestLru::test_evicts", panic: { message: "AssertionError: wrong key", file: "api/test_lru.py", line: 9, language: "python" } });
  });
  it("F5 num script: pára onde falha sem a pessoa o pedir, e a caixa do painel desliga-o", async () => {
    const h = harness({ language: "python", bins: [], stops: [failed("KeyError: 'x'", "/w/app.py", 3, "<module>")], stack: [{ level: 0, func: "<module>", file: "/w/app.py", line: 3 }] });
    await h.engine.startDebug();
    expect(h.named("launch")).toEqual([["S1", "/w/app.py", "/w"]]);
    expect(h.named("stopOnPanic")).toEqual([["S1", true]]);
    expect(h.engine.extra().stopOnPanic).toBe(true);
    await h.engine.setStopOnPanic(false);
    expect(h.named("stopOnPanic")[1]).toEqual(["S1", false]);
    expect(h.engine.extra().stopOnPanic).toBe(false);
  });
  it("o Co-Dev num panic do Go: a paragem é no runtime, a falha é na linha da pessoa; o fim da corrida seguinte vem ao lado", async () => {
    const stack = [{ level: 0, func: "runtime.fatalpanic", file: "/usr/go/panic.go", line: 1472 }, { level: 1, func: "main.main", file: "/w/lru/lru.go", line: 24 }];
    const h = harness({ language: "go", bins: [go("lru")], stops: [failed('panic: "wrong key"', "/usr/go/panic.go", 1472, "runtime.fatalpanic"), ended(0)], stack });
    const a = await h.engine.agentAct(req("start", { test: "TestEvicts" }));
    expect(a.error).toBeUndefined();
    expect(a.state.panic).toBe('panic: "wrong key"\n  at lru/lru.go:24');
    expect(h.session()?.frame).toBe(1);
    const b = await h.engine.agentAct(req("start", { test: "TestEvicts" }));
    expect(b.error).toBeUndefined();
    expect(b.state).toMatchObject({ status: "ended", exitCode: 0, run: 2, outcomeBefore: 'panic: "wrong key"\n  at lru/lru.go:24' });
  });
});
