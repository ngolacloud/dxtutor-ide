/* ═════════ feature `testing` — ui: as peças partilhadas das vistas dos testes (2026-12-22) ═════════
   O ícone de estado (os ícones do conjunto da app: `check`, `close`; o ignorado, o por correr e o a correr
   desenham-se em CSS), a barra de progresso segmentada (SVG: passou/falhou/ignorado/por correr, animada
   enquanto corre, indeterminada quando a ferramenta não diz quantos há — as larguras são atributos do SVG,
   sem atributos de estilo no markup), as pastilhas de contagem e as linhas do detalhe de uma falha com o tom de cada uma.
   Markup puro; sem `window`. */

import { svg, esc } from "../../../core";
import { barFractions, detailTone, type BarCounts } from "../domain/detail";

export type Tone = "pass" | "fail" | "skip" | "run" | "idle";

/** O ícone de um estado; `label` vai para os leitores de ecrã (o ícone em si é decorativo). */
export function statusIcon(t: Tone, label = ""): string {
  const inner = t === "pass" ? svg("check") : t === "fail" ? svg("close") : t === "run" ? `<i class="tx-spin"></i>` : `<i></i>`;
  return `<span class="tx-ic tx-${t}" aria-hidden="true">${inner}</span>${label ? `<span class="tx-sr">${esc(label)}</span>` : ""}`;
}

/** um número do SVG com 2 casas no máximo */
const r2 = (x: number): string => String(Math.round(x * 100) / 100);

export interface BarOpts extends BarCounts {
  /** a correr: a barra mexe-se (brilho a passar) */
  running?: boolean;
  /** não se sabe quantos há e ainda nada acabou: a barra indeterminada */
  indeterminate?: boolean;
  size?: "lg" | "md" | "sm";
  /** o nome acessível da barra */
  label: string;
}

/** A barra segmentada (um `role="progressbar"` com o valor). */
export function segBar(o: BarOpts): string {
  const f = barFractions(o), size = o.size ?? "md";
  const ind = !!o.indeterminate && f.done === 0;
  const segs = (["pass", "fail", "skip"] as const).map((k) => ({ k, w: f[k] * 100 })).filter((g) => g.w > 0);
  let x = 0, rects = "";
  segs.forEach((g, i) => {
    /* uma fresta de 0,6% entre segmentos (e antes do que falta), só quando o segmento é largo o bastante */
    const cut = (i < segs.length - 1 || f.rest > 0) && g.w > 1.2 ? 0.6 : 0;
    rects += `<rect class="s-${g.k}" x="${r2(x)}" y="0" width="${r2(g.w - cut)}" height="1"/>`;
    x += g.w;
  });
  const now = Math.round(f.done * 100);
  const cls = `tx-bar tx-bar-${size}${o.running ? " is-run" : ""}${ind ? " is-ind" : ""}`;
  const aria = ind ? `aria-valuetext="${esc(o.label)}"` : `aria-valuemin="0" aria-valuemax="100" aria-valuenow="${now}"`;
  return `<span class="${cls}" role="progressbar" aria-label="${esc(o.label)}" ${aria}><svg viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true"><rect class="s-trk" x="0" y="0" width="100" height="1"/>${rects}${ind ? `<rect class="s-ind" x="0" y="0" width="28" height="1"/>` : ""}${o.running && !ind ? `<rect class="s-shim" x="0" y="0" width="14" height="1"/>` : ""}</svg></span>`;
}

/** O nome de um teste: primeiro o próprio (o que se procura), depois o módulo, esbatido — é o módulo que se corta quando
 *  o pane é estreito, não o nome. */
export function testName(name: string): string {
  const i = name.lastIndexOf("::"), mod = i > 0 ? name.slice(0, i) : "";
  return `<span class="nm notr">${esc(i > 0 ? name.slice(i + 2) : name)}</span>${mod ? `<span class="tx-mod notr">${esc(mod)}</span>` : ""}`;
}

/** Uma pastilha de contagem (`<b>3</b> passed`): o número em destaque e o rótulo. */
export const chip = (tone: Tone | "tot" | "rate", n: string | number, label: string, title = ""): string =>
  `<span class="tx-chip c-${tone}${n === 0 ? " is-zero" : ""}"${title ? ` title="${esc(title)}"` : ""}><b>${esc(String(n))}</b> ${esc(label)}</span>`;

/** As linhas de um detalhe/saída de falha, cada uma com o seu tom (o esperado, o obtido, o erro, o sítio). */
export function detailLines(lines: string[]): string {
  return lines.map((l) => { const t = detailTone(l); return t ? `<span class="dl-${t}">${esc(l)}</span>` : esc(l); }).join("\n");
}
