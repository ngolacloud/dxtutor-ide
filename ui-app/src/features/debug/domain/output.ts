/* A saída do programa no painel Run and Debug.

   O console do depurador mostra TEXTO, não cores: desenha-se num `<pre>` por `esc()`, e as
   sequências do terminal que o programa escreve (`ESC[39m` das cores, `ESC]0;…BEL` do título)
   apareciam tal e qual, como `[39m[49m[0m[?`. Tirá-las não é só cosmético — a mesma saída
   alimenta a leitura do panic (`exception.ts`) e o que vai ao Co-Dev (`dap.ts`), e uma
   sequência pelo meio parte as duas.

   Limpa-se à ENTRADA (o `onOutput` do adaptador), que é o único sítio por onde a saída entra:
   quem a lê depois recebe-a já limpa e não precisa de se lembrar disto. */
import { stripAnsi } from "../../runner/domain/log";

/** Uma sequência que o pedaço cortou a meio: acaba em ESC, em `ESC[…` ou num OSC por fechar. */
// eslint-disable-next-line no-control-regex -- é mesmo para apanhar os caracteres de controlo do terminal
const PARTIAL = /\u001b(?:\[[0-?]*[ -/]*|\][^\u0007\u001b]*)?$/;

/** Nunca segurar mais do que isto: um ESC solto no fim da saída não fica preso para sempre. */
const MAX_CARRY = 256;

export interface OutputCleaner {
  /** O pedaço sem as sequências do terminal (`""` quando o pedaço era só isso). */
  push(chunk: string): string;
  /** Começou outra sessão: o que ficou por fechar não é dela. */
  reset(): void;
}

/** Limpa a saída pedaço a pedaço, sem partir uma sequência que venha dividida entre dois. */
export function makeOutputCleaner(): OutputCleaner {
  let carry = "";
  return {
    push(chunk) {
      const all = carry + chunk;
      const m = PARTIAL.exec(all);
      // uma sequência incompleta no fim espera pelo resto, mas só até MAX_CARRY
      if (m && all.length - m.index <= MAX_CARRY) {
        carry = all.slice(m.index);
        return stripAnsi(all.slice(0, m.index));
      }
      carry = "";
      return stripAnsi(all);
    },
    reset() {
      carry = "";
    },
  };
}
