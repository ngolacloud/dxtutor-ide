/* A escala visual da app (app/styles/theme.css): raios e letra saem dos tokens. Um número solto numa feature
   é como a UI voltava a ter nove raios e meios píxeis diferentes. */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const SRC = resolve(__dirname, "../src");
const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => f.endsWith(".css") && !f.endsWith("theme.css")).map((f) => join(SRC, f));
const css = files.map((f) => ({ file: relative(SRC, f), text: readFileSync(f, "utf-8").replace(/\/\*[\s\S]*?\*\//g, "") }));
/** Onde a letra tem de bater com a grelha do editor ou do terminal, e não com a escala da moldura. */
const CODE_GRID = ["features/editor.css", "features/lsp/styles.css", "features/terminal.css", "features/diff/styles.css", "features/comments/styles.css"];
const all = (re: RegExp, skip: string[] = []): string[] =>
  css.filter((c) => !skip.includes(c.file)).flatMap((c) => [...c.text.matchAll(re)].map((m) => `${c.file}: ${m[0]}`));

describe("escala visual", () => {
  it("um raio de 4 px ou mais é um token", () => {
    expect(all(/border-radius:[^;}]*\b(?:[4-9]|\d{2,})px[^;}]*/g)).toEqual([]);
  });
  it("a letra não tem meios píxeis nem um tamanho que a escala já tenha", () => {
    expect(all(/font-size:\s*(?:\d+\.5|9|1[0-7]|2[0-2])px/g, CODE_GRID).filter((x) => !x.endsWith("8.5px"))).toEqual([]);
  });
  it("não há títulos em maiúsculas", () => {
    expect(all(/[^{}]*\{[^{}]*text-transform:\s*uppercase/g).filter((x) => !x.includes("::first-letter"))).toEqual([]);
  });
  it("todos os tokens usados existem", () => {
    const theme = readFileSync(join(SRC, "app/styles/theme.css"), "utf-8");
    const used = new Set(css.flatMap((c) => [...c.text.matchAll(/var\((--(?:r|fs)-[\w-]+)/g)].map((m) => m[1])));
    expect([...used].filter((v) => !theme.includes(`${v}:`))).toEqual([]);
  });
});
