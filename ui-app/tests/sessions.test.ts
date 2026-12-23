// A barra lateral «Sessions»: o domínio (cada conversa e agente no projecto e no checkout certos, a ordem, o que está
// por ver, as worktrees sobradas, a fila), o caso de uso com portas falsas (abrir marca como visto, trocar de
// projecto, o filtro) e a feature na cadeia real com serviços falsos (o painel, os cliques, o contador).
import { expect, test } from "vitest";
import { buildTree, projectOfDir, projectOfLabel, waitingCount, type CodevInput, type TreeInput } from "../src/features/sessions/domain/tree";
import { makeSessions } from "../src/features/sessions/application/sessions-service";
import type { AgentRun } from "../src/features/agents/domain/agents";
import { renderSessions } from "../src/features/sessions/ui/view";
import { bootApp } from "./harness";

const ROOT = "/w/shop";
const codev = (o: Partial<CodevInput> & { id: number }): CodevInput => ({ session: `s${o.id}`, issue: null, project: ".", request: "", model: "opus-5.5", started: 1_000, ended: null, state: "done", selected: false, worktree: null, ...o });
const agent = (o: Partial<AgentRun> & { id: string }): AgentRun => ({ agent: "claude-code", label: "Claude Code", cwd: ROOT, worktree: null, startedAt: 1_000, lastOutputAt: 59_000, exitedAt: null, code: null, ...o });
const input = (o: Partial<TreeInput>): TreeInput => ({ root: ROOT, branch: "main", projects: [], current: ".", codev: [], queued: [], codevWorktrees: [], agents: [], agentWorktrees: [], now: 60_000, seen: new Map(), ...o });

test("without a folder the tree is empty; with one project everything is under the folder", () => {
  expect(buildTree(input({ root: null }))).toEqual([]);
  const g = buildTree(input({ codev: [codev({ id: 1, request: "Fix the checks detail link\nmore", state: "working" })], agents: [agent({ id: "agent-claude-code-1" })] }));
  expect(g.map((x) => [x.name, x.path, x.current, x.active])).toEqual([["shop", ".", true, 2]]);
  expect(g[0].checkouts.map((c) => [c.id, c.branch])).toEqual([["primary", "main"]]);
  expect(g[0].checkouts[0].items.map((i) => [i.title, i.detail, i.age, i.status])).toEqual([
    ["Fix the checks detail link", "opus-5.5", "59s", "working"],
    ["Claude Code", "claude-code", "59s", "working"],
  ]);
});

test("each item goes to its project and checkout; leftovers and the queue are shown", () => {
  const projects = [{ name: "shop", path: "." }, { name: "web", path: "apps/web" }, { name: "api", path: "apps/api" }];
  const g = buildTree(
    input({
      projects,
      current: "apps/web",
      codev: [
        codev({ id: 1, issue: "DX-1 (apps/web)", project: "apps/web", worktree: "DX-1-ab12", state: "waiting" }),
        codev({ id: 2, request: "explain the router", project: ".", selected: true }),
      ],
      codevWorktrees: [
        { key: "DX-1-ab12", branch: "feature/dx-1-checkout", path: "/data/wt/DX-1-ab12", project: "apps/web", dirty: 0, gone: false },
        { key: "DX-7", branch: "feature/dx-7-taxes", path: "/data/wt/DX-7", project: "apps/api", dirty: 2, gone: false },
      ],
      agents: [
        agent({ id: "a1", cwd: `${ROOT}/apps/api/src`, exitedAt: 50_000, code: 0 }),
        agent({ id: "a2", label: "Codex CLI", agent: "codex-cli", worktree: { key: "codex-cli-1", branch: "agent/codex-cli-1", path: "/data/awt/codex-cli-1" } }),
      ],
      agentWorktrees: [{ key: "aider-1", branch: "agent/aider-1", path: "/data/awt/aider-1" }],
      queued: [{ key: "DX-3", label: "DX-3 (apps/web)", blockers: ["DX-1 (apps/web)"] }],
    }),
  );
  const shape = g.map((x) => ({ p: x.path, cur: x.current, co: x.checkouts.map((c) => [c.id, c.branch, c.leftover, c.items.map((i) => i.id)]) }));
  expect(shape).toEqual([
    { p: ".", cur: false, co: [["primary", "main", false, ["codev:2"]], ["agent:codex-cli-1", "agent/codex-cli-1", false, ["agent:a2"]], ["agent:aider-1", "agent/aider-1", true, []]] },
    { p: "apps/web", cur: true, co: [["primary", "main", false, ["queued:DX-3 (apps/web)"]], ["codev:DX-1-ab12", "feature/dx-1-checkout", false, ["codev:1"]]] },
    { p: "apps/api", cur: false, co: [["primary", "main", false, ["agent:a1"]], ["codev:DX-7", "feature/dx-7-taxes", true, []]] },
  ]);
  expect(g[2].checkouts[1].dirty).toBe(2);
  expect(g[1].checkouts[1].items[0]).toMatchObject({ title: "Co-Dev · DX-1 (apps/web)", status: "waiting" });
  expect(g[1].checkouts[0].items[0]).toMatchObject({ kind: "queued", detail: "DX-1 (apps/web)", status: "queued" });
  expect(waitingCount(g)).toBe(1);
  expect(projectOfDir(ROOT, `${ROOT}/apps/webby`, projects)).toBe(".");
  expect(projectOfLabel("DX-9")).toBe(".");
});

