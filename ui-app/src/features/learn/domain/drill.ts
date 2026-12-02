/* ═════════ feature `learn` — domínio: o exercício de escrever um programa linha a linha (drill) ═════════
   Compara o que a pessoa escreveu com o alvo. Antes era posição a posição: uma linha em branco a mais punha todas as
   seguintes fora do sítio, e um Tab do editor (4 espaços) nunca batia com o tab do Go. Agora contam só as linhas com
   texto, pela ordem, sem a indentação nem os espaços do fim (o gofmt/rustfmt cuidam da forma; o exercício é o
   código). As linhas em branco do alvo mostram-se como espaço, sem número. PURO. */

export interface DrillState {
  /** as linhas do alvo */
  T: string[];
  /** a linha i do alvo é só espaço (mostra-se como intervalo, não conta) */
  blank: boolean[];
  /** a linha i do alvo já foi escrita (uma em branco: quando as de antes estão) */
  ok: boolean[];
  /** o número de cada linha com texto (1, 2, …), 0 nas em branco */
  num: number[];
  /** a próxima linha a escrever (-1 no fim) */
  cur: number;
  /** linhas com texto já escritas / todas */
  n: number;
  total: number;
  /** tudo escrito, e nada a mais */
  all: boolean;
}

const norm = (l: string): string => l.trim();

export function drillState(target: string[], typed: string): DrillState {
  const blank = target.map((l) => !norm(l));
  const lines = typed.split("\n").map(norm).filter(Boolean);
  const ok: boolean[] = [], num: number[] = [];
  let k = 0, seq = 0, cur = -1, n = 0, total = 0;
  target.forEach((l, i) => {
    if (blank[i]) { ok.push(cur < 0); num.push(0); return; }
    total++;
    num.push(++seq);
    const hit = cur < 0 && lines[k] === norm(l);
    if (hit) { k++; n++; } else if (cur < 0) cur = i;
    ok.push(hit);
  });
  return { T: target, blank, ok, num, cur, n, total, all: n === total && lines.length === total };
}
