import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, store } from "./harness";
import { caseFilter, traceCommand, benchChange, fmtNs, counts, coveredPct, missedText, failureContext, flakyCases, flakyContext, fmtMs, groupBySuite, passRateTrend, slowestCases, statesFromReport } from "../src/features/testing/domain/runs";
import { renderRuns } from "../src/features/testing/ui/runs-view";
import { makeRuns } from "../src/features/testing/application/runs-service";
import type { Bench, CaseResult, CaseStat, RunRow, TestRunReport, TestScope } from "../src/features/testing/domain/types";

/* A6 (docs/v2/UI-AUDIT.md item 3) na feature `testing`: os runners que o projecto tem de facto
 * (`test_runners`), as corridas com resultado por teste (`test_run`: todos, um, afectados,
 * «Watch» a cada gravação), o histórico guardado (`test_history`) e os pedidos ao Co-Dev.
 * Domínio puro, serviço com portas falsas e a cadeia real de módulos com o IPC falso. */

const res = (o: Partial<CaseResult> & { name: string }): CaseResult => ({
  id: `cargo:lib::${o.name}`, suite: "lib", file: null, status: "passed", durationMs: null, message: null, output: null, ...o,
});

describe("domínio: as corridas", () => {
  it("cada runner endereça um teste à sua maneira", () => {
    expect(caseFilter("cargo", res({ name: "tests::adds" }))).toBe("tests::adds");
    expect(caseFilter("cargo", res({ name: "src/lib.rs - add (line 3)" }))).toBeNull();
    expect(caseFilter("go", res({ name: "TestParse/empty" }))).toBe("TestParse/empty");
    expect(caseFilter("pytest", res({ name: "test_x", suite: "tests.test_mod.TestCalc" }))).toBe("tests/test_mod.py::TestCalc::test_x");
    expect(caseFilter("pytest", res({ name: "test_y[2]", suite: "tests.test_mod", file: "tests/test_mod.py" }))).toBe("tests/test_mod.py::test_y[2]");
    expect(caseFilter("unittest", res({ name: "test_add", suite: "test_calc.CalcTest" }))).toBe("test_calc.CalcTest.test_add");
    expect(caseFilter("maven", res({ name: "adds", suite: "com.acme.CalcTest" }))).toBe("CalcTest#adds");
    expect(caseFilter("gradle", res({ name: "adds", suite: "com.acme.CalcTest" }))).toBe("com.acme.CalcTest.adds");
    expect(caseFilter("vitest", res({ name: "sum (a+b) works" }))).toBe("^sum \\(a\\+b\\) works$");
  });

  it("agrupa por suite com as falhas primeiro, conta e formata durações", () => {
    const rs = [res({ name: "a", suite: "z" }), res({ name: "b", suite: "y" }), res({ name: "c", suite: "z", status: "failed" }), res({ name: "d", suite: "y", status: "skipped" })];
    expect(groupBySuite(rs).map((g) => [g.suite, g.failed])).toEqual([["z", 1], ["y", 0]]);
    expect(counts(rs)).toEqual({ passed: 2, failed: 1, skipped: 1 });
    expect([fmtMs(12), fmtMs(1500), fmtMs(42_000), fmtMs(125_000), fmtMs(null)]).toEqual(["12 ms", "1.5 s", "42 s", "2 min 5 s", ""]);
  });

  it("os cartões vêm só das corridas guardadas", () => {
    const row = (id: number, passed: number, failed: number): RunRow => ({ id, at: id, runner: "cargo:.", command: "cargo test", scope: "all", ok: failed === 0, durationMs: 1, passed, failed, skipped: 0 });
    expect(passRateTrend([row(3, 4, 0), row(2, 0, 0), row(1, 3, 1)])).toEqual([75, 100]); // uma corrida sem testes não conta
    const stat = (name: string, o: Partial<CaseStat>): CaseStat => ({ caseId: name, name, suite: "s", recent: "pp", last: "passed", flips: 0, flaky: false, avgMs: null, lastMessage: null, ...o });
    const cases = [stat("a", { flaky: true, flips: 2 }), stat("b", { flaky: true, flips: 4 }), stat("c", { avgMs: 900 }), stat("d", { avgMs: 30 })];
    expect(flakyCases(cases).map((c) => c.name)).toEqual(["b", "a"]);
    expect(slowestCases(cases).map((c) => c.name)).toEqual(["c", "d"]);
    expect(flakyContext(stat("x", { recent: "pfp", flips: 2, lastMessage: "boom" })).text).toContain("pfp");
  });

  it("a falha vai para o Co-Dev com o comando, a mensagem e a saída", () => {
    const ctx = failureContext({ kind: "cargo", command: "cargo test" }, res({ name: "adds", status: "failed", message: "left: 3, right: 4", output: "panicked at src/lib.rs:9", file: "src/lib.rs" }));
    expect(ctx).toMatchObject({ kind: "test", label: "adds", path: "src/lib.rs" });
    expect(ctx.text).toContain("cargo test");
    expect(ctx.text).toContain("left: 3, right: 4");
    expect(ctx.text).toContain("src/lib.rs:9");
  });

  it("os resultados de um runner acendem os testes descobertos da mesma linguagem", () => {
    const items = [
      { name: "adds", path: "tests::adds", file: "src/lib.rs", line: 3, ignored: false, lang: "rust" },
      { name: "TestX", path: "TestX", file: "x_test.go", line: 1, ignored: false, lang: "go" },
    ];
    const st = statesFromReport(items, { kind: "cargo", results: [res({ name: "tests::adds", status: "failed", message: "boom" })] });
    expect(st).toEqual({ "src/lib.rs::tests::adds": { status: "failed", output: "boom" } });
  });
});

