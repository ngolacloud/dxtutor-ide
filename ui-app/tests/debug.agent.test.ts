import { describe, expect, it } from "vitest";
import { agentLabel, agentState, pickTarget, pickTestByName, type AgentRequest } from "../src/features/debug/domain/agent";
import { beginRun, followLine, launchedBy, plainValue, readValue, sameLaunch, settleRun } from "../src/features/debug/domain/agent-runs";
import { testPicks } from "../src/features/debug/domain/console";
import { makeDebugEngine } from "../src/features/debug/application/debug-engine";
import type { DebugPort } from "../src/features/debug/application/ports";
import type { BpMeta, VarNode } from "../src/features/debug/domain/dap";
import type { Session, Stop } from "../src/features/debug/domain/session";
import { listenAgentDebug, tauriAgentDebugReply } from "../src/features/debug/infrastructure/tauri";

/* ADR-0020 L1: o Co-Dev conduz a sessão do F5 (a ferramenta `debugger`). Os pedidos correm pelas MESMAS funções dos
 * botões: o breakpoint entra no gutter, o teste lança-se pelo nome e pára no panic, a paragem, o eval na consola, os
 * passos e o fim — e o estado que volta ao Rust tem os caminhos relativos à pasta. */

const v = (name: string, value: string, o: Partial<VarNode> = {}): VarNode => ({ name, value, type: "int", reference: 0, changed: false, path: name, ...o });
const req = (action: AgentRequest["action"], o: Partial<AgentRequest> = {}): AgentRequest => ({ request: "r", action, ...o });

describe("domínio", () => {
  const picks = testPicks([{ target: "store", kind: "lib", executable: "/t/s", cwd: "/w", tests: ["lru::tests::evicts", "lru::tests::get", "cache::tests::get"] }]);
  it("o teste pelo nome inteiro ou pelo único fim; ambíguo ou ausente diz quais", () => {
    expect(pickTestByName(picks, "lru::tests::evicts")).toMatchObject({ pick: { name: "lru::tests::evicts" } });
    expect(pickTestByName(picks, "evicts")).toMatchObject({ pick: { name: "lru::tests::evicts" } });
    expect(pickTestByName(picks, "get")).toEqual({ error: "several tests end in get: lru::tests::get, cache::tests::get — give the full name" });
    expect("error" in pickTestByName(picks, "nope") && pickTestByName(picks, "nope")).toMatchObject({ error: expect.stringContaining("no test is called nope") });
    expect(pickTestByName([], "x")).toEqual({ error: "this project has no tests" });
  });
  it("o alvo pelo id, senão é um caminho; sem nome só o único", () => {
    const ts = [{ id: "bin:app", label: "app (bin)", program: "/w/target/debug/app" }, { id: "bin:cli", label: "cli (bin)", program: "/w/target/debug/cli" }];
    expect(pickTarget(ts, "bin:cli")).toEqual({ target: ts[1] });
    expect(pickTarget(ts, "./build/a.out")).toEqual({ path: "build/a.out" });
    expect(pickTarget(ts.slice(0, 1), null)).toEqual({ target: ts[0] });
    expect(pickTarget(ts, undefined)).toMatchObject({ error: expect.stringContaining("several programs") });
    expect(pickTarget([], "")).toMatchObject({ error: expect.stringContaining("nothing to debug") });
  });
  it("o que o pane diz e o estado com caminhos relativos", () => {
    expect(agentLabel(req("break", { file: "src/a.rs", line: 3, condition: "i > 2" }))).toBe("break src/a.rs:3 if i > 2");
    expect(agentLabel(req("step", { kind: "into" }))).toBe("step into");
    expect(agentLabel(req("start", { test: "a::b" }))).toBe("start a::b");
    const s: Session = { id: "S", program: "/w/target/debug/app", status: "stopped", stop: { stopped: true, reason: "breakpoint", func: "main", file: "/w/src/main.rs", line: 4, exited: false, exitCode: null }, locals: [], stack: [{ level: 0, func: "main", file: "/w/src/main.rs", line: 4 }, { level: 1, func: "std::rt", file: "/rustc/x/rt.rs", line: 9 }], engine: "dap", adapter: "lldb-dap", frame: 0 };
    const st = agentState(s, { root: "/w/", vars: [{ name: "n", value: "3", type: "i32" }], breakpoints: ["src/main.rs:4"], output: "", message: "", ended: false });
    expect(st).toEqual({
      status: "stopped", program: "target/debug/app", engine: "dap (lldb-dap)", breakpoints: ["src/main.rs:4"],
      stop: { file: "src/main.rs", line: 4, func: "main", reason: "breakpoint" }, frame: 0,
      stack: [{ func: "main", file: "src/main.rs", line: 4 }, { func: "std::rt", file: "/rustc/x/rt.rs", line: 9 }],
      locals: [{ name: "n", value: "3", type: "i32" }],
    });
    expect(agentState(null, { root: "/w", vars: [], breakpoints: [], output: "x\n", message: "The program exited with code 101", ended: true })).toEqual({ status: "ended", message: "The program exited with code 101", output: "x\n" });
  });
});

