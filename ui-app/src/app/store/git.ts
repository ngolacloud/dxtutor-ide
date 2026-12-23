/* ═════════ estado do git (ADR-0011, U7p25) ═════════
   Dono do modelo do repositório que o Source Control mostra (`GIT`: commits, ordem, refs, árvores), dos ficheiros em
   stage, da lista curta de commits, do ramo em uso e do autor dos commits. Eram cinco globais que o `features/scm.ts`
   publicava. O motor do scm muda-os; no desktop, o `platform/desktop/git.ts` enche-os com o git real. As três
   referências mudam-se sempre no lugar, por isso importam-se pelo nome; o ramo e o autor são reatribuídos e lêem-se
   sempre pelo `gitStore`. */
import type { GitState } from "../../features/scm/domain/types";

export const GIT: GitState = { c: {}, order: [], refs: {}, trees: {}, base: {}, tags: {} };
export const STAGED = new Set<string>();
export const COMMITS: Array<{ h: string; m: string; n?: number }> = [];

export const gitStore = {
  /** O ramo em uso; vazio sem repositório («no git» é o que o desktop escreve sem git). */
  branch: "",
  /** Quem assina o próximo commit: `w` (a pessoa) ou a persona do agente. */
  author: "w",
};