const RUNNERS = [
  { id: "cargo:.", kind: "cargo" as const, dir: ".", command: "cargo test", available: true, reason: "" },
  { id: "maven:java", kind: "maven" as const, dir: "java", command: "mvn test", available: false, reason: "mvn not installed" },
];
const report = (scope: TestScope): TestRunReport => ({
  runner: "cargo:.", kind: "cargo", command: "cargo test", ran: true, ok: false, durationMs: 2300, note: "", output: "test result: FAILED",
  results: scope.kind === "case"
    ? [res({ name: scope.name, status: "passed", durationMs: 3 })]
    : [res({ name: "tests::adds", durationMs: 4 }), res({ name: "tests::subs", status: "failed", message: "assertion failed: 1 == 2", output: "thread panicked at src/lib.rs:20" })],
});

function fakes() {
  const calls: Array<[string, TestScope]> = [];
  const asked: Array<{ intent: string; text: string; context: Array<{ kind: string; text: string; path?: string }>; send?: boolean }> = [];
  let flushWatch: (() => void) | null = null;
  const runs = makeRuns({
    runners: {
      runners: async () => RUNNERS,
      run: async (_root, id, scope) => { calls.push([id, scope]); return report(scope); },
      history: async () => ({ runs: [], cases: [{ caseId: "cargo:lib::tests::subs", name: "tests::subs", suite: "lib", recent: "fpf", last: "failed", flips: 2, flaky: true, avgMs: 12, lastMessage: "x" }] }),
    },
    workspace: { root: () => "/proj", save: async () => undefined, currentFile: () => ({ path: "src/lib.rs", text: "pub fn add() {}" }) },
    codev: { available: () => true, ask: (r) => { asked.push(r); } },
    debounce: (f) => { flushWatch = f; return () => { flushWatch = null; }; },
  });
  return { runs, calls, asked, watch: () => flushWatch?.() };
}

