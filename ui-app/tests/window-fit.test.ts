/* Numa janela pequena nenhum painel passa por cima de outro (2026-12-22, o relatório do dono a ~1650×1040 e menos).
   O jsdom não faz layout: o que se prova aqui são as regras que o garantem, lidas do CSS; a geometria mediu-se no
   Chromium e na app real (macOS) a 1024×700, 1280×800 e 1440×900. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = (f: string): string => readFileSync(resolve(__dirname, "../src", f), "utf-8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (src: string, sel: string): string => {
  const i = src.indexOf(sel + "{");
  expect(i, sel).toBeGreaterThanOrEqual(0);
  return src.slice(i, src.indexOf("}", i));
};

describe("as colunas da moldura cabem na janela", () => {
  const shell = css("features/shell.css");
  it("a coluna do editor pode encolher até 0 e as laterais desenham a largura limitada", () => {
    const mid = rule(shell, "  .mid");
    expect(mid).toContain("grid-template-columns:var(--act-w,48px) var(--side-x) minmax(0,1fr) var(--agent-x)");
    expect(mid).toMatch(/--side-x:min\(var\(--side-w\),max\(\d+px,\d+vw\)\)/);
    expect(mid).toMatch(/--agent-x:min\(var\(--agent-w\),max\(\d+px,\d+vw\)\)/);
    expect(shell).toContain("#rsz-side{left:calc(var(--act-w,48px) + var(--side-x) - 2px)}");
    expect(shell).toContain("#rsz-agent{right:calc(var(--agent-x) - 2px)}");
  });
  it("com a barra lateral à direita, as mesmas larguras limitadas", () => {
    const lay = css("features/layout/styles.css");
    expect(lay).toContain("grid-template-columns:var(--agent-x) minmax(0,1fr) var(--side-x) var(--act-w,48px)");
    expect(lay).not.toMatch(/grid-template-columns:[^;}]*var\(--(side|agent)-w\)/);
  });
  it("o editor não deixa o conteúdo mais largo alargar a coluna dele", () => {
    expect(rule(css("features/editor.css"), "  .edit")).toContain("grid-template-columns:minmax(0,1fr)");
  });
});

describe("dentro do editor", () => {
  const ed = css("features/editor.css");
  it("o minimapa sai num editor estreito", () => {
    expect(ed).toContain("container:ebody/inline-size");
    expect(ed).toMatch(/@container ebody \(max-width:\d+px\)\{\.minimap\{display:none\}\.ebody-scroll\.with-mm\{right:0\}\}/);
  });
  it("o Explain e o diff do turno ficam limitados a uma fracção do editor", () => {
    const cr = css("features/codereview/styles.css");
    expect(cr).toContain(".ebody.cr-split{--cr-x:min(var(--cr-w,480px),60%)}");
    expect(cr).toMatch(/\.cr-side\{[^}]*width:var\(--cr-x/);
    const cd = css("features/codev/styles.css");
    expect(cd).toContain(".ebody.td-split{--td-x:min(var(--td-w,460px),60%)}");
    expect(cd).toMatch(/\.td-side\{[^}]*width:var\(--td-x/);
  });
  it("as boas-vindas passam a uma coluna pela largura do editor, não da janela", () => {
    expect(css("features/welcome/styles.css")).toMatch(/@container ebody \(max-width:\d+px\)\{\.wel-cols\{grid-template-columns:minmax\(0,1fr\)/);
  });
});

it("o compositor do Co-Dev fica numa linha num painel estreito", () => {
  const cd = css("features/codev/styles.css");
  expect(cd).toMatch(/\.cc-bar\{[^}]*flex-wrap:nowrap/);
  // o nome do modelo é que encolhe: a regra dele vem depois do `flex:none` do chip, que tem o mesmo peso (o botão de
  // parar saía da caixa — medido em e2e/codev-composer.e2e.ts)
  expect(cd.indexOf(".cc-model{flex:0 1 auto")).toBeGreaterThan(cd.indexOf(".cc-chip{"));
  expect(cd.indexOf("@container (max-width:380px)")).toBeGreaterThan(cd.indexOf(".cc-chip{"));
});
