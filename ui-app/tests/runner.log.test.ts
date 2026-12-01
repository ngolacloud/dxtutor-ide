// O «Run log» do RUN (R3): as linhas limpas, o serviço, o nível, os filtros, o modo debug, o runner a alimentá-lo
// (terminal e `logs -f` de cada serviço) e a vista incremental.
import { expect, test } from "vitest";
import { append, auditedCommand, emptyBuffer, levelOf, makeSplitter, passes, runEnv, splitService, stripAnsi, type LogLine } from "../src/features/runner/domain/log";
import { makeRunLog } from "../src/features/runner/application/run-log";
import { makeRunner } from "../src/features/runner/application/runner";
import type { RunnerDeps } from "../src/features/runner/application/ports";
import { linkify, mountRunLog, MAX_DOM_LINES } from "../src/features/runner/ui/log-view";
import { translator } from "../src/app/i18n";
import { RUN_MESSAGES } from "../src/features/runner/ui/messages";

const t = translator(RUN_MESSAGES);

test("chunks become clean lines: colours, titles, \\r\\n and a progress bar that rewrites itself", () => {
  const sp = makeSplitter();
  expect(sp.push("\u001b[32mINFO\u001b[0m start")).toEqual([]);
  expect(sp.push("ed\r\n\u001b]633;A\u0007$ x\nbuild 10%\rbuild 100%\npart")).toEqual(["INFO started", "$ x", "build 100%"]);
  expect(sp.flush()).toEqual(["part"]);
  expect(stripAnsi("\u001b[?25l\u001b[1;31merror\u001b[0m")).toBe("error");
});

test("the level each line states", () => {
  const cases: [string, string | null][] = [
    ['{"level":"warn","msg":"slow"}', "warn"],
    ['{"level":50,"msg":"boom"}', "error"],
    ['{"msg":"x"}', null],
    ["time=1 level=debug msg=x", "debug"],
    ["2026-12-01T10:00:00Z  INFO api: listening on 0.0.0.0:8080", "info"],
    ["2026-12-01 10:00:00 [ERROR] db down", "error"],
    ["WARNING: This is a development server.", "warn"],
    ["ERROR:root:failed", "error"],
    ["thread 'main' panicked at src/main.rs:4:5:", "error"],
    ["Traceback (most recent call last):", "error"],
    ["TypeError: x is not a function", "error"],
    ["error[E0308]: mismatched types", "error"],
    ["warning: unused variable: `x`", "warn"],
    ["npm WARN deprecated x", "warn"],
    [' Container cmp-api-1 Error response from daemon: Conflict. The container name "/cmp-api-1" is already in use', "error"],
    ["[nodemon] watching path(s): *.*", null],
    ["GET /health 200 3ms", null],
    ["the information desk", null],
  ];
  for (const [line, want] of cases) expect(levelOf(line), line).toBe(want);
});

test("services from the Compose prefix (only in Compose/Delonix output), continuations inherit the level", () => {
  expect(splitService("api-1  | listening")).toEqual({ service: "api", text: "listening" });
  expect(splitService("web_db_1 | ready")).toEqual({ service: "web_db", text: "ready" });
  expect(splitService("no prefix here")).toBeNull();
  const b = emptyBuffer();
  append(b, "a | b"); // não é um Compose: o texto fica
  expect(b.lines[0]).toMatchObject({ service: null, text: "a | b" });
  append(b, "api-1  | Traceback (most recent call last):", { prefixed: true });
  append(b, 'api-1  |   File "app.py", line 3, in <module>', { prefixed: true });
  append(b, "db-1  | ready to accept connections", { prefixed: true });
  append(b, "    at x (y.js:1:2)", { service: "db" });
  expect(b.lines.slice(1).map((l) => [l.service, l.level])).toEqual([["api", "error"], ["api", "error"], ["db", null], ["db", null]]);
  expect(b.services).toEqual(["api", "db"]);
  expect(b.counts).toEqual({ error: 2, warn: 0, info: 3, debug: 0 });
  append(b, "fatal: could not connect", { err: true });
  expect(b.lines.at(-1)!.level).toBe("error");
});

