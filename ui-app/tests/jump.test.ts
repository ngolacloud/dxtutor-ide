// A paleta de salto (fase 11): o domínio (a ordem dos destinos, as worktrees e os projectos, o texto da linha), o caso
// de uso com portas falsas (cada tipo abre pelo seu dono) e a feature na cadeia real: Ctrl+Shift+J abre a paleta com
// as conversas, os separadores e os projectos, o filtro procura também no que descreve a linha, e a escolha abre.
import { expect, test } from "vitest";
import { buildTree, type CodevInput, type TreeInput } from "../src/features/sessions/domain/tree";
import type { AgentRun } from "../src/features/agents/domain/agents";
import { entryText, jumpEntries, type JumpWords } from "../src/features/jump/domain/jump";
import { makeJump } from "../src/features/jump/application/jump-service";
import type { PickItem } from "../src/features/jump/application/ports";
import { bootApp } from "./harness";

const ROOT = "/w/shop";
const codev = (o: Partial<CodevInput> & { id: number }): CodevInput => ({ session: `s${o.id}`, issue: null, project: ".", request: "", model: "opus-5.5", started: 1_000, ended: null, state: "done", selected: false, worktree: null, ...o });
const agent = (o: Partial<AgentRun> & { id: string }): AgentRun => ({ agent: "claude-code", label: "Claude Code", cwd: ROOT, worktree: null, startedAt: 1_000, lastOutputAt: 59_000, exitedAt: null, code: null, ...o });
const input = (o: Partial<TreeInput>): TreeInput => ({ root: ROOT, branch: "main", projects: [], current: ".", codev: [], queued: [], codevWorktrees: [], agents: [], agentWorktrees: [], now: 60_000, seen: new Map(), ...o });
const W: JumpWords = {
  kind: { codev: "Co-Dev", agent: "agent", queued: "Co-Dev queue", tab: "tab", worktree: "worktree", project: "project" },
  status: { idle: "no turn yet", working: "working", waiting: "needs you", quiet: "quiet", queued: "waiting", done: "done", failed: "failed" },
  unread: "finished — not seen yet",
  current: "here",
};

const projects = [{ name: "shop", path: "." }, { name: "web", path: "apps/web" }];
const tree = () =>
  buildTree(
    input({
      projects,
      current: ".",
      codev: [
        codev({ id: 1, request: "explain the router", state: "done", ended: 50_000, selected: true }),
        codev({ id: 2, issue: "DX-1 (apps/web)", project: "apps/web", worktree: "DX-1", state: "waiting" }),
        codev({ id: 3, request: "rename the cart", state: "done", ended: 55_000 }),
      ],
      codevWorktrees: [
        { key: "DX-1", branch: "feature/dx-1-checkout", path: "/data/wt/DX-1", project: "apps/web", dirty: 0, gone: false },
        { key: "DX-9", branch: "feature/dx-9-old", path: "/data/wt/DX-9", project: ".", dirty: 1, gone: false },
      ],
      agents: [agent({ id: "agent-claude-code-1" })],
    }),
  );
const tabs = [
  { id: "f1", title: "cart.rs", kind: "file", path: "src/cart.rs" },
  { id: "welcome", title: "Welcome", kind: "welcome" },
  { id: "f2", title: "main.rs", kind: "file", path: "src/main.rs" },
];

test("the order: what needs you, what works, the tabs, the unseen, the rest, the worktrees, the projects, the tab you are on", () => {
  const e = jumpEntries({ groups: tree(), tabs, currentTab: "f2" });
  expect(e.map((x) => x.id)).toEqual([
    "codev:2", // precisa de ti
    "agent:agent-claude-code-1", // a trabalhar
    "tab:f1",
    "tab:welcome",
    "codev:3", // acabou e ainda não foi visto
    "codev:1", // à vista no painel: nunca por ver
    "worktree:.|codev:DX-9",
    "worktree:apps/web|codev:DX-1",
    "project:.",
    "project:apps/web",
    "tab:f2", // o separador à vista
  ]);
  const wt = e.find((x) => x.id === "worktree:apps/web|codev:DX-1")!;
  expect(wt.via).toEqual({ kind: "codev", target: "2", id: "codev:2" });
  expect(e.find((x) => x.id === "worktree:.|codev:DX-9")!.via).toBeUndefined();
  expect(e.find((x) => x.id === "project:.")!.current).toBe(true);
});

