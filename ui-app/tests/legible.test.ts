// @vitest-environment jsdom
/* Coisas que não se liam (2026-12-23), medidas na app em 1024×700 nos três temas. */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { bpLabel } from "../src/features/debug/ui/dap-view";

const css = (f: string): string => readFileSync(join(resolve(__dirname, "../src/features"), f), "utf8");

it("a letra branca do ícone de uma extensão lê-se em qualquer cor (4,5:1)", () => {
  const shade = Number(css("ext/styles.css").match(/\.ex-ic\{[^}]*inset 0 0 0 40px rgba\(0,0,0,([\d.]+)\)/)![1]);
  const channel = (h: number, n: number): number => { const k = (n + h / 30) % 12, a = 0.45 * 0.45; return (0.45 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * (1 - shade); };
  const lin = (v: number): number => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  for (let h = 0; h < 360; h++) {
    const l = 0.2126 * lin(channel(h, 0)) + 0.7152 * lin(channel(h, 8)) + 0.0722 * lin(channel(h, 4));
    expect(1.05 / (l + 0.05), `hsl(${h})`).toBeGreaterThanOrEqual(4.5);
  }
});

it("a condição de um breakpoint, cortada na barra lateral, lê-se inteira na dica", () => {
  const host = document.createElement("div");
  host.innerHTML = bpLabel(((k: string, p?: Record<string, string>) => `${k}:${p?.c ?? ""}`) as never, { condition: 'total > 10 && name == "a"', enabled: true });
  expect(host.querySelector<HTMLElement>(".bpm")!.title).toBe('when:total > 10 && name == "a"');
});
