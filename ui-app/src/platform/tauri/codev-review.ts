/* ═════════ dxtutor IDE — adaptador tipado: a revisão Co-Dev e a porta de integração (Multi Co-Dev, fase 4) ═════════
   Cliente dos comandos de `src-tauri/src/commands/codev_review.rs`. As respostas chegam como `unknown` e a
   feature `integration` estreita-as no domínio (`features/integration/domain/types.ts`). A regra (as três
   condições) vive no Rust; aqui só se pede. Ver IPC-MATRIX.md §10b''. */

import { invoke, listen } from "./core";

/** H2: o projecto do workspace em que a issue está; sem ele (a raiz), não vai no pedido. */
const at = (project?: string): { project?: string } => (project ? { project } : {});

/** A porta da issue agora, a revisão mais recente e o que cada botão correria (só leitura). */
/** ADR-0010 G2c: `account` — o revisor num agente da conta (o pedido mostra o comando dele). */
export const reviewState = (root: string, key: string, project?: string, account?: string): Promise<unknown> =>
  invoke<unknown>("codev_review_state", { root, key, ...at(project), ...(account ? { account } : {}) });

/** «Request review» com o comando aprovado; devolve o id da revisão (o resto chega por evento). */
export const reviewRequest = (
  root: string,
  key: string,
  command: string,
  decidedAt: number,
  reviewer: { provider?: string; model?: string; language?: string; account?: string },
  project?: string,
): Promise<number> => invoke<number>("codev_review_request", { root, key, command, decidedAt, ...reviewer, ...at(project) });

/** Pára a revisão a correr da issue. */
export const reviewCancel = (root: string, key: string, project?: string): Promise<boolean> => invoke<boolean>("codev_review_cancel", { root, key, ...at(project) });

/** «Integrate» com o comando aprovado (o Rust pergunta a porta outra vez). */
export const reviewIntegrate = (root: string, key: string, command: string, decidedAt: number, project?: string): Promise<unknown> =>
  invoke<unknown>("codev_review_integrate", { root, key, command, decidedAt, ...at(project) });

/** S4a: aceita um achado de segurança da última revisão com um motivo (só uma pessoa; o Rust verifica o papel e audita). */
export const reviewAcceptRisk = (root: string, key: string, finding: string, reason: string, days: number, decidedAt: number, project?: string): Promise<unknown> =>
  invoke<unknown>("codev_review_accept_risk", { root, key, finding, reason, days, decidedAt, ...at(project) });

/** S4a: revoga um risco aceite (o achado volta a bloquear). */
export const reviewRevokeRisk = (root: string, key: string, id: number, decidedAt: number, project?: string): Promise<boolean> =>
  invoke<boolean>("codev_review_revoke_risk", { root, key, id, decidedAt, ...at(project) });

/** R2: os achados graves da última revisão voltam ao Co-Dev da issue (duas voltas no máximo; depois fica bloqueada). */
export const reviewReturn = (root: string, key: string, decidedAt: number, language?: string, project?: string): Promise<unknown> =>
  invoke<unknown>("codev_review_return", { root, key, decidedAt, ...(language ? { language } : {}), ...at(project) });

/** R2: uma issue por cada achado que não bloqueia (o mesmo achado nunca abre duas). */
export const reviewOpenIssues = (root: string, key: string, decidedAt: number, project?: string): Promise<unknown> =>
  invoke<unknown>("codev_review_open_issues", { root, key, decidedAt, ...at(project) });

/** R3: liga ou desliga o revisor Co-Dev no projecto da issue ou na sprint dela (`null`: a sprint segue o projecto). */
export const reviewerSet = (root: string, key: string, scope: "project" | "sprint", on: boolean | null, reason: string, decidedAt: number, project?: string): Promise<unknown> =>
  invoke<unknown>("codev_reviewer_set", { root, key, scope, on, reason, decidedAt, ...at(project) });

/** R3: a revisão de uma pessoa, no lugar do revisor desligado, da revisão `review` (o Rust verifica o papel e audita). */
export const reviewPerson = (root: string, key: string, review: number, approved: boolean, note: string, decidedAt: number, project?: string): Promise<unknown> =>
  invoke<unknown>("codev_review_person", { root, key, review, approved, note, decidedAt, ...at(project) });

/** Os passos de uma revisão a correr (`codev-review://event`). */
export const onReviewEvent = (f: (payload: unknown) => void): Promise<() => void> => listen("codev-review://event", f);
