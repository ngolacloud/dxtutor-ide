// U4f (ADR-0004): workspace (writeFile/resetWorkspace — sem semente, ADR-0006 R1a), LS, save/loadCfg e use/connected.
import { beforeEach, expect, it } from "vitest";
import { bootApp, workspaceApi, gitState, store } from "./harness";

let w: Window & Record<string, any>;
let WSM: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o módulo da cadeia do bootApp (U7f)
beforeEach(async () => {
  w = (await bootApp()) as Window & Record<string, any>;
  WSM = await import("../src/features/workspace");
  localStorage.clear();
});

it("resetWorkspace esvazia o workspace e o stage: a app não traz ficheiros de demonstração", () => {
  workspaceApi().writeFile(store().workspaceStore.root + "extra.md", "x");
  gitState().STAGED.add(store().workspaceStore.root + "extra.md");
  WSM.resetWorkspace();
  expect(Object.keys(store().workspaceStore.files)).toEqual([]);
  expect(gitState().STAGED.size).toBe(0);
  expect(w.SEED).toBeUndefined();
  expect(w.loadSeed).toBeUndefined();
});

it("writeFile cria o ficheiro, abre as pastas até ele e emite workspace:changed", async () => {
  const { bus } = await import("../src/app/bus");
  let n = 0;
  bus.on("workspace:changed", () => n++);
  workspaceApi().writeFile(store().workspaceStore.root + "novo/dir/a.rs", "fn a() {}");
  expect(store().workspaceStore.files[store().workspaceStore.root + "novo/dir/a.rs"]).toEqual({ content: "fn a() {}", orig: null });
  const { workspaceStore } = await import("../src/app/store");
  expect(workspaceStore.openDirs.has(store().workspaceStore.root + "novo/dir")).toBe(true);
  expect(workspaceStore.openDirs.has(store().workspaceStore.root + "novo")).toBe(true);
  workspaceApi().writeFile(store().workspaceStore.root + "novo/dir/a.rs", "fn b() {}");
  expect(store().workspaceStore.files[store().workspaceStore.root + "novo/dir/a.rs"].content).toBe("fn b() {}");
  expect(n).toBe(2);
});

it("LS: prefixo dx2., JSON, omissão quando falta ou está corrompido", () => {
  store().LS.set("k", { a: 1 });
  expect(localStorage.getItem("dx2.k")).toBe('{"a":1}');
  expect(store().LS.get("k", null)).toEqual({ a: 1 });
  expect(store().LS.get("nada", 7)).toBe(7);
  localStorage.setItem("dx2.mau", "{nao-json");
  expect(store().LS.get("mau", "omissão")).toBe("omissão");
});

it("save/loadCfg: ida e volta do modo, provedor, limiar e modelo — pelos donos (eventos)", async () => {
  const { bus } = await import("../src/app/bus");
  const { agentStore: AS } = await import("../src/app/store");
  AS.mode = "manual";
  store().agentStore.provider = "gemini";
  AS.threshold = 70;
  (await import("../src/app/store")).agentStore.providers.gemini.model = "gemini-2.5-pro";
  store().save();
  AS.mode = "assist";
  store().agentStore.provider = "claude";
  AS.threshold = 85;
  (await import("../src/app/store")).agentStore.providers.gemini.model = "outro";
  const seen: string[] = [];
  bus.on("agent:mode", (p) => seen.push(p.mode));
  (await import("../src/app/store/config")).loadCfg();
  expect([AS.mode, store().agentStore.provider, AS.threshold, (await import("../src/app/store")).agentStore.providers.gemini.model]).toEqual(["manual", "gemini", 70, "gemini-2.5-pro"]);
  expect(seen).toEqual(["manual"]);
  // nada guardado → não mexe
  localStorage.clear();
  AS.mode = "auto";
  (await import("../src/app/store/config")).loadCfg();
  expect(AS.mode).toBe("auto");
});

it("use conta chamadas/tokens; connected lista os provedores ligados", async () => {
  const { agentStore } = await import("../src/app/store/agent");
  const before = { ...agentStore.usage.claude };
  store().agentStore.recordUsage("claude", 120);
  expect(agentStore.usage.claude).toEqual({ calls: before.calls + 1, tok: before.tok + 120 });
  expect("USAGE" in w).toBe(false);
  (await import("../src/app/store")).agentStore.providers.codex.on = false;
  expect(store().agentStore.connectedProviders()).not.toContain("codex");
  (await import("../src/app/store")).agentStore.providers.codex.on = true;
  expect(store().agentStore.connectedProviders()).toContain("codex");
});
