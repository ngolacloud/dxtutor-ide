// feature `editing`: pares e aspas que se fecham, a indentação do Enter, o `}` que volta ao nível do `{`, o Tab
// com a unidade do ficheiro e o Backspace — o domínio puro e o editor real do harness. E as palavras-chave no
// completion sem servidor (um exercício novo do Learning Track não tem palavras).
import { beforeEach, describe, expect, it } from "vitest";
import { onBackspace, onChar, onEnter, onTab, rulesFor, type Edit, type EditRules } from "../src/features/editing/domain/auto-edit";
import { makeWordCompletion } from "../src/features/lsp/application/word-completion";
import { LSP_FALLBACK_MESSAGES } from "../src/features/lsp/application/fallback-messages";
import { bootApp, tabs, store } from "./harness";

/** `|` marca o cursor; `[` e `]` uma selecção. */
const at = (marked: string) => {
  const sel = marked.indexOf("[");
  if (sel >= 0) {
    const close = marked.indexOf("]");
    return { text: marked.slice(0, sel) + marked.slice(sel + 1, close) + marked.slice(close + 1), start: sel, end: close - 1 };
  }
  const i = marked.indexOf("|");
  return { text: marked.slice(0, i) + marked.slice(i + 1), start: i, end: i };
};
/** o texto depois da edição, com o cursor marcado (ou a selecção) */
const after = (text: string, e: Edit | null): string | null => {
  if (!e) return null;
  const t = text.slice(0, e.from) + e.insert + text.slice(e.to);
  return e.selStart === e.selEnd ? t.slice(0, e.selStart) + "|" + t.slice(e.selStart) : t.slice(0, e.selStart) + "[" + t.slice(e.selStart, e.selEnd) + "]" + t.slice(e.selEnd);
};
const R = (lang: string | null, text = "", unit?: string): EditRules => rulesFor(lang, text, unit);
const type = (lang: string | null, marked: string, ch: string) => { const s = at(marked); return after(s.text, onChar(s, ch, R(lang, s.text))); };
const enter = (lang: string | null, marked: string) => { const s = at(marked); return after(s.text, onEnter(s, R(lang, s.text))); };
const back = (lang: string | null, marked: string) => { const s = at(marked); return after(s.text, onBackspace(s, R(lang, s.text))); };
const tab = (lang: string | null, marked: string, shift = false) => { const s = at(marked); return after(s.text, onTab(s, R(lang, s.text), shift)); };

describe("pares e aspas", () => {
  it("um parêntese fecha-se antes de espaço, do fim ou de outro fecho; antes de uma palavra não", () => {
    expect(type("go", "fmt.Println|", "(")).toBe("fmt.Println(|)");
    expect(type("go", "f(|)", "{")).toBe("f({|})");
    expect(type("go", "x := |a", "(")).toBe(null);
  });
  it("o fecho que já lá está é saltado; uma selecção é envolvida", () => {
    expect(type("go", "f(x|)", ")")).toBe("f(x)|");
    expect(type("rust", 'let s = [abc];', "(")).toBe("let s = ([abc]);");
    expect(type("python", "x = [abc]", '"')).toBe('x = "[abc]"');
  });
  it("as aspas: não depois de uma letra, nem a fechar uma string; o `'` não no Rust", () => {
    expect(type("go", "s := |", '"')).toBe('s := "|"');
    expect(type("go", 's := "abc|"', '"')).toBe('s := "abc"|');
    expect(type("python", "don|", "'")).toBe(null);
    expect(type("python", 'x = "abc|', '"')).toBe(null);
    expect(type("rust", "fn f<|>()", "'")).toBe(null);
    expect(type("rust", "let c = |", "'")).toBe(null);
    expect(type("go", "s := |", "`")).toBe("s := `|`");
  });
  it("texto sem linguagem: nada se fecha sozinho", () => {
    expect(type(null, "nota |", "(")).toBe(null);
    expect(type(null, "nota |", '"')).toBe(null);
  });
  it("Backspace apaga o par vazio", () => {
    expect(back("go", "f(|)")).toBe("f|");
    expect(back("go", 's := "|"')).toBe("s := |");
    expect(back("go", "f(a|)")).toBe(null);
  });
});

