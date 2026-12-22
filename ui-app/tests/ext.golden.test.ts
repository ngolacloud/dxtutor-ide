import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp, golden, tabs, store } from "./harness";

/* Rede de segurança (Fase 0 da extracção da feature `ext` / Open VSX) para
 * `ui-app/src/features/ext.ts`, via o harness que carrega a cadeia real de
 * módulos. Goldens de markup + caracterização do motor (catálogo/instalação/
 * toggle/remover/pesquisa/CMD/formatDoc), ANTES de extrair para Clean
 * Architecture. A partir daqui, diff de golden = regressão (corrige o código,
 * nunca o snapshot — ver skill ui-golden-check).
 *
 * ADR-0006, R6b: já não há catálogo fixo (13 extensões escritas à mão, uma «bundled» nunca
 * instalada, três «com efeito» que eram código do dxtutor). Os goldens e a caracterização
 * passam ao pane real: instaladas (VSIX), recomendadas pela pilha do projecto (ids reais do Open
 * VSX), pesquisa no Open VSX (só desktop) e as funcionalidades do dxtutor. Decisão registada no
 * ADR-0006.
 *
 * Determinismo: o render do `ext` não usa Math.random nem Date (a cor das
 * linhas sai de charCodeAt → estável; o estado inicial é fixo). `projectContext`
 * deriva só de Object.keys(FS) (a fixture sample-workspace do harness), logo a secção
 * «Recommended» é estável. Timers falsos só para neutralizar o setTimeout do
 * toast e o polling de arranque — não há relógio a caracterizar.
 *
 * Isolamento: `isolate:true` do vitest é por FICHEIRO; dentro deste ficheiro os
 * testes partilham `window`. O estado instalado (`EXS`) é do módulo desde a U7p7
 * do ADR-0004 (antes era `window.EXS`): cada `bootApp` reavalia a feature e ele
 * nasce limpo; o `localStorage.clear()` tira o `ext7` que um teste gravou.
 *
 * Nota: chamamos `renderExtPane()`/`renderExtd()` DIRECTAMENTE (não via
 * `RP.ext`/`VIEW.extd`), tal como o golden do Co-Dev chama `renderCodevPane()`:
 * o harness exclui v5/v6, logo os shims de v6 não existem aqui e `RP.ext` seria
 * a versão morta de app.ts — a função a extrair é a de ext.ts. */

let w: any;
let X: typeof import("../src/features/ext");
let DP: any; // eslint-disable-line @typescript-eslint/no-explicit-any — o desktopPorts da cadeia do bootApp (U7k)

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear(); // o estado instalado (ext7) não passa de um teste para o outro
  w = await bootApp();
  X = await import("../src/features/ext"); // a superfície da feature, fresca da cadeia do bootApp (U7p7: já não no window)
  DP = (await import("../src/app/desktop")).desktopPorts;
});

