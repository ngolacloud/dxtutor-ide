// O grafo à GitLens (2026-12-22): a coluna das lanes tem um tecto (a mensagem fica à vista), os nós levam a inicial só
// quando cabe, e o painel Explain não fica por cima de um separador que não é de um ficheiro.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { graphScale } from "../src/features/scm/ui/graph-view";

/* do ficheiro do teste, não da pasta de onde se corre (o CI corre da raiz) */
const source = (p: string) => readFileSync(resolve(__dirname, "../src/features", p), "utf8");

describe("graphScale", () => {
  it("poucas lanes: folgadas, com a inicial do autor no nó", () => {
    expect(graphScale(3)).toMatchObject({ w: 22, r: 9, initials: true });
  });
  it("muitas lanes: apertam-se e a coluna não passa do tecto", () => {
    for (const n of [1, 5, 12, 20, 40, 90]) expect(graphScale(n).gw).toBeLessThanOrEqual(260);
    expect(graphScale(20).initials).toBe(false);
    expect(graphScale(20).w).toBeLessThan(graphScale(5).w);
  });
  it("num separador estreito a coluna leva 22% da largura, nunca menos de 96 px", () => {
    expect(graphScale(20, 700).gw).toBeLessThanOrEqual(154);
    expect(graphScale(90, 300).gw).toBeLessThanOrEqual(96);
  });
});

it("o painel Explain sai do caminho num separador sem ficheiro", () => {
  const css = source("codereview/styles.css");
  expect(css).toContain(".ebody.cr-split:has(>.no-file)>.cr-side{display:none}");
  expect(source("tabs.ts")).toContain('classList.toggle("no-file", !t?.path)');
});
