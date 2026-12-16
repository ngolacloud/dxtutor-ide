import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/* As lições do harness (`docs/harness/lessons.md`, ADR-0009 H9.2) leem-se pela skill `/adr` antes de cada fatia: cada
 * uma tem de dizer o que aconteceu, a regra e como se verifica, por esta ordem, e os números seguem-se sem repetir. */

const FILE = resolve(__dirname, "../../docs/harness/lessons.md");
const PARTS = ["**Aconteceu:**", "**Regra:**", "**Verifica-se:**"] as const;

function lessonProblems(md: string): string[] {
  const problems: string[] = [];
  const sections = md.split(/^## /m).slice(1);
  if (sections.length === 0) problems.push("nenhuma lição (## L<n> — título)");
  sections.forEach((s, i) => {
    const head = s.split("\n", 1)[0];
    const m = /^L(\d+) — (\S.*)$/.exec(head);
    if (!m) { problems.push(`título fora do formato «L<n> — título»: «${head}»`); return; }
    const id = `L${m[1]}`;
    if (Number(m[1]) !== i + 1) problems.push(`${id}: devia ser L${i + 1} (os números seguem-se)`);
    const body = s.slice(head.length);
    let at = -1;
    for (const p of PARTS) {
      const count = body.split(p).length - 1;
      if (count !== 1) { problems.push(`${id}: ${p} aparece ${count} vezes (tem de aparecer uma)`); continue; }
      const pos = body.indexOf(p);
      if (pos < at) problems.push(`${id}: ${p} fora de ordem`);
      at = pos;
      const text = body.slice(pos + p.length).split("\n\n", 1)[0].trim();
      if (text.length < 10) problems.push(`${id}: ${p} vazio`);
    }
  });
  return problems;
}

describe("as lições do harness", () => {
  it("cada lição tem título, o que aconteceu, a regra e a verificação, numeradas em sequência", () => {
    expect(lessonProblems(readFileSync(FILE, "utf-8"))).toEqual([]);
  });

  it("o verificador apanha uma lição mal escrita", () => {
    const bad = [
      "# Lições", "",
      "## L1 — Boa", "", "**Aconteceu:** isto aconteceu assim.", "", "**Regra:** faz-se assim e não assado.", "",
      "**Verifica-se:** corre-se o teste certo.", "",
      "## L3 — Salta um número", "", "**Regra:** sem o que aconteceu.", "", "**Aconteceu:** depois da regra.", "",
      "## Sem número", "",
    ].join("\n");
    const p = lessonProblems(bad);
    expect(p).toContain("L3: devia ser L2 (os números seguem-se)");
    expect(p).toContain("L3: **Regra:** fora de ordem");
    expect(p).toContain("L3: **Verifica-se:** aparece 0 vezes (tem de aparecer uma)");
    expect(p.some((x) => x.startsWith("título fora do formato"))).toBe(true);
  });
});