afterEach(() => {
  delete (window as any).__TAURI__;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const click = (el: Element) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

/** Um VSIX mínimo (o JSZip do harness é falso: devolve estes ficheiros). */
function fakeJSZip(pkg: Record<string, unknown>) {
  const files: Record<string, string> = { "extension/package.json": JSON.stringify(pkg) };
  const zip = { file: (p: string) => (p in files ? { async: async () => files[p] } : null), files: {} };
  DP.ext = { loadJSZip: async () => ({ loadAsync: async () => zip }) }; // a porta desktop (U7k — era o window.loadJSZip)
}

describe("goldens de DOM — pane de extensões e tab de detalhe", () => {
  it("#pane-ext no browser: nada instalado, recomendadas pela pilha do projecto, funcionalidades do dxtutor", () => {
    X.renderExtPane();
    expect(golden(document.getElementById("pane-ext")!)).toMatchSnapshot();
  });

  it("tab de detalhe — uma recomendação ainda por instalar", () => {
    const id = X.extAll().find((x: any) => x.why)!.id;
    const host = document.createElement("div");
    X.renderExtd({ ext: id }, host);
    expect(golden(host)).toMatchSnapshot();
  });

  it("tab de detalhe — id inexistente (extensão removida)", () => {
    const host = document.createElement("div");
    X.renderExtd({ ext: "nobody.nothing" }, host);
    expect(golden(host)).toMatchSnapshot();
  });
});

describe("o pane real (ADR-0006, R6b)", () => {
  it("estado inicial: nada instalado, nenhuma extensão «bundled»; as funcionalidades nascem desligadas", () => {
    expect(X.EXS).toEqual({ inst: {}, vsix: [], builtin: {} });
    expect(w.EXT).toBeUndefined();
    expect(X.isBuiltinOn("inline-diagnostics")).toBe(false);
    expect(X.isBuiltinOn("yaml")).toBe(false);
  });

  it("as recomendações são ids reais do Open VSX escolhidos pela pilha do projecto", () => {
    const rec = X.extAll().filter((x: any) => x.why).map((x: any) => x.id);
    expect(rec.length).toBeGreaterThan(0);
    expect(rec.every((id: string) => /^[\w-]+\.[\w-]+$/.test(id))).toBe(true);
    X.renderExtPane();
    expect(document.querySelector("#pane-ext")!.textContent).toMatch(/Recommended for this project/);
  });

  it("no browser, Install diz que precisa da app desktop e não instala nada", async () => {
    const toast = vi.spyOn(w, "toast");
    X.renderExtPane();
    click(document.querySelector('#pane-ext [data-action="ext-install"]')!);
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/needs the desktop app/)));
    expect(X.EXS.inst).toEqual({});
  });

  it("no desktop, Install descarrega o VSIX do Open VSX e instala-o (com os comandos na paleta)", async () => {
    const calls: string[] = [];
    w.__TAURI__ = { core: { invoke: async (cmd: string, a: any) => { calls.push(cmd + ":" + (a.id || a.query)); return btoa("PK"); } } };
    fakeJSZip({ publisher: "rust-lang", name: "rust-analyzer", displayName: "rust-analyzer", version: "0.4.1", contributes: { commands: [{ title: "Restart server", category: "rust-analyzer", command: "ra.restart" }] } });
    await X.extInstall("rust-lang.rust-analyzer");
    expect(calls).toEqual(["vsix_fetch_open_vsx:rust-lang.rust-analyzer"]);
    expect(X.EXS.inst["rust-lang.rust-analyzer"]).toEqual({ on: 1 });
    expect(X.EXS.vsix[0]).toMatchObject({ id: "rust-lang.rust-analyzer", ver: "0.4.1", vsix: 1 });
    expect(store().CMD.some((c: any) => c[0] === "rust-analyzer: Restart server" && c[3] === "ext")).toBe(true);
  });

  it("no desktop, a pesquisa vai ao Open VSX (com debounce) e mostra os resultados com os números reais", async () => {
    const calls: string[] = [];
    w.__TAURI__ = { core: { invoke: async (cmd: string, a: any) => { calls.push(cmd + ":" + a.query); return [{ id: "golang.go", name: "Go", publisher: "golang", description: "Rich Go language support", version: "0.1.0", downloads: 1234567, verified: true }]; } } };
    store().layoutStore.pane = "ext";
    X.renderExtPane();
    const qi = document.getElementById("ex-q") as HTMLInputElement;
    qi.value = "go"; qi.oninput!(new Event("input"));
    expect(document.querySelector("#pane-ext")!.textContent).toMatch(/Searching Open VSX/);
    await vi.advanceTimersByTimeAsync(300);
    expect(calls).toEqual(["vsix_search_open_vsx:go"]);
    const t = document.querySelector("#pane-ext")!.textContent || "";
    expect(t).toMatch(/Rich Go language support/);
    expect(t).toMatch(/1\.2M downloads · verified/);
  });

  it("toggle e remover agem sobre um VSIX instalado", () => {
    X.EXS.vsix.push({ id: "acme.demo", n: "Demo", pub: "acme", d: "", ctx: [], vsix: 1 });
    X.EXS.inst["acme.demo"] = { on: 1 };
    X.extToggle("acme.demo");
    expect(X.EXS.inst["acme.demo"].on).toBe(false);
    X.extRemove("acme.demo");
    expect(X.EXS.inst["acme.demo"]).toBeUndefined();
    expect(X.EXS.vsix).toEqual([]);
  });

  it("as funcionalidades do dxtutor ligam-se no pane (diagnósticos na linha)", () => {
    X.renderExtPane();
    click(document.querySelector('#pane-ext [data-action="builtin-toggle"][data-on="inline-diagnostics"]')!);
    expect(X.isBuiltinOn("inline-diagnostics")).toBe(true);
  });

  /* LSP P5 (mudança deliberada): a indentação passa a seguir o estilo do PRÓPRIO ficheiro (antes: tabs → 4 espaços
     sempre). Aqui a única linha indentada usa um tab — o estilo do ficheiro —, por isso fica; num ficheiro de espaços,
     o tab passa a espaços. O resto (espaços finais, a última linha) é como antes. */
  it("formatDoc (Format Document do dxtutor) apara espaços finais, re-indenta no estilo do ficheiro e a última linha", () => {
    store().workspaceStore.files["scratch.ts"] = { content: "const a=1   \n\tb\n\n\n" };
    tabs().openTab({ id: "f:scratch.ts", path: "scratch.ts", kind: "file", title: "scratch.ts" }, false);
    store().editorStore.currentTabId = "f:scratch.ts";
    X.formatDoc();
    expect(store().workspaceStore.files["scratch.ts"].content).toBe("const a=1\n\tb\n");
    store().workspaceStore.files["scratch.ts"].content = "if (x) {\n    a();\n    c();\n\tb();\n}";
    X.formatDoc();
    expect(store().workspaceStore.files["scratch.ts"].content).toBe("if (x) {\n    a();\n    c();\n    b();\n}\n");
  });

  it("formatDoc sem ficheiro aberto não altera nada nem rebenta (guarda)", () => {
    store().editorStore.currentTabId = null;
    expect(() => X.formatDoc()).not.toThrow();
  });
});
