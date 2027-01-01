/* As peças das páginas das Definições: uma linha (o que é, o que faz, o controlo) e uma escolha de poucas opções. */
import { esc } from "../../../core";

export const row = (label: string, sub: string, control: string): string =>
  `<div class="set-row"><div class="set-l"><b>${label}</b>${sub ? `<span>${sub}</span>` : ""}</div><div class="set-c">${control}</div></div>`;

export const segmented = (action: string, xs: Array<{ id: string; on: boolean; html: string }>): string =>
  `<div class="set-seg">${xs.map((x) => `<button class="${x.on ? "on" : ""}" aria-pressed="${x.on}" data-action="${action}" data-on="${esc(x.id)}">${x.html}</button>`).join("")}</div>`;