test("filters by level, service and text; levelless lines count as info", () => {
  const l = (level: LogLine["level"], service: string | null, text = "x"): LogLine => ({ seq: 1, level, service, text, err: false });
  expect(passes(l(null, null), { levels: ["info"], services: [], query: "" })).toBe(true);
  expect(passes(l("debug", null), { levels: ["error", "warn"], services: [], query: "" })).toBe(false);
  expect(passes(l("error", "api"), { levels: [], services: ["db"], query: "" })).toBe(false);
  expect(passes(l("error", null), { levels: [], services: ["db"], query: "" })).toBe(false);
  expect(passes(l("info", null, "Listening ON"), { levels: [], services: [], query: "listening" })).toBe(true);
});

test("the debug mode adds the variables on top and the audit says so", () => {
  expect(runEnv({ RUST_LOG: "info", A: "1" }, false)).toEqual({ RUST_LOG: "info", A: "1" });
  expect(runEnv({ RUST_LOG: "info", A: "1" }, true)).toMatchObject({ RUST_LOG: "debug", A: "1", NODE_ENV: "development", DEBUG: "*" });
  expect(auditedCommand("make dev", false)).toBe("make dev");
  expect(auditedCommand("make dev", true)).toBe("RUST_LOG=debug RUST_BACKTRACE=1 NODE_ENV=development LOG_LEVEL=debug DEBUG='*' PYTHONUNBUFFERED=1 make dev");
});

test("the buffer keeps the last lines and says how many left", () => {
  const b = emptyBuffer();
  for (let i = 0; i < 10005; i++) append(b, `line ${i}`);
  expect(b.lines.length).toBe(10000);
  expect(b.dropped).toBe(5);
  expect(b.lines[0].text).toBe("line 5");
  expect(b.counts.info).toBe(10000);
});

