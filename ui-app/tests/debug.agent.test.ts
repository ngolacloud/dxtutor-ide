import { describe, expect, it } from "vitest";
import { agentLabel, agentState, pickTarget, pickTestByName, type AgentRequest } from "../src/features/debug/domain/agent";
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

function harness() {
  const calls: Array<[string, unknown[]]> = [];
  const rec = (n: string) => (...a: unknown[]) => { calls.push([n, a]); };
  let session: Session | null = null;
  const BPS = new Set<string>();
  const meta = new Map<string, BpMeta>();
  const stops: Stop[] = [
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
    evaluate: async (_id, expr, _f, ctx) => { rec("evaluate")(expr, ctx); if (expr === "boom") throw new Error("no such name"); return v(expr, "(unsigned long) $0 = 3"); },
    testTargets: async (...a) => { rec("testTargets")(...a); return [{ target: "store", kind: "lib", executable: "/root/target/debug/deps/store-1", cwd: "/root/crates/store", tests: ["lru::tests::evicts_least_recently_used", "lru::tests::get_missing"] }]; },
    onOutput: (f) => { out = f; },
  };
  const messages: string[] = [];
  const engine = makeDebugEngine({
    store: { session: () => session, setSession: (s) => { session = s; }, breakpoints: () => BPS, hydrate: () => undefined, save: () => undefined, setMessage: (m) => messages.push(m) },
    dbg,
    workspace: { root: () => "/root", fsRoot: () => "/R/", content: (k) => (k.startsWith("/R/crates/store/src/") ? "fn x(){}\n" : null), keys: () => [], exec: async () => ({ ok: true, out: "" }) },
    editor: { currentTab: () => null, openPath: rec("openPath"), paintEd: () => undefined },
    shell: { goPane: rec("goPane"), setPanelTab: () => undefined },
    picker: { choose: async () => { throw new Error("the Co-Dev never opens the picker"); }, ask: async () => { throw new Error("the Co-Dev never opens the picker"); } },
    view: { refresh: () => undefined },
    notifier: { toast: rec("toast") },
    newId: () => "S1",
    bpMeta: meta,
    say: (k) => k,
    copy: (k, p) => (p ? `${k}:${Object.values(p).join(",")}` : k),
    clock: () => 0,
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
    expect(named(h.calls, "launch")).toEqual([["S1", "/root/target/debug/deps/store-1", "/root/crates/store", ["--exact", "lru::tests::evicts_least_recently_used", "--nocapture"]]]);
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
