// Agentes externos: o domínio (estado, idade, ordem, comando mostrado), o caso de uso com fakes (aprovar e auditar
// antes de lançar, a worktree nova, a recusa, a auditoria em falta, a saída e o fim do PTY, limpar a worktree) e a
// faixa (só aparece com alguma coisa para mostrar; no browser, nada).
import { expect, test } from "vitest";
import { age, isActivity, ordered, QUIET_AFTER_MS, startCommand, statusOf, terminalId, type AgentCli, type AgentRun } from "../src/features/agents/domain/agents";
import { makeAgents, type CreatingPort } from "../src/features/agents/application/agents-service";
import type { AgentsBackend, Removal, WorktreeInfo, WorktreePlan } from "../src/features/agents/application/ports";
import { baseRefs } from "../src/features/worktrees/domain/bases";
import { renderStrip } from "../src/features/agents/ui/strip-view";
import { translator } from "../src/app/i18n";
import { AGENTS_MESSAGES } from "../src/features/agents/ui/messages";
import { bootApp } from "./harness";

const t = translator(AGENTS_MESSAGES);
const run = (o: Partial<AgentRun> = {}): AgentRun => ({
  id: "agent-claude-code-1", agent: "claude-code", label: "Claude Code", cwd: "/p", worktree: null,
  startedAt: 0, lastOutputAt: 0, exitedAt: null, code: null, ...o,
});

test("the status follows the terminal: output, silence, exit code", () => {
  expect(statusOf(run({ lastOutputAt: 1000 }), 1000 + QUIET_AFTER_MS - 1)).toBe("working");
  expect(statusOf(run({ lastOutputAt: 1000 }), 1000 + QUIET_AFTER_MS)).toBe("quiet");
  expect(statusOf(run({ exitedAt: 5, code: 0 }), 9)).toBe("done");
  expect(statusOf(run({ exitedAt: 5, code: 130 }), 9)).toBe("done");
  expect(statusOf(run({ exitedAt: 5, code: 1 }), 9)).toBe("failed");
  expect([age(0, 12_000), age(0, 4 * 60_000), age(0, 3 * 3_600_000), age(0, 72 * 3_600_000)]).toEqual(["12s", "4m", "3h", "3d"]);
  expect(age(10, 0)).toBe("0s");
  const a = run({ id: "a", startedAt: 1 }), b = run({ id: "b", startedAt: 2 }), c = run({ id: "c", startedAt: 3, exitedAt: 4, code: 0 });
  expect(ordered([a, c, b]).map((r) => r.id)).toEqual(["b", "a", "c"]);
  expect(terminalId("aider", 2)).toBe("agent-aider-2");
});

test("only real text counts as activity, and the command shown is the one that runs", () => {
  expect(isActivity("\x1b[?25l\x1b[2K\r")).toBe(false);
  expect(isActivity("\x1b]0;title\x07")).toBe(false);
  expect(isActivity("\x1b[32m✓ done\x1b[0m")).toBe(true);
  const cli: AgentCli = { id: "claude-code", label: "Claude Code", program: "claude", found: "/home/u/.local/bin/claude", install: "npm i" };
  expect(startCommand(cli, "/w/my repo", null)).toBe("cd '/w/my repo' && /home/u/.local/bin/claude");
  expect(startCommand(cli, "/w/r", "git worktree add -b agent/claude-code-1 -- /d abc")).toBe("git worktree add -b agent/claude-code-1 -- /d abc\ncd /w/r && /home/u/.local/bin/claude");
});