/* ───── o runner a alimentar o registo ───── */
const compose = {
  id: "compose:docker:compose.yaml", kind: "compose", label: "Docker Compose", detail: null, cwd: "apps/x", command: "docker compose up -d",
  stop: "docker compose down", detached: true, engine: "docker", services: ["api", "db"],
  logs: [{ service: "api", command: "docker compose logs -f api" }, { service: "db", command: "docker compose logs -f db" }],
  env: {}, ports: [], needsDevcontainer: false, missing: null, definedBy: null, fingerprint: "fp",
};
function rig(config: Record<string, unknown>) {
  const tasks: { line: string; env: Record<string, string>; onData?: (d: string) => void; finish: (c: number) => void }[] = [];
  const procs: { line: string; id: string; emit: (t: string, e?: boolean) => void; finish: (c: number) => void }[] = [], killed: string[] = [], audits: { command: string }[] = [];
  const mem = { dev: false };
  const log = makeRunLog();
  const deps: RunnerDeps = {
    plan: { available: () => true, plan: async () => ({ configs: [config] }) },
    devcontainer: { up: async () => ({ ok: true, ran: "", stderr: "" }) },
    terminal: {
      runTask: (line, o) => new Promise<number>((finish) => tasks.push({ line, env: o.env, onData: o.onData, finish })),
      stopTask: async () => { tasks.filter((x) => x.line === config.command).forEach((x) => x.finish(130)); return true; },
      focusTask: () => true,
      log: () => {},
    },
    workspace: { root: () => "/w", flush: async () => {} },
    picker: { choose: async (_t, items) => items[0]?.id ?? null },
    human: { approve: async () => ({ approved: true, reason: "", decidedAt: 1 }) },
    audit: { record: async (_r, e) => { audits.push(e); } },
    memory: { choice: () => null, setChoice: () => {}, trusted: () => [], setTrusted: () => {}, dev: () => mem.dev, setDev: (_r, on) => { mem.dev = on; } },
    notifier: { toast: () => {} },
    copy: (k, p) => t(k as keyof typeof RUN_MESSAGES.en, p),
    log,
    procs: {
      stream: (line, o) => new Promise<number>((finish) => { const id = `p${procs.length + 1}`; o.onId?.(id); procs.push({ line, id, emit: o.line, finish }); }),
      kill: async (id) => { killed.push(id); return true; },
    },
    reveal: () => {},
  };
  return { runner: makeRunner(deps), tasks, procs, killed, audits, mem, log };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("the task's output goes to the log; a detached stack then follows each service's logs, which Stop kills", async () => {
  const r = rig(compose);
  await r.runner.run();
  expect(r.log.state()).toMatchObject({ label: "Docker Compose", cwd: "/w/apps/x", status: "starting", prefixed: true });
  r.tasks[0].onData!(" Container x-db-1  Started\r\n");
  expect(r.log.state().status).toBe("running");
  r.tasks[0].finish(0);
  await tick();
  expect(r.log.state().status).toBe("up");
  expect(r.procs.map((p) => p.line)).toEqual(["cd '/w/apps/x' && docker compose logs -f api", "cd '/w/apps/x' && docker compose logs -f db"]);
  r.procs[0].emit("api-1  | 2026-12-01 ERROR boom at src/main.rs:4:5");
  r.procs[1].emit("db-1  | ready");
  expect(r.log.state().buffer.lines.map((l) => [l.service, l.level, l.text])).toEqual([
    [null, null, " Container x-db-1  Started"],
    ["api", "error", "2026-12-01 ERROR boom at src/main.rs:4:5"],
    ["db", null, "ready"],
  ]);
  const stopping = r.runner.stop();
  await tick();
  expect(r.killed).toEqual(["p1", "p2"]);
  expect(r.log.state().status).toBe("stopped");
  r.tasks[1].onData!("Container x-db-1  Removed\n");
  r.tasks[1].finish(0);
  await stopping;
  expect(r.log.state().buffer.lines.at(-1)!.text).toBe("Container x-db-1  Removed");
});

test("the debug toggle remembers, restarts what runs with the variables and audits them", async () => {
  const dev = { ...compose, id: "make:dev", kind: "make", label: "make dev", command: "make dev", stop: null, detached: false, logs: [], cwd: "." };
  const r = rig(dev);
  await r.runner.run();
  expect(r.tasks[0].env.RUST_LOG).toBeUndefined();
  await r.runner.toggleDev();
  expect(r.mem.dev).toBe(true);
  expect(r.log.state().dev).toBe(true);
  expect(r.tasks).toHaveLength(2);
  expect(r.tasks[1].env).toMatchObject({ RUST_LOG: "debug", NODE_ENV: "development", DEBUG: "*" });
  expect(r.audits[1].command).toMatch(/^RUST_LOG=debug .* make dev$/);
  // a saída da corrida antiga já não entra no registo da nova
  r.tasks[0].onData?.("old line\n");
  expect(r.log.state().buffer.lines).toEqual([]);
});

/* ───── a vista ───── */
test("links become actions; the body grows by appending and redraws only when the filters change", () => {
  expect(linkify("at src/a.rs:4:5 and <b>", t)).toBe('at <span class="rl-a" data-action="runlog:open" data-on="src/a.rs|4|5" title="Open src/a.rs">src/a.rs:4:5</span> and &lt;b&gt;');
  const pc = document.createElement("div");
  const v = mountRunLog(pc, t);
  const log = makeRunLog();
  v.draw(log.state());
  expect(pc.querySelector("[data-rl-foot]")!.textContent).toMatch(/Nothing has run yet/);
  log.begin({ label: "make dev", cwd: "/w", dev: false, prefixed: false });
  log.chunk("INFO one\nWARN two\n");
  v.draw(log.state());
  const body = pc.querySelector("[data-rl-body]")!;
  const first = body.firstElementChild;
  expect(body.childElementCount).toBe(2);
  log.chunk("ERROR three\n");
  v.draw(log.state());
  expect(body.childElementCount).toBe(3);
  expect(body.firstElementChild).toBe(first); // acrescentou; não redesenhou
  expect(body.lastElementChild!.className).toBe("rl-l lv-error");
  const input = pc.querySelector<HTMLInputElement>(".rl-q")!;
  log.toggleLevel("error");
  v.draw(log.state());
  expect(body.childElementCount).toBe(1);
  expect(pc.querySelector(".rl-q")).toBe(input); // o campo do filtro nunca é redesenhado
  expect(pc.querySelector('.rl-chip.lv-error')!.className).toContain("on");
  log.resetFilter();
  for (let i = 0; i < MAX_DOM_LINES + 50; i++) log.line(`x ${i}`);
  v.draw(log.state());
  expect(body.childElementCount).toBe(MAX_DOM_LINES);
  expect(pc.querySelector(".rl-status")!.textContent).toContain("make dev");
});
