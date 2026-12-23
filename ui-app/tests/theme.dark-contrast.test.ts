// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { bootApp } from "./harness";

/* O texto secundário lê-se nos temas escuros: pelo menos 4,5:1 (WCAG AA) nos fundos onde aparece. Estava a 3,5:1. */
type Theme = Record<string, string>;
let slate: Theme;
beforeAll(async () => { await bootApp(); slate = (await import("../src/features/theme")).THEMES["Slate índigo"]; });
const root: Theme = Object.fromEntries([...readFileSync("ui-app/src/app/styles/theme.css", "utf8").matchAll(/(--[a-z-]+):(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));

const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

it.each(["Grafite laranja", "Slate índigo"])("%s: o texto secundário lê-se e a hierarquia mantém-se", (name) => {
  const t = name === "Slate índigo" ? { ...root, ...slate } : root;
  for (const fg of ["--fg-dim", "--fg-muted"])
    for (const bg of ["--bg-side", "--bg-editor", "--bg-elevated", "--bg-menu", "--bg-status", "--bg-panel"])
      expect(ratio(t[fg], t[bg]), `${fg} em ${bg}`).toBeGreaterThanOrEqual(4.5);
  // três níveis que se distinguem: texto, legenda, detalhe
  expect(ratio(t["--fg"], t["--fg-dim"])).toBeGreaterThan(1.8);
  expect(ratio(t["--fg-dim"], t["--fg-muted"])).toBeGreaterThan(1.3);
});
