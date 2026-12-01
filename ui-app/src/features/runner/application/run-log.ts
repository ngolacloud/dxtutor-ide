/* ═════════ feature `runner` — caso de uso: o «Run log» (R3) ═════════
   O registo da corrida do RUN: as linhas (do terminal de tarefa e de cada `logs -f`), o estado (a correr, de pé,
   saiu, parado), os filtros (níveis, serviços, texto) e o modo dev/debug. Quem desenha subscreve-o. Sem DOM. */

import { append, allLines, emptyBuffer, makeSplitter, stripAnsi, type Level, type LogBuffer, type LogFilter } from "../domain/log";

export type RunStatus = "idle" | "starting" | "running" | "up" | "exited" | "stopped";
export interface RunLogState {
  label: string | null;
  /** a pasta onde o comando corre (para os `ficheiro:linha` relativos) */
  cwd: string | null;
  status: RunStatus;
  code: number | null;
  dev: boolean;
  prefixed: boolean;
  buffer: LogBuffer;
  filter: LogFilter;
  /** cada `begin` muda-o: a vista redesenha tudo */
  run: number;
}

export function makeRunLog() {
  let st: RunLogState = { label: null, cwd: null, status: "idle", code: null, dev: false, prefixed: false, buffer: emptyBuffer(), filter: allLines(), run: 0 };
  let split = makeSplitter();
  const subs = new Set<() => void>();
  const emit = (): void => subs.forEach((f) => f());
  const toggle = <T>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return {
    state: (): RunLogState => st,
    subscribe(f: () => void): () => void { subs.add(f); return () => subs.delete(f); },
    /** uma corrida nova: o registo recomeça (os filtros ficam) */
    begin(o: { label: string; cwd: string; dev: boolean; prefixed: boolean }): void {
      split = makeSplitter();
      st = { ...st, ...o, status: "starting", code: null, buffer: emptyBuffer(), run: st.run + 1 };
      emit();
    },
    /** a saída do terminal de tarefa, pedaço a pedaço */
    chunk(data: string): void {
      const lines = split.push(data);
      if (!lines.length) return;
      if (st.status === "starting") st.status = "running";
      for (const l of lines) append(st.buffer, l, { prefixed: st.prefixed });
      emit();
    },
    /** uma linha de um `logs -f` (de um serviço) ou do próprio RUN */
    line(text: string, o: { service?: string | null; err?: boolean } = {}): void {
      append(st.buffer, stripAnsi(text).replace(/\r$/, ""), { ...o, prefixed: st.prefixed });
      emit();
    },
    status(s: RunStatus, code: number | null = null): void {
      if (s !== "running") for (const l of split.flush()) append(st.buffer, l, { prefixed: st.prefixed });
      st = { ...st, status: s, code };
      emit();
    },
    setDev(dev: boolean): void { st = { ...st, dev }; emit(); },
    toggleLevel(l: Level): void { st = { ...st, filter: { ...st.filter, levels: toggle(st.filter.levels, l) } }; emit(); },
    toggleService(s: string): void { st = { ...st, filter: { ...st.filter, services: toggle(st.filter.services, s) } }; emit(); },
    setQuery(q: string): void { st = { ...st, filter: { ...st.filter, query: q } }; emit(); },
    /** só um serviço (e só um nível): o que o cartão do Services pede (R4); null = todos */
    focus(o: { service?: string | null; level?: Level | null }): void {
      st = { ...st, filter: { levels: o.level ? [o.level] : [], services: o.service ? [o.service] : [], query: "" } };
      emit();
    },
    resetFilter(): void { st = { ...st, filter: allLines() }; emit(); },
    clear(): void { st = { ...st, buffer: emptyBuffer(), run: st.run + 1 }; emit(); },
  };
}

export type RunLog = ReturnType<typeof makeRunLog>;
