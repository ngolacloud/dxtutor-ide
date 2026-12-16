// O terminal de um agente: o registo da saída (anel com marcas) e a vista que só escreve no xterm quando está no
// documento, e repõe o que chegou entretanto ao voltar (ou recomeça do registo quando parte já saiu dele).
import { expect, test, vi } from "vitest";
import { makeBacklog } from "../src/features/agents/domain/backlog";
import type { AgentRun } from "../src/features/agents/domain/agents";
import type { Agents } from "../src/features/agents/application/agents-service";

const terms: FakeTerm[] = [];
class FakeTerm {
  out: string[] = [];
  rows = 24;
  cols = 80;
  constructor() { terms.push(this); }
  loadAddon(): void {}
  onData(): void {}
  attachCustomKeyEventHandler(): void {}
  open(): void { this.out.push("<open>"); }
  write(s: string): void { this.out.push(s); }
  reset(): void { this.out.push("<reset>"); }
  focus(): void {}
  dispose(): void {}
  hasSelection(): boolean { return false; }
}
vi.mock("@xterm/xterm", () => ({ Terminal: FakeTerm }));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit(): void {} } }));

test("the backlog keeps the end, counts everything and answers what came after a mark", () => {
  const b = makeBacklog(10);
  expect([b.text(), b.received(), b.since(0)]).toEqual(["", 0, ""]);
  b.push("abc");
  b.push("");
  b.push("defg");
  expect([b.text(), b.received()]).toEqual(["abcdefg", 7]);
  expect(b.since(3)).toBe("defg");
  expect(b.since(4)).toBe("efg");
  expect(b.since(7)).toBe("");
  b.push("hijkl"); // 12 > 10: «ab» sai
  expect([b.text(), b.received()]).toEqual(["cdefghijkl", 12]);
  expect(b.since(2)).toBe("cdefghijkl");
  expect(b.since(1)).toBeNull();
  b.push("x".repeat(25)); // um pedaço maior do que o registo fica só com o fim
  expect([b.text(), b.received()]).toEqual(["x".repeat(10), 37]);
  expect(b.since(27)).toBe("x".repeat(10));
  expect(b.since(26)).toBeNull();
  // muitos pedaços pequenos: o mesmo que cortar a cadeia inteira
  const c = makeBacklog(100);
  let all = "";
  for (let i = 0; i < 5000; i++) { const s = `${i},`; c.push(s); all += s; }
  expect(c.text()).toBe(all.slice(-100));
  expect(c.received()).toBe(all.length);
  expect(c.since(all.length - 7)).toBe(all.slice(-7));
});

function fakeAgents() {
  const data = new Set<(id: string, s: string) => void>();
  const changed = new Set<() => void>();
  const logs = new Map<string, ReturnType<typeof makeBacklog>>();
  const runs = new Map<string, AgentRun>();
  const run: AgentRun = { id: "a1", agent: "claude-code", label: "Claude Code", cwd: "/p", worktree: null, startedAt: 0, lastOutputAt: 0, exitedAt: null, code: null };
  runs.set(run.id, run);
  const api = {
    get: (id: string) => runs.get(id) ?? null,
    backlog: (id: string) => logs.get(id)?.text() ?? "",
    received: (id: string) => logs.get(id)?.received() ?? 0,
    since: (id: string, mark: number) => logs.get(id)?.since(mark) ?? (mark === 0 ? "" : null),
    onData: (f: (id: string, s: string) => void) => { data.add(f); return () => data.delete(f); },
    onChange: (f: () => void) => { changed.add(f); return () => changed.delete(f); },
    write: async () => {},
    resize: async () => {},
  };
  return {
    agents: api as unknown as Agents,
    emit(id: string, s: string) {
      let b = logs.get(id);
      if (!b) logs.set(id, (b = makeBacklog(40)));
      b.push(s);
      data.forEach((f) => f(id, s));
    },
    exit() { run.exitedAt = 1; run.code = 0; changed.forEach((f) => f()); },
  };
}

test("a hidden agent terminal writes nothing, and catches up in order when it is shown again", async () => {
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 0));
  const { makeAgentTerminals } = await import("../src/features/agents/ui/terminal");
  const w = fakeAgents();
  const views = makeAgentTerminals(w.agents, { warn: () => "warn", exited: () => "ended" });
  w.emit("a1", "before ");
  const host = document.createElement("div");
  document.body.appendChild(host);
  views.mount("a1", host);
  const term = terms.at(-1)!;
  expect(term.out).toEqual(["<open>", "before "]);
  w.emit("a1", "live ");
  expect(term.out.at(-1)).toBe("live ");

  host.replaceChildren(); // outro separador: o nó sai do documento
  w.emit("a1", "one ");
  w.emit("a1", "two ");
  w.exit();
  expect(term.out.join("")).toBe("<open>before live ");

  views.mount("a1", host); // de volta: o que faltou, depois a linha do fim
  expect(term.out.slice(-2)).toEqual(["one two ", "\r\n\x1b[2mended\x1b[0m\r\n"]);

  // escondido outra vez com mais do que o registo guarda: recomeça a partir do registo
  host.replaceChildren();
  w.emit("a1", "y".repeat(60));
  views.mount("a1", host);
  expect(term.out.slice(-3)).toEqual(["<reset>", "y".repeat(40), "\r\n\x1b[2mended\x1b[0m\r\n"]);
  vi.unstubAllGlobals();
});
