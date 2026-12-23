/* O que o «Perguntar ao Tutor» leva ao modelo: o enunciado do passo, o que o aluno escreveu e, se a última avaliação
   falhou, o que ela disse. Nunca a solução nem os testes ocultos (a página não os tem antes de passar). PURO: sem DOM,
   sem window. */

import { projectPaths } from "./project";
import type { Step } from "./types";

export interface TutorContext {
  label: string;
  text: string;
}

/** Tectos por bloco: um passo grande não enche o pedido. */
export const MAX_CODE = 12_000;
export const MAX_GRADER = 4_000;

const cut = (s: string, max: number): string => (s.length > max ? s.slice(0, max) + "\n…" : s);
const fence = (lang: string, code: string): string => "```" + lang + "\n" + code.replace(/\n$/, "") + "\n```";

/** `read`: o conteúdo actual de um ficheiro do passo (`""`: o único ficheiro de um passo simples); `undefined` se o
 *  aluno ainda não o abriu. */
export function tutorContext(
  s: Step,
  lang: string,
  read: (rel: string) => string | undefined,
  grader?: string,
): TutorContext[] {
  const brief = [s.intro, s.body, s.prompt, s.instructions].map((t) => (t || "").trim()).filter(Boolean).join("\n\n");
  const out: TutorContext[] = [{ label: s.title, text: cut(brief || s.title, MAX_CODE) }];
  if (s.project) {
    let left = MAX_CODE;
    for (const rel of projectPaths(s.project)) {
      if (left <= 0) break;
      const code = cut(read(rel) ?? s.project.files[rel], left);
      left -= code.length;
      out.push({ label: rel, text: fence((rel.split(".").pop() || "").toLowerCase(), code) });
    }
  } else if (s.kind !== "concept") {
    out.push({ label: s.id, text: fence(lang, cut(read("") ?? s.starter ?? "", MAX_CODE)) });
  }
  if (grader?.trim()) out.push({ label: "grader", text: fence("text", cut(grader.trim(), MAX_GRADER)) });
  return out;
}
