// Anular e refazer no editor (2026-12-01). O WebKitGTK da app no Linux não liga Ctrl+Z/Ctrl+Y ao anular da textarea,
// e o anular nativo perdia-se sempre que o código mudava o texto. O editor guarda o histórico de cada ficheiro
// (app/edit-history.ts): o domínio puro e, no editor real do harness, as teclas.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { diff, makeEditHistory } from "../src/app/edit-history";
import { bootApp, tabs, store } from "./harness";

describe("o histórico (puro)", () => {
  it("a diferença é o maior início e fim comuns", () => {
    expect(diff("abc", "abc")).toBeNull();
    expect(diff("hello world", "hello brave world")).toEqual({ at: 6, removed: "", inserted: "brave " });
    expect(diff("aaa", "aa")).toEqual({ at: 2, removed: "a", inserted: "" });
  });

  it("escrever seguido é um passo; uma pausa, uma linha nova ou outra posição começam outro", () => {
    const h = makeEditHistory();
    h.observe("f", "");
    ["a", "ab", "abc"].forEach((t, i) => h.observe("f", t, { typing: true, now: 1000 + i * 100 }));
    h.observe("f", "abc d", { typing: true, now: 3000 }); // pausa de 2 s
    h.observe("f", "abc d\n", { typing: true, now: 3100 }); // Enter
    expect(h.depth("f").undo).toBe(3);
    expect(h.undo("f", "abc d\n")!.text).toBe("abc d");
    expect(h.undo("f", "abc d")!.text).toBe("abc");
    expect(h.undo("f", "abc")).toEqual({ text: "", sel: [0, 0] });
    expect(h.undo("f", "")).toBeNull();
  });

  it("Backspace seguido junta o que sai e repõe-no inteiro", () => {
    const h = makeEditHistory();
    h.observe("f", "hello");
    ["hell", "hel", "he"].forEach((t, i) => h.observe("f", t, { typing: true, now: 100 + i * 50 }));
    expect(h.depth("f").undo).toBe(1);
    expect(h.undo("f", "he")!.text).toBe("hello");
  });

  it("refazer volta ao que se anulou, com a selecção de depois; escrever depois de anular esquece-o", () => {
    const h = makeEditHistory();
    h.observe("f", "x");
    h.observe("f", "xy", { typing: true, before: [1, 1], after: [2, 2], now: 0 });
    const u = h.undo("f", "xy")!;
    expect(u).toEqual({ text: "x", sel: [1, 1] });
    expect(h.redo("f", "x")).toEqual({ text: "xy", sel: [2, 2] });
    h.undo("f", "xy");
    h.observe("f", "xz", { typing: true, now: 5000 });
    expect(h.redo("f", "xz")).toBeNull();
  });

  it("uma mudança que não veio do teclado (o disco, o Co-Dev) anula-se como um passo", () => {
    const h = makeEditHistory();
    h.observe("f", "fn a() {}");
    // o servidor de linguagem renomeou, e o editor só o vê na próxima pintura (ou no Ctrl+Z)
    expect(h.undo("f", "fn b() {}")!.text).toBe("fn a() {}");
    expect(h.redo("f", "fn a() {}")!.text).toBe("fn b() {}");
  });
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let w: any;
let ED: NonNullable<typeof import("../src/app/services").services.editor>; // o editor da cadeia do bootApp (U7p14)
const KEY = () => store().workspaceStore.root + "crates/lexer/src/lib.rs";
const ta = () => document.getElementById("ed-ta") as HTMLTextAreaElement;
function type(next: string, caret = next.length): void {
  const t = ta();
  t.dispatchEvent(new Event("beforeinput", { bubbles: true }));
  t.value = next;
  t.setSelectionRange(caret, caret);
  t.dispatchEvent(new Event("input", { bubbles: true }));
}
const key = (k: string, o: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", { key: k, ctrlKey: true, bubbles: true, cancelable: true, ...o });
  ta().dispatchEvent(e);
  return e;
};

describe("no editor: Ctrl+Z, Ctrl+Shift+Z e Ctrl+Y", () => {
  beforeEach(async () => {
    w = await bootApp();
    ED = (await import("../src/app/services")).services.editor!;
    tabs().openPath(KEY());
  });

  it("anula a escrita e refaz; o ficheiro e a textarea seguem, com o cursor onde estava", () => {
    const orig = store().workspaceStore.files[KEY()].content as string;
    ta().setSelectionRange(0, 0);
    type("// a\n" + orig, 4);
    const z = key("z");
    expect(z.defaultPrevented).toBe(true); // nunca o anular nativo por cima
    expect(store().workspaceStore.files[KEY()].content).toBe(orig);
    expect(ta().value).toBe(orig);
    expect([ta().selectionStart, ta().selectionEnd]).toEqual([0, 0]);
    key("z", { shiftKey: true });
    expect(store().workspaceStore.files[KEY()].content).toBe("// a\n" + orig);
    key("z");
    key("y");
    expect(ta().value).toBe("// a\n" + orig);
  });

  it("o histórico sobrevive à troca de separador", () => {
    const orig = store().workspaceStore.files[KEY()].content as string;
    type(orig + "\n// fim");
    tabs().openPath(store().workspaceStore.root + "README.md");
    tabs().openPath(KEY());
    key("z");
    expect(store().workspaceStore.files[KEY()].content).toBe(orig);
  });

  it("uma mudança feita por outro caminho (o Co-Dev, o disco) também se anula", () => {
    const orig = store().workspaceStore.files[KEY()].content as string;
    store().workspaceStore.files[KEY()].content = orig.replace("pub", "pub(crate)");
    ED.paintEd(KEY());
    key("z");
    expect(store().workspaceStore.files[KEY()].content).toBe(orig);
  });

  it("o menu Edit › Anular faz o mesmo que a tecla", async () => {
    const orig = store().workspaceStore.files[KEY()].content as string;
    const { edCmd } = await import("../src/features/editor");
    type(orig + "x");
    edCmd("undo");
    expect(store().workspaceStore.files[KEY()].content).toBe(orig);
    edCmd("redo");
    expect(store().workspaceStore.files[KEY()].content).toBe(orig + "x");
  });

  it("noutros campos de texto, Ctrl+Z e Ctrl+Y vão ao anular do campo", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    const exec = vi.fn(() => true);
    (document as unknown as { execCommand: typeof exec }).execCommand = exec;
    // cada bootApp do jsdom junta outro listener ao mesmo document: conta-se o que cada tecla pediu
    const sent = (k: string, o: KeyboardEventInit = {}) => {
      exec.mockClear();
      const e = new KeyboardEvent("keydown", { key: k, ctrlKey: true, bubbles: true, cancelable: true, ...o });
      input.dispatchEvent(e);
      return { cmds: [...new Set(exec.mock.calls.map((c) => (c as unknown[])[0]))], prevented: e.defaultPrevented };
    };
    expect(sent("z")).toEqual({ cmds: ["undo"], prevented: true });
    expect(sent("z", { shiftKey: true })).toEqual({ cmds: ["redo"], prevented: true });
    expect(sent("y")).toEqual({ cmds: ["redo"], prevented: true });
    expect(sent("a").cmds).toEqual([]);
    input.remove();
  });
});