test("one project: no project entries and no project name on the lines", () => {
  const g = buildTree(input({ codev: [codev({ id: 4, request: "fix the build", state: "working" })] }));
  const e = jumpEntries({ groups: g, tabs: [], currentTab: null });
  expect(e.map((x) => x.id)).toEqual(["codev:4"]);
  expect(entryText(e[0], W)).toEqual({ label: "fix the build", detail: "Co-Dev · working · main · opus-5.5 · 59s", match: "fix the build Co-Dev · working · main · opus-5.5 · 59s" });
  expect(jumpEntries({ groups: [], tabs: [], currentTab: null })).toEqual([]);
});

test("the line text says the kind, the state, the project and where", () => {
  const e = jumpEntries({ groups: tree(), tabs, currentTab: "f2" });
  const by = (id: string) => entryText(e.find((x) => x.id === id)!, W);
  expect(by("codev:2").detail).toBe("Co-Dev · needs you · web · feature/dx-1-checkout · opus-5.5 · 59s");
  expect(by("codev:3").detail).toBe("Co-Dev · finished — not seen yet · shop · main · opus-5.5 · 59s");
  expect(by("codev:1").detail).toContain("· here ·");
  expect(by("tab:f1")).toEqual({ label: "cart.rs", detail: "tab · src/cart.rs", match: "cart.rs tab · src/cart.rs" });
  expect(by("project:apps/web").detail).toBe("project · apps/web");
  expect(by("worktree:.|codev:DX-9").label).toBe("feature/dx-9-old");
});

function fake() {
  const calls: string[] = [];
  let picked: { title: string; items: PickItem[] } | null = null;
  const j = makeJump({
    sessions: { groups: tree, open: (i) => void calls.push(`open ${i.kind} ${i.target}`) },
    tabs: { list: () => tabs, current: () => "f2", show: (id) => void calls.push(`tab ${id}`) },
    nav: {
      selectProject: (p) => void calls.push(`project ${p}`),
      showSessions: () => void calls.push("sessions"),
      showCodev: () => void calls.push("codev"),
      showWorktrees: () => void calls.push("worktrees"),
    },
    picker: { pick: (title, items) => void (picked = { title, items }) },
    words: () => W,
    title: () => "Jump to…",
  });
  return { j, calls, picked: () => picked };
}

test("each destination opens by its owner", () => {
  const f = fake();
  const e = f.j.entries();
  const go = (id: string) => f.j.go(e.find((x) => x.id === id)!);
  go("codev:2");
  go("agent:agent-claude-code-1");
  go("tab:f1");
  go("worktree:apps/web|codev:DX-1"); // alguém trabalha nela: a conversa
  go("worktree:.|codev:DX-9"); // ninguém: o que ela custa
  go("project:apps/web"); // outro projecto: passa a ser o actual
  go("project:."); // o actual: só a barra
  expect(f.calls).toEqual(["open codev 2", "open agent agent-claude-code-1", "tab f1", "open codev 2", "worktrees", "project apps/web", "sessions", "sessions"]);
  const q = jumpEntries({ groups: buildTree(input({ queued: [{ key: "DX-3", label: "DX-3", blockers: ["DX-1"] }] })), tabs: [], currentTab: null });
  f.j.go(q[0]);
  expect(f.calls.at(-1)).toBe("codev");
});

test("open gives the picker every destination with its text", () => {
  const f = fake();
  f.j.open();
  const p = f.picked()!;
  expect(p.title).toBe("Jump to…");
  expect(p.items.map((i) => i.id)).toEqual(f.j.entries().map((x) => x.id));
  const it = p.items.find((i) => i.id === "codev:2")!;
  expect([it.label, it.kind, it.status]).toEqual(["Co-Dev · DX-1 (apps/web)", "codev", "waiting"]);
  expect(it.match).toContain("needs you");
  it.run();
  expect(f.calls).toEqual(["open codev 2"]);
});

