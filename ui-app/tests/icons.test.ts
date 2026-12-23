// Guarda dos ícones da interface (a tabela `P` do ui-app/src/boot.ts), do que se pode provar sem
// motor de desenho: cada forma marcada para preencher tem regra no CSS (o defeito de 2026-12-01 —
// desenhavam-se em contorno), nenhuma coordenada sai do viewBox de 16, e nenhum ícone fica vazio.
// A geometria exacta (caixa de tinta, centro, tamanho de tom) mede-se com `npm run icons:check`
// (scripts/icon-audit.mjs, Chromium pelo Playwright).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string): string => readFileSync(resolve(__dirname, p), "utf-8");

/** Os ícones da tabela: nome → fragmento SVG. */
function icons(): Map<string, string> {
  const src = read("../src/app/icons.ts").split("\n");
  const end = src.findIndex((l) => l.includes("export function svg("));
  expect(end).toBeGreaterThan(0);
  const out = new Map<string, string>();
  for (const m of src.slice(0, end).join("\n").matchAll(/^\s*'?([a-zA-Z0-9_-]+)'?\s*:\s*'(.*)',\s*$/gm)) {
    out.set(m[1], m[2]);
  }
  return out;
}

describe("ícones da interface", () => {
  const table = icons();

  it("a tabela tem os ícones todos e nenhum vazio", () => {
    expect(table.size).toBeGreaterThan(55);
    const empty = [...table].filter(([, frag]) => !/<(path|rect|circle|line|polyline)\b/.test(frag)).map(([n]) => n);
    expect(empty, "ícone sem nenhuma forma").toEqual([]);
  });

  it("uma forma marcada para preencher tem regra no CSS (senão desenha-se em contorno)", () => {
    const marked = [...table].filter(([, frag]) => /class="fill"/.test(frag)).map(([n]) => n);
    expect(marked.length).toBeGreaterThan(0);
    const base = read("../src/app/styles/base.css");
    /* o selector tem de apanhar um FILHO do svg, não só a classe no próprio svg */
    expect(base, "falta `svg.ico .fill{fill:currentColor}` no base.css").toMatch(/svg\.ico\s+\.fill\s*\{[^}]*fill:\s*currentColor/);
  });

  it("nenhum ícone pinta um buraco com a cor de fundo de um painel", () => {
    /* o `rust` fazia-o com `--bg-side` e o buraco aparecia errado fora da barra lateral: um buraco
       a sério é um subcaminho com `fill-rule="evenodd"` */
    const culprits = [...table].filter(([, frag]) => /ic-hole/.test(frag)).map(([n]) => n);
    expect(culprits).toEqual([]);
    expect(read("../src/app/styles/base.css")).not.toMatch(/\.ic-hole/);
  });

  it("nenhuma coordenada sai do viewBox de 16 (o `folder` desenhava até x = -0.6)", () => {
    const bad: string[] = [];
    for (const [name, frag] of table) {
      /* só as coordenadas ABSOLUTAS: as relativas dependem do ponto anterior (a geometria exacta é
         do `icons:check`). Um valor fora de [-0.5, 16.5] num comando absoluto é sempre defeito. */
      for (const m of frag.matchAll(/<(?:path|g)[^>]*\bd="([^"]+)"/g)) {
        for (const [, cmd, args] of m[1].matchAll(/([MLCSQTAHV])([^A-Za-z]*)/g)) {
          for (const n of args.match(/-?\d+(?:\.\d+)?/g) ?? []) {
            const v = Number(n);
            if (cmd === "A" && Math.abs(v) <= 1) continue; // flags e raios pequenos do arco
            if (v < -0.5 || v > 16.5) bad.push(`${name}: ${cmd}${n}`);
          }
        }
      }
      for (const m of frag.matchAll(/<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.-]+)" height="([\d.-]+)"/g)) {
        const [x, y, w, h] = m.slice(1).map(Number);
        if (x < -0.5 || y < -0.5 || x + w > 16.5 || y + h > 16.5) bad.push(`${name}: rect ${x},${y} ${w}x${h}`);
      }
      for (const m of frag.matchAll(/<circle cx="([\d.-]+)" cy="([\d.-]+)" r="([\d.-]+)"/g)) {
        const [cx, cy, r] = m.slice(1).map(Number);
        if (cx - r < -0.5 || cy - r < -0.5 || cx + r > 16.5 || cy + r > 16.5) bad.push(`${name}: circle ${cx},${cy} r${r}`);
      }
    }
    expect(bad, "coordenada fora do viewBox").toEqual([]);
  });

  it("o traço desenhado é o mesmo em todos os tamanhos (era 0,93 a 1,58 px)", () => {
    /* cada regra que muda o tamanho de um `svg.ico` tem de ajustar o `stroke-width` para o traço
       VISÍVEL continuar nos ~1,15 px da base (16 px): stroke-width ≈ 1.15 × 16 / tamanho */
    const files = ["../src/features/shell.css", "../src/features/codev/styles.css", "../src/features/panel/styles.css", "../src/features/codereview/styles.css"];
    const bad: string[] = [];
    for (const f of files) {
      for (const m of read(f).matchAll(/([^\n{}]*(?:svg\.ico|\.ico)[^\n{}]*)\{([^}]*)\}/g)) {
        const [, selector, rule] = m;
        const size = /width:\s*(\d+(?:\.\d+)?)px/.exec(rule);
        if (!size || Number(size[1]) === 16) continue;
        const sw = /stroke-width:\s*(\.?\d+(?:\.\d+)?)/.exec(rule);
        if (!sw) {
          bad.push(`${selector.trim()}: ${size[1]}px sem stroke-width`);
          continue;
        }
        const drawn = Number(sw[1]) * (Number(size[1]) / 16);
        if (Math.abs(drawn - 1.15) > 0.15) bad.push(`${selector.trim()}: traço desenhado ${drawn.toFixed(2)}px`);
      }
    }
    expect(bad, "ícone com traço fora do tom").toEqual([]);
  });
});
