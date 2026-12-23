import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/* Os dois Studios em pouco espaço: o jsdom não faz layout, por isso guardam-se as regras (vistas a 1024×700). */
const css = readFileSync("ui-app/src/features/studio.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

it("com o separador estreito, o detalhe vai para baixo da tela e nunca desaparece", () => {
  const narrow = /@container ebody \(max-width:760px\)\{([\s\S]*?)\n {2}\}/.exec(css)?.[1] ?? "";
  expect(narrow).toContain("grid-template-columns:150px minmax(0,1fr)");
  expect(narrow).toMatch(/\.st-insp\{width:auto/);
  expect(css).not.toMatch(/\.st-insp\{display:none/);
});

it("os títulos do catálogo de arquitectura têm estilo", () => {
  expect(readFileSync("ui-app/src/features/arch/ui/view.ts", "utf8")).toContain('class="st-ct"');
  expect(css).toMatch(/\.st-ct\{[^}]*padding/);
});