function harness(o: { stops?: Stop[]; content?: () => string; values?: () => string; choose?: (o: string[]) => string | null; investigator?: { available(): boolean; start(q: string): Promise<boolean> | null } } = {}) {
  const calls: Array<[string, unknown[]]> = [];
  const rec = (n: string) => (...a: unknown[]) => { calls.push([n, a]); };
  let session: Session | null = null;
  const BPS = new Set<string>();
  const meta = new Map<string, BpMeta>();
  const stops: Stop[] = o.stops ?? [
    { stopped: true, reason: "breakpoint", func: "store::lru::Lru::put", file: "/root/crates/store/src/lru.rs", line: 12, exited: false, exitCode: null, thread: 1 },
    { stopped: true, reason: "step", func: "store::lru::Lru::evict", file: "/root/crates/store/src/lru.rs", line: 30, exited: false, exitCode: null, thread: 1 },
    { stopped: false, reason: "exited", func: "", file: "", line: 0, exited: true, exitCode: 101 },
  ];
  let out: ((id: string, c: string, t: string) => void) | null = null;
  const dbg: DebugPort = {
    available: async () => true,
    launch: async (...a) => { rec("launch")(...a); return { engine: "dap", adapter: "lldb-dap", caps: { stepBack: false, dataBreakpoints: true, readMemory: true, restartFrame: false, exceptionFilters: [] } }; },
    targets: async () => [
      { id: "bin:app", kind: "bin", label: "app (bin)", program: "/root/target/debug/app", cwd: "/root", build: ["cargo", "build", "--bin", "app"] },
      { id: "bin:cli", kind: "bin", label: "cli (bin)", program: "/root/target/debug/cli", cwd: "/root", build: null },
    ],
    build: async (...a) => { rec("build")(...a); return { ok: false, out: "error[E0425]: cannot find value `x`" }; },
    breakAt: async () => 1,
    run: async (id) => { rec("run")(id); out?.(id, "stdout", "running 1 test\n"); return stops.shift()!; },
    cont: async (id) => { rec("cont")(id); return stops.shift()!; },
    step: async (...a) => { rec("step")(...a); return stops.shift()!; },
    locals: async () => [{ name: "len", value: "3" }],
    stack: async () => [{ level: 0, func: "store::lru::Lru::put", file: "/root/crates/store/src/lru.rs", line: 12 }, { level: 1, func: "store::lru::tests::evicts", file: "/root/crates/store/src/lru.rs", line: 50 }],
    stop: async (...a) => { rec("stop")(...a); },
    setBreakpoints: async (...a) => { rec("setBreakpoints")(...a); return []; },
    stopOnPanic: async (...a) => { rec("stopOnPanic")(...a); return true; },
    threads: async () => [],
    variables: async (_id, _f, ref) => (ref === undefined ? [v("Locals", "", { reference: 10, path: "put.Locals" })] : [v("len", "3", { type: "usize", path: "put.Locals.len" }), v("cap", "2", { type: "usize", path: "put.Locals.cap" })]),
    evaluate: async (_id, expr, _f, ctx) => { rec("evaluate")(expr, ctx); if (expr === "boom") throw new Error("no such name"); return v(expr, o.values?.() ?? "(unsigned long) $0 = 3"); },
    testTargets: async (...a) => { rec("testTargets")(...a); return [{ target: "store", kind: "lib", executable: "/root/target/debug/deps/store-1", cwd: "/root/crates/store", tests: ["lru::tests::evicts_least_recently_used", "lru::tests::get_missing"] }]; },
    onOutput: (f) => { out = f; },
  };
  const messages: string[] = [];
  const engine = makeDebugEngine({
    store: { session: () => session, setSession: (s) => { session = s; }, breakpoints: () => BPS, hydrate: () => undefined, save: () => undefined, setMessage: (m) => messages.push(m) },
    dbg,
    workspace: { root: () => "/root", fsRoot: () => "/R/", content: (k) => (k.startsWith("/R/crates/store/src/") ? o.content?.() ?? "fn x(){}\n" : null), keys: () => [], exec: async () => ({ ok: true, out: "" }) },
    editor: { currentTab: () => null, openPath: rec("openPath"), paintEd: () => undefined },
    shell: { goPane: rec("goPane"), setPanelTab: () => undefined },
    picker: { choose: async (_t, opts) => { if (o.choose) return o.choose(opts); throw new Error("the Co-Dev never opens the picker"); }, ask: async () => { throw new Error("the Co-Dev never opens the picker"); } },
    view: { refresh: () => undefined },
    notifier: { toast: rec("toast") },
    newId: () => "S1",
    bpMeta: meta,
    say: (k) => k,
    copy: (k, p) => (p ? `${k}:${Object.values(p).join(",")}` : k),
    clock: () => 0,
    ...(o.investigator ? { codev: { available: () => true, ask: rec("ask"), investigator: o.investigator } } : {}),
  });
  return { engine, calls, session: () => session, BPS, meta, messages };
}
const named = (calls: Array<[string, unknown[]]>, n: string) => calls.filter((c) => c[0] === n).map((c) => c[1]);

