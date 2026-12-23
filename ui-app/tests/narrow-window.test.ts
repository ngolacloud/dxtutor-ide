import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/* Janelas pequenas: o jsdom não faz layout, por isso aqui guardam-se as regras de que ele depende (vistas a 1024×700). */
const css = (f: string): string => readFileSync(`ui-app/src/${f}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** O que as regras de um selector declaram, juntas. */
const rules = (text: string, selector: string): string =>
  [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === selector).map((m) => m[2]).join(";");

describe("janelas pequenas", () => {
  it("a fila de separadores do painel inferior desliza só na horizontal", () => {
    const r = rules(css("features/shell.css"), ".panel-tabs");
    expect(r).toContain("overflow:auto hidden");
    expect(r).not.toContain("overflow-x");
  });

  it("as acções do painel inferior nunca encolhem nem ficam cortadas", () => {
    const r = rules(css("features/shell.css"), ".panel-tools");
    expect(r).toContain("flex:1 0 auto");
    expect(r).toContain("position:sticky");
    expect(r).not.toContain("overflow:hidden");
  });

  it("na Infra, uma linha com etiquetas parte em duas em vez de as cortar", () => {
    expect(rules(css("features/infra/styles.css"), "#pane-infra .ip .scm-row:has(.tag)")).toContain("flex-wrap:wrap");
  });
});