describe("ADR-0018 G6: a cobertura", () => {
  const cov = { unit: "lines" as const, covered: 5, total: 8, files: [{ file: "src/a<b>.rs", covered: 1, total: 4, missed: [[3, 5]] as Array<[number, number]> }, { file: "lib.rs", covered: 4, total: 4, missed: [] }] };

  it("a percentagem não arredonda para 100 e as linhas por correr lêem-se", () => {
    expect([coveredPct({ covered: 999, total: 1000 }), coveredPct({ covered: 4, total: 4 }), coveredPct({ covered: 0, total: 0 })]).toEqual([99, 100, 0]);
    expect(missedText([[3, 5], [9, 9]])).toBe("3-5, 9");
    expect(missedText([[1, 1], [3, 3], [5, 5]], 2)).toBe("1, 3…");
  });

  it("fica à vista depois de uma corrida sem cobertura; sem a ferramenta o botão diz o que falta", async () => {
    const recorded: unknown[] = [];
    const runners = [{ ...RUNNERS[0], coverageMissing: "" }, { ...RUNNERS[0], id: "vitest:web", kind: "vitest" as const, coverageMissing: "@vitest/coverage-v8 is not installed" }, { ...RUNNERS[0], id: "go:old", kind: "go" as const }];
    const runs = makeRuns({
      runners: { runners: async () => runners, run: async (_r, _id, scope) => ({ ...report(scope), coverage: scope.kind === "coverage" ? cov : null }), history: async () => ({ runs: [], cases: [] }) },
      workspace: { root: () => "/proj" },
      codev: { available: () => false, ask: () => undefined },
      results: { record: async (_r, run) => { recorded.push(run); } },
    });
    await runs.reload();
    await runs.run("cargo:.", { kind: "coverage" });
    expect(recorded).toHaveLength(1); // correu a suite inteira
    await runs.run("cargo:.", { kind: "changed", files: [] });
    expect(runs.state().coverage["cargo:."].cov).toBe(cov);
    const host = document.createElement("div");
    host.innerHTML = renderRuns({ state: runs.state(), canAsk: false, now: Date.now() });
    expect(host.querySelector(".tr-cov-hd b")?.textContent).toBe("62%");
    const rows = [...host.querySelectorAll<HTMLElement>(".tr-cov-row")];
    expect(rows.map((r) => r.dataset.on)).toEqual(["3|src/a<b>.rs", "1|lib.rs"]);
    expect(rows[0].title).toContain("3-5");
    const btns = [...host.querySelectorAll<HTMLButtonElement>('[data-action="runner-coverage"]')];
    expect(btns.map((b) => [b.dataset.on, b.disabled])).toEqual([["cargo:.", false], ["vitest:web", true]]);
    expect(btns[1].title).toContain("@vitest/coverage-v8");
  });
});

