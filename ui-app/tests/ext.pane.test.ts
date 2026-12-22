import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, store } from "./harness";

/* O painel das extensões, a barra lateral e os menus de topo nas duas línguas, e instalar por um id escrito na pesquisa. */
let w: any;
let X: typeof import("../src/features/ext");
const pane = () => document.querySelector("#pane-ext")!;
const boot = async (locale: string) => {
  w = await bootApp();
  store().layoutStore.locale = locale;
  X = await import("../src/features/ext");
};
beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { delete (window as any).__TAURI__; vi.useRealTimers(); vi.restoreAllMocks(); });
const type = (q: string) => { const i = document.getElementById("ex-q") as HTMLInputElement; i.value = q; i.oninput!(new Event("input")); };

describe("painel das extensões", () => {
  it("em português não fica texto em inglês, e só há uma caixa de texto", async () => {
    await boot("ptAO");
    X.renderExtPane();
    const t = pane().textContent!;
    expect(t).toMatch(/Instaladas/);
    expect(t).toMatch(/Para este projecto/);
    expect(t).not.toMatch(/\b(Install|Installed|Enable|Disable|Recommended|Built|Shows|always)\b/);
    expect(pane().querySelectorAll("input.inp")).toHaveLength(1);
  });

  it("um id exacto na pesquisa instala-se directamente; uma palavra não", async () => {
    await boot("en");
    const calls: string[] = [];
    w.__TAURI__ = { core: { invoke: async (cmd: string, a: any) => { calls.push(`${cmd}:${a.id ?? a.query}`); if (cmd === "vsix_search_open_vsx") return []; throw new Error("offline"); } } };
    X.renderExtPane();
    expect(pane().textContent).not.toMatch(/No results/);
    type("clangd");
    expect(pane().querySelector('[data-action="vsx-open-vsx"]')).toBeNull();
    type("llvm-vs-code-extensions.vscode-clangd");
    const b = pane().querySelector<HTMLElement>('[data-action="vsx-open-vsx"]')!;
    expect(b.textContent).toBe("Install llvm-vs-code-extensions.vscode-clangd");
    b.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toContain("vsix_fetch_open_vsx:llvm-vs-code-extensions.vscode-clangd");
  });
});

describe("a moldura", () => {
  it("as vistas e os menus de topo dizem o nome na língua da interface e guardam o atalho", async () => {
    await boot("ptAO");
    const { ACTS } = await import("../src/boot");
    const { buildActivity } = await import("../src/features/shell");
    const { buildMenubar } = await import("../src/features/menus");
    (ACTS as any[]).splice(0, ACTS.length, { ic: "search", pane: "search", title: "Search (Ctrl+Shift+F)" }, { ic: "layers", pane: "sessions", title: "Sessions and worktrees" }, { ic: "cube", title: "Studio", run: () => {} });
    buildActivity();
    expect([...document.querySelectorAll<HTMLElement>("#activity .act")].map((a) => a.title)).toEqual(["Pesquisa (Ctrl+Shift+F)", "Sessões e worktrees", "Studio"]);
    store().MENUS.splice(0, Infinity, ...[{ t: "File", items: [] }, { t: "Co-Dev", items: [] }, { t: "Help", items: [] }]);
    buildMenubar();
    expect([...document.querySelectorAll("#menubar .menu-top")].map((m) => m.textContent)).toEqual(["Ficheiro", "Co-Dev", "Ajuda"]);
  });
});
