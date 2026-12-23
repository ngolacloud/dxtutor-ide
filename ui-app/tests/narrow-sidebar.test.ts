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

it("em Infra, o que se perde na barra estreita lê-se na dica; nomes e acções ficam", () => {
  const narrow = css("infra").split("@container infra-pane (max-width:260px){")[1];
  // sem «Propor», a frase fica: um nome sozinho parecia um título vazio
  expect(narrow).toContain(".ip-miss:has(.ip-ask)>span{display:none}");
  expect(narrow).not.toMatch(/\.(nm|ip-ask|mini)\{[^}]*display:none/);
});

it("num commit, a mensagem fica com a linha toda e as refs passam para baixo", () => {
  const narrow = css("scm").split("@container scm-pane (max-width:260px){")[1].split("@container")[0];
  expect(narrow).toContain(".sc-msg{flex:1 0 100%}");
  expect(narrow).toContain(".sc-cm{flex-wrap:wrap");
  expect(css("scm")).not.toMatch(/\.sc-(msg|ref)\{[^}]*display:none/);
});

it("o nome comprido de um ramo, na etiqueta de um commit, acaba em reticências (um texto solto num flex não as tem)", () => {
  const ref = css("scm").match(/#pane-scm \.sc-ref\{([^}]*)\}/)![1];
  expect(ref).toContain("text-overflow:ellipsis");
  expect(ref).not.toContain("flex;");
});

it("o cabeçalho de um painel tem a mesma altura com e sem botões", () => {
  const shell = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../src/features/shell.css"), "utf8");
  expect(shell.match(/\.side-hd\{([^}]*)\}/)![1]).toContain("min-height:42px");
});