describe("o Co-Dev conduz a sessão do F5", () => {
  it("do breakpoint ao fim: o teste pelo nome, a paragem, o eval na consola, o passo e o código de saída", async () => {
    const h = harness();
    /* without a session, `state` lists what can be debugged */
    let a = await h.engine.agentAct(req("state"));
    expect(a.error).toBeUndefined();
    expect(a.state).toMatchObject({ status: "none", targets: [{ id: "bin:app", label: "app (bin)" }, { id: "bin:cli", label: "cli (bin)" }] });
    /* the breakpoint goes to the gutter, with its condition */
    a = await h.engine.agentAct(req("break", { file: "crates/store/src/lru.rs", line: 12, condition: "len > cap" }));
    expect(a.error).toBeUndefined();
    expect(h.BPS.has("/R/crates/store/src/lru.rs:12")).toBe(true);
    expect(h.meta.get("/R/crates/store/src/lru.rs:12")).toEqual({ enabled: true, condition: "len > cap" });
    expect(a.state.breakpoints).toEqual(["crates/store/src/lru.rs:12 if len > cap"]);
    expect((await h.engine.agentAct(req("break", { file: "src/nope.rs", line: 1 }))).error).toBe("src/nope.rs is not a file of the open folder");
    /* nothing to step yet */
    expect((await h.engine.agentAct(req("step"))).error).toBe("no debugging session: `start` one");
    /* the test by its name: built, launched exactly, and it stops on a panic too */
    a = await h.engine.agentAct(req("start", { test: "evicts_least_recently_used" }));
    expect(a.error).toBeUndefined();
    expect(named(h.calls, "goPane")).toEqual([["debug"]]);
    expect(named(h.calls, "launch")).toEqual([["S1", "/root/target/debug/deps/store-1", "/root/crates/store", ["--exact", "lru::tests::evicts_least_recently_used", "--nocapture"], "/root"]]);
    expect(named(h.calls, "stopOnPanic")).toEqual([["S1", true]]);
    expect(named(h.calls, "setBreakpoints")[0]).toEqual(["S1", "crates/store/src/lru.rs", [expect.objectContaining({ line: 12, condition: "len > cap" })]]);
    expect(a.state).toMatchObject({
      status: "stopped", program: "target/debug/deps/store-1", stop: { file: "crates/store/src/lru.rs", line: 12, func: "store::lru::Lru::put", reason: "breakpoint" },
      frame: 0, locals: [{ name: "len", value: "3", type: "usize" }, { name: "cap", value: "2", type: "usize" }], output: "running 1 test\n",
    });
    expect(h.session()!.agent).toBe("start evicts_least_recently_used");
    /* a second start while it is open is refused */
    expect((await h.engine.agentAct(req("start", { target: "bin:app" }))).error).toContain("a debugging session is open (store-1, stopped)");
    /* eval in the console, as the person types it there */
    a = await h.engine.agentAct(req("eval", { expression: "len" }));
    expect(a.state.value).toBe("(unsigned long) $0 = 3");
    expect(named(h.calls, "evaluate")).toContainEqual(["len", "repl"]);
    expect(h.engine.extra().console.slice(-2)).toEqual([{ kind: "in", text: "len" }, { kind: "out", text: "(unsigned long) $0 = 3" }]);
    expect((await h.engine.agentAct(req("eval", { expression: "boom" }))).error).toBe("no such name");
    expect((await h.engine.agentAct(req("frame", { level: 5 }))).error).toBe("the stack has 2 frames (0 to 1)");
    a = await h.engine.agentAct(req("frame", { level: 1 }));
    expect(a.state.frame).toBe(1);
    expect(h.session()!.agent).toBe("frame #1");
    /* a step goes to the engine as the button does */
    a = await h.engine.agentAct(req("step", { kind: "into" }));
    expect(named(h.calls, "step")).toEqual([["S1", true]]);
    expect(a.state.stop).toMatchObject({ line: 30, func: "store::lru::Lru::evict" });
    expect(h.session()!.agent).toBe("step into");
    /* to the end: the session closes and says how it ended */
    a = await h.engine.agentAct(req("continue"));
    expect(h.session()).toBeNull();
    expect(a.state).toMatchObject({ status: "ended", message: "exitedCode:101" });
    expect((await h.engine.agentAct(req("stop"))).error).toBe("no debugging session");
    /* clear takes the breakpoint out of the gutter */
    a = await h.engine.agentAct(req("clear", { file: "crates/store/src/lru.rs", line: 12 }));
    expect(a.error).toBeUndefined();
    expect(h.BPS.size).toBe(0);
    expect((await h.engine.agentAct(req("clear", { file: "crates/store/src/lru.rs", line: 12 }))).error).toBe("there is no breakpoint at crates/store/src/lru.rs:12");
    expect(named(h.calls, "toast")).toEqual([]);
  });

  it("um alvo: sem nome com vários diz quais; a construção que falha volta com o erro e nada se lança", async () => {
    const h = harness();
    let a = await h.engine.agentAct(req("start"));
    expect(a.error).toContain("several programs");
    expect(a.state.targets?.map((t) => t.id)).toEqual(["bin:app", "bin:cli"]);
    a = await h.engine.agentAct(req("start", { target: "bin:app" }));
    expect(named(h.calls, "build")).toEqual([["/root", "bin:app"]]);
    expect(a.error).toBe("the build failed (cargo build --bin app):\nerror[E0425]: cannot find value `x`");
    expect(named(h.calls, "launch")).toEqual([]);
    /* a path in the project, with its arguments (no build) */
    a = await h.engine.agentAct(req("start", { target: "build/a.out", args: ["--n", "3"] }));
    expect(named(h.calls, "launch")).toEqual([["S1", "/root/build/a.out", "/root", ["--n", "3"]]]);
    expect(a.state.status).toBe("stopped");
  });

  it("o adaptador: só na app desktop ouve, e a resposta leva o estado", async () => {
    let sent: unknown = null;
    const reply = tauriAgentDebugReply(async (cmd, args) => { sent = { cmd, args }; return true as never; });
    await reply("dbg-1", { state: { status: "none" }, error: "x" });
    expect(sent).toEqual({ cmd: "codev_agent_debug_reply", args: { request: "dbg-1", state: { status: "none" }, error: "x" } });
    const off = await listenAgentDebug(() => undefined, () => false);
    expect(typeof off).toBe("function");
  });
});

