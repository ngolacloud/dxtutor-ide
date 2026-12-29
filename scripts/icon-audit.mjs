#!/usr/bin/env node
// Mede a geometria REAL de cada ícone da interface (a tabela `P` do ui-app/src/app/icons.ts) e reprova
// o que está fora de tom. Desenha os ícones num motor de desenho a sério (Chromium, pelo Playwright
// que os e2e já usam) e lê o `getBBox()` de cada `<svg>` — que conta os `transform` dos filhos.
//
//   node scripts/icon-audit.mjs            mede e reprova (código 1) um ícone cortado, fora do
//                                          tamanho de tom ou descentrado
//   node scripts/icon-audit.mjs --list     imprime a medição de todos, por nome
//
// Porque existe: a 2026-12-01 a medição encontrou o `folder` a desenhar fora do viewBox (x -0.6),
// o `collapse`, o `python`, o `rust`, o `cloud` e o `sparkle` descentrados, e todas as formas
// marcadas `class="fill"` a desenharem-se em CONTORNO (faltava a regra no base.css). Sem medir,
// nada disto se vê num ícone de 16 px.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const list = process.argv.includes("--list");

/** Tolerâncias: um ícone de 16 unidades com traço de 1.15 (metade sai para fora da caixa de tinta). */
const STROKE_HALF = 1.15 / 2;
const OFF_CENTRE = 0.8; // quanto o centro da tinta pode fugir de (8,8)
const SMALL = 0.72; // fracção da mediana abaixo da qual o ícone é pequeno demais
const BIG = 1.28;
/** Estes são estreitos/pequenos por natureza (uma seta e um X), como no VS Code: não são defeitos. */
const THIN = new Set(["chev", "close", "win-close", "win-min", "dots", "minus", "commit"]);

const lines = readFileSync(resolve(ROOT, "ui-app/src/app/icons.ts"), "utf8").split("\n");
const end = lines.findIndex((l) => l.includes("export function svg("));
if (end < 0) {
  console.error("✗ não encontrei a tabela de ícones no ui-app/src/app/icons.ts");
  process.exit(1);
}
const icons = [...lines.slice(0, end).join("\n").matchAll(/^\s*'?([a-zA-Z0-9_-]+)'?\s*:\s*'(.*)',\s*$/gm)].map((m) => ({
  name: m[1],
  frag: m[2].replace(/\\'/g, "'"),
}));
if (icons.length < 40) {
  console.error(`✗ só li ${icons.length} ícones: a tabela mudou de forma?`);
  process.exit(1);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(
  `<!doctype html><body style="margin:0">${icons
    .map(
      (i) =>
        `<svg data-name="${i.name}" width="16" height="16" viewBox="0 0 16 16" style="fill:none;stroke:#000;stroke-width:1.15">${i.frag}</svg>`,
    )
    .join("")}</body>`,
);
const rows = await page.evaluate(() => {
  const out = [];
  for (const svg of document.querySelectorAll("svg[data-name]")) {
    const b = svg.getBBox();
    const r = (n) => +n.toFixed(2);
    out.push({
      name: svg.dataset.name,
      parts: svg.querySelectorAll("path,rect,circle,line,polyline").length,
      x0: r(b.x), y0: r(b.y), x1: r(b.x + b.width), y1: r(b.y + b.height),
      w: r(b.width), h: r(b.height),
      cx: r(b.x + b.width / 2), cy: r(b.y + b.height / 2),
    });
  }
  return out;
});
await browser.close();

const side = (r) => Math.max(r.w, r.h);
const sorted = [...rows].sort((a, b) => side(a) - side(b));
const med = side(sorted[Math.floor(sorted.length / 2)]);
const fmt = (r) =>
  `${r.name.padEnd(14)} caixa ${String(r.w).padStart(6)}x${String(r.h).padEnd(6)} centro (${r.cx}, ${r.cy})  x ${r.x0}..${r.x1}  y ${r.y0}..${r.y1}`;

if (list) {
  console.log(`${rows.length} ícones | lado de tom (mediana) = ${med}`);
  [...rows].sort((a, b) => a.name.localeCompare(b.name)).forEach((r) => console.log("  " + fmt(r)));
}

const problems = [];
for (const r of rows) {
  if (!r.parts) problems.push(`${r.name}: nenhuma forma`);
  if (r.x0 - STROKE_HALF < -0.05 || r.y0 - STROKE_HALF < -0.05 || r.x1 + STROKE_HALF > 16.05 || r.y1 + STROKE_HALF > 16.05)
    problems.push(`${r.name}: desenha fora do viewBox (com o traço) — ${fmt(r)}`);
  if (Math.abs(r.cx - 8) > OFF_CENTRE || Math.abs(r.cy - 8) > OFF_CENTRE) problems.push(`${r.name}: descentrado — ${fmt(r)}`);
  if (THIN.has(r.name)) continue;
  if (side(r) < med * SMALL) problems.push(`${r.name}: pequeno demais (${side(r)} vs tom ${med}) — ${fmt(r)}`);
  if (side(r) > med * BIG) problems.push(`${r.name}: grande demais (${side(r)} vs tom ${med}) — ${fmt(r)}`);
}

if (problems.length) {
  console.error(`✗ ${problems.length} problema(s) nos ícones (${rows.length} medidos, tom ${med}):`);
  problems.forEach((p) => console.error("  " + p));
  process.exit(1);
}
console.log(`✓ ${rows.length} ícones: dentro do viewBox, centrados e no tamanho de tom (${med})`);
