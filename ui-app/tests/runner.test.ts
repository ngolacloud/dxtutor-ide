// O RUN (R2): o domínio (ler o plano do backend, a escolha) e o caso de uso com fakes (perguntar da 1.ª vez,
// aprovar uma vez por impressão digital, auditar antes de correr, o devcontainer, parar um destacado).
import { expect, test } from "vitest";
import { absCwd, chooseConfig, excerptLines, isTrusted, ordered, parsePlan, taskLabel, trust } from "../src/features/runner/domain/plan";
import { makeRunner } from "../src/features/runner/application/runner";
import type { RunnerDeps } from "../src/features/runner/application/ports";
import { translator } from "../src/app/i18n";
import { RUN_MESSAGES } from "../src/features/runner/ui/messages";
import { makeRunLog } from "../src/features/runner/application/run-log";

const cfg = (id: string, extra: Record<string, unknown> = {}) => ({
  id, kind: "make", label: `make ${id}`, detail: null, cwd: ".", command: `make ${id}`, stop: null, detached: false, engine: null,
  services: [], logs: [], env: {}, ports: [], needsDevcontainer: false, missing: null,
  definedBy: { file: "Makefile", excerpt: `${id}:\n\tcargo run` }, fingerprint: `fp-${id}`, ...extra,
});
const compose = cfg("compose:docker:compose.yaml", {
  kind: "compose", label: "Docker Compose", command: "docker compose -f compose.yaml up --build -d", stop: "docker compose -f compose.yaml down",
  detached: true, services: ["api", "db"], logs: [{ service: "api", command: "docker compose logs -f api" }], ports: [8080], fingerprint: "fp-compose",
});

test("the plan is read carefully: broken configs leave, unknown ids are dropped", () => {
  const p = parsePlan({ configs: [cfg("dev"), { id: "x" }, compose, { ...cfg("y"), kind: "rocket" }, { ...cfg("z"), ports: [0, 80, 70000, "9"] }], pinned: "nope", recommended: "dev", notes: ["run.json: bad"] })!;
  expect(p.configs.map((c) => c.id)).toEqual(["dev", "compose:docker:compose.yaml", "z"]);
  expect(p.pinned).toBeNull();
  expect(p.recommended).toBe("dev");
  expect(p.notes).toEqual(["run.json: bad"]);
  expect(p.configs[1].logs).toEqual([{ service: "api", command: "docker compose logs -f api" }]);
  expect(p.configs[2].ports).toEqual([80]);
  expect(parsePlan(null)).toBeNull();
  expect(parsePlan({ configs: "no" })).toBeNull();
});

test("the choice: the person's › the team's › the only one › ask (recommended first)", () => {
  const p = parsePlan({ configs: [cfg("dev"), compose, cfg("up")], pinned: "up", recommended: "compose:docker:compose.yaml", notes: [] })!;
  expect(chooseConfig(p, "dev")).toEqual({ config: p.configs[0] });
  expect(chooseConfig(p, "gone")).toEqual({ config: p.configs[2] });
  const q = { ...p, pinned: null };
  expect("ask" in chooseConfig(q, null) && chooseConfig(q, null)).toEqual({ ask: [p.configs[1], p.configs[0], p.configs[2]] });
  expect(chooseConfig({ ...q, configs: [p.configs[0]] }, null)).toEqual({ config: p.configs[0] });
  expect(chooseConfig({ ...q, configs: [] }, null)).toEqual({ none: true });
  expect(ordered({ ...q, recommended: null }).map((c) => c.id)).toEqual(["dev", "compose:docker:compose.yaml", "up"]);
});

test("paths, labels, excerpts and trust", () => {
  expect(absCwd("/w/", ".")).toBe("/w");
  expect(absCwd("/w", "./apps/web/")).toBe("/w/apps/web");
  expect(absCwd("/w", "../x")).toBe("/w");
  expect(taskLabel(parsePlan({ configs: [compose] })!.configs[0])).toBe("RUN · Docker Compose");
  expect(excerptLines("a\nb\nc\n\n", 2)).toEqual(["a", "b", "… (1 more)"]);
  const c = parsePlan({ configs: [cfg("dev")] })!.configs[0];
  expect(isTrusted([], c)).toBe(false);
  expect(trust(["x", "fp-dev"], c)).toEqual(["fp-dev", "x"]);
});