describe("ADR-0018 G8: os benchmarks", () => {
  const bench = (o: Partial<Bench>): Bench => ({ name: "Sum", suite: "ex/m", ns: 1000, low: null, high: null, p95: null, bytes: null, allocs: null, change: null, ...o });

  it("o tempo na unidade que se lê e a mudança contra a corrida anterior", () => {
    expect([fmtNs(0.25), fmtNs(1042), fmtNs(12_500_000), fmtNs(345_678_000), fmtNs(2e9)]).toEqual(["0.25 ns", "1.04 µs", "12.5 ms", "346 ms", "2 s"]);
    expect(benchChange(bench({ ns: 1200 }), [bench({})])).toBeCloseTo(20);
    expect(benchChange(bench({ change: -3 }), [bench({ ns: 1 })])).toBe(-3); // a ferramenta comparou
    expect(benchChange(bench({}), null)).toBeNull();
    expect(benchChange(bench({ suite: "other" }), [bench({})])).toBeNull();
  });

  function setup(approved: boolean, auditFails = false) {
    const ran: string[] = [], audited: Array<{ approved: boolean; scope: string }> = [];
    let ns = 1000;
    const runners = [{ ...RUNNERS[0], benches: true, coverageMissing: "" }, { ...RUNNERS[0], id: "k6:load.js", kind: "k6" as const, dir: "load.js", command: "k6 run load.js", addresses: ["http://localhost:8080"] }];
    const runs = makeRuns({
      runners: { runners: async () => runners, run: async (_r, id, scope) => { ran.push(`${id} ${scope.kind}`); ns *= 1.5; return { ...report(scope), ok: true, results: scope.kind === "bench" ? [] : report(scope).results, benches: scope.kind === "bench" ? [bench({ ns })] : [] }; }, history: async () => ({ runs: [], cases: [] }) },
      workspace: { root: () => "/proj" },
      codev: { available: () => false, ask: () => undefined },
      load: { approve: async (r) => { expect(r.command).toBe("k6 run load.js"); expect(r.list?.items).toEqual(["http://localhost:8080"]); return { approved, reason: "", decidedAt: 1 }; }, record: async (_r, e) => { if (auditFails) throw new Error("no audit"); audited.push(e); } },
      debounce: (f) => { f(); return () => undefined; },
    });
    const draw = () => { const h = document.createElement("div"); h.innerHTML = renderRuns({ state: runs.state(), canAsk: false, now: Date.now() }); return h; };
    return { runs, ran, audited, draw };
  }

  it("ficam ao lado dos resultados dos testes e comparam-se com a corrida anterior", async () => {
    const { runs, draw } = setup(true);
    await runs.reload();
    await runs.run("cargo:.", { kind: "all" });
    await runs.run("cargo:.", { kind: "bench" });
    expect(runs.state().reports["cargo:."].results).toHaveLength(2);
    expect(draw().querySelector(".tr-ch")).toBeNull();
    await runs.run("cargo:.", { kind: "bench" });
    const ch = draw().querySelector(".tr-ch");
    expect(ch?.textContent).toBe("+50.0%");
    expect(ch?.classList.contains("slower")).toBe(true);
  });

  it("um teste de carga só corre aprovado e auditado, nunca pelo «correr todos» nem pelo «Watch»", async () => {
    const yes = setup(true);
    await yes.runs.reload();
    await yes.runs.runAll();
    yes.runs.setWatch(true);
    yes.runs.saved(["load.js"]);
    await vi.waitFor(() => expect(yes.runs.busy()).toBe(false));
    await yes.runs.run("k6:load.js", { kind: "all" });
    expect(yes.ran.filter((r) => r.startsWith("k6"))).toEqual([]);
    await yes.runs.run("k6:load.js", { kind: "bench" });
    expect(yes.ran.at(-1)).toBe("k6:load.js bench");
    expect(yes.audited).toMatchObject([{ approved: true, scope: "http://localhost:8080" }]);
    const k6 = yes.draw().querySelectorAll(".tr-runner")[1];
    expect([...k6.querySelectorAll<HTMLElement>(".tr-btns button")].map((b) => b.dataset.action)).toEqual(["runner-bench"]);

    const no = setup(false);
    await no.runs.reload();
    await no.runs.run("k6:load.js", { kind: "bench" });
    expect(no.ran).toEqual([]);
    expect(no.audited).toMatchObject([{ approved: false }]);

    const blind = setup(true, true);
    await blind.runs.reload();
    await blind.runs.run("k6:load.js", { kind: "bench" });
    expect(blind.ran).toEqual([]);
    expect(blind.runs.state().errors["k6:load.js"]).toBe("no audit");
  });
});

