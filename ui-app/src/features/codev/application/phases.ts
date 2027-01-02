/* ═════════ Co-Dev — caso de uso: propor a fase seguinte do projecto (ADR-0024 N4) ═════════
   Cada fase acaba com a proposta da seguinte, e nenhuma começa sozinha. Relê-se a fase quando um turno acaba, quando se
   abre uma pasta, numa conversa nova e quando o Project nasce; enquanto corre um turno não há proposta à vista. */

import { isNextPhase, type NextPhase, type Standing } from "../domain/phase";
import type { Start } from "../domain/start";

export interface PhasePorts {
  /** a pasta aberta (`null`: nenhuma) */
  root(): string | null;
  read(root: string): Promise<Standing | null>;
  /** um turno a correr, um projecto a nascer, ou nenhum agente com ferramentas: agora não se propõe nada */
  quiet(): boolean;
  show(s: Standing & { phase: NextPhase }): void;
  /** N5: o Project existe; falta acabar o arranque */
  showStart(s: Start): void;
  clear(): void;
  /** começa a fase numa conversa própria */
  start(phase: NextPhase): void;
  /** o que o botão propunha já não é a fase em que o projecto está */
  moved(): void;
  later(f: () => void): void;
}

export function makePhases(p: PhasePorts) {
  let asked = 0;

  async function draw(n: number): Promise<Standing | null> {
    const root = p.root();
    const s = root && !p.quiet() ? await p.read(root).catch(() => null) : null;
    // meanwhile: a turn started, another folder opened, or it was asked again
    if (n !== asked || p.quiet() || p.root() !== root) return null;
    p.clear();
    if (s && isNextPhase(s.phase)) p.show({ ...s, phase: s.phase });
    else if (s?.start) p.showStart(s.start);
    return s;
  }

  return {
    /** Relê a fase e mostra a proposta (vários pedidos seguidos dão uma leitura). */
    refresh(): void {
      const n = ++asked;
      p.later(() => {
        if (n === asked) void draw(n);
      });
    },
    /** Um turno começou: a proposta sai. */
    started(): void {
      asked++;
      p.clear();
    },
    /** O botão: só começa a fase se ela ainda for a do projecto (o cartão pode ter ficado de antes). */
    async start(phase: string): Promise<void> {
      if (!isNextPhase(phase) || p.quiet()) return;
      const n = ++asked;
      const s = await draw(n);
      if (n !== asked) return;
      if (s?.phase !== phase) return p.moved();
      asked++;
      p.clear();
      p.start(phase);
    },
  };
}