test("order: needs you, working, the rest; finished and not seen since is unread (the one on screen never is)", () => {
  const seen = new Map([["codev:3", 45_000]]);
  const g = buildTree(
    input({
      seen,
      codev: [
        codev({ id: 1, state: "done", started: 5_000, ended: 40_000 }),
        codev({ id: 2, state: "working", started: 2_000 }),
        codev({ id: 3, state: "failed", started: 9_000, ended: 44_000 }),
        codev({ id: 4, state: "waiting", started: 1_000 }),
        codev({ id: 5, state: "done", started: 8_000, ended: 50_000, selected: true }),
      ],
      agents: [agent({ id: "q", lastOutputAt: 10_000 })],
    }),
  );
  const items = g[0].checkouts[0].items;
  expect(items.map((i) => [i.id, i.status, i.unread])).toEqual([
    ["codev:4", "waiting", false],
    ["codev:2", "working", false],
    ["agent:q", "quiet", false],
    ["codev:3", "failed", false],
    ["codev:5", "done", false],
    ["codev:1", "done", true],
  ]);
});

function fakes() {
  const shown: number[] = [];
  const opened: string[] = [];
  const selected: string[] = [];
  let current = ".";
  let clock = 100_000;
  const listeners: Array<() => void> = [];
  const slots: CodevInput[] = [codev({ id: 1, state: "done", ended: 90_000 }), codev({ id: 2, project: "apps/api", issue: "DX-2 (apps/api)", state: "working" })];
  const svc = makeSessions({
    codev: { slots: () => slots, queued: () => [], worktrees: () => [], show: (id) => shown.push(id), onChange: (f) => { listeners.push(f); return () => undefined; } },
    agents: { runs: () => [agent({ id: "a1", exitedAt: 95_000, code: 1 })], leftovers: () => [], open: (id) => void opened.push(id), start: async () => void opened.push("start"), onChange: () => () => undefined },
    workspace: {
      root: () => ROOT,
      branch: () => "develop",
      projects: () => [{ name: "shop", path: "." }, { name: "api", path: "apps/api" }],
      current: () => current,
      select: (p) => { selected.push(p); current = p; },
      onChange: () => () => undefined,
    },
    now: () => clock,
  });
  return { svc, shown, opened, selected, slots, fire: () => listeners.forEach((f) => f()), tick: (ms: number) => { clock += ms; } };
}

test("opening an item asks its owner and marks it seen; a project click selects it; the filter hides what is over", () => {
  const f = fakes();
  let changes = 0;
  f.svc.onChange(() => changes++);
  let v = f.svc.view();
  expect(v.groupOpen(".")).toBe(true);
  expect(v.groupOpen("apps/api")).toBe(true); // tem uma coisa activa
  const items = v.groups[0].checkouts[0].items;
  expect(items.map((i) => [i.id, i.unread])).toEqual([["agent:a1", true], ["codev:1", true]]);
  f.svc.open(items[0]);
  f.svc.open(items[1]);
  expect(f.opened).toEqual(["a1"]);
  expect(f.shown).toEqual([1]);
  v = f.svc.view();
  expect(v.groups[0].checkouts[0].items.map((i) => i.unread)).toEqual([false, false]);
  f.svc.project("apps/api");
  expect(f.selected).toEqual(["apps/api"]);
  f.svc.project("apps/api"); // o actual: fecha-o
  expect(f.svc.view().groupOpen("apps/api")).toBe(false);
  f.svc.checkout(".|primary");
  expect(f.svc.view().checkoutOpen(".|primary")).toBe(false);
  f.svc.toggleActiveOnly();
  v = f.svc.view();
  expect(v.activeOnly).toBe(true);
  expect(v.groups.map((g) => [g.path, g.checkouts.map((c) => c.items.map((i) => i.id))])).toEqual([["apps/api", [["codev:2"]]]]);
  f.fire();
  expect(changes).toBeGreaterThan(5);
  void f.svc.startAgent();
  expect(f.opened).toContain("start");
});