describe("aplicação: o serviço das corridas", () => {
  it("carrega os runners e o histórico; corre todos, um teste no seu lugar e os afectados", async () => {
    const { runs, calls } = fakes();
    await runs.reload();
    expect(runs.hasRunners()).toBe(true);
    expect(runs.state().history?.cases).toHaveLength(1);
    await runs.run("maven:java", { kind: "all" }); // indisponível: nada corre
    await runs.run("cargo:.", { kind: "all" });
    await runs.runCase("cargo:.|cargo:lib::tests::subs");
    expect(calls).toEqual([["cargo:.", { kind: "all" }], ["cargo:.", { kind: "case", name: "tests::subs" }]]);
    expect(counts(runs.state().reports["cargo:."].results)).toEqual({ passed: 2, failed: 0, skipped: 0 });
  });

  it("«Watch» junta as gravações e corre os afectados; desligado, não corre", async () => {
    const { runs, calls, watch } = fakes();
    await runs.reload();
    runs.saved(["src/lib.rs"]);
    expect(calls).toEqual([]);
    runs.setWatch(true);
    runs.saved(["src/lib.rs"]);
    runs.saved(["src/main.rs"]);
    watch();
    await vi.waitFor(() => expect(calls).toEqual([["cargo:.", { kind: "changed", files: ["src/lib.rs", "src/main.rs"] }]]));
  });

  it("pede ao Co-Dev: explicar e corrigir a falha, o teste em falta, a causa de um instável", async () => {
    const { runs, asked } = fakes();
    await runs.reload();
    await runs.run("cargo:.", { kind: "all" });
    runs.askFailure("explain", "cargo:.|cargo:lib::tests::subs");
    runs.askFailure("fix", "cargo:.|cargo:lib::tests::subs");
    runs.writeMissingTest();
    runs.askFlaky("cargo:lib::tests::subs");
    expect(asked.map((a) => [a.intent, a.send ?? false, a.context[0]?.kind])).toEqual([["explain", true, "test"], ["fix", true, "test"], ["change", false, "file"], ["explain", true, "test"]]);
    expect(asked[1].text).toContain("cargo test");
    expect(asked[2].text).toContain("src/lib.rs");
    expect(asked[3].context[0].text).toContain("fpf");
  });

  it("uma corrida de cada vez, também contra as da descoberta", async () => {
    let other = true;
    const calls: string[] = [];
    const runs = makeRuns({
      runners: { runners: async () => RUNNERS, run: async (_r, id) => { calls.push(id); return report({ kind: "all" }); }, history: async () => ({ runs: [], cases: [] }) },
      workspace: { root: () => "/proj" },
      codev: { available: () => false, ask: () => undefined },
      busy: () => other,
    });
    await runs.reload();
    await runs.run("cargo:.", { kind: "all" });
    expect(calls).toEqual([]);
    other = false;
    await runs.run("cargo:.", { kind: "all" });
    expect(calls).toEqual(["cargo:."]);
  });
});

/* a cadeia real de módulos com o IPC do Tauri falso (como testing.wiring.test.ts) */
let w: any;
let ipc: Array<[string, Record<string, unknown>]>;
let asked: any[];
const pane = (): HTMLElement => document.getElementById("pane-test")!;
const click = (el: Element) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

beforeEach(async () => {
  w = await bootApp();
  ipc = []; asked = [];
  const { codevAsk } = await import("../src/app/codev-ask");
  codevAsk.register(async (r) => { asked.push(r); }, () => undefined);
  w.DXR = { root: "/proj", projectCmd: () => null };
  const handlers: Record<string, (a: Record<string, unknown>) => unknown> = {
    list_tests: () => [{ name: "subs", path: "tests::subs", file: "src/lib.rs", line: 9, ignored: false, lang: "rust" }],
    test_runners: () => RUNNERS,
    test_run: (a) => report(a.scope as TestScope),
    test_history: () => ({ runs: ipc.some(([c]) => c === "test_run") ? [{ id: 1, at: Date.now(), runner: "cargo:.", command: "cargo test", scope: "all", ok: false, durationMs: 2300, passed: 1, failed: 1, skipped: 0 }] : [], cases: [] }),
  };
  w.__TAURI__ = { core: { invoke: async (cmd: string, args: Record<string, unknown>) => { ipc.push([cmd, args]); if (!handlers[cmd]) throw new Error("comando inesperado: " + cmd); return handlers[cmd](args); } } };
});

afterEach(() => {
  delete w.__TAURI__;
  delete w.DXR;
});

