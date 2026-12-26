/** O código em linha do `mdFull` (enunciados dos cursos): o que está entre acentos graves sai tal como foi escrito, e o
 *  negrito e o itálico só valem fora dele. Uma máscara de cartão (`**** **** 9012`) perdia asteriscos. */
import { beforeAll, describe, expect, it } from "vitest";

describe("mdFull: código em linha", () => {
  let mdFull: (s: unknown) => string;
  beforeAll(async () => {
    ({ mdFull } = await import("../src/core"));
  });

  it.each([
    ["asteriscos duplos", "Mostra `**** **** 9012`.", "<p>Mostra <code>**** **** 9012</code>.</p>"],
    ["negrito dentro do código", "Escreve `**x**`.", "<p>Escreve <code>**x**</code>.</p>"],
    ["asteriscos simples", "Calcula `a *b* c`.", "<p>Calcula <code>a *b* c</code>.</p>"],
    ["asteriscos em dois códigos", "De `f(*a)` a `g(*b)`.", "<p>De <code>f(*a)</code> a <code>g(*b)</code>.</p>"],
    ["HTML escapado", "Usa `<b>*$&*</b>`.", "<p>Usa <code>&lt;b&gt;*$&amp;*&lt;/b&gt;</code>.</p>"],
    ["negrito à volta de código com asteriscos", "**usa `a ** b` aqui**", "<p><b>usa <code>a ** b</code> aqui</b></p>"],
    ["itálico à volta de código com asteriscos", "*usa `a * b` aqui*", "<p><i>usa <code>a * b</code> aqui</i></p>"],
    ["título e lista", "# O `*p*`\n\n- o `**q**`", "<h3>O <code>*p*</code></h3><ul><li>o <code>**q**</code></li></ul>"],
  ])("fica tal como foi escrito: %s", (_n, src, html) => {
    expect(mdFull(src)).toBe(html);
  });

  it.each([
    ["negrito e itálico", "um **dois** e *três*", "<p>um <b>dois</b> e <i>três</i></p>"],
    ["negrito à volta de código", "**usa `x` aqui**", "<p><b>usa <code>x</code> aqui</b></p>"],
    ["itálico à volta de código", "*usa `x` aqui*", "<p><i>usa <code>x</code> aqui</i></p>"],
    ["a marca escrita no texto", "<code></code> e `x`", "<p>&lt;code&gt;&lt;/code&gt; e <code>x</code></p>"],
  ])("fora do código continua igual: %s", (_n, src, html) => {
    expect(mdFull(src)).toBe(html);
  });
});
