// O chat sem ferramentas do Co-Dev e a pasta aberta (2026-12-22): com uma pasta, o `list_files` lista-a; na app
// desktop sem pasta, o modelo é avisado e o `list_files` di-lo (dizia «o workspace está vazio» e sugeria `cargo new`);
// e quando o amostrador do desktop recua para outro fornecedor, o cartão diz quem respondeu.
import { expect, test } from "vitest";
import { makeLiveChat, NO_FOLDER_RULE, NO_FOLDER_TOOL } from "../src/features/codev/application/live-chat";
import type { LiveDeps, SampleMsg, SampleOpts } from "../src/features/codev/application/ports";

type Tool = { name: string; execute: (i: Record<string, unknown>) => Promise<unknown> };

function setup(o: { noFolder?: boolean; answeredWith?: string } = {}) {
  const seen: { sys: string; listed: unknown; read: unknown; notes: string[] } = { sys: "", listed: null, read: null, notes: [] };
  const files = { "ping/Cargo.toml": { content: "[package]" }, "ping/src/main.rs": { content: "fn main() {}" } };
  const presenter = new Proxy(
    {
      thinking: () => ({ tools: {} }),
      startAbort: () => new AbortController().signal,
      agentNote: (_c: unknown, _k: string, text: string) => seen.notes.push(text),
    },
    { get: (t: Record<string, unknown>, k: string) => t[k] ?? (() => undefined) },
  );
  const sample = async (msgs: string | SampleMsg[], opts?: SampleOpts) => {
    seen.sys = String((msgs as SampleMsg[])[0].content);
    const tools = (opts?.tools ?? []) as Tool[];
    seen.listed = await tools.find((t) => t.name === "list_files")!.execute({});
    seen.read = await tools.find((t) => t.name === "read_file")!.execute({ path: "src/main.rs" }).catch((e: Error) => "erro: " + e.message);
    return { text: "ok", provider: o.answeredWith ?? "claude" };
  };
  const deps = {
    presenter,
    providers: {
      providers: () => ({
        claude: { name: "Claude (Anthropic)", model: "claude-opus-5-5", on: true },
        ollama: { name: "Ollama", model: "qwen3.5:9b", on: true, local: true },
      }),
      activeProvider: () => "claude",
      isDesktop: () => true,
      sample: () => sample,
      agentSys: () => "",
      activeAgentName: () => "Co-Dev",
      trackUsage: () => undefined,
    },
    workspace: {
      files: () => files,
      shortPath: (p: string) => p.replace(/^ping\//, ""),
      normalizePath: (p: string) => "ping/" + p,
    },
    chat: { messages: () => [], activeTabPath: () => null },
    harness: {},
    modeLabel: () => "Assistido",
    projectRules: () => "",
    refresh: () => undefined,
    tool: async () => true,
    noFolder: () => !!o.noFolder,
    answeredBy: (used: string, chosen: string) => `by ${used} not ${chosen}`,
  } as unknown as LiveDeps;
  return { liveChat: makeLiveChat(deps), seen };
}

test("com a pasta aberta, o list_files lista os ficheiros dela e o read_file lê-os", async () => {
  const t = setup();
  await t.liveChat("o que há aqui?");
  expect(t.seen.listed).toEqual(["Cargo.toml", "src/main.rs"]);
  expect(t.seen.read).toBe("fn main() {}");
  expect(t.seen.sys).toContain("Ficheiros do workspace:\nCargo.toml\nsrc/main.rs");
  expect(t.seen.sys).not.toContain(NO_FOLDER_RULE);
});

test("no desktop sem pasta aberta, o modelo sabe que não há pasta (não «o workspace está vazio»)", async () => {
  const t = setup({ noFolder: true });
  await t.liveChat("recriar o ping command usando rust");
  expect(t.seen.sys).toContain(NO_FOLDER_RULE);
  expect(t.seen.sys).not.toContain("Ficheiros do workspace:");
  expect(t.seen.listed).toBe(NO_FOLDER_TOOL);
  expect(t.seen.read).toBe("erro: " + NO_FOLDER_TOOL);
});

test("quando outro fornecedor respondeu (o escolhido não tem chave), o cartão diz quem e qual precisa da chave", async () => {
  const t = setup({ answeredWith: "ollama" });
  await t.liveChat("olá");
  expect(t.seen.notes).toEqual(["by Ollama (qwen3.5:9b) not Claude (Anthropic)"]);
});

test("quando responde o escolhido, nada a dizer", async () => {
  const t = setup();
  await t.liveChat("olá");
  expect(t.seen.notes).toEqual([]);
});
