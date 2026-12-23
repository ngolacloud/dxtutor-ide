// O endereço do Ollama escrito nas Definições é o que o backend usa (`ollamaHost` do providers.json); o dos outros não sai daqui.
import { beforeEach, expect, it, vi } from "vitest";
import { bootApp, store } from "./harness";
import type { DesktopContext } from "../src/platform/desktop/context";

const ORIGIN = "http://localhost:11434";
let cfg: Record<string, string>;
let ctx: { loadKeys: () => Promise<void> };
const saveConfig = vi.fn(async (c: Record<string, string>) => { cfg = c; });
const input = (k: string): HTMLInputElement => document.querySelector<HTMLInputElement>(`#ebody input[data-action="set-prov-ep"][data-on="${k}"]`)!;
const type = (k: string, v: string): void => { const i = input(k); i.value = v; i.dispatchEvent(new Event("change", { bubbles: true })); };

beforeEach(async () => {
  await bootApp();
  store().layoutStore.locale = "en";
  cfg = { ollamaHost: "", anthropicKey: "••••" };
  saveConfig.mockClear();
  saveConfig.mockImplementation(async (c) => { cfg = c; });
  const { installLlm } = await import("../src/platform/desktop/llm");
  ctx = {
    R: { keys: {}, name: "p" }, escH: (s: string) => s,
    providers: { getConfig: async () => ({ ...cfg }), saveConfig, list: async () => [] },
  } as unknown as typeof ctx;
  installLlm(ctx as unknown as DesktopContext);
  await ctx.loadKeys();
  (await import("../src/features/codev")).openSettings("models");
});

it("o do Ollama vai para o providers.json, com o esquema posto e sem mexer nas chaves", async () => {
  const field = input("ollama");
  type("ollama", "10.0.0.5:11434/");
  await vi.waitFor(() => expect(cfg.ollamaHost).toBe("http://10.0.0.5:11434"));
  expect(cfg.anthropicKey).toBe("••••");
  await vi.waitFor(() => expect(document.body.textContent).toContain("Ollama: address saved"));
  expect(field.value).toBe("http://10.0.0.5:11434");
  expect(input("ollama")).toBe(field); // a página não se redesenhou: o campo fica aberto
});

it("no arranque a página mostra o que o backend usa; vazio volta ao de origem", async () => {
  cfg.ollamaHost = "http://outra:11434";
  await ctx.loadKeys();
  expect(store().agentStore.providers.ollama.ep).toBe("http://outra:11434");
  type("ollama", "");
  await vi.waitFor(() => expect(cfg.ollamaHost).toBe(""));
  expect(store().agentStore.providers.ollama.ep).toBe(ORIGIN);
});

it("se não se consegue guardar, fica o endereço que está mesmo a ser usado", async () => {
  saveConfig.mockRejectedValueOnce(new Error("disco cheio"));
  type("ollama", "http://10.0.0.5:11434");
  await vi.waitFor(() => expect(store().agentStore.providers.ollama.ep).toBe(ORIGIN));
  expect(document.body.textContent).toContain("Could not save the address");
});

it("o endereço de um fornecedor com chave nunca chega ao backend", async () => {
  type("claude", "proxy.example");
  await Promise.resolve();
  expect(store().agentStore.providers.claude.ep).toBe("https://proxy.example");
  expect(saveConfig).not.toHaveBeenCalled();
});