/* ───── o caso de uso, com fakes ───── */
const CLIS: AgentCli[] = [
  { id: "claude-code", label: "Claude Code", program: "claude", found: "/bin/claude", install: "npm i -g x", login: [] },
  { id: "codex-cli", label: "Codex CLI", program: "codex", found: "/bin/codex", install: "npm i -g c", login: ["login"] },
  { id: "opencode", label: "OpenCode", program: "opencode", found: "/bin/opencode", install: "npm i -g o" },
  { id: "aider", label: "Aider", program: "aider", found: null, install: "pip install aider" },
];
function world(o: { approve?: boolean; auditFails?: boolean; plan?: Partial<WorktreePlan>; removal?: Partial<Removal>; listAnswer?: unknown; created?: Partial<WorktreeInfo>; failCreate?: number; creating?: CreatingPort } = {}) {
  let failures = o.failCreate ?? 0;
  const log: string[] = [];
  const froms: (string | null | undefined)[] = [];
  const lists: unknown[] = [];
  const toasts: string[] = [];
  const audits: Record<string, unknown>[] = [];
  let onData: (id: string, d: string) => void = () => {};
  let onExit: (id: string, c: number) => void = () => {};
  let clock = 1000;
  const backend: AgentsBackend = {
    available: () => true,
    detect: async () => CLIS,
    spawn: async (r) => { log.push(`spawn ${r.id} ${r.agent} ${r.cwd}${r.login !== undefined ? ` login=${r.login}` : ""}`); return "/bin/claude"; },
    worktreePlan: async (_root, agent, from) => (froms.push(from), { available: true, reason: null, key: `${agent}-1`, branch: `agent/${agent}-1`, path: `/data/${agent}-1`, exists: false, newBranch: true, command: "git worktree add -b agent/claude-code-1 -- /data/claude-code-1 abc", ...o.plan }),
    worktreeCreate: async (_root, key, command, from) => { froms.push(from); log.push(`create ${key} ${command}`); if (failures > 0) { failures--; throw new Error("cannot lock ref"); } return { key, path: `/data/${key}`, branch: `agent/${key}`, dirty: [], prunable: false, ...o.created }; },
    worktrees: async () => ("listAnswer" in o ? (o.listAnswer as never) : [{ key: "claude-code-9", path: "/data/claude-code-9", branch: "agent/claude-code-9", dirty: [], prunable: false }]),
    worktreeRemove: async (_root, key, command) => { log.push(command ? `remove ${key}` : `plan-remove ${key}`); return { key, path: "/d", branch: null, command: "git worktree remove -- /d", removed: !!command, dirty: [], ...o.removal }; },
  };
  const agents = makeAgents({
    backend,
    pty: {
      write: async () => {}, resize: async () => {},
      kill: async (id) => { log.push(`kill ${id}`); return true; },
      onData: (cb) => { onData = cb; }, onExit: (cb) => { onExit = cb; },
    },
    human: { approve: async (r) => { lists.push(r.list); log.push(`approve ${r.title} | ${r.command} | ${r.scope}`); return { approved: o.approve ?? true, reason: "", decidedAt: 7 }; } },
    audit: { record: async (_root, e) => { if (o.auditFails) throw new Error("db down"); audits.push(e); log.push(`audit ${e.action} ${e.approved}${e.outcome ? " " + e.outcome : ""}`); } },
    workspace: { root: () => "/w/repo" },
    notifier: { toast: (s) => toasts.push(s) },
    copy: (k, p) => t(k as keyof typeof AGENTS_MESSAGES.en, p),
    now: () => clock,
    ...(o.creating ? { creating: o.creating } : {}),
  });
  return { agents, log, toasts, audits, froms, lists, data: (id: string, d: string) => onData(id, d), exit: (id: string, c: number) => onExit(id, c), tick: (ms: number) => { clock += ms; } };
}