describe("Playwright e etiquetas (ADR-0018 G7)", () => {
  const pw = { id: "playwright:web/e2e/playwright.config.ts", kind: "playwright" as const, dir: "web/e2e", command: "playwright test --config e2e/playwright.config.ts", available: true, reason: "", tags: ["fast"] };
  const failed = res({
    id: "pw1", name: "pays <b>", suite: "web/e2e/a.spec.ts", file: "web/e2e/a.spec.ts", line: 5, status: "failed", message: "boom",
    artifacts: [{ name: "screenshot", path: "web/out/s.png", kind: "image" }, { name: "trace", path: "web/out/trace.zip", kind: "trace" }, { name: "video", path: "web/out/v.webm", kind: "video" }, { name: "error-context", path: "web/out/e.md", kind: "other" }],
  });
  const make = (artifact: (root: string, path: string) => Promise<string>) => {
    const ran: Array<[string, TestScope]> = [];
    const r = makeRuns({
      runners: { runners: async () => [pw], run: async (_r, id, scope) => { ran.push([id, scope]); return { runner: id, kind: "playwright", command: "x", ran: true, ok: false, durationMs: 1, results: [failed], output: "", note: "" }; }, history: async () => ({ runs: [], cases: [] }), artifact },
      workspace: { root: () => "/p" }, codev: { available: () => false, ask: () => undefined },
      debounce: (fn) => { fn(); return () => undefined; },
    });
    return { r, ran };
  };
  const view = (r: ReturnType<typeof make>["r"]) => renderRuns({ state: r.state(), canAsk: false, now: 0 });

  it("um teste pela linha, o rasto pelo Playwright do projecto, e nunca um caminho que a shell interprete", () => {
    expect(caseFilter("playwright", failed)).toBe("web/e2e/a.spec.ts:5");
    expect(caseFilter("playwright", { ...failed, line: null })).toBeNull();
    expect(traceCommand(pw, "web/out/trace.zip")).toBe('"web/node_modules/.bin/playwright" show-trace "web/out/trace.zip"');
    for (const bad of ['a";id;".zip', "$(id).zip", "`id`.zip", "a\nb.zip"]) expect(traceCommand(pw, bad)).toBeNull();
    expect(failureContext({ kind: "playwright", command: "x" }, failed).text).toContain("web/out/e.md");
  });

  it("corre uma etiqueta; a captura abre, fecha e não sobrevive a outra corrida; «Watch» não o corre", async () => {
    const { r, ran } = make(async () => "data:image/png;base64,AA==");
    await r.reload();
    expect(view(r)).toContain('data-action="runner-tag" data-on="fast|playwright:web/e2e/playwright.config.ts"');
    await r.run(pw.id, { kind: "tag", name: "fast" });
    expect(ran).toEqual([[pw.id, { kind: "tag", name: "fast" }]]);
    r.select(`${pw.id}|pw1`);
    let h = view(r);
    expect(h).toContain('data-action="cov-open" data-on="5|web/e2e/a.spec.ts"');
    expect(h).toContain("trace-open"); expect(h).toContain("video-open");
    expect(h).not.toContain("web/out/e.md"); expect(h).not.toContain("pays <b>");
    await r.showShot("web/out/s.png");
    expect(view(r)).toContain('<img class="tr-shot" src="data:image/png;base64,AA=="');
    await r.showShot("web/out/s.png");
    expect(view(r)).not.toContain("<img");
    await r.showShot("web/out/s.png");
    r.setWatch(true); r.saved(["web/e2e/a.spec.ts"]);
    expect(ran).toHaveLength(1);
    await r.run(pw.id, { kind: "all" });
    h = view(r);
    expect(h).not.toContain("<img");
  });

  it("uma captura que não se lê diz porquê", async () => {
    const { r } = make(async () => { throw new Error("too big <x>"); });
    await r.reload(); await r.run(pw.id, { kind: "all" }); r.select(`${pw.id}|pw1`);
    await r.showShot("web/out/s.png");
    expect(view(r)).toContain("too big &lt;x&gt;");
  });
});