/* ADR-0020 L2: corrigir, relançar e confirmar — a segunda corrida do mesmo programa responde com o antes ao lado. */
describe("o ciclo inteiro (L2)", () => {
  const at = (line: number, func = "store::lru::Lru::put"): Stop => ({ stopped: true, reason: "breakpoint", func, file: "/root/crates/store/src/lru.rs", line, exited: false, exitCode: null, thread: 1 });
  const exit = (exitCode: number): Stop => ({ stopped: false, reason: "exited", func: "", file: "", line: 0, exited: true, exitCode });
  const file = "crates/store/src/lru.rs", K = "/R/" + file + ":";
  const test = { test: "evicts_least_recently_used" };

  it("domínio: o mesmo programa, o valor sem o número do lldb, a linha que se segue", () => {
    const l = (t: string | null, target: string | null = null, args: string[] = []) => ({ test: t, target, args });
    expect(sameLaunch(l("evicts"), l("lru::tests::evicts"))).toBe(true);
    expect(sameLaunch(l("evicts"), l("lru::tests::never_evicts"))).toBe(false);
    expect(sameLaunch(l("a"), l(null, "a"))).toBe(false);
    expect(sameLaunch(l(null, "bin:app", ["x"]), l(null, "bin:app", ["y"]))).toBe(false);
    expect(plainValue("(usize) $12 = 3")).toBe("(usize) 3");
    expect(followLine("b();", 2, "a();\n  b();\n")).toBe(2);
    expect(followLine("b();", 2, "a();\nnew();\n  b();\n")).toBe(3);
    expect(followLine("b();", 2, "a();\nc();\n")).toBeNull();
    expect(followLine("b();", 2, "b();\nnew();\nb();\n")).toBeNull();
    /* the first ending of a run stays (a panic, not the exit code after it), and passes to the next */
    let r = beginRun(null, l("t"));
    r = readValue(r, { func: "f", expression: "x", value: "1" }).runs;
    r = beginRun(settleRun(settleRun(r, "panic: boom"), "exit code 101"), l("t"));
    expect(r).toMatchObject({ n: 2, outcomeBefore: "panic: boom", before: [{ func: "f", expression: "x", value: "1" }], outcome: null });
    expect(readValue(r, { func: "g", expression: "x", value: "2" }).before).toBeUndefined();
    expect(readValue(r, { func: "f", expression: "x", value: "2" }).before).toBe("1");
    expect(beginRun(r, l("other"))).toMatchObject({ n: 1, before: [], outcomeBefore: null });
  });

  it("relança na sua sessão: fecha-a, recompila, os breakpoints seguem as linhas e o valor vem com o de antes", async () => {
    let src = "one();\ntwo();\nthree();\n", n = 0;
    const h = harness({ stops: [at(2), exit(101), at(3), exit(0)], content: () => src, values: () => `(usize) $${n} = ${n++ ? 2 : 7}` });
    /* two breakpoints in a row (each lands where the other was), and one of the person's */
    await h.engine.agentAct(req("break", { file, line: 2, condition: "len > 1" }));
    await h.engine.agentAct(req("break", { file, line: 3 }));
    h.BPS.add(K + "1");
    let a = await h.engine.agentAct(req("start", test));
    expect(a.state.run).toBeUndefined();
    expect((await h.engine.agentAct(req("eval", { expression: "len" }))).state).not.toHaveProperty("valueBefore");
    a = await h.engine.agentAct(req("continue"));
    expect(a.state).toMatchObject({ status: "ended", exitCode: 101 });
    expect(a.state).not.toHaveProperty("outcomeBefore");
    /* the fix adds a line above them */
    src = "one();\nfix();\ntwo();\nthree();\n";
    a = await h.engine.agentAct(req("start", { test: "lru::tests::evicts_least_recently_used" }));
    expect(a.error).toBeUndefined();
    expect(a.state).toMatchObject({ run: 2, moved: [`${file}:2 → 3`, `${file}:3 → 4`], recheck: [{ func: "store::lru::Lru::put", expression: "len", value: "(usize) 7" }] });
    expect([...h.BPS].sort()).toEqual([K + "1", K + "3", K + "4"]);
    expect(h.meta.get(K + "3")).toMatchObject({ condition: "len > 1" });
    expect(named(h.calls, "testTargets")).toHaveLength(2);
    expect(h.session()!.agent).toBe("start lru::tests::evicts_least_recently_used (run 2)");
    a = await h.engine.agentAct(req("eval", { expression: "len" }));
    expect(a.state).toMatchObject({ value: "(usize) $1 = 2", valueBefore: "(usize) 7" });
    a = await h.engine.agentAct(req("continue"));
    expect(a.state).toMatchObject({ status: "ended", exitCode: 0, run: 2, outcomeBefore: "exit code 101" });
  });

  it("com a sessão dele aberta fecha-a e lança outra; a da pessoa nunca; a linha que desapareceu diz-se", async () => {
    let src = "one();\ntwo();\n";
    const h = harness({ stops: [at(2), at(2), at(2)], content: () => src });
    await h.engine.agentAct(req("break", { file, line: 2 }));
    await h.engine.agentAct(req("start", test));
    src = "one();\nchanged();\n";
    const a = await h.engine.agentAct(req("start", test));
    expect(a.error).toBeUndefined();
    expect(named(h.calls, "stop")).toHaveLength(1);
    expect(named(h.calls, "launch")).toHaveLength(2);
    expect(a.state.lost).toEqual([`${file}:2 (it was \`two();\`)`]);
    expect(h.BPS.has(K + "2")).toBe(true);
    /* another program is not a relaunch */
    expect((await h.engine.agentAct(req("start", { target: "bin:cli" }))).error).toContain("a debugging session is open");
  });

  it("a sessão da pessoa nunca se fecha nem conta como uma corrida do Co-Dev", async () => {
    const h = harness({ stops: [at(2), exit(3), at(2)], choose: (o) => o.find((x) => x.includes("evicts")) ?? null });
    await h.engine.debugTest();
    expect(h.session()?.status).toBe("stopped");
    expect((await h.engine.agentAct(req("start", test))).error).toContain("a debugging session is open");
    expect(named(h.calls, "stop")).toEqual([]);
    expect((await h.engine.agentAct(req("continue"))).state).toMatchObject({ status: "ended", exitCode: 3 });
    const a = await h.engine.agentAct(req("start", test));
    expect(a.error).toBeUndefined();
    expect(a.state).not.toHaveProperty("run");
  });
});