test("starting in the open folder asks with the exact command, audits first, then spawns", async () => {
  const w = world();
  const r = await w.agents.start("claude-code", { worktree: false });
  expect(r?.cwd).toBe("/w/repo");
  expect(w.log).toEqual([
    "approve Start Claude Code | cd /w/repo && /bin/claude | folder /w/repo",
    "audit agents.start true",
    "spawn agent-claude-code-1 claude-code /w/repo",
    "audit agents.start true ok",
  ]);
  expect(String(w.audits[0].reason)).toMatch(/outside dxtutor's policy/);
});

test("a worktree start creates the approved worktree and runs there", async () => {
  const w = world();
  const r = await w.agents.start("claude-code", { worktree: true });
  expect(r?.worktree).toEqual({ key: "claude-code-1", branch: "agent/claude-code-1", path: "/data/claude-code-1" });
  expect(w.log[0]).toContain("git worktree add -b agent/claude-code-1 -- /data/claude-code-1 abc\ncd /data/claude-code-1 && /bin/claude");
  expect(w.log[0]).toContain("new branch agent/claude-code-1");
  expect(w.log.slice(1, 4)).toEqual([
    "audit agents.start true",
    "create claude-code-1 git worktree add -b agent/claude-code-1 -- /data/claude-code-1 abc",
    "spawn agent-claude-code-1 claude-code /data/claude-code-1",
  ]);
});

test("refused, unaudited, missing or without a worktree: nothing runs", async () => {
  const refused = world({ approve: false });
  expect(await refused.agents.start("claude-code", { worktree: true })).toBeNull();
  expect(refused.log.filter((l) => /spawn|create/.test(l))).toEqual([]);
  expect(refused.log).toContain("audit agents.start false");

  const noAudit = world({ auditFails: true });
  expect(await noAudit.agents.start("claude-code", { worktree: false })).toBeNull();
  expect(noAudit.log.filter((l) => l.startsWith("spawn"))).toEqual([]);
  expect(noAudit.toasts[0]).toMatch(/audit log/);

  const missing = world();
  expect(await missing.agents.start("aider", { worktree: false })).toBeNull();
  expect(missing.log).toEqual([]);
  expect(missing.toasts[0]).toBe("Aider is not installed. Install it with: pip install aider");

  const bare = world({ plan: { available: false, reason: "not a git repository" } });
  expect(await bare.agents.start("claude-code", { worktree: true })).toBeNull();
  expect(bare.log).toEqual([]);
  expect(bare.toasts[0]).toMatch(/not a git repository/);
});

test("the terminal drives the state: output, silence, exit; a stopped run can be dismissed", async () => {
  const w = world();
  const r = (await w.agents.start("claude-code", { worktree: false }))!;
  let changes = 0;
  w.agents.onChange(() => changes++);
  w.tick(100);
  w.data(r.id, "\x1b[2Khello");
  expect(w.agents.get(r.id)!.lastOutputAt).toBe(1100);
  w.tick(100);
  w.data(r.id, "\x1b[?25h");
  expect(w.agents.get(r.id)!.lastOutputAt).toBe(1100);
  expect(w.agents.backlog(r.id)).toBe("\x1b[2Khello\x1b[?25h");
  w.data("t1", "not ours");
  await w.agents.stop(r.id);
  expect(w.log).toContain(`kill ${r.id}`);
  w.exit(r.id, 1);
  expect(statusOf(w.agents.get(r.id)!, 2000)).toBe("failed");
  expect(changes).toBeGreaterThan(0);
  w.agents.dismiss(r.id);
  expect(w.agents.runs()).toEqual([]);
  expect(w.agents.backlog(r.id)).toBe("");
});

test("a backend that answers no list leaves no leftovers (the browser's fake IPC answers null)", async () => {
  const w = world({ listAnswer: null });
  await w.agents.refreshWorktrees();
  expect(w.agents.leftovers()).toEqual([]);
});

test("cleaning a leftover worktree shows the exact command, never with uncommitted changes", async () => {
  const w = world();
  await w.agents.refreshWorktrees();
  expect(w.agents.leftovers().map((x) => x.key)).toEqual(["claude-code-9"]);
  await w.agents.removeWorktree("claude-code-9");
  expect(w.log).toEqual([
    "plan-remove claude-code-9",
    "approve Remove the agent worktree claude-code-9 | git worktree remove -- /d | folder /w/repo",
    "audit agents.worktree.remove true",
    "remove claude-code-9",
    "audit agents.worktree.remove true ok",
  ]);
  const dirty = world({ removal: { dirty: ["src/a.rs"] } });
  await dirty.agents.removeWorktree("claude-code-9");
  expect(dirty.log).toEqual(["plan-remove claude-code-9"]);
  expect(dirty.toasts[0]).toMatch(/src\/a\.rs/);
});

test("the strip exists only with something to show, above the conversation", () => {
  document.body.innerHTML = `<div id="ag-body"><div id="ag-msgs"></div></div>`;
  renderStrip({ runs: [], leftovers: [], canStart: false, now: 0, t });
  expect(document.getElementById("ag-agents")).toBeNull();
  renderStrip({ runs: [run({ lastOutputAt: 0 }), run({ id: "x", exitedAt: 1, code: 2, worktree: { key: "aider-1", branch: "agent/aider-1", path: "/d" }, label: "Aider" })], leftovers: [{ key: "claude-code-9", path: "/d", branch: "agent/claude-code-9", dirty: [], prunable: false }], canStart: true, now: 1000, t });
  const host = document.getElementById("ag-agents")!;
  expect(host.nextElementSibling?.id).toBe("ag-msgs");
  expect([...host.querySelectorAll(".agx-card")].map((c) => c.className)).toEqual(["agx-card st-working", "agx-card st-failed", "agx-card st-kept"]);
  expect(host.textContent).toContain("Aider · agent/aider-1");
  expect(host.textContent).toContain("exited 2");
  expect([...host.querySelectorAll("[data-action]")].map((b) => b.getAttribute("data-action"))).toEqual(["agents:open", "agents:stop", "agents:open", "agents:dismiss", "agents:clean", "agents:start"]);
  renderStrip({ runs: [], leftovers: [], canStart: false, now: 0, t });
  expect(document.getElementById("ag-agents")).toBeNull();
});

test("in the browser the feature is quiet: no strip, the palette has its commands", async () => {
  const W = await bootApp();
  await import("../src/features/agents/index"); // avalia depois do boot-steps (main.ts), fora da cadeia do harness
  document.dispatchEvent(new Event("dx:workspace"));
  await new Promise((r) => setTimeout(r, 0));
  expect(document.getElementById("ag-agents")).toBeNull();
  const labels = ((W as unknown as { CMD: [string][] }).CMD ?? []).map((c) => c[0]);
  expect(labels).toContain("Agents: Start an Agent…");
});

test("a worktree can start from another branch; the approval lists what the setup brings and leaves out", async () => {
  const w = world({
    plan: {
      from: "feature/base",
      setup: [{ kind: "link", path: "node_modules" }, { kind: "exclude", path: "node_modules" }, { kind: "copy", path: ".env" }],
      skipped: [{ kind: "copy", path: "README.md", reason: "not_ignored" }],
    },
    created: { setup: [{ kind: "copy", path: ".env", outcome: "failed", error: "disk full" }] },
  });
  const r = await w.agents.start("claude-code", { worktree: true, from: "feature/base" });
  expect(r).not.toBeNull();
  expect(w.froms).toEqual(["feature/base", "feature/base"]); // o plano e a criação, o mesmo ponto de partida
  expect(w.lists[0]).toEqual({
    heading: t("setupHeading"),
    items: ["node_modules — a link to the main tree's", ".env — a copy"],
    note: "The new branch starts at feature/base.\nNot done: README.md — git does not ignore it (it comes with the checkout)",
  });
  expect(w.toasts).toContain(t("setupFailed", { paths: ".env (disk full)" }));
  // sem setup nem ponto de partida, o diálogo não leva lista
  const plain = world();
  await plain.agents.start("claude-code", { worktree: true });
  expect(plain.lists[0]).toBeUndefined();
  expect(plain.froms).toEqual([null, null]);
});

test("the starting points: the current branch first, then the others, remotes without HEAD, tags", () => {
  expect(
    baseRefs({
      head: "main",
      branches: [{ name: "main", current: true }, { name: "feature/x" }],
      remoteBranches: [{ remote: "origin", name: "HEAD" }, { remote: "origin", name: "main" }],
      tags: [{ name: "v1.0" }],
    }),
  ).toEqual([
    { ref: "main", kind: "head" },
    { ref: "feature/x", kind: "branch" },
    { ref: "origin/main", kind: "remote" },
    { ref: "v1.0", kind: "tag" },
  ]);
  expect(baseRefs({})).toEqual([]);
});

test("phase 5b: a failed worktree waits for the person — trying again runs the same approved command; cancelling stops", async () => {
  const card: string[] = [];
  const answers = [true];
  const creating: CreatingPort = {
    begin: (_o, key, title) => void card.push(`begin ${key} ${title}`),
    fail: async (_o, key, error) => (card.push(`fail ${key} ${error}`), answers.shift() ?? false),
    finish: (_o, key) => void card.push(`finish ${key}`),
  };
  const w = world({ failCreate: 1, creating });
  const r = await w.agents.start("claude-code", { worktree: true });
  expect(r?.worktree?.key).toBe("claude-code-1");
  expect(w.log.filter((l) => l.startsWith("approve"))).toHaveLength(1);
  expect(w.log.filter((l) => l.startsWith("create"))).toEqual([
    "create claude-code-1 git worktree add -b agent/claude-code-1 -- /data/claude-code-1 abc",
    "create claude-code-1 git worktree add -b agent/claude-code-1 -- /data/claude-code-1 abc",
  ]);
  expect(card).toEqual([
    "begin claude-code-1 Claude Code · agent/claude-code-1",
    "fail claude-code-1 Error: cannot lock ref",
    "begin claude-code-1 Claude Code · agent/claude-code-1",
    "finish claude-code-1",
  ]);
  expect(w.log).toContain("audit agents.start true failed");

  const stop = world({ failCreate: 5, creating });
  expect(await stop.agents.start("claude-code", { worktree: true })).toBeNull();
  expect(stop.log.filter((l) => l.startsWith("spawn"))).toEqual([]);
  expect(stop.toasts.at(-1)).toContain("cannot lock ref");
});

test("ADR-0010 A1: signing in runs the vendor's own program with the catalogue's arguments, approved and audited", async () => {
  const w = world();
  const r = await w.agents.signIn("codex-cli");
  expect(r?.label).toBe("Codex CLI · sign-in");
  expect(w.log).toEqual([
    "approve Sign in to Codex CLI in its own program | cd /w/repo && /bin/codex login | folder /w/repo",
    "audit agents.login true",
    "spawn agent-codex-cli-1 codex-cli /w/repo login=/bin/codex login",
    "audit agents.login true ok",
  ]);
  // the dialog says who signs in and that dxtutor keeps nothing
  expect(JSON.stringify(w.lists[0])).toMatch(/does not read, keep or pass on your account's tokens/);
  expect(String(w.audits[0].reason)).toMatch(/vendor's program/);
  // Claude Code signs in inside its own program (/login): no arguments
  await w.agents.signIn("claude-code");
  expect(w.log).toContain("spawn agent-claude-code-2 claude-code /w/repo login=/bin/claude");
});

test("ADR-0010 A1: no sign-in without the catalogue's line, without approval or without the audit log", async () => {
  const none = world();
  expect(await none.agents.signIn("opencode")).toBeNull();
  expect(none.toasts[0]).toMatch(/cannot open OpenCode's sign-in/);
  expect(await none.agents.signIn("aider")).toBeNull();
  expect(none.log.filter((l) => l.startsWith("spawn"))).toEqual([]);
  const no = world({ approve: false });
  expect(await no.agents.signIn("codex-cli")).toBeNull();
  expect(no.log.filter((l) => l.startsWith("spawn"))).toEqual([]);
  const blind = world({ auditFails: true });
  expect(await blind.agents.signIn("codex-cli")).toBeNull();
  expect(blind.log.filter((l) => l.startsWith("spawn"))).toEqual([]);
});
