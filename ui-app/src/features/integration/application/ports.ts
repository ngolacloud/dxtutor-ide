/* ═════════ feature `integration` — portas do caso de uso (Multi Co-Dev, fase 4) ═════════
   O que o painel de revisão precisa do mundo, injectado pela composição (`index.ts`): o backend da revisão
   e da porta, o diálogo de aprovação partilhado (pela forma, sem importar `app/`), o registo de auditoria
   das recusas, o secret scan que pede um motivo, o Co-Dev (o provedor/modelo do revisor e fechar a sessão
   da issue), o Project (gravar as verificações obrigatórias e reler) e os avisos. */

import type { AcceptedRisk, Check, FindingIssue, Integrated, PersonReview, ReviewerScope, ReviewerSwitch, ReviewEvent, ReviewState, SentBack } from "../domain/types";
import type { IntegrationKey } from "./messages";
import type { Action, AutonomyNotice, Delegation, Opened, Overview, PrState, Switch } from "../domain/autonomy";
import type { AutonomyKey } from "./autonomy-messages";

/** `project`, em cada pedido: o projecto do workspace `root` em que a issue está (H2; sem ele, o da raiz). */
export interface ReviewGateway {
  /** ADR-0010 G2c: `account` — o revisor num agente da conta: o pedido mostra o comando exacto dele. */
  state(root: string, key: string, project?: string, account?: string): Promise<ReviewState>;
  request(root: string, key: string, command: string, decidedAt: number, reviewer: { provider?: string; model?: string; language?: string; account?: string }, project?: string): Promise<number>;
  cancel(root: string, key: string, project?: string): Promise<boolean>;
  integrate(root: string, key: string, command: string, decidedAt: number, project?: string): Promise<Integrated>;
  /** S4a: aceita um achado de segurança da última revisão (o Rust verifica o papel, o motivo e audita). */
  acceptRisk(root: string, key: string, finding: string, reason: string, days: number, decidedAt: number, project?: string): Promise<AcceptedRisk>;
  revokeRisk(root: string, key: string, id: number, decidedAt: number, project?: string): Promise<boolean>;
  /** R2: os achados graves voltam ao Co-Dev; os outros abrem uma issue cada (as regras e a auditoria são do Rust). */
  sendBack(root: string, key: string, decidedAt: number, language?: string, project?: string): Promise<SentBack>;
  openIssues(root: string, key: string, decidedAt: number, project?: string): Promise<FindingIssue[]>;
  /** R3: o interruptor do revisor (`on: null`: a sprint segue o projecto) e a revisão de uma pessoa no lugar dele. */
  setReviewer(root: string, key: string, scope: ReviewerScope, on: boolean | null, reason: string, decidedAt: number, project?: string): Promise<ReviewerSwitch>;
  personReview(root: string, key: string, review: number, approved: boolean, note: string, decidedAt: number, project?: string): Promise<PersonReview>;
  /** Os passos das revisões a correr; devolve como deixar de ouvir. */
  onEvent(f: (e: ReviewEvent) => void): Promise<() => void>;
}

/** O pedido ao diálogo partilhado (`app/approval.ts`), pela forma. */
export interface ReviewApproval {
  title: string;
  command: string;
  scope?: string;
  destructive?: boolean;
  /** S4a: aceitar um risco exige um motivo */
  reasonRequired?: boolean;
}

