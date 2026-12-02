/* ═════════ feature `panel` — domínio: o cartão do RUN no Services (R4) ═════════
   O que o RUN (features/runner) diz de si ao painel: o que corre, em que estado, os serviços com os erros e avisos que
   o «Run log» contou, e as portas que o plano declara — o painel junta-lhes as que estão de facto em escuta. PURO. */

import type { PortInfo } from "./types";

export type RunCardStatus = "starting" | "running" | "up" | "exited" | "stopped";

export interface RunCard {
  label: string;
  status: RunCardStatus;
  code: number | null;
  command: string;
  /** relativo à raiz do workspace (`.` = a raiz) */
  cwd: string;
  dev: boolean;
  /** a correr ou de pé */
  live: boolean;
  errors: number;
  warnings: number;
  services: { name: string; errors: number; warnings: number }[];
  /** as portas que o plano declara */
  ports: number[];
}

/** Cada porta do plano, em escuta ou não (o que o `/proc/net/tcp` diz agora; `null` = ainda não se leu). */
export function runPorts(card: RunCard, ports: PortInfo[] | null): { port: number; listening: boolean | null; url: string }[] {
  return card.ports.map((port) => {
    const p = ports?.find((x) => x.port === port);
    return { port, listening: ports === null ? null : !!p, url: `http://localhost:${port}` };
  });
}
