/* Paleta de salto — o ícone de cada linha: um ponto com a cor do estado (como na barra «Sessions»), ou do tipo. */
import type { PickItem } from "../application/ports";

export function itemIcon(it: Pick<PickItem, "kind" | "status">): string {
  const cls = it.status ? `s-${it.status}` : `k-${it.kind}`;
  return `<span class="jp-dot ${cls}" aria-hidden="true"></span>`;
}
