/* ═══════════ feature `scm` — domain: política gitflow (ADR-0002, Fase 2) ═══════════
   Regras PURAS do gitflow: que ramos são de fluxo (feature/fix/hotfix/release) e
   como se gera o slug de um nome de ramo. Sem DOM, sem `window`. (Antes viviam em
   `features/scm.ts` como `isFlow`/`slug`.) */

/** Um ramo é «de fluxo» (gitflow) se tem um dos prefixos conhecidos antes de `/`. */
export const isFlow = (b: string): boolean => /^(feature|fix|hotfix|release)\//.test(b);

/** Normaliza um nome para o segmento de um ramo: minúsculas, sem acentos, só
 *  `[a-z0-9]` e hífenes, sem hífenes nas pontas. */
export const slug = (s: string): string =>
  String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** O que acabar um ramo de gitflow faz, por ordem. `missing` é um ramo de destino que não existe: aí não se faz nada. */
export interface FinishPlan { branch: string; into: string[]; tag: string | null; missing: string | null; commands: string[] }

/** Uma feature ou um fix entram no develop; uma release ou um hotfix entram no main (com a tag) e depois no develop. */
export function finishPlan(branch: string, exists: (b: string) => boolean): FinishPlan {
  const release = /^(release|hotfix)\//.test(branch);
  const main = !exists("main") && exists("master") ? "master" : "main";
  const into = release ? [main, "develop"] : ["develop"];
  const tag = release ? "v" + branch.slice(branch.indexOf("/") + 1) : null;
  const commands = into.flatMap((b, i) => [
    `git checkout ${b}`, `git merge --no-ff ${branch}`, ...(tag && i === 0 ? [`git tag -a ${tag} -m "Release ${tag}"`] : []),
  ]);
  return { branch, into, tag, missing: into.find((b) => !exists(b)) ?? null, commands: [...commands, `git branch -d ${branch}`] };
}