describe("«Watch» com o vigia do disco (ADR-0018 G7)", () => {
  const cargo = (dir: string) => ({ id: `cargo:${dir}`, kind: "cargo" as const, dir, command: "cargo test", available: true, reason: "" });
  const tick = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  let now = 0;
  beforeEach(() => { now = 1_000_000; vi.spyOn(Date, "now").mockImplementation(() => now); });
  afterEach(() => { vi.restoreAllMocks(); });
  async function make(o: { runners?: ReturnType<typeof cargo>[]; during?: (r: ReturnType<typeof makeRuns>) => void } = {}) {
    const ran: string[][] = [], who: string[] = [], watch = vi.fn(async () => undefined);
    let root = "/p";
    const r: ReturnType<typeof makeRuns> = makeRuns({
      runners: {
        runners: async () => o.runners ?? [cargo(".")], watch,
        run: async (_r, id, scope) => { who.push(id); ran.push(scope.kind === "changed" ? scope.files : [scope.kind]); await Promise.resolve(); o.during?.(r); return { runner: id, kind: "cargo", command: "x", ran: true, ok: true, durationMs: 1, results: [], output: "", note: "" }; },
        history: async () => ({ runs: [], cases: [] }),
      },
      workspace: { root: () => root }, codev: { available: () => false, ask: () => undefined },
      debounce: (fn) => { fn(); return () => undefined; },
    });
    await r.reload();
    return { r, ran, who, watch, move: (to: string) => { root = to; } };
  }

  it("liga e desliga o vigia, e corre o que outros escreveram só nesta pasta e com ele ligado", async () => {
    const { r, ran, watch, move } = await make();
    r.changed("/p", ["a.rs"]); await tick();
    expect(ran).toEqual([]);
    r.setWatch(true);
    r.changed("/other", ["a.rs"]); r.changed("/p", ["a.rs"]); await tick();
    expect(ran).toEqual([["a.rs"]]);
    r.setWatch(false); r.setWatch(true); move("/q"); r.ensure(); await tick();
    expect(watch.mock.calls).toEqual([["/p", true], ["/p", false], ["/p", true], ["/p", false]]);
  });

  it("a gravação do editor vista outra vez pelo disco não corre duas vezes", async () => {
    const { r, ran } = await make();
    r.setWatch(true); r.saved(["a.rs"]); await tick();
    now += 1000; r.changed("/p", ["a.rs"]); await tick();
    expect(ran).toEqual([["a.rs"]]);
    now += 6000; r.changed("/p", ["a.rs"]); await tick();
    expect(ran).toHaveLength(2);
  });

  it("uma corrida que escreve no projecto não se repete sem fim, mesmo com o aviso atrasado", async () => {
    const inside = await make({ during: (r) => r.changed("/p", ["snap.txt"]) });
    inside.r.setWatch(true); inside.r.changed("/p", ["a.rs"]); await tick(); await tick();
    expect(inside.ran).toEqual([["a.rs"], ["snap.txt"]]);
    const late = await make();
    late.r.setWatch(true); late.r.changed("/p", ["a.rs"]); await tick();
    for (let i = 0; i < 5; i++) { now += 500; late.r.changed("/p", ["snap.txt"]); await tick(); }
    expect(late.ran.length).toBeLessThanOrEqual(3);
    // mais tarde, a mesma mudança vinda de fora volta a contar
    const n = late.ran.length; now += 10_000; late.r.changed("/p", ["snap.txt"]); await tick();
    expect(late.ran).toHaveLength(n + 1);
  });

  it("o que muda a meio de uma volta espera, e nenhum runner da volta fica por correr", async () => {
    let once = true;
    const { r, ran, who } = await make({ runners: [cargo("a"), cargo("b")], during: (r) => { if (once) { once = false; r.changed("/p", ["b/y.rs"]); } } });
    r.setWatch(true); r.changed("/p", ["a/x.rs", "b/x.rs"]); await tick(); await tick();
    expect(who).toEqual(["cargo:a", "cargo:b", "cargo:b"]);
    expect(ran[2]).toEqual(["b/y.rs"]);
  });
});

