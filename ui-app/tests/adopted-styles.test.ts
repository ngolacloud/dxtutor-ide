import { beforeEach, describe, expect, it } from "vitest";
import { adoptStyle, openTerminal } from "../src/app/adopted-styles";

/* ADR-0012 B7: as folhas criadas em execução e o que o xterm cria. O CSP a deixá-las passar prova-se no
 * `csp.e2e.ts` (Chromium) e no auto-teste (WebKit). */

const sheets = (): string[] => document.adoptedStyleSheets.map((s) => [...s.cssRules].map((r) => (r as CSSStyleRule).selectorText).join());

describe("as folhas adoptadas", () => {
  beforeEach(() => { document.adoptedStyleSheets = []; });

  it("junta-se às que há, muda o texto e sai só ela", () => {
    const a = adoptStyle("a{color:red}"), b = adoptStyle();
    b.set("b{color:red}");
    expect(sheets()).toEqual(["a", "b"]);
    a.remove();
    expect(sheets()).toEqual(["b"]);
  });

  it("o <style> que o xterm cria ao abrir vai para uma folha, e sai com ele", () => {
    const host = document.createElement("div");
    let s!: HTMLElement;
    openTerminal({ open: (h) => { s = document.createElement("style"); h.appendChild(s); } }, host);
    s.textContent = ".xterm{color:red}";
    expect([s.tagName, s.textContent, s.childNodes.length, host.children.length]).toEqual(["TEMPLATE", ".xterm{color:red}", 0, 1]);
    expect(sheets()).toEqual([".xterm"]);
    s.remove();
    expect([sheets(), host.children.length]).toEqual([[], 0]);
  });

  it("a cor de uma célula acumula, pelo CSSOM; os outros atributos ficam como são", () => {
    const rows = { _document: document as Pick<Document, "createElement"> };
    openTerminal({ open: () => {}, _core: { _renderService: { _renderer: { value: { _rowFactory: rows } } } } } as { open(h: HTMLElement): void }, document.body);
    const c = rows._document.createElement("span");
    const add = (style: string): void => c.setAttribute("style", `${c.getAttribute("style") || ""}${style};`); // como o xterm faz
    add("background-color:#010203");
    add("color:#0a141e");
    c.setAttribute("title", "x");
    expect([c.style.backgroundColor, c.style.color, c.title]).toEqual(["rgb(1, 2, 3)", "rgb(10, 20, 30)", "x"]);
  });

  it("a janela só cria assim enquanto o terminal abre, mesmo que ele falhe", () => {
    expect(() => openTerminal({ open: () => { throw new Error("no"); } }, document.body)).toThrow("no");
    expect(document.createElement("style").tagName).toBe("STYLE");
  });
});
