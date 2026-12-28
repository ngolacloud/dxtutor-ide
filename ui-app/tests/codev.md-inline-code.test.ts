/** O código em linha das mensagens do chat do Co-Dev: o que está entre acentos graves sai tal como foi escrito, e o
 *  negrito só vale fora dele (`**** **** 9012` perdia asteriscos). */
import { beforeAll, describe, expect, it } from "vitest";

describe("md do chat: código em linha", () => {
  let md: (t: unknown) => string;
  beforeAll(async () => {
    ({ md } = await import("../src/features/codev/ui/chat-view"));
  });

  it.each([
    ["asteriscos duplos", "Mostra `**** **** 9012`.", "Mostra <code>**** **** 9012</code>."],
    ["negrito dentro do código", "Escreve `**x**`.", "Escreve <code>**x**</code>."],
    ["asteriscos em dois códigos", "De `f(**a)` a `g(**b)`.", "De <code>f(**a)</code> a <code>g(**b)</code>."],
    ["HTML e cifrões", "`<b>**$&**</b>`", "<code>&lt;b&gt;**$&amp;**&lt;/b&gt;</code>"],
    ["negrito à volta de código com asteriscos", "**usa `a ** b` aqui**", "<b>usa <code>a ** b</code> aqui</b>"],
    ["título e lista", "# O `**p**`\n- o `**q**`", "<b>O <code>**p**</code></b><br>• o <code>**q**</code>"],
  ])("fica tal como foi escrito: %s", (_n, src, html) => {
    expect(md(src)).toBe(html);
  });

  it.each([
    ["negrito", "um **dois** três", "um <b>dois</b> três"],
    ["negrito à volta de código", "**usa `x` aqui**", "<b>usa <code>x</code> aqui</b>"],
    ["asteriscos simples", "um *dois* e `a *b* c`", "um *dois* e <code>a *b* c</code>"],
    ["título, lista e linhas", "## T\n- a\n* b\nfim", "<b>T</b><br>• a<br>• b<br>fim"],
    ["a marca escrita no texto", "<code></code> e `x`", "&lt;code&gt;&lt;/code&gt; e <code>x</code>"],
    ["bloco de código", "`a`\n```ts\n**x** `y`\n```\n`b`", "<code>a</code><br><pre>**x** `y`\n</pre><br><code>b</code>"],
  ])("fora do código continua igual: %s", (_n, src, html) => {
    expect(md(src)).toBe(html);
  });
});
