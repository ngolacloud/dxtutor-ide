import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/* O `CLAUDE.md` é o índice; o que é só de uma área vive em `docs/areas/<área>.md` (ADR-0009 H9.6).
 * O Co-Dev lê-o inteiro só até 12 KB (`tutor_agent::context`), por isso cresce devagar: cada área
 * nova vai para o seu ficheiro e entra na tabela «Áreas». Este teste guarda as três regras. */

const ROOT = resolve(__dirname, "../..");
const CLAUDE = readFileSync(resolve(ROOT, "CLAUDE.md"), "utf-8");
const AREAS = resolve(ROOT, "docs/areas");
const MAX_LINES = 600;

describe("o CLAUDE.md e as áreas", () => {
  it(`o CLAUDE.md tem no máximo ${MAX_LINES} linhas (o resto vai para docs/areas/)`, () => {
    const lines = CLAUDE.split("\n").length;
    expect(lines, `CLAUDE.md tem ${lines} linhas — passa o texto de uma área para docs/areas/`).toBeLessThanOrEqual(MAX_LINES);
  });

  it("cada ficheiro de docs/areas/ está na tabela «Áreas» do CLAUDE.md", () => {
    const files = readdirSync(AREAS).filter((f) => f.endsWith(".md"));
    expect(files.length).toBeGreaterThan(0);
    const missing = files.filter((f) => !CLAUDE.includes(`(docs/areas/${f})`));
    expect(missing, "áreas sem linha na tabela do CLAUDE.md").toEqual([]);
  });

  it("cada ligação do CLAUDE.md a docs/areas/ aponta para um ficheiro que existe", () => {
    const links = [...CLAUDE.matchAll(/\]\((docs\/areas\/[^)]+)\)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(0);
    const broken = links.filter((l) => !existsSync(resolve(ROOT, l)));
    expect(broken, "ligações partidas").toEqual([]);
  });

  it("cada área começa por um título e diz que é parte do CLAUDE.md", () => {
    for (const f of readdirSync(AREAS).filter((x) => x.endsWith(".md"))) {
      const text = readFileSync(resolve(AREAS, f), "utf-8");
      expect(text.startsWith("# "), f).toBe(true);
      expect(text, f).toContain("Parte do `CLAUDE.md`");
    }
  });
});
