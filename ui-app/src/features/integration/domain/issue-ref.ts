/* ═════════ feature `integration` — domínio: a issue e o projecto do workspace em que está (H2) ═════════
   A mesma chave em dois projectos são duas issues: no painel uma issue é `DX-1` (do Project da raiz) ou
   `DX-1@apps/web` (do de um projecto). O texto é a chave dos mapas dos serviços e o `data-on` das acções; ao
   backend vão a chave e o projecto, em separado. Uma chave nunca tem `@`. PURO. */

export interface IssueRef {
  key: string;
  /** a pasta do projecto relativa ao workspace; vazio: a raiz */
  project: string;
}

export const issueRef = (key: string, project = ""): string => (project ? `${key}@${project}` : key);

export function parseRef(ref: string): IssueRef {
  const i = ref.indexOf("@");
  return i < 0 ? { key: ref, project: "" } : { key: ref.slice(0, i), project: ref.slice(i + 1) };
}

/** Uma chave, um ramo ou uma sprint, com o projecto em que está: «DX-1 (apps/web)». */
export const withProject = (text: string, project: string): string => (project ? `${text} (${project})` : text);

/** O que a pessoa lê: «DX-1 (apps/web)». */
export function refLabel(ref: string): string {
  const { key, project } = parseRef(ref);
  return withProject(key, project);
}

/** A pasta cujo Project (e registo de auditoria) tem a issue. */
export const boardOf = (root: string, project: string): string => (project ? `${root.replace(/\/+$/, "")}/${project}` : root);
