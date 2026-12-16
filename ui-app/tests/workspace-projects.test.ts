// H2: the projects of the workspace and the current one; and the Co-Dev adapter sends the session's kind and
// project to the backend (the `backlog` flag was missing from the adapter until H2 — no test went through it).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { parseWorkspace, projectDir, workspaceProjects } from "../src/app/workspace-projects";

const WS = {
  projects: [
    { name: "shop", path: ".", language: "typescript", markers: ["package.json"], test: null, lint: null, declared: false },
    { name: "web", path: "apps/web", language: "typescript", markers: ["package.json"], test: "pnpm test", lint: "pnpm run lint", declared: false },
    { name: "orders", path: "services/orders", language: "rust", markers: ["Cargo.toml"], test: "cargo test", lint: "cargo clippy", declared: true },
    { nope: 1 },
  ],
  notes: [],
};

beforeEach(() => {
  document.body.innerHTML = '<div id="status"><span id="st-tests"></span></div>';
  localStorage.clear();
});

test("the workspace answer is narrowed and a project's folder is under the workspace", () => {
  const ps = parseWorkspace(WS);
  expect(ps.map((p) => p.path)).toEqual([".", "apps/web", "services/orders"]);
  expect(ps[1]).toEqual({ name: "web", path: "apps/web", language: "typescript", test: "pnpm test", lint: "pnpm run lint", declared: false });
  expect(projectDir("/w/shop", ".")).toBe("/w/shop");
  expect(projectDir("/w/shop/", "apps/web")).toBe("/w/shop/apps/web");
  expect(parseWorkspace(null)).toEqual([]);
});

test("the root project is current by default; a pick is remembered per folder and announced", async () => {
  await workspaceProjects.load("/w/shop", async () => WS);
  expect(workspaceProjects.currentPath()).toBe(".");
  expect(workspaceProjects.currentDir()).toBe("/w/shop");
  const chip = document.getElementById("st-project")!;
  expect(chip.style.display).toBe("");
  expect(chip.textContent).toBe("◫ shop");
  const seen = vi.fn();
  const off = workspaceProjects.onChange(seen);
  workspaceProjects.select("services/orders");
  expect(seen).toHaveBeenCalledTimes(1);
  expect(workspaceProjects.currentDir()).toBe("/w/shop/services/orders");
  expect(chip.textContent).toBe("◫ orders");
  workspaceProjects.select("nope");
  expect(workspaceProjects.currentPath()).toBe("services/orders", );
  off();
  // reopening the folder keeps the pick
  await workspaceProjects.load("/w/shop", async () => WS);
  expect(workspaceProjects.currentPath()).toBe("services/orders");
});

test("one project: no chip; a failed read leaves the workspace root", async () => {
  await workspaceProjects.load("/w/one", async () => ({ projects: [{ name: "one", path: "." }] }));
  expect(document.getElementById("st-project")!.style.display).toBe("none");
  await workspaceProjects.load("/w/bad", async () => {
    throw new Error("x");
  });
  expect(workspaceProjects.currentDir()).toBe("/w/bad");
});

afterEach(() => {
  delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
});

test("the Co-Dev adapter sends the backlog flag and the project to codev_agent_start", async () => {
  const invoke = vi.fn(async () => "S1");
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = { core: { invoke } };
  const { agentGateway } = await import("../src/features/codev/infrastructure/agent-gateway");
  await agentGateway.start({ root: "/w/shop", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "manual", backlog: true, project: "apps/web" });
  const [cmd, args] = invoke.mock.calls[0] as unknown as [string, Record<string, unknown>];
  expect(cmd).toBe("codev_agent_start");
  expect(args).toMatchObject({ root: "/w/shop", backlog: true, project: "apps/web", architecture: false });
});