test("the pane in the real chain: empty without a folder; with services it draws, counts and opens", async () => {
  await bootApp();
  const { services } = await import("../src/app/services");
  const { RP } = await import("../src/app/store/registry");
  const { hasAction } = await import("../src/app/actions");
  const { workspaceProjects } = await import("../src/app/workspace-projects");
  await import("../src/features/agents/index");
  await import("../src/features/sessions/index"); // avalia depois do boot-steps (main.ts), fora da cadeia do harness
  for (const a of ["sessions:open", "sessions:project", "sessions:checkout", "sessions:filter", "sessions:startAgent"]) expect(hasAction(a)).toBe(true);
  if (!document.querySelector(".side")) document.body.insertAdjacentHTML("beforeend", '<div class="side"></div>');
  document.body.insertAdjacentHTML("beforeend", '<div id="activity"><button class="act" data-pane="sessions"><span class="badge" style="display:none"></span></button></div>');

  RP.sessions!();
  const pane = document.getElementById("pane-sessions")!;
  expect(pane.classList.contains("show")).toBe(true);
  expect(pane.textContent).toContain("Open a folder");

  const shown: number[] = [];
  services.codevWork = {
    slots: () => [codev({ id: 7, request: "Tighten the address validation", state: "waiting", started: Date.now() - 49 * 60_000 - 30_000 })],
    queued: () => [],
    worktrees: () => [],
    show: (id) => void shown.push(id),
    onChange: () => () => undefined,
  };
  await workspaceProjects.load(ROOT, async () => ({ projects: [{ name: "shop", path: "." }] }));
  RP.sessions!();
  expect(pane.querySelector(".sx-grp-h")?.textContent).toContain("shop");
  const row = pane.querySelector<HTMLElement>('.sx-item[data-action="sessions:open"]')!;
  expect(row.textContent).toContain("Tighten the address validation");
  expect(row.textContent).toContain("49m");
  expect(row.querySelector(".sx-s")!.textContent).toBe("needs you"); // o estado escrito, não só a cor do ponto
  expect(pane.querySelectorAll('.side-hd [data-action="sessions:filter"] svg, .sx-co-h .sx-i svg')).toHaveLength(2);
  expect(row.className).toContain("st-waiting");
  expect(document.querySelector<HTMLElement>('.act[data-pane="sessions"] .badge')!.textContent).toBe("1");
  row.click();
  expect(shown).toEqual([7]);
});

test("inside its project's group an issue does not repeat the project; the tooltip keeps the full name", async () => {
  await bootApp();
  const groups = buildTree(input({ projects: [{ name: "shop", path: "." }, { name: "web", path: "apps/web" }], codev: [codev({ id: 1, issue: "DX-1 (apps/web)", project: "apps/web" })], queued: [{ key: "DX-3", label: "DX-3 (apps/web)", blockers: ["DX-1 (apps/web)"] }] }));
  const host = document.createElement("div");
  host.innerHTML = renderSessions({ groups, activeOnly: false, canStartAgent: false, groupOpen: () => true, checkoutOpen: () => true }, (k, p) => (p?.keys ? `${k} ${p.keys}` : k), (t) => t);
  expect([...host.querySelectorAll(".sx-t")].map((e) => e.textContent)).toEqual(["Co-Dev · DX-3", "Co-Dev · DX-1"]);
  expect(host.querySelector(".k-queued .sx-s")!.textContent).toBe("queued DX-1");
  expect(host.querySelector<HTMLElement>(".sx-item.k-codev")!.title).toContain("DX-1 (apps/web)");
});