interface Task { line: string; label: string; cwd: string; env: Record<string, string>; onData?: (d: string) => void; finish: (code: number) => void }
interface Proc { line: string; id: string; emit: (text: string, err?: boolean) => void; finish: (code: number) => void }
function rig(plan: unknown, o: { approve?: boolean; auditFails?: boolean; upOk?: boolean; pick?: string | null } = {}) {
  const tasks: Task[] = [], toasts: string[] = [], logs: string[] = [], audits: unknown[] = [], approvals: unknown[] = [], picks: string[][] = [], stopped: string[] = [], focused: string[] = [];
  const mem = { choice: null as string | null, trusted: [] as string[], dev: false };
  const procs: Proc[] = [], killed: string[] = [];
  let reveals = 0;
  const log = makeRunLog();
  let ups = 0;
  const t = translator(RUN_MESSAGES);
  const deps: RunnerDeps = {
    plan: { available: () => true, plan: async () => plan },
    devcontainer: { up: async () => { ups++; return o.upOk === false ? { ok: false, ran: "docker run …", stderr: "no image\nboom" } : { ok: true, ran: "", stderr: "" }; } },
    terminal: {
      runTask: (line, x) => new Promise<number>((finish) => tasks.push({ line, ...x, finish })),
      stopTask: async (label) => { stopped.push(label); const k = tasks.find((x) => x.label === label); k?.finish(130); return !!k; },
      focusTask: (label) => { focused.push(label); return tasks.some((x) => x.label === label); },
      log: (text) => logs.push(text),
    },
    workspace: { root: () => "/w", flush: async () => {} },
    picker: { choose: async (_t, items) => { picks.push(items.map((i) => i.label)); return o.pick === undefined ? items[0]?.id ?? null : o.pick; } },
    human: { approve: async (r) => { approvals.push(r); return { approved: o.approve !== false, reason: "", decidedAt: 1 }; } },
    audit: { record: async (_root, e) => { if (o.auditFails) throw new Error("no db"); audits.push(e); } },
    memory: {
      choice: () => mem.choice, setChoice: (_r, id) => { mem.choice = id; },
      trusted: () => mem.trusted, setTrusted: (_r, f) => { mem.trusted = f; },
      dev: () => mem.dev, setDev: (_r, on) => { mem.dev = on; },
    },
    log,
    procs: {
      stream: (line, o) => new Promise<number>((finish) => { const id = `p${procs.length + 1}`; o.onId?.(id); procs.push({ line, id, emit: o.line, finish }); }),
      kill: async (id) => { killed.push(id); procs.find((x) => x.id === id)?.finish(143); return true; },
    },
    reveal: () => { reveals++; },
    notifier: { toast: (m) => toasts.push(m) },
    copy: (k, p) => t(k as keyof typeof RUN_MESSAGES.en, p),
  };
  return { runner: makeRunner(deps), tasks, toasts, logs, audits, approvals, picks, stopped, focused, mem, ups: () => ups, log, procs, killed, reveals: () => reveals };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("the first RUN asks which one, remembers it, asks for approval once and audits every start", async () => {
  const r = rig({ configs: [cfg("dev"), compose], recommended: "compose:docker:compose.yaml", notes: ["run.json: configs[0] ignored"] }, { pick: "dev" });
  await r.runner.run();
  expect(r.picks).toEqual([["Docker Compose · recommended", "make dev"]]);
  expect(r.mem.choice).toBe("dev");
  expect(r.approvals).toEqual([{ title: "Run the project: make dev", command: "make dev", scope: "folder /w", list: { heading: "Defined in Makefile", items: ["dev:", "\tcargo run"], note: expect.any(String) } }]);
  expect(r.audits).toEqual([{ action: "run.start", command: "make dev", scope: "folder /w", approved: true, reason: undefined, outcome: "sent", decidedAt: 1 }]);
  expect(r.tasks.map((x) => [x.line, x.label, x.cwd])).toEqual([["make dev", "RUN · make dev", "/w"]]);
  expect(r.logs[0]).toBe("run.json: configs[0] ignored");
  expect(r.runner.running()?.config.id).toBe("dev");

  // Outra vez enquanto corre: mostra o terminal, não arranca outro servidor.
  await r.runner.run();
  expect(r.focused).toEqual(["RUN · make dev"]);
  expect(r.tasks).toHaveLength(1);

  // Saiu: o RUN seguinte já não pergunta nem pede aprovação (a mesma impressão digital), mas audita.
  r.tasks[0].finish(2);
  await tick();
  expect(r.runner.running()).toBeNull();
  expect(r.toasts.at(-1)).toBe("make dev exited with code 2.");
  await r.runner.run();
  expect(r.picks).toHaveLength(1);
  expect(r.approvals).toHaveLength(1);
  expect(r.audits).toHaveLength(2);
  expect(r.tasks).toHaveLength(2);
});

test("a changed definition asks again; a refusal is audited and nothing runs", async () => {
  const r = rig({ configs: [cfg("dev")] }, { approve: false });
  r.mem.trusted = ["fp-old"];
  await r.runner.run();
  expect(r.approvals).toHaveLength(1);
  expect(r.audits).toEqual([expect.objectContaining({ approved: false, outcome: undefined })]);
  expect(r.tasks).toHaveLength(0);
  expect(r.mem.trusted).toEqual(["fp-old"]);
});

test("without the audit log nothing runs; a missing tool says what to install", async () => {
  const a = rig({ configs: [cfg("dev")] }, { auditFails: true });
  await a.runner.run();
  expect(a.tasks).toHaveLength(0);
  expect(a.toasts[0]).toMatch(/audit log could not record it \(no db\)/);

  const m = rig({ configs: [cfg("dev", { missing: { tool: "make", hint: "apt install make" } })] });
  await m.runner.run();
  expect(m.toasts).toEqual(["RUN needs make: apt install make"]);
  expect(m.approvals).toHaveLength(0);
  expect(m.tasks).toHaveLength(0);
});

test("a detached stack stays up; Stop sends Ctrl+C and runs its stop command", async () => {
  const r = rig({ configs: [compose] });
  await r.runner.run();
  r.tasks[0].finish(0);
  await tick();
  expect(r.toasts.at(-1)).toBe("Docker Compose is up (Shift+F5 stops it).");
  expect(r.runner.running()?.config.id).toBe("compose:docker:compose.yaml");
  const stopping = r.runner.stop();
  await tick();
  expect(r.stopped).toEqual(["RUN · Docker Compose"]);
  expect(r.tasks[1]).toMatchObject({ line: "docker compose -f compose.yaml down", label: "RUN · Docker Compose · stop", cwd: "/w" });
  r.tasks[1].finish(0);
  expect(await stopping).toBe(true);
  expect(r.runner.running()).toBeNull();
  expect(await r.runner.stop()).toBe(false);
});

test("choosing another configuration stops the one running first", async () => {
  const r = rig({ configs: [cfg("dev"), cfg("serve")] }, { pick: "dev" });
  await r.runner.run();
  r.mem.choice = "serve";
  await r.runner.run();
  expect(r.stopped).toEqual(["RUN · make dev"]);
  expect(r.tasks.map((x) => x.label)).toEqual(["RUN · make dev", "RUN · make serve"]);
  expect(r.runner.running()?.config.id).toBe("serve");
});

test("the devcontainer comes up first; when it fails nothing runs", async () => {
  const dc = cfg("devcontainer:make:dev", { kind: "devcontainer", label: "make dev — in the devcontainer", command: "'docker' exec -it -w '/work' s sh -lc 'make dev'", needsDevcontainer: true });
  const ok = rig({ configs: [dc] });
  await ok.runner.run();
  expect(ok.ups()).toBe(1);
  expect(ok.tasks).toHaveLength(1);

  const bad = rig({ configs: [dc] }, { upOk: false });
  await bad.runner.run();
  expect(bad.tasks).toHaveLength(0);
  expect(bad.toasts.at(-1)).toBe("The devcontainer did not start: boom");
});

test("Select Configuration always asks, remembers and runs; an empty folder says how to describe it", async () => {
  const r = rig({ configs: [cfg("dev"), cfg("serve")], pinned: "dev" }, { pick: "serve" });
  await r.runner.select();
  expect(r.mem.choice).toBe("serve");
  expect(r.tasks.map((x) => x.line)).toEqual(["make serve"]);

  const e = rig({ configs: [] });
  await e.runner.run();
  expect(e.toasts[0]).toMatch(/\.dxtutor\/run\.json/);
});

test("R4: the last run of the folder stays for the Services card and the status bar, even after it exits", async () => {
  const { summarize, statusItem } = await import("../src/features/runner/domain/summary");
  const r = rig({ configs: [compose] });
  expect(r.runner.last()).toBeNull();
  await r.runner.run();
  r.tasks[0].onData?.("api  | ERROR boom at src/main.rs:4:5\ndb   | WARN slow query\napi  | INFO tick\n");
  const last = r.runner.last()!;
  const s = summarize(last.config, r.log.state());
  expect(s).toMatchObject({ label: "Docker Compose", status: "running", live: true, errors: 1, warnings: 1, ports: [8080], cwd: "." });
  expect(s.services).toEqual([{ name: "api", errors: 1, warnings: 0 }, { name: "db", errors: 0, warnings: 1 }]);
  expect(statusItem(s)).toEqual({ kind: "live", label: "Docker Compose", code: null });

  r.tasks[0].finish(1);
  await tick();
  expect(r.runner.running()).toBeNull();
  const after = summarize(r.runner.last()!.config, r.log.state());
  expect(after).toMatchObject({ status: "exited", code: 1, live: false });
  expect(statusItem(after)).toEqual({ kind: "failed", label: "Docker Compose", code: 1 });
  expect(statusItem({ ...after, code: 130 }).kind).toBe("idle");
  expect(statusItem(null).kind).toBe("idle");
});