// H2: an issue of a workspace project is looked up in that project's Project, with paths of the workspace
test("the commands that look an issue up declare every argument their clients send", async () => {
  const invoke = vi.fn(async (_cmd: string, _args: Record<string, unknown>) => ({ overlaps: [] }));
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = { core: { invoke } };
  const { tauriProjectGateway } = await import("../src/features/project/infrastructure/tauri");
  const { scopeOverlap } = await import("../src/features/codev/infrastructure/scope-gateway");
  const ipc = await import("../src/platform/tauri/codev-worktree");
  await workspaceProjects.load("/w/shop", async () => WS);
  await tauriProjectGateway.issuePrompt!("/w/shop/apps/web", "DX-1");
  await tauriProjectGateway.sprintPlan!("/w/shop/apps/web", null, 2);
  await scopeOverlap("/w/shop", "DX-1", ["DX-2"], { own: "apps/web", running: [""] });
  await ipc.worktreePlan("/w/shop", "DX-1", "apps/web");
  await ipc.worktreeCreate("/w/shop", "DX-1", "git worktree add", 1, "apps/web");
  const calls = Object.fromEntries(invoke.mock.calls.map(([c, a]) => [c, a]));
  expect(calls.project_issue_prompt).toEqual({ root: "/w/shop/apps/web", key: "DX-1", workspace: "/w/shop" });
  expect(calls.project_sprint_plan).toMatchObject({ workspace: "/w/shop" });
  expect(calls.project_scope_overlap).toMatchObject({ root: "/w/shop", project: "apps/web", runningProjects: [""] });
  expect(calls.codev_worktree_create).toMatchObject({ project: "apps/web" });
  const rust = ["board.rs", "commands/codev_worktree.rs"].map((f) => readFileSync(resolve(__dirname, "../../src-tauri/src", f), "utf8")).join("\n");
  expect(Object.keys(calls)).toHaveLength(5);
  for (const [cmd, args] of Object.entries(calls)) {
    const signature = new RegExp(`pub async fn ${cmd}\\(([\\s\\S]*?)\\) -> Result`).exec(rust)![1];
    const declared = [...signature.matchAll(/^\s*(\w+):/gm)].map((m) => m[1].replace(/_(\w)/g, (_, c: string) => c.toUpperCase()));
    expect({ cmd, dropped: Object.keys(args).filter((k) => !declared.includes(k)) }).toEqual({ cmd, dropped: [] });
  }
});

// Tauri drops an argument the command does not declare, in silence: `project` was sent and never received.
test("codev_agent_start declares every argument the adapter sends", async () => {
  const invoke = vi.fn(async () => "S1");
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = { core: { invoke } };
  const { agentGateway } = await import("../src/features/codev/infrastructure/agent-gateway");
  await agentGateway.start({ root: "/w/shop", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "manual", issue: "DX-1", worktree: true, project: "apps/web" });
  const [, args] = invoke.mock.calls[0] as unknown as [string, Record<string, unknown>];
  const rust = readFileSync(resolve(__dirname, "../../src-tauri/src/commands/codev_agent.rs"), "utf8");
  const signature = /pub async fn codev_agent_start\(([\s\S]*?)\) -> Result/.exec(rust)![1];
  const declared = [...signature.matchAll(/^\s*(\w+):/gm)].map((m) => m[1].replace(/_(\w)/g, (_, c: string) => c.toUpperCase()));
  expect(declared).toContain("worktree");
  expect(Object.keys(args).filter((k) => !declared.includes(k))).toEqual([]);
  // H7: the person's web search switch goes with every new conversation, and only when on
  localStorage.setItem("dx2.webSearch", "true");
  await agentGateway.start({ root: "/w/shop", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "manual" });
  const [, on] = invoke.mock.calls[1] as unknown as [string, Record<string, unknown>];
  expect(on.webSearch).toBe(true);
  expect(declared).toContain("webSearch");
  localStorage.removeItem("dx2.webSearch");
  await agentGateway.start({ root: "/w/shop", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "manual" });
  expect((invoke.mock.calls[2] as unknown as [string, Record<string, unknown>])[1]).not.toHaveProperty("webSearch");
  // the light sub-agents: on by default (nothing stored), off only when the person turned them off
  expect(declared).toContain("lightSubagents");
  expect((invoke.mock.calls[2] as unknown as [string, Record<string, unknown>])[1].lightSubagents).toBe(true);
  localStorage.setItem("dx2.lightSubagents", "false");
  await agentGateway.start({ root: "/w/shop", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "manual" });
  expect((invoke.mock.calls[3] as unknown as [string, Record<string, unknown>])[1]).not.toHaveProperty("lightSubagents");
  localStorage.removeItem("dx2.lightSubagents");
});
