/* A barra lateral estreita (2026-12-23). O jsdom não calcula layout: aqui guarda-se só a ordem por que as coisas cedem
   lugar, para uma regra nova não voltar a cortar o nome do ramo ou o da extensão. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const css = (f: string): string => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../src/features", f, "styles.css"), "utf8");

it("num ramo, o nome é o último a ceder: primeiro o resumo do commit, depois a etiqueta e a data", () => {
  const steps = [...css("scm").matchAll(/@container scm-pane \(max-width:(\d+)px\)\{(.*)\}\n/g)].map((m) => ({ px: Number(m[1]), rules: m[2] }));
  expect(steps.map((s) => s.px)).toEqual([300, 220]);
  expect(steps[0].rules).toContain(".sc-subj{display:none}");
  expect(steps[1].rules).toMatch(/\.sc-when,.*\.sc-pill\.head/);
  for (const s of steps) expect(s.rules).not.toMatch(/\.nm[^{]*\{[^}]*display:none/);
});

it("o nome de uma extensão parte de linha em vez de ser cortado", () => {
  const name = css("ext").match(/\.ex-t b\{([^}]*)\}/)![1];
  expect(name).toContain("overflow-wrap:anywhere");
  expect(name).not.toContain("nowrap");
});
