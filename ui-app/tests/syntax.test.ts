// O realce de sempre (features/syntax.ts): um comentário de bloco atravessa linhas e fica inteiro um comentário.
import { describe, expect, it } from "vitest";
import { blockStarts, hlLine, hlLines } from "../src/features/syntax";

/** só o texto dentro de cada span de uma classe */
const spans = (html: string, cls: string): string[] =>
  [...html.matchAll(new RegExp(`<span class="${cls}">(.*?)</span>`, "g"))].map((m) => m[1]);

describe("comentários de bloco com várias linhas", () => {
  // o cabeçalho do editor.ts da captura de 2026-12-01: o corpo saía como código
  const src = [
    "/* ═══ dxtutor IDE — feature: Editor ═══",
    "   Feature-folha da reestruturação. Detém o subsistema EDITOR que",
    "   vivia no monólito `app.ts` (secção `/* editor *\u200b/`): o corpo", // o editor.ts tem um espaço de largura zero: um `*/` fecharia o comentário
    "   Os CONSUMIDORES ficam no monólito. Do core importa-se só o que é dono de lá. */",
    "",
    'import { $, esc } from "../core";',
  ];

  it("cada linha do corpo é um só comentário, sem tipos, strings nem palavras-chave dentro", () => {
    const out = hlLines(src, "ts");
    for (const line of out.slice(0, 4)) {
      expect(line.startsWith('<span class="cm">')).toBe(true);
      for (const cls of ["ty", "str", "kw", "fn"]) expect(spans(line, cls)).toEqual([]);
    }
    expect(out[4]).toBe("");
    expect(spans(out[5], "kw")).toEqual(["import", "from"]);
    expect(spans(out[5], "str")).toEqual(["&quot;../core&quot;"]);
  });

  it("o fecho a meio da linha devolve o resto ao código", () => {
    expect(hlLine("  fim */ const x = 1;", "ts", true)).toBe(
      '<span class="cm">  fim */</span> <span class="kw">const</span> x = <span class="num">1</span>;',
    );
  });

  it("um /* dentro de uma string ou depois de // não abre nada", () => {
    expect([...blockStarts(['const g = "src/*.ts";', "let a = 1;"], "ts")]).toEqual([0, 0]);
    expect([...blockStarts(["const g = 'src/*.ts';", "let a = 1;"], "ts")]).toEqual([0, 0]);
    expect([...blockStarts(["// a /* b", "let a = 1;"], "ts")]).toEqual([0, 0]);
    expect([...blockStarts(["x /* a */ y /* b", "c", "d */ e", "f"], "ts")]).toEqual([0, 1, 1, 0]);
  });

  it("no Rust o lifetime não é uma string e o comentário de bloco também conta", () => {
    expect([...blockStarts(["fn f<'a>(x: &'a str) { /* a", "b */ }"], "rs")]).toEqual([0, 1]);
    expect(spans(hlLine("let c = 'x'; fn f<'a>() {}", "rs"), "str")).toEqual(["&#39;x&#39;"]);
  });

  it("linguagens sem comentário de bloco nunca ficam dentro de um", () => {
    expect([...blockStarts(["a = '/*'", "/* b"], "py")]).toEqual([0, 0]);
    expect([...blockStarts(["<!-- a", "b -->", "c"], "html")]).toEqual([0, 1, 0]);
  });
});

describe("nomes e comentários por linguagem", () => {
  it("um nome com acento é um nome inteiro", () => {
    expect(spans(hlLine("const Detém = 1;", "ts"), "ty")).toEqual(["Detém"]);
  });

  it("na shell e no YAML o # só comenta depois de um espaço", () => {
    expect(spans(hlLine("n=${#arr[@]} # conta", "sh"), "cm")).toEqual([" # conta"]);
    expect(spans(hlLine("url: http://a#b", "yaml"), "cm")).toEqual([]);
    expect(spans(hlLine("curl https://x.y/z", "sh"), "cm")).toEqual([]);
  });

  it("no TypeScript `i-- ` e `# ` não são comentários", () => {
    expect(spans(hlLine("i-- ; x # y", "ts"), "cm")).toEqual([]);
  });
});
