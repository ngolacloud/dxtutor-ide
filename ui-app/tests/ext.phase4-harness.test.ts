// Fase 4 (ADR-0005) na cadeia real de módulos: a página de detalhe de uma extensão
// instalada por VSIX mostra o que ela contribui (e é honesta sobre o que não corre), e o
// editor ganha o toggle de comentário (Ctrl+/) e os snippets (Tab) publicados pela feature.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, toastSpy } from "./harness";

let w: any;
let X: typeof import("../src/features/ext");

beforeEach(async () => {
  vi.useFakeTimers();
  w = await bootApp();
  X = await import("../src/features/ext"); // a superfície da feature, fresca da cadeia do bootApp (U7p7: já não no window)
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Fase 4 — extensões VS Code", () => {
  it("detalhe de um VSIX com contribuições: tema, gramática, snippets, LSP e a nota honesta", () => {
    X.EXS.vsix.push({
      id: "llvm-vs-code-extensions.vscode-clangd", n: "clangd", pub: "llvm", d: "C/C++", ctx: [], vsix: 1,
      contrib: { themes: ["Night"], grammars: ["cpp"], snippets: 3, languages: ["cpp"], lsp: "clangd", warnings: ["grammar x: only JSON grammars are supported"] },
    });
    X.EXS.inst["llvm-vs-code-extensions.vscode-clangd"] = { on: 1 };
    const host = document.createElement("div");
    X.renderExtd({ ext: "llvm-vs-code-extensions.vscode-clangd" }, host);
    const text = host.textContent || "";
    expect(text).toContain("What this extension adds here");
    expect(text).toContain("there is no VS Code extension host");
    expect(text).toContain("Color theme Night");
    expect(text).toContain("Syntax highlighting (TextMate) for cpp");
    expect(text).toContain("3 snippets");
    expect(text).toContain("dxtutor runs clangd");
    expect(text).toContain("only JSON grammars");
    expect(host.querySelector('[data-action="vsx-theme"]')).not.toBeNull();
    expect(text).not.toContain("extension host. Here its commands");
  });

  it("dispatch delegado: «Apply» de um tema corre vsxApplyTheme com o label do data-on", () => {
    X.EXS.vsix.push({
      id: "acme.night", n: "Night", pub: "acme", d: "theme", ctx: [], vsix: 1,
      contrib: { themes: ["Night Owl"], grammars: [], snippets: 0, languages: [], lsp: null, warnings: [] },
    });
    X.EXS.inst["acme.night"] = { on: 1 };
    const host = document.createElement("div");
    document.body.appendChild(host);
    X.renderExtd({ ext: "acme.night" }, host);
    const toast = toastSpy();
    host.querySelector<HTMLButtonElement>('[data-action="vsx-theme"]')!.click();
    expect(toast).toHaveBeenCalledWith("Color theme: Night Owl");
    expect(document.head.querySelector("style")).toBeNull(); // ADR-0012 B7: o CSP não deixa criar um <style>
    host.remove();
  });

  it("Ctrl+/ comenta e descomenta com o marcador da linguagem (sem extensão: o por omissão)", () => {
    const ta = document.createElement("textarea");
    ta.value = "fn main() {\n    let x = 1;\n}";
    ta.setSelectionRange(ta.value.indexOf("let"), ta.value.indexOf("let"));
    expect(X.vsxToggleComment(ta, "src/main.rs")).toBe(true);
    expect(ta.value).toBe("fn main() {\n    // let x = 1;\n}");
    X.vsxToggleComment(ta, "src/main.rs");
    expect(ta.value).toBe("fn main() {\n    let x = 1;\n}");
    const py = document.createElement("textarea");
    py.value = "x = 1";
    expect(X.vsxToggleComment(py, "a.py")).toBe(true);
    expect(py.value).toBe("# x = 1");
    expect(X.vsxToggleComment(document.createElement("textarea"), "notes.unknownext")).toBe(false);
  });

  it("sem extensões instaladas, o Tab não expande nada e o realce é o de sempre", () => {
    const ta = document.createElement("textarea");
    ta.value = "for";
    ta.setSelectionRange(3, 3);
    expect(X.vsxSnippet(ta, "a.rs")).toBe(false);
    expect(X.vsxHighlight("rs", ["fn main() {}"])).toBeNull();
  });
});
