// A nota da conversa vazia diz quem está escolhido, não quem poderia responder («Ollama answers» com o Opus escolhido).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { answering } from "../src/features/codev/domain/answering";
import { bus } from "../src/app/bus";
import { setAcpEngineOn, setCodevEngine } from "../src/features/codev/infrastructure/legacy-bridge";

const names: Record<string, string> = { claude: "Claude", gemini: "Gemini", ollama: "Ollama" };
const ask = (chosen: string, ready: string[], account: string | null = null) =>
  answering({ account, chosen, ready: (k) => ready.includes(k), name: (k) => names[k], providers: Object.keys(names) });

describe("quem responde", () => {
  it("o escolhido, mesmo havendo outros que também podem", () => {
    expect(ask("claude", ["claude", "ollama"])).toEqual({ kind: "answers", name: "Claude" });
    expect(ask("ollama", ["claude", "ollama"])).toEqual({ kind: "answers", name: "Ollama" });
  });
  it("o escolhido sem ligação diz-se pelo nome, e nunca se anuncia outro", () => {
    expect(ask("claude", ["ollama"])).toEqual({ kind: "notConnected", name: "Claude" });
    expect(ask("claude", [])).toEqual({ kind: "none" });
  });
  it("um agente da conta responde sem precisar de chave", () => {
    expect(ask("claude", [], "Antigravity CLI")).toEqual({ kind: "answers", name: "Antigravity CLI" });
  });
});

describe("a escolha do agente da conta avisa quem a mostra", () => {
  const seen = vi.fn();
  let off = (): void => {};
  beforeEach(() => { localStorage.clear(); seen.mockClear(); off = bus.on("agent:account", seen); });
  afterEach(() => { off(); localStorage.clear(); });
  it("ao ligar, escolher e desligar", () => {
    setAcpEngineOn(true);
    setCodevEngine("antigravity");
    setAcpEngineOn(false);
    expect(seen.mock.calls.map(([p]) => p.id)).toEqual(["", "antigravity", ""]);
  });
});

it("o espaço dos semáforos do macOS não encolhe com o zoom da página", () => {
  const css = readFileSync(resolve(__dirname, "../src/features/shell.css"), "utf8");
  expect(css).toContain("body.frame-native .titlebar{padding-left:calc(78px / var(--zoom,1))}");
  expect(css).toContain("--title-h:max(34px,calc(38px / var(--zoom,1)))");
});
