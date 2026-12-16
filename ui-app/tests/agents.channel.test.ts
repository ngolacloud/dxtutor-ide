// A saída de um agente vem pelo canal da sua corrida (criado no `agents_spawn`), não pelo `pty://data` global: só a
// corrida dona o ouve, pela ordem em que o Rust o mandou, e o fim chega no mesmo canal, depois da última saída.
import { afterEach, expect, test } from "vitest";
import { tauriAgents, tauriPty } from "../src/features/agents/infrastructure/tauri";

class FakeChannel {
  static made: FakeChannel[] = [];
  onmessage: (m: unknown) => void = () => {};
  constructor() { FakeChannel.made.push(this); }
}

type Call = { cmd: string; args: Record<string, unknown> };
function desktop(): { calls: Call[]; listened: string[] } {
  const calls: Call[] = [];
  const listened: string[] = [];
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = {
    core: {
      Channel: FakeChannel,
      invoke: (cmd: string, args: Record<string, unknown>) => { calls.push({ cmd, args }); return Promise.resolve("/bin/fake"); },
    },
    event: { listen: (name: string) => { listened.push(name); return Promise.resolve(() => {}); } },
  };
  return { calls, listened };
}

afterEach(() => {
  delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
  FakeChannel.made = [];
});

test("each run gets its own channel; its text and then its exit reach the service, nothing goes through the events", async () => {
  const { calls, listened } = desktop();
  const pty = tauriPty();
  const got: string[] = [];
  pty.onData((id, s) => got.push(`${id}:${s}`));
  pty.onExit((id, code) => got.push(`${id} exit ${code}`));
  const backend = tauriAgents(() => true);

  await backend.spawn({ id: "agent-1", rows: 30, cols: 100, agent: "claude-code", cwd: "/p" });
  await backend.spawn({ id: "agent-2", rows: 30, cols: 100, agent: "codex", cwd: "/p" });
  expect(calls.map((c) => c.cmd)).toEqual(["agents_spawn", "agents_spawn"]);
  const [one, two] = FakeChannel.made;
  expect(calls[0].args.onData).toBe(one);
  expect(calls[1].args.onData).toBe(two);

  one.onmessage("hello\r\n");
  two.onmessage("\u001b[32mok\u001b[0m");
  one.onmessage("bye");
  one.onmessage({ exit: 3 });
  two.onmessage({ unknown: true }); // nunca uma saída nem um fim
  expect(got).toEqual(["agent-1:hello\r\n", "agent-2:\u001b[32mok\u001b[0m", "agent-1:bye", "agent-1 exit 3"]);
  expect(listened).not.toContain("pty://data");
  expect(listened).not.toContain("pty://exit");
});

test("without channels in the IPC the agent does not start", async () => {
  const { calls } = desktop();
  delete (window as unknown as { __TAURI__: { core: { Channel?: unknown } } }).__TAURI__.core.Channel;
  await expect(tauriAgents(() => true).spawn({ id: "agent-1", rows: 30, cols: 100, agent: "claude-code", cwd: "/p" })).rejects.toThrow(/channels/);
  expect(calls).toEqual([]);
});