describe("ligação: o pane com os runners reais", () => {
  it("descobre primeiro, depois mostra os runners (e porque um não está disponível)", async () => {
    store().layoutStore.pane = "test";
    store().RP.test();
    await vi.waitFor(() => expect(pane().querySelector('[data-action="runner-all"][data-on="cargo:."]')).toBeTruthy());
    expect(ipc[0][0]).toBe("list_tests");
    expect(pane().textContent).toContain("mvn not installed");
    expect(pane().querySelector('[data-action="runner-all"][data-on="maven:java"]')).toBeNull();
    expect(pane().textContent).toContain("Tests in the code");
    expect(pane().textContent).toContain("No runs kept yet");
  });

  it("corre um runner: resultados por suite, a falha aberta, o Co-Dev e os cartões; acende a lista", async () => {
    store().layoutStore.pane = "test";
    store().RP.test();
    await vi.waitFor(() => expect(pane().querySelector('[data-action="runner-all"][data-on="cargo:."]')).toBeTruthy());
    click(pane().querySelector('[data-action="runner-all"][data-on="cargo:."]')!);
    await vi.waitFor(() => expect(pane().querySelectorAll(".tr-case")).toHaveLength(2));
    expect(ipc).toContainEqual(["test_run", { root: "/proj", runner: "cargo:.", scope: { kind: "all" } }]);
    expect(pane().querySelector(".tr-sum")!.textContent).toContain("1 failed");
    await vi.waitFor(() => expect(pane().querySelector(".tr-cards")!.textContent).toContain("50%"));
    expect(document.getElementById("st-tests")!.textContent).toBe("✓ 0 ✗ 1"); // a lista descoberta acendeu
    click(pane().querySelector('[data-action="case-select"][data-on="cargo:.|cargo:lib::tests::subs"]')!);
    expect(pane().querySelector(".tr-msg")!.textContent).toBe("assertion failed: 1 == 2");
    click(pane().querySelector('[data-action="ask-failure"][data-on="fix|cargo:.|cargo:lib::tests::subs"]')!);
    expect(asked[0]).toMatchObject({ intent: "fix", send: true });
    click(pane().querySelector('[data-action="runner-changed"][data-on="cargo:."]')!);
    await vi.waitFor(() => expect(ipc).toContainEqual(["test_run", { root: "/proj", runner: "cargo:.", scope: { kind: "changed", files: [] } }]));
  });

  it("«Watch» corre os afectados de cada gravação", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      store().layoutStore.pane = "test";
      store().RP.test();
      await vi.waitFor(() => expect(pane().querySelector('[data-action="watch"]')).toBeTruthy());
      const box = pane().querySelector<HTMLInputElement>('[data-action="watch"]')!;
      box.checked = true;
      box.dispatchEvent(new window.Event("change", { bubbles: true }));
      document.dispatchEvent(new CustomEvent("dx:saved", { detail: { root: "/proj", files: ["src/lib.rs"] } }));
      vi.advanceTimersByTime(500);
      await vi.waitFor(() => expect(ipc).toContainEqual(["test_run", { root: "/proj", runner: "cargo:.", scope: { kind: "changed", files: ["src/lib.rs"] } }]));
    } finally {
      vi.useRealTimers();
    }
  });

  it("sem o comando dos runners (backend antigo), o pane fica exactamente como antes", async () => {
    w.__TAURI__.core.invoke = async (cmd: string, args: Record<string, unknown>) => {
      ipc.push([cmd, args]);
      if (cmd === "list_tests") return [];
      throw new Error("comando inesperado: " + cmd);
    };
    store().layoutStore.pane = "test";
    store().RP.test();
    await vi.waitFor(() => expect(ipc.some(([c]) => c === "test_runners")).toBe(true));
    await Promise.resolve();
    expect(pane().textContent).not.toContain("Runners");
    expect(pane().textContent).toMatch(/No Rust, Go or Python tests found/);
  });
});
