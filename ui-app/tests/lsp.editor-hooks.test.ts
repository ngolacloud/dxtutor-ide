// feature `lsp` — os ganchos no editor com eventos reais (jsdom): F12 vai para a definição no cursor e o Ctrl+clique
// para a do ponto clicado; o hover aparece no cartão e fecha com Escape.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindEditorHooks, showHover, type EditorHooksDeps } from "../src/features/lsp/ui/editor-hooks";
import type { Reference } from "../src/features/lsp/application/lsp-client";

let ta: HTMLTextAreaElement;
const defs: number[] = [];
const log: string[] = [];
const REFS: Reference[] = [
  { key: "p/Util.java", label: "Util.java", line: 3, character: 4, preview: "static int add(int a, int b)" },
  { key: null, label: "jdt://String.class", line: 1, character: 0, preview: "" },
];

function deps(over: Partial<EditorHooksDeps> = {}): EditorHooksDeps {
  return {
    hoverAt: async () => [],
    definitionAt: async (o) => void defs.push(o),
    referencesAt: async (o) => (log.push(`refs ${o}`), REFS),
    prepareRenameAt: async (o) => (log.push(`prepare ${o}`), { placeholder: "Main", start: 6, end: 10 }),
    renameAt: async (o, n) => (log.push(`rename ${o} ${n}`), { files: 1, edits: 1, skipped: [] }),
    openReference: (r) => void log.push(`open ${r.key}:${r.line}`),
    enabled: () => true,
    ...over,
  };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  defs.length = 0;
  log.length = 0;
  document.body.innerHTML = `<textarea id="ed-ta">class Main { int x; }</textarea><textarea id="other"></textarea>`;
  ta = document.getElementById("ed-ta") as HTMLTextAreaElement;
  bindEditorHooks(deps());
});
afterEach(() => vi.useRealTimers());

describe("ganchos LSP no editor", () => {
  it("F12 pede a definição no cursor; outras teclas e outras textareas não", () => {
    ta.setSelectionRange(17, 17);
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "F12", bubbles: true }));
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    document.getElementById("other")!.dispatchEvent(new KeyboardEvent("keydown", { key: "F12", bubbles: true }));
    expect(defs).toEqual([17]);
  });

  it("Ctrl+clique pede a definição no PONTO clicado (não no cursor); um clique simples não", () => {
    // o WebKitGTK não move o cursor num Ctrl+clique: o cursor fica no fim e a definição tem de vir do ponto
    ta.setSelectionRange(17, 17);
    const at = { bubbles: true, cancelable: true, button: 0, clientX: 6.5 * 7.8, clientY: 5 }; // linha 1, coluna 7 (sem layout: 7,8 px por carácter)
    ta.dispatchEvent(new MouseEvent("mousedown", at));
    expect(defs).toEqual([]);
    const down = new MouseEvent("mousedown", { ...at, ctrlKey: true });
    ta.dispatchEvent(down);
    expect(defs).toEqual([6]);
    expect(ta.selectionStart).toBe(6);
    expect(down.defaultPrevented).toBe(true);
    ta.dispatchEvent(new MouseEvent("mousedown", { ...at, ctrlKey: true, shiftKey: true }));
    expect(defs).toEqual([6]);
  });

  it("desligado sem pasta real", () => {
    bindEditorHooks(deps({ enabled: () => false }));
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "F12", bubbles: true }));
    expect(defs).toEqual([]);
  });

  it("o cartão mostra código e texto, e fecha ao carregar numa tecla", () => {
    showHover([{ code: true, text: "int x" }, { code: false, text: "<b>doc</b>" }], 10, 10);
    const card = document.getElementById("lsp-hover")!;
    expect(card.classList.contains("hidden")).toBe(false);
    expect(card.querySelector("pre.lsp-code")!.textContent).toBe("int x");
    // texto do servidor entra como texto, nunca como HTML
    expect(card.querySelector(".lsp-text")!.innerHTML).toBe("&lt;b&gt;doc&lt;/b&gt;");
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(card.classList.contains("hidden")).toBe(true);
  });

  it("parado no depurador, o valor vem primeiro e não espera pelo servidor; os dois ficam no mesmo cartão", async () => {
    vi.useFakeTimers();
    let answer: (b: { code: boolean; text: string }[]) => void = () => undefined;
    const asked: Array<[number, string]> = [];
    bindEditorHooks(deps({ valueAt: async (o, t) => (asked.push([o, t]), [{ code: true, text: "x = 7" }]), hoverAt: () => new Promise((r) => { answer = r; }) }));
    const move = () => ta.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 6.5 * 7.8, clientY: 5 }));
    move();
    await vi.advanceTimersByTimeAsync(500);
    const card = document.getElementById("lsp-hover")!;
    expect(asked).toEqual([[6, "class Main { int x; }"]]);
    expect(card.textContent).toBe("x = 7");
    answer([{ code: true, text: "int x" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect([...card.children].map((c) => c.textContent)).toEqual(["x = 7", "int x"]);
    // o rato saiu antes de a resposta chegar: nada aparece
    move();
    await vi.advanceTimersByTimeAsync(500);
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    answer([{ code: true, text: "tarde" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(card.classList.contains("hidden")).toBe(true);
  });

  it("Shift+F12 lista as referências; clicar abre-a; a que está fora da pasta fica desactivada", async () => {
    ta.setSelectionRange(8, 8);
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "F12", shiftKey: true, bubbles: true }));
    await flush();
    expect(log).toEqual(["refs 8"]);
    expect(defs).toEqual([]); // Shift+F12 não é a definição
    const pop = document.getElementById("lsp-refs")!;
    expect(pop.querySelector(".lsp-pop-h")!.textContent).toBe("2 references in 2 files");
    const rows = [...pop.querySelectorAll<HTMLButtonElement>(".lsp-ref")];
    expect(rows.map((b) => b.textContent)).toEqual(["Util.java:3static int add(int a, int b)", "jdt://String.class:1outside this folder"]);
    expect(rows[1].disabled).toBe(true);
    rows[0].click();
    expect(log).toEqual(["refs 8", "open p/Util.java:3"]);
    expect(document.getElementById("lsp-refs")).toBeNull();
  });

  it("F2 abre a caixa com o nome actual; Enter aplica o rename no cursor; Escape cancela", async () => {
    ta.setSelectionRange(8, 8);
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "F2", bubbles: true }));
    await flush();
    const input = document.querySelector<HTMLInputElement>("#lsp-rename input")!;
    expect(input.value).toBe("Main");
    expect(document.activeElement).toBe(input);
    input.value = "Program";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    expect(log).toEqual(["prepare 8", "rename 8 Program"]);
    expect(document.getElementById("lsp-rename")).toBeNull();

    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "F2", bubbles: true }));
    await flush();
    const again = document.querySelector<HTMLInputElement>("#lsp-rename input")!;
    again.value = "Other";
    again.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await flush();
    expect(log.filter((l) => l.startsWith("rename"))).toEqual(["rename 8 Program"]);
    expect(document.getElementById("lsp-rename")).toBeNull();
  });
});