describe("indentação", () => {
  it("o Enter mantém a indentação e sobe um nível depois de `{`; entre `{` e `}` o fecho desce", () => {
    expect(enter("rust", "fn main() {|}")).toBe("fn main() {\n    |\n}");
    expect(enter("rust", "    let x = 1;|")).toBe("    let x = 1;\n    |");
    expect(enter("rust", "fn main() {\n    if x {|")).toBe("fn main() {\n    if x {\n        |");
  });
  it("Go: tabs; Python: depois de `:`; um comentário que acaba em `:` não", () => {
    expect(enter("go", "func main() {|}")).toBe("func main() {\n\t|\n}");
    expect(enter("python", "def f(x):|")).toBe("def f(x):\n    |");
    expect(enter("python", "    # nota:|")).toBe("    # nota:\n    |");
  });
  it("a unidade é a do ficheiro (2 espaços), ou a do curso quando ainda não tem nenhuma", () => {
    const s = at("a {\n  b {|}\n}");
    expect(after(s.text, onEnter(s, R("javascript", s.text)))).toBe("a {\n  b {\n    |\n  }\n}");
    const e = at("fn f() {|}");
    expect(after(e.text, onEnter(e, R("rust", e.text, "  ")))).toBe("fn f() {\n  |\n}");
  });
  it("uma linha só com espaços fica vazia; os espaços a seguir ao cursor não passam", () => {
    expect(enter("rust", "    |")).toBe("\n    |");
    expect(enter("rust", "let a = 1;|   x")).toBe("let a = 1;\n|x");
  });
  it("o `}` numa linha só com espaços volta ao nível do `{` dele", () => {
    expect(type("rust", "fn f() {\n    if x {\n        y();\n        |", "}")).toBe("fn f() {\n    if x {\n        y();\n    }|");
    expect(type("go", "func f() {\n\t|", "}")).toBe("func f() {\n}|");
  });
  it("Tab até à paragem seguinte; com várias linhas indenta-as, Shift+Tab tira um nível", () => {
    expect(tab("rust", "ab|")).toBe("ab  |");
    expect(tab("go", "x|")).toBe("x\t|");
    expect(tab("rust", "[a\nb]")).toBe("[    a\n    b]");
    expect(tab("rust", "[    a\n    b]", true)).toBe("[a\nb]");
    expect(tab("rust", "    a|", true)).toBe("a|");
    expect(tab("rust", "a|", true)).toBe(null);
  });
  it("Backspace nos espaços à cabeça apaga um nível", () => {
    expect(back("rust", "fn f() {\n    a\n        |x")).toBe("fn f() {\n    a\n    |x");
    expect(back("rust", "fn f() {\n    a\n      |")).toBe("fn f() {\n    a\n    |");
    expect(back("go", "\t\t|")).toBe(null);
  });
});

describe("no editor real", () => {
  let w: any;
  beforeEach(async () => {
    w = await bootApp();
  });
  const key = (ta: HTMLTextAreaElement, k: string, o: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o });
    ta.dispatchEvent(e);
    return e.defaultPrevented;
  };

  it("escrever `{`, Enter e `}` num ficheiro Rust dá o bloco indentado, e o ficheiro muda", () => {
    const p = store().workspaceStore.root + "crates/lexer/src/lib.rs";
    store().workspaceStore.files[p].content = "fn f() ";
    tabs().openPath(p);
    const ta = document.getElementById("ed-ta") as HTMLTextAreaElement;
    ta.setSelectionRange(7, 7);
    expect(key(ta, "{")).toBe(true);
    expect(key(ta, "Enter")).toBe(true);
    expect(store().workspaceStore.files[p].content).toBe("fn f() {\n    \n}");
    expect(ta.selectionStart).toBe(13);
    // Ctrl+S, Ctrl+Z… são atalhos: ficam para quem os trata
    expect(key(ta, "(", { ctrlKey: true })).toBe(false);
    // o AltGr (Ctrl+Alt no WebKitGTK) escreve o `[` de um teclado português
    expect(key(ta, "[", { ctrlKey: true, altKey: true })).toBe(true);
    expect(store().workspaceStore.files[p].content).toBe("fn f() {\n    []\n}");
  });
});

describe("o completion sem servidor sugere as palavras-chave", () => {
  const copy = (k: string, p?: Record<string, string>) => (LSP_FALLBACK_MESSAGES.en as Record<string, string>)[k].replace("{file}", p?.file ?? "");
  it("num ficheiro Go vazio, `fu` dá `func`", () => {
    const wc = makeWordCompletion({ files: { currentKey: () => "/c/go/hello.go", others: () => [] }, copy: copy as never });
    const r = wc.at("fu", 2, false)!;
    expect(r.items.map((i) => i.label)).toContain("func");
    expect(r.items.find((i) => i.label === "func")).toMatchObject({ kind: 14, detail: "keyword" });
  });
  it("as palavras do ficheiro vêm primeiro; sem linguagem, nada de palavras-chave", () => {
    const wc = makeWordCompletion({ files: { currentKey: () => "/c/a.rs", others: () => [] }, copy: copy as never });
    const r = wc.at("let printer = 1;\npr", 19, false)!;
    expect(r.items[0].label).toBe("printer");
    expect(r.items.map((i) => i.label)).toContain("println!");
    const none = makeWordCompletion({ files: { currentKey: () => "/c/notes.xyz", others: () => [] }, copy: copy as never });
    expect(none.at("fu", 2, true)).toBe(null);
  });
});