test("the real chain: Ctrl+Shift+J opens the palette, the filter reads the description, the choice opens", async () => {
  await bootApp();
  const { services } = await import("../src/app/services");
  const { editorStore } = await import("../src/app/store/editor");
  const { workspaceProjects } = await import("../src/app/workspace-projects");
  await import("../src/features/sessions/index");
  await import("../src/features/worktrees/index");
  await import("../src/features/jump/index"); // avalia depois do boot-steps (main.ts), fora da cadeia do harness
  // o arranque (que não corre no harness) liga o `input` e o clique da paleta a estas duas
  const { palDraw, palRun } = await import("../src/features/palette");
  expect(services.jump).toBeTruthy();
  const G = window as unknown as { CMD: [string, string, () => unknown][] };
  expect(G.CMD.find((c) => c[0] === "Go: Jump To…")?.[1]).toBe("Ctrl+Shift+J");

  const shownTabs: Array<string | null> = [];
  const realShow = services.tabs!.show; // U7p21: era `window.show`
  services.tabs!.show = (id) => void shownTabs.push(id);
  const shownCodev: number[] = [];
  services.codevWork = {
    slots: () => [codev({ id: 7, request: "Tighten the address validation", state: "waiting", started: Date.now() - 60_000 })],
    queued: () => [],
    worktrees: () => [],
    show: (id) => void shownCodev.push(id),
    onChange: () => () => undefined,
  };
  await workspaceProjects.load(ROOT, async () => ({ projects: [{ name: "shop", path: "." }, { name: "web", path: "apps/web" }] }));
  editorStore.tabs = [
    { id: "f1", title: "cart.rs", kind: "file", path: "src/cart.rs" },
    { id: "f2", title: "main.rs", kind: "file", path: "src/main.rs" },
  ];
  editorStore.currentTabId = "f2";

  try {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "J", ctrlKey: true, shiftKey: true, bubbles: true }));
    const pal = document.getElementById("pal")!;
    expect(pal.classList.contains("show")).toBe(true);
    const inp = document.getElementById("pal-in") as HTMLInputElement;
    expect(inp.placeholder).toBe("Jump to a conversation, agent, tab, worktree or project");
    const rows = () => [...document.querySelectorAll<HTMLElement>("#pal-list .pi")].map((r) => r.textContent ?? "");
    expect(rows()[0]).toContain("Tighten the address validation");
    expect(rows()[0]).toContain("needs you");
    expect(rows().some((r) => r.includes("cart.rs") && r.includes("src/cart.rs"))).toBe(true);
    expect(rows().some((r) => r.startsWith("web") && r.includes("project"))).toBe(true);
    expect(rows().at(-1)).toContain("main.rs"); // o separador à vista vem por último
    expect(document.querySelector("#pal-list .pi .jp-dot.s-waiting")).toBeTruthy();

    // o filtro procura também na descrição: «src/cart» só está no caminho do separador
    inp.value = "src/cart";
    palDraw();
    expect(rows().length).toBe(1);
    expect(rows()[0]).toContain("cart.rs");
    // duas palavras: as duas têm de estar na linha
    inp.value = "web project";
    palDraw();
    expect(rows().map((r) => r.slice(0, 3))).toEqual(["web"]);
    inp.value = "src/cart";
    palDraw();
    palRun(0);
    expect(pal.classList.contains("show")).toBe(false);
    expect(shownTabs).toEqual(["f1"]);

    // a conversa que precisa de ti abre-se pelo Co-Dev
    services.jump!.open();
    palRun(0);
    expect(shownCodev).toEqual([7]);
  } finally {
    services.tabs!.show = realShow;
    editorStore.tabs = [];
    editorStore.currentTabId = null;
  }
});
