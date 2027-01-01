/* ═════════ feature `integration` — caso de uso: o painel de revisão e integração de uma issue (Multi Co-Dev, fase 4) ═════════
   Lê a porta da issue ao backend (`codev_review_state`: as três condições com o porquê, a revisão mais recente,
   e o comando exacto de cada botão), pede a revisão e integra — sempre pelo diálogo de aprovação partilhado
   com o comando que o Rust deu, e o Rust corre só esse, audita antes e com o resultado, e pergunta a porta
   outra vez no clique. Aqui nada decide se se pode integrar: o botão só acende quando o backend devolveu o
   comando de integração, e mesmo assim é o Rust quem recusa. As recusas do humano vão ao registo de
   auditoria por aqui (o Rust não chega a saber delas). Uma issue é aqui a sua referência (`domain/issue-ref.ts`: a
   chave, com o projecto do workspace quando não é da raiz). Sem DOM, sem window. */

import { canIntegrate, personReviews, secLabel, short, type Check, type ReviewerScope, type ReviewEvent, type ReviewState } from "../domain/types";
import { boardOf, issueRef, parseRef, refLabel } from "../domain/issue-ref";
import type { ReviewDeps } from "./ports";

/** O projecto, para o fim de um pedido ao backend: nada quando é o da raiz. */
const tail = (project: string): [] | [string] => (project ? [project] : []);
const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function makeReviewService(deps: ReviewDeps) {
  const states = new Map<string, ReviewState>();
  const errors = new Map<string, string>();
  const stages = new Map<string, string>();
  const busy = new Set<string>();
  const listeners = new Set<() => void>();
  let opened: string | null = null;
  let listening: Promise<unknown> | null = null;
  const changed = (): void => listeners.forEach((f) => f());

  /** Relê a porta da issue (um erro fica à vista no painel; o estado antigo não finge que vale). */
  async function refresh(key: string): Promise<ReviewState | null> {
    const root = deps.root();
    if (!root) return null;
    try {
      const at = parseRef(key);
      // ADR-0010 G2c: com o revisor num agente da conta, o plano a aprovar diz o comando dele
      const account = deps.reviewer().account;
      const s = account ? await deps.gateway.state(root, at.key, at.project || undefined, account) : await deps.gateway.state(root, at.key, ...tail(at.project));
      states.set(key, s);
      errors.delete(key);
      if (!s.running) stages.delete(key);
      return s;
    } catch (e: unknown) {
      states.delete(key);
      errors.set(key, msg(e));
      return null;
    } finally {
      changed();
    }
  }

  function stageText(e: ReviewEvent): string | null {
    switch (e.stage) {
      case "check":
        return deps.copy("stage_check", { name: e.name ?? "?" });
      case "rules":
        return deps.copy("stage_rules");
      case "security":
        return deps.copy("stage_security");
      case "reviewer":
        return deps.copy("stage_reviewer");
      case "reviewer-tool":
        return deps.copy("stage_tool", { tool: e.tool ?? "?" });
      default:
        return null;
    }
  }

  function onEvent(e: ReviewEvent): void {
    if (e.root !== deps.root()) return;
    const key = issueRef(e.key, e.project);
    if (e.stage === "done") {
      stages.delete(key);
      deps.notify(deps.copy("reviewDone", { key: refLabel(key), state: e.state ?? "?" }));
      void refresh(key);
      return;
    }
    const t = stageText(e);
    if (t) stages.set(key, t);
    // a check that ended changes the panel (its row); the rest only the stage line
    if (e.stage === "checked" && states.has(key)) void refresh(key);
    else changed();
  }

  function listen(): void {
    if (!listening) listening = deps.gateway.onEvent(onEvent).catch(() => (listening = null));
  }

  /** Abre o painel da issue (um de cada vez). */
  async function open(key: string): Promise<void> {
    opened = key;
    listen();
    changed();
    await refresh(key);
  }

  function close(): void {
    opened = null;
    changed();
  }

  async function once(key: string, f: () => Promise<void>): Promise<void> {
    if (busy.has(key)) return;
    busy.add(key);
    changed();
    try {
      await f();
    } finally {
      busy.delete(key);
      changed();
    }
  }

  /** «Pedir revisão»: o comando que o Rust deu, aprovado; recusado, fica no registo de auditoria. */
  function request(key: string): Promise<void> {
    return once(key, async () => {
      const root = deps.root();
      const at = parseRef(key);
      // antes do plano: é ele que diz quem revê (com o revisor desligado revê uma pessoa: nada a escolher)
      if (root && states.get(key)?.reviewer.on !== false && deps.reviewerReady && !(await deps.reviewerReady())) return;
      const s = await refresh(key);
      if (!root || !s || !s.request) return;
      const target = s.tips?.target ?? "?";
      const req = {
        title: deps.copy(s.reviewer.on ? "reqApprovalTitle" : "reqApprovalTitlePerson", { key: refLabel(key), target }),
        command: s.request,
        scope: deps.copy("reqApprovalScope", { branch: s.tips?.branch ?? "?", target }),
      };
      const d = await deps.approve(req);
      if (!d.approved) {
        await deps.audit(boardOf(root, at.project), { feature: "codev", action: "review.request", command: s.request, scope: req.scope, approved: false, decidedAt: d.decidedAt }).catch(() => undefined);
        deps.notify(deps.copy("refused"));
        return;
      }
      try {
        await deps.gateway.request(root, at.key, s.request, d.decidedAt, deps.reviewer(), ...tail(at.project));
        deps.notify(deps.copy("requested", { key: refLabel(key) }));
      } catch (e: unknown) {
        deps.notify(deps.copy("failed", { error: msg(e) }));
      }
      await refresh(key);
    });
  }

  async function cancel(key: string): Promise<void> {
    const root = deps.root();
    const at = parseRef(key);
    if (root) await deps.gateway.cancel(root, at.key, ...tail(at.project)).catch(() => false);
    await refresh(key);
  }

  /** «Integrar»: relê a porta; só com ela aberta e o comando do Rust pede a aprovação; o secret scan pode
   *  pedir um motivo (`guard`); no fim fecha a sessão Co-Dev da issue (fase 3) e o Project relê-se. */
  function integrate(key: string): Promise<void> {
    return once(key, async () => {
      const root = deps.root();
      const at = parseRef(key);
      const s = await refresh(key);
      if (!root || !s || !canIntegrate(s) || !s.integrate || !s.review) return;
      const command = s.integrate;
      const target = s.review.tips.target;
      const req = {
        title: deps.copy("intApprovalTitle", { key: refLabel(key), target }),
        command,
        scope: deps.copy("intApprovalScope", { target, from: short(s.review.tips.base), to: short(s.review.candidate) }),
      };
      const d = await deps.approve(req);
      if (!d.approved) {
        await deps.audit(boardOf(root, at.project), { feature: "codev", action: "review.integrate", command, scope: req.scope, approved: false, decidedAt: d.decidedAt }).catch(() => undefined);
        deps.notify(deps.copy("refused"));
        return;
      }
      try {
        const r = await deps.guard(() => deps.gateway.integrate(root, at.key, command, d.decidedAt, ...tail(at.project)));
        deps.notify(deps.copy("integrated", { key: refLabel(key), target: r.target, commit: short(r.commit), state: r.state, snapshot: r.snapshot }));
        if (r.worktreeKept.length) deps.notify(deps.copy("worktreeKept", { key: refLabel(key), files: r.worktreeKept.slice(0, 4).join(", ") }));
        if (r.session) deps.closeSession(r.session);
        deps.projectChanged();
      } catch (e: unknown) {
        deps.notify(deps.copy("failed", { error: msg(e) }));
      }
      await refresh(key);
    });
  }

  /** S4a: «Aceitar o risco» de um achado da última revisão: o diálogo partilhado pede o motivo; o Rust verifica
   *  o papel (Tech Lead, Arquitecto, PO quando o `team.json` tem pessoas), audita e grava por `days` dias. Uma
   *  recusa do humano vai ao registo de auditoria. A porta só se abre na revisão seguinte (o analisador corre de novo). */
  function acceptRisk(key: string, finding: string, days: number): Promise<void> {
    return once(key, async () => {
      const root = deps.root();
      const at = parseRef(key);
      const f = states.get(key)?.review?.security?.findings.find((x) => x.key === finding);
      if (!root || !f) return;
      const req = {
        title: deps.copy("riskApprovalTitle", { key: refLabel(key) }),
        command: secLabel(f),
        scope: deps.copy("riskApprovalScope", { severity: f.severity, source: f.source, message: f.message }),
        reasonRequired: true,
      };
      const d = await deps.approve(req);
      if (!d.approved) {
        await deps.audit(boardOf(root, at.project), { feature: "codev", action: "review.risk.accept", command: secLabel(f), scope: req.scope, approved: false, decidedAt: d.decidedAt }).catch(() => undefined);
        deps.notify(deps.copy("refused"));
        return;
      }
      try {
        const r = await deps.gateway.acceptRisk(root, at.key, f.key, d.reason, days, d.decidedAt, ...tail(at.project));
        deps.notify(deps.copy("riskAccepted", { until: new Date(r.expires).toISOString().slice(0, 10) }));
      } catch (e: unknown) {
        deps.notify(deps.copy("failed", { error: msg(e) }));
      }
      await refresh(key);
    });
  }

  function revokeRisk(key: string, id: number): Promise<void> {
    return once(key, async () => {
      const root = deps.root();
      const at = parseRef(key);
      if (!root) return;
      try {
        await deps.gateway.revokeRisk(root, at.key, id, Date.now(), ...tail(at.project));
        deps.notify(deps.copy("riskRevoked"));
      } catch (e: unknown) {
        deps.notify(deps.copy("failed", { error: msg(e) }));
      }
      await refresh(key);
    });
  }

  /** R2: «Devolver ao Co-Dev»: a issue volta a «Em curso» com os achados graves; a sessão aberta recebe-os já, e sem
   *  sessão a issue começa outra vez com eles no pedido. Passado o limite de voltas, o Rust bloqueia-a. */
  function sendBack(key: string): Promise<void> {
    return once(key, async () => {
      const root = deps.root();
      const at = parseRef(key);
      if (!root) return;
      try {
        const r = await deps.gateway.sendBack(root, at.key, Date.now(), deps.reviewer().language, ...tail(at.project));
        deps.projectChanged();
        if (r.blocked || !r.message) deps.notify(deps.copy("returnBlocked", { key: refLabel(key), limit: r.limit }));
        else {
          deps.notify(deps.copy("returnDone", { key: refLabel(key), round: r.round, limit: r.limit }));
          const told = r.session ? await deps.tellSession(r.session, r.message) : false;
          // sem sessão, o pedido da issue leva os achados; a de outro projecto do workspace começa-se no Project dele
          if (!told && !r.session && !at.project) await deps.workOn(at.key);
          else if (!told) deps.notify(deps.copy("returnNoSession", { key: refLabel(key) }));
        }
      } catch (e: unknown) {
        deps.notify(deps.copy("failed", { error: msg(e) }));
      }
      await refresh(key);
    });
  }

  /** R2: «Abrir issues»: uma por cada achado que não bloqueia e ainda não tem a sua. */
  function openIssues(key: string): Promise<void> {
    return once(key, async () => {
      const root = deps.root();
      const at = parseRef(key);
      if (!root) return;
      try {
        const all = await deps.gateway.openIssues(root, at.key, Date.now(), ...tail(at.project));
        const made = all.filter((x) => x.created).map((x) => x.key);
        deps.notify(made.length ? deps.copy("issuesOpened", { keys: made.join(", ") }) : deps.copy("issuesNone"));
        deps.projectChanged();
      } catch (e: unknown) {
        deps.notify(deps.copy("failed", { error: msg(e) }));
      }
      await refresh(key);
    });
  }

  /** R3: liga ou desliga o revisor no projecto ou na sprint da issue (`on: null`: a sprint segue o projecto). Desligar
   *  pede um motivo; o papel, a auditoria e a regra são do Rust. */
  function setReviewer(key: string, scope: ReviewerScope, on: boolean | null): Promise<void> {
    return once(key, async () => {
      const root = deps.root();
      const at = parseRef(key);
      const sprint = states.get(key)?.reviewer.sprint;
      if (!root || (scope === "sprint" && !sprint)) return;
      const where = scope === "sprint" ? deps.copy("swSprint", { name: sprint?.name ?? "" }) : deps.copy("swProject");
      const title = deps.copy(on === null ? "swFollowTitle" : on ? "swOnTitle" : "swOffTitle");
      const req = {
        title,
        command: title,
        scope: where,
        reasonRequired: on === false,
      };
      const d = await deps.approve(req);
      if (!d.approved) {
        await deps.audit(boardOf(root, at.project), { feature: "codev", action: "review.reviewer", command: req.command, scope: where, approved: false, decidedAt: d.decidedAt }).catch(() => undefined);
        deps.notify(deps.copy("refused"));
        return;
      }
      try {
        const now = await deps.gateway.setReviewer(root, at.key, scope, on, d.reason, d.decidedAt, ...tail(at.project));
        deps.notify(deps.copy(now.on ? "swNowOn" : "swNowOff", { key: refLabel(key) }));
      } catch (e: unknown) {
        deps.notify(deps.copy("failed", { error: msg(e) }));
      }
      await refresh(key);
    });
  }

  /** R3: a revisão de uma pessoa, no lugar do revisor desligado, da alteração que o painel mostra. Não aprovar pede o que
   *  está mal. */
  function personReview(key: string, approved: boolean): Promise<void> {
    return once(key, async () => {
      const root = deps.root();
      const at = parseRef(key);
      const s = states.get(key);
      if (!root || !s?.review || !personReviews(s)) return;
      const r = s.review;
      const req = {
        title: deps.copy(approved ? "prApproveTitle" : "prRefuseTitle", { key: refLabel(key) }),
        command: `git diff ${r.tips.base} ${r.candidate}`,
        scope: deps.copy(approved ? "prApproveScope" : "prRefuseScope", { n: s.criteria.length }),
        reasonRequired: !approved,
      };
      const d = await deps.approve(req);
      if (!d.approved) {
        await deps.audit(boardOf(root, at.project), { feature: "codev", action: "review.person", command: req.command, scope: req.scope, approved: false, decidedAt: d.decidedAt }).catch(() => undefined);
        deps.notify(deps.copy("refused"));
        return;
      }
      try {
        await deps.gateway.personReview(root, at.key, r.id, approved, d.reason, d.decidedAt, ...tail(at.project));
        deps.notify(deps.copy(approved ? "prApproved" : "prRefused", { key: refLabel(key) }));
        deps.projectChanged();
      } catch (e: unknown) {
        deps.notify(deps.copy("failed", { error: msg(e) }));
      }
      await refresh(key);
    });
  }

  /** Sem verificações obrigatórias: grava o comando de testes detectado como a verificação do projecto
   *  (um clique num botão que diz o comando; a op `settings` do Project). */
  function useDetected(key: string): Promise<void> {
    return once(key, async () => {
      const { project } = parseRef(key);
      const cmd = deps.detectedTest(project);
      if (!cmd) return;
      const checks: Check[] = [{ name: "tests", command: cmd }];
      try {
        await deps.setChecks(checks, project);
        deps.notify(deps.copy("checksSaved", { cmd }));
      } catch (e: unknown) {
        deps.notify(deps.copy("failed", { error: msg(e) }));
      }
      await refresh(key);
    });
  }

  return {
    open,
    close,
    refresh,
    request,
    cancel,
    integrate,
    useDetected,
    acceptRisk,
    revokeRisk,
    sendBack,
    openIssues,
    setReviewer,
    personReview,
    /** A issue cujo painel está aberto. */
    opened: (): string | null => opened,
    state: (key: string): ReviewState | null => states.get(key) ?? null,
    error: (key: string): string | null => errors.get(key) ?? null,
    stage: (key: string): string | null => stages.get(key) ?? null,
    busy: (key: string): boolean => busy.has(key),
    detected: (key: string): string | null => deps.detectedTest(parseRef(key).project),
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
}

export type ReviewService = ReturnType<typeof makeReviewService>;