export interface ReviewDeps {
  gateway: ReviewGateway;
  /** A pasta aberta (no disco); `null` sem pasta. */
  root(): string | null;
  approve(req: ReviewApproval): Promise<{ approved: boolean; reason: string; decidedAt: number }>;
  /** O registo de auditoria (`audit_record`): só as recusas passam por aqui; o resto regista-o o Rust. */
  audit(root: string, entry: { feature: string; action: string; command: string; scope?: string; approved: boolean; reason?: string; decidedAt?: number }): Promise<void>;
  /** Uma integração que o secret scan bloqueou pede um motivo ao humano (`services.protect.guard`). */
  guard<T>(f: () => Promise<T>): Promise<T>;
  /** O provedor e o modelo do Co-Dev, e a língua da interface (o revisor responde nela); `account`: o papel Revisor
   *  num agente da conta (ADR-0010 G2c). */
  reviewer(): { provider?: string; model?: string; language?: string; account?: string };
  /** ADR-0010 C2: o Revisor escolhido está pronto, ou a pessoa disse quem revê desta vez (`false`: nada começa) */
  reviewerReady?(): Promise<boolean>;
  /** O comando de testes detectado na pasta do projecto da issue (vazio: a raiz; `null`: nenhum). */
  detectedTest(project: string): string | null;
  /** Grava as verificações obrigatórias do projecto da issue (a op `settings` do Project). */
  setChecks(checks: Check[], project: string): Promise<void>;
  /** Fecha a sessão Co-Dev aberta da issue (as reservas e a worktree saem pelas regras da fase 3). */
  closeSession(session: string): boolean;
  /** R2: diz algo à sessão Co-Dev aberta (`false`: não está nesta janela, ou não o pode receber agora). */
  tellSession(session: string, message: string): Promise<boolean>;
  /** R2: começa a issue no Co-Dev, com o pedido do Project (que já leva os achados). */
  workOn(key: string): Promise<void>;
  /** O Project relê-se (a issue mudou de estado). */
  projectChanged(): void;
  notify(message: string): void;
  copy(key: IntegrationKey, params?: Record<string, string | number>): string;
}

/* ───── Multi Co-Dev, fase 5: a autonomia delegada e os pull requests ───── */

/** O que um humano pede para delegar (o Rust valida, verifica o papel e audita). */
export interface GrantInput {
  scope: "issue" | "sprint";
  target: string;
  actions: Action[];
  hours: number;
  provider?: string;
  model?: string;
  language?: string;
}

export interface AutonomyGateway {
  overview(root: string, key: string | null, project?: string): Promise<Overview>;
  grant(root: string, g: GrantInput, project?: string): Promise<Delegation>;
  revoke(root: string, id: number, project?: string): Promise<Delegation>;
  pause(root: string, paused: boolean, reason: string): Promise<Switch>;
  prState(root: string, key: string, project?: string): Promise<PrState>;
  prOpen(root: string, key: string, command: string, decidedAt: number, project?: string): Promise<Opened>;
  /** As linhas do registo de auditoria de uma issue (para mostrar as que um passo escreveu); `board`: a pasta
   *  cujo Project a tem. */
  auditRows(board: string, key: string): Promise<AuditRow[]>;
  /** Os passos da autonomia; devolve como deixar de ouvir. */
  onNotice(f: (n: AutonomyNotice) => void): Promise<() => void>;
}

/** Uma linha do registo de auditoria, como o painel a mostra. */
export interface AuditRow {
  id: number;
  at: number;
  call: string;
  outcome: string;
  decidedBy: string;
  command: string;
  reason: string;
}

export interface AutonomyDeps {
  gateway: AutonomyGateway;
  root(): string | null;
  approve(req: ReviewApproval & { list?: { heading: string; items: string[]; note?: string } }): Promise<{ approved: boolean; reason: string; decidedAt: number }>;
  audit: ReviewDeps["audit"];
  /** Um pull request que o secret scan bloqueou pede um motivo ao humano (`services.protect.guard`). */
  guard<T>(f: () => Promise<T>): Promise<T>;
  /** O provedor e o modelo do Co-Dev e a língua: o revisor de uma revisão autónoma. */
  reviewer(): { provider?: string; model?: string; language?: string };
  /** O painel de revisão relê a porta da issue (a autonomia mexeu nela): `domain/issue-ref.ts`. */
  reviewChanged(ref: string): void;
  /** Fecha a sessão Co-Dev aberta da issue integrada (fase 3). */
  closeSession(session: string): boolean;
  tellSession: ReviewDeps["tellSession"];
  projectChanged(): void;
  notify(message: string): void;
  copy(key: AutonomyKey, params?: Record<string, string | number>): string;
}
