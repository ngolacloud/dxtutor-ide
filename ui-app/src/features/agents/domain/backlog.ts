/* ═════════ feature `agents` — o registo da saída de um terminal (puro) ═════════
   O fim do que o agente escreveu, até `max` caracteres, para a vista o repor quando abre o separador ou volta a ele.
   Guarda os pedaços como chegaram (sem copiar o registo inteiro a cada pedaço: um agente que escreve muito fazia
   uma cópia de 512 KB por pedaço) e conta tudo o que já recebeu (`received`), para uma vista que deixou de escrever
   enquanto estava escondida saber o que lhe falta (`since`). */

export interface Backlog {
  /** o que ainda está guardado, por ordem */
  text(): string;
  /** quantos caracteres chegaram desde o início (os que caíram do registo contam) */
  received(): number;
  /** o que chegou depois de `mark` (um `received()` antigo); `null` se parte disso já caiu do registo */
  since(mark: number): string | null;
  push(s: string): void;
}

export function makeBacklog(max: number): Backlog {
  let chunks: string[] = [];
  /** índice do primeiro pedaço vivo (os anteriores já saíram; compacta-se de vez em quando) */
  let head = 0;
  let size = 0;
  let total = 0;

  function trim(): void {
    while (size > max) {
      const first = chunks[head];
      const over = size - max;
      if (first.length <= over) { size -= first.length; head++; continue; }
      chunks[head] = first.slice(over);
      size -= over;
    }
    if (head > 64 && head * 2 > chunks.length) { chunks = chunks.slice(head); head = 0; }
  }

  return {
    text: () => (head === 0 ? chunks.join("") : chunks.slice(head).join("")),
    received: () => total,
    since(mark: number): string | null {
      const want = total - mark;
      if (want <= 0) return "";
      if (want > size) return null;
      // do fim para trás, só os pedaços que faltam
      let need = want;
      let i = chunks.length - 1;
      const out: string[] = [];
      while (need > 0 && i >= head) {
        const c = chunks[i--];
        if (c.length <= need) { out.push(c); need -= c.length; } else { out.push(c.slice(c.length - need)); need = 0; }
      }
      return out.reverse().join("");
    },
    push(s: string): void {
      if (!s) return;
      total += s.length;
      chunks.push(s);
      size += s.length;
      trim();
    },
  };
}
