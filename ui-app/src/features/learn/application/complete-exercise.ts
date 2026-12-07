/* Caso de uso: o Co-Dev completa o exercício aberto (decisão do dono, 2026-12-07).
   Pede ao backend (porta `complete`: só ele lê o passo do curso, e nunca manda ao modelo os testes ocultos nem a
   solução) e propõe cada ficheiro que mudou no editor do exercício, bloco a bloco, com a MESMA revisão de hunks do
   Co-Dev (porta `propose`). Nada se escreve sem o aluno aceitar; o resultado diz quantos blocos aceitou, para a vista
   marcar o passo como «com ajuda» (0 pontos). Sem DOM, sem window. */

import { proposalsOf, type Completion } from "../domain/assist";
import type { StepProject } from "../domain/types";

export interface CompleteRequest {
  stepId: string;
  /** a linguagem em que o passo se avalia */
  language: string;
  code: string;
  files?: Record<string, string>;
  /** a saída da última avaliação, quando falhou */
  grader?: string;
  locale: string;
  provider: string;
  model: string | null;
}

export interface CompletePorts {
  /** `learn_complete`: o backend lê o passo e pede ao modelo barato do fornecedor do Co-Dev */
  complete(req: CompleteRequest): Promise<Completion>;
  /** o fornecedor e o modelo do Co-Dev (`null`: nenhum ligado) */
  model(): { provider: string; model: string } | null;
  /** propõe `content` para o ficheiro `rel` do exercício no editor; resolve com os blocos aceites */
  propose(rel: string, content: string, reason: string): Promise<{ applied: number; total: number }>;
  /** num projecto, mostra esse ficheiro no editor do exercício antes de o propor */
  show(rel: string): void;
}

export interface Exercise {
  stepId: string;
  language: string;
  locale: string;
  project?: StepProject;
  /** o conteúdo actual de um ficheiro do exercício (`""` = o ficheiro único) */
  current(rel: string): string;
  grader?: string;
}

export type CompleteOutcome =
  | { kind: "no-model" }
  | { kind: "error"; message: string }
  | { kind: "nothing"; completion: Completion }
  | { kind: "proposed"; applied: number; total: number; files: number; completion: Completion };

export async function completeExercise(ports: CompletePorts, ex: Exercise, reason: (c: Completion) => string): Promise<CompleteOutcome> {
  const m = ports.model();
  if (!m || !m.provider) return { kind: "no-model" };
  const files = ex.project
    ? Object.fromEntries(Object.keys(ex.project.files).filter(rel => !ex.project!.readonly.includes(rel)).map(rel => [rel, ex.current(rel)]))
    : undefined;
  let c: Completion;
  try {
    c = await ports.complete({
      stepId: ex.stepId,
      language: ex.language,
      code: ex.project ? ex.current(ex.project.main) : ex.current(""),
      files,
      grader: ex.grader || undefined,
      locale: ex.locale,
      provider: m.provider,
      model: m.model || null,
    });
  } catch (e) {
    return { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
  const todo = proposalsOf(c, ex.project, ex.current);
  if (!todo.length) return { kind: "nothing", completion: c };
  let applied = 0, total = 0;
  for (const p of todo) {
    if (ex.project) ports.show(p.rel);
    const r = await ports.propose(p.rel, p.content, reason(c));
    applied += r.applied;
    total += r.total;
  }
  return { kind: "proposed", applied, total, files: todo.length, completion: c };
}
