/* ═══════════ feature `debug` — application: medir o programa enquanto corre ═══════════
   Lê os recursos do processo (`DebugPort.usage`) de `PERIOD` em `PERIOD` só enquanto o programa CORRE, e uma vez em cada
   paragem; entrega as leituras ao domínio (`domain/usage.ts`). Parado não há temporizador nenhum. Uma leitura que falha
   (o processo acabou entre duas) não conta; a medição nunca atrasa nem faz falhar a depuração. */

import type { DebugPort } from "./ports";
import { meterEnd, meterResume, meterSample, meterStop, newMeter, type Meter, type Place } from "../domain/usage";

export const PERIOD = 400;

/** `off`: esta sessão não se mede (`dap`: gdb; `remote`: o processo não é desta máquina, ou é uma gravação). */
export type MeterOff = "gdb" | "remote" | null;

export interface ResourceMeter {
  /** uma sessão nova */
  begin(id: string, o: { attached: boolean; off: MeterOff }): void;
  /** o programa voltou a correr */
  running(): void;
  /** parou em `at` (a leitura faz-se antes de responder) */
  stopped(at: Place): Promise<void>;
  /** o programa ou a sessão acabou; a última medição fica à vista */
  end(): void;
  state(): { meter: Meter | null; off: MeterOff };
}

export function makeResourceMeter(d: { dbg: DebugPort; clock(): number; changed(newFinding: boolean): void }): ResourceMeter {
  let meter: Meter | null = null, off: MeterOff = null, id = "";
  /** cada corrida tem o seu número: uma leitura que chega depois da paragem é deitada fora */
  let run = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const halt = (): void => { run++; clearTimeout(timer); };

  async function tick(mine: number): Promise<void> {
    const now = d.clock();
    const u = await d.dbg.usage!(id).catch(() => undefined);
    if (mine !== run || !meter) return;
    if (u === null && !meter.samples.length) {
      /* ainda não disse qual é o processo: umas leituras depois já se sabe se é daqui */
      if (++misses >= 5) { off = "remote"; meter = null; d.changed(false); return; }
    }
    if (u) {
      const before = meter.findings.length;
      meter = meterSample(meter, now, u);
      d.changed(meter.findings.length > before);
    }
    timer = setTimeout(() => void tick(mine), PERIOD);
  }
  let misses = 0;

  return {
    begin(session, o) {
      halt(); id = session; misses = 0;
      off = d.dbg.usage ? o.off : "gdb";
      meter = off ? null : newMeter(o.attached);
    },
    running() {
      if (!meter || off) return;
      halt();
      meter = meterResume(meter, d.clock());
      const mine = run;
      timer = setTimeout(() => void tick(mine), PERIOD / 4);
    },
    async stopped(at) {
      if (!meter || off) return;
      halt();
      const now = d.clock(), mine = run;
      const u = await d.dbg.usage!(id).catch(() => undefined);
      if (mine !== run || !meter) return;
      if (u === null) { off = "remote"; meter = null; return; }
      meter = meterStop(meter, now, u ?? null, at);
    },
    end() {
      halt();
      if (meter) meter = meterEnd(meter, d.clock());
    },
    state: () => ({ meter, off }),
  };
}
