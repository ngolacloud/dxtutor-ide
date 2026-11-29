/* Caso de uso: uma lição interactiva aberta. Guarda o que o aluno fez em cada bloco (o código mudado, o que correu, as
   respostas, o passo da memória, as pistas vistas) e corre programas pelo `CourseGateway`. Uma corrida por bloco: a resposta de
   uma antiga nunca pinta por cima da nova. Sem HTML e sem mundo exterior. */

import { cleanError, type Block } from "../domain/lesson";
import type { CourseGateway } from "./ports";
import { msg } from "./catalog-service";

export type Run =
  | { phase: "busy" }
  /** `said`: o que o programa escreveu ou, se falhou, o erro. */
  | { phase: "done"; ok: boolean; stdout: string; error: string }
  | { phase: "failed"; why: string };

export interface LessonState {
  /** O código de um bloco que o aluno mudou (sem entrada = o do curso). */
  code: Record<string, string>;
  runs: Record<string, Run>;
  answers: Record<string, number>;
  frames: Record<string, number>;
  /** Blocos `fail` a mostrar o programa corrigido. */
  fixed: Record<string, boolean>;
  /** Quantas pistas do passo estão à vista. */
  hints: number;
}

const empty = (): LessonState => ({ code: {}, runs: {}, answers: {}, frames: {}, fixed: {}, hints: 0 });

export interface LessonDeps {
  gw: Pick<CourseGateway, "available" | "runProgram">;
  /** Um bloco mudou: redesenha-o. */
  changed(step: string, block: string): void;
}

export interface Lessons {
  state(step: string): LessonState;
  canRun(): boolean;
  /** O código que correria agora. */
  codeOf(step: string, b: Block): string;
  /** Um programa mudado esquece o que correu. */
  edit(step: string, b: Block, code: string): void;
  reset(step: string, b: Block): void;
  run(step: string, b: Block, language: string): Promise<void>;
  answer(step: string, b: Block, option: number): void;
  frame(step: string, b: Block, to: number): void;
  toggleFixed(step: string, b: Block): void;
  moreHints(step: string, total: number): void;
}

export function makeLessons(d: LessonDeps): Lessons {
  const all = new Map<string, LessonState>();
  const turn = new Map<string, number>();
  const state = (step: string): LessonState => {
    let s = all.get(step);
    if (!s) all.set(step, (s = empty()));
    return s;
  };
  const source = (b: Block): string => ("code" in b ? b.code ?? "" : "");
  const codeOf = (step: string, b: Block): string => {
    const s = state(step);
    if (b.kind === "fail" && s.fixed[b.id]) return s.code[b.id] ?? b.fixed ?? "";
    return s.code[b.id] ?? source(b);
  };
  /** Esquece o que correu (e o que está a correr) neste bloco. */
  const forget = (step: string, b: Block): void => {
    const key = `${step} ${b.id}`;
    turn.set(key, (turn.get(key) ?? 0) + 1);
    delete state(step).runs[b.id];
  };
  return {
    state,
    canRun: () => d.gw.available(),
    codeOf,
    edit(step, b, code) {
      const s = state(step);
      if (code === codeOf(step, b)) return;
      s.code[b.id] = code;
      /* o que correu era do programa de antes */
      forget(step, b);
    },
    reset(step, b) {
      const s = state(step);
      delete s.code[b.id];
      delete s.fixed[b.id];
      forget(step, b);
      d.changed(step, b.id);
    },
    async run(step, b, language) {
      const s = state(step);
      if (!d.gw.available() || s.runs[b.id]?.phase === "busy") return;
      const key = `${step} ${b.id}`;
      const n = (turn.get(key) ?? 0) + 1;
      turn.set(key, n);
      s.runs[b.id] = { phase: "busy" };
      d.changed(step, b.id);
      let run: Run;
      try {
        const r = await d.gw.runProgram(step, codeOf(step, b), language);
        run = { phase: "done", ok: r.ok, stdout: r.stdout.trimEnd(), error: r.ok ? "" : cleanError(r.stderr) };
      } catch (e) {
        run = { phase: "failed", why: msg(e) };
      }
      if (turn.get(key) !== n) return;
      s.runs[b.id] = run;
      d.changed(step, b.id);
    },
    answer(step, b, option) {
      if (b.kind !== "ask" || option < 0 || option >= b.options.length) return;
      state(step).answers[b.id] = option;
      d.changed(step, b.id);
    },
    frame(step, b, to) {
      if (b.kind !== "trace") return;
      state(step).frames[b.id] = Math.max(0, Math.min(b.frames.length - 1, to));
      d.changed(step, b.id);
    },
    toggleFixed(step, b) {
      if (b.kind !== "fail" || !b.fixed) return;
      const s = state(step);
      s.fixed[b.id] = !s.fixed[b.id];
      delete s.code[b.id];
      forget(step, b);
      d.changed(step, b.id);
    },
    moreHints(step, total) {
      const s = state(step);
      s.hints = Math.min(total, s.hints + 1);
    },
  };
}
