/* O Co-Dev completa o exercício (decisão do dono, 2026-12-07). PURO: sem DOM, sem window.
   O backend (`learn_complete`) é que lê o passo do curso e pede ao modelo, sem os testes ocultos nem a solução; aqui
   fica o que a vista decide: o que propor no editor, quem ganha os pontos e o pedido no chat que quer isto.

   Os pontos: um passo que passou com o que o Co-Dev escreveu (algum bloco aceite) vale 0 pontos. «Tentar sozinho»
   volta ao código inicial e, se o passo já tinha passado, deixa-o aberto («redo») sem os pontos até passar outra vez
   sem ajuda — os passos seguintes continuam desbloqueados. */

import { editablePaths } from "./project";
import type { StepProject } from "./types";

/** O que o backend devolveu: o ficheiro inteiro (um exercício de um ficheiro) ou os ficheiros editáveis que mudou. */
export interface Completion {
  code: string | null;
  files: Record<string, string>;
  ignored: string[];
  note: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

/** Um ficheiro a propor no editor: `rel` vazio = o ficheiro único do exercício. */
export interface Proposal {
  rel: string;
  content: string;
}

const same = (a: string, b: string): boolean => a.replace(/\s+$/, "") === b.replace(/\s+$/, "");

/** O que propor no editor: só o que muda; num projecto, só os editáveis, o principal primeiro. */
export function proposalsOf(c: Completion, project: StepProject | undefined, current: (rel: string) => string): Proposal[] {
  if (!project) return c.code !== null && !same(c.code, current("")) ? [{ rel: "", content: c.code }] : [];
  return editablePaths(project)
    .filter(rel => rel in c.files && !same(c.files[rel], current(rel)))
    .map(rel => ({ rel, content: c.files[rel] }));
}

/** O que o passo tem de seu (passos de projecto: os editáveis), para voltar ao início («Tentar sozinho»). */
export function starterOf(starter: string, project: StepProject | undefined): Proposal[] {
  if (!project) return [{ rel: "", content: starter.replace(/^\n/, "") }];
  return editablePaths(project).map(rel => ({ rel, content: project.files[rel] }));
}

/** O estado de um passo para os pontos. */
export interface Progress {
  done: boolean;
  /** o código que passou tinha blocos do Co-Dev */
  assisted: boolean;
  /** «Tentar sozinho» depois de ter passado: aberto outra vez, sem pontos até passar sem ajuda */
  redo: boolean;
}

/** Os pontos de um passo: só passado sem ajuda. */
export function pointsOf(p: Progress, points: number): number {
  return p.done && !p.assisted && !p.redo ? points : 0;
}

/** O exercício ainda se entrega (por fazer, ou outra vez depois de «Tentar sozinho»). */
export function stillOpen(p: Progress): boolean {
  return !p.done || p.redo;
}

/** Um pedido no chat que quer o exercício completo («completa o exercício», «resolve isto», «finish the exercise»).
 *  Uma pergunta sobre o exercício (porquê, explica, dica) não conta. */
export function asksToComplete(text: string): boolean {
  const t = text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  if (!t || t.length > 200) return false;
  if (/\b(porque|explica|explain|why|dica|hint|ajuda-me a perceber|como funciona|how does)\b/.test(t)) return false;
  const verb = /\b(complet\w*|termin\w*|acab\w*|resolv\w*|faz(e|er)?|escrev\w*|finish\w*|complete|solve|do|write)\b/;
  const object = /\b(exercicio|exercise|desafio|challenge|isto|isso|o que falta|what'?s missing|the rest|o resto|this|it)\b/;
  return verb.test(t) && object.test(t);
}