describe("investiga daqui (L3)", () => {
  const evicts = "lru::tests::evicts_least_recently_used";
  const lru = "/root/crates/store/src/lru.rs";
  const stop = (line: number): Stop => ({ stopped: true, reason: "breakpoint", func: "store::lru::Lru::put", file: lru, line, exited: false, exitCode: null, thread: 1 });
  const done = (code: number): Stop => ({ stopped: false, reason: "exited", func: "", file: "", line: 0, exited: true, exitCode: code });
  const pickEvicts = (o: string[]) => o.find((x) => x.includes("evicts")) ?? null;

  it("domínio: como a pessoa a lançou — o teste, o alvo, o caminho; anexada, gravada ou de fora não se relança", () => {
    const s: Session = { id: "S", program: "/w/target/debug/app", status: "stopped", stop: null, locals: [], stack: [], args: [], cwd: "/w" };
    const ts = [{ id: "bin:app", label: "app (bin)", program: "/w/target/debug/app" }];
    expect(launchedBy({ ...s, args: ["--exact", "a::b", "--nocapture"], test: "a::b" }, ts, "/w")).toEqual({ test: "a::b", target: null, args: [] });
    expect(launchedBy(s, ts, "/w")).toEqual({ test: null, target: "bin:app", args: [] });
    expect(launchedBy({ ...s, program: "/w/build/x" }, ts, "/w/")).toEqual({ test: null, target: "build/x", args: [] });
    expect(launchedBy({ ...s, program: "/other/x" }, ts, "/w")).toBeNull();
    expect(launchedBy({ ...s, cwd: undefined }, ts, "/w")).toBeNull();
    expect(launchedBy({ ...s, replay: { trace: "t", position: null, marks: [] } }, ts, "/w")).toBeNull();
  });

  it("entrega a sessão viva, com um `/debug` que só diz onde parou; depois o Co-Dev lê, corrige e relança", async () => {
    let n = 0;
    const asked: string[] = [];
    const h = harness({ stops: [stop(2), done(101), stop(2), done(0)], choose: pickEvicts, values: () => `(usize) $${n} = ${n++ ? 2 : 7}`,
      investigator: { available: () => true, start: (q) => { asked.push(q); return Promise.resolve(true); } } });
    await h.engine.debugTest();
    const id = h.session()!.id;
    await h.engine.investigate();
    expect(asked).toEqual([expect.stringMatching(/^\/debug investigateStop/)]);
    expect(h.session()).toMatchObject({ id, status: "stopped", agent: "investigate from here" });
    expect(named(h.calls, "stop")).toEqual([]);
    expect(named(h.calls, "launch")).toHaveLength(1);

    const st = await h.engine.agentAct(req("state"));
    expect(st.state).toMatchObject({ status: "stopped", handed: { test: evicts } });
    expect(st.state).not.toHaveProperty("run");
    await h.engine.agentAct(req("eval", { expression: "len" }));
    await h.engine.agentAct(req("continue"));
    const two = await h.engine.agentAct(req("start", { test: evicts }));
    expect(two.error).toBeUndefined();
    expect(two.state).toMatchObject({ run: 2, recheck: [{ expression: "len", value: "(usize) 7" }] });
    expect(two.state).not.toHaveProperty("handed");
    expect(two.state).not.toHaveProperty("outcomeBefore"); // it has not ended yet
    expect((await h.engine.agentAct(req("eval", { expression: "len" }))).state.valueBefore).toBe("(usize) 7");
    expect((await h.engine.agentAct(req("continue"))).state).toMatchObject({ status: "ended", exitCode: 0, outcomeBefore: "exit code 101" });
  });

  it("relança com a sessão entregue ainda aberta; outro programa continua recusado; os breakpoints da pessoa ficam", async () => {
    let src = "a\nb\nc\n";
    const h = harness({ stops: [stop(2), stop(2)], choose: pickEvicts, content: () => src, investigator: { available: () => true, start: () => Promise.resolve(true) } });
    h.engine.toggleBp("/R/crates/store/src/lru.rs", 2);
    await h.engine.debugTest();
    await h.engine.investigate();
    expect((await h.engine.agentAct(req("start", { target: "bin:cli" }))).error).toContain("a debugging session is open");
    src = "a\nnew\nb\nc\n";
    const two = await h.engine.agentAct(req("start", { test: evicts }));
    expect(two.error).toBeUndefined();
    expect(two.state).toMatchObject({ run: 2, breakpoints: ["crates/store/src/lru.rs:2"] });
    expect(two.state).not.toHaveProperty("moved");
    expect(named(h.calls, "stop")).toHaveLength(1);
  });

  it("sem paragem ou sem o agente não faz nada; um segundo clique não abre outra conversa", async () => {
    let on = false, end: (v: boolean) => void = () => undefined;
    const asked: string[] = [];
    const h = harness({ stops: [stop(2)], choose: pickEvicts, investigator: { available: () => on, start: (q) => { asked.push(q); return new Promise((r) => { end = r; }); } } });
    on = true;
    await h.engine.investigate();
    on = false;
    await h.engine.debugTest();
    await h.engine.investigate();
    expect(asked).toEqual([]);
    expect(h.session()).not.toHaveProperty("agent");
    on = true;
    const first = h.engine.investigate();
    await new Promise((r) => setTimeout(r, 0));
    await h.engine.investigate();
    expect(asked).toHaveLength(1);
    expect(named(h.calls, "toast").at(-1)).toEqual(["investigateBusy"]);
    end(true);
    await first;
    const again = h.engine.investigate();
    await new Promise((r) => setTimeout(r, 0));
    expect(asked).toHaveLength(2);
    end(true);
    await again;
  });
});
