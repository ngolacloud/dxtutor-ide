// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { bootApp } from "./harness";

/* O tema claro lê-se: cada cor de texto tem pelo menos 4,5:1 (WCAG AA) nos fundos onde aparece. As cores do código
   só existiam para fundo escuro, e no tema claro ficavam entre 1,5:1 e 2,1:1 (2026-12-23). */
type Theme = Record<string, string>;
let light: Theme;
beforeAll(async () => { await bootApp(); light = (await import("../src/features/theme")).THEMES["Papel claro"]; });

const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

describe("contraste do tema claro", () => {
  it("o texto e as cores de estado lêem-se nos fundos da app", () => {
    for (const fg of ["--fg", "--fg-dim", "--fg-muted", "--accent-hover", "--green", "--red", "--yellow", "--blue", "--cyan", "--purple", "--git-u", "--git-m", "--git-d"])
      for (const bg of ["--bg-side", "--bg-editor", "--bg-status", "--bg-elevated", "--bg-base", "--bg-menu", "--bg-input"])
        expect(ratio(light[fg], light[bg]), `${fg} em ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it("redefine todas as cores do código, e lêem-se no editor", () => {
    const css = readFileSync("ui-app/src/app/styles/theme.css", "utf8");
    const syn = [...new Set([...css.matchAll(/(--syn-[a-z]+):/g)].map((m) => m[1]))];
    expect(syn.length).toBeGreaterThanOrEqual(8);
    for (const k of syn) expect(ratio(light[k] ?? "#ffffff", light["--bg-editor"]), k).toBeGreaterThanOrEqual(4.5);
  });

  it("o texto dos botões principais lê-se, e o do botão verde também", () => {
    expect(ratio(light["--on-green"], light["--green"])).toBeGreaterThanOrEqual(4.5);
    expect(ratio("#ffffff", light["--accent"])).toBeGreaterThanOrEqual(4.5);
  });
});
