/* ═══════════ Co-Dev — caso de uso: um agente ACP como motor da conversa (ADR-0010 A2) ═══════════
   A pessoa escolhe no compositor um agente instalado que fala o Agent Client Protocol (o programa do fabricante, com a
   conta DELA): a conversa do Co-Dev passa a correr nele. Daqui sai uma `AgentGateway` como a do agente v2, por isso a
   conversa, a faixa, as «Sessions» e a caixa «Precisa de ti» não mudam: os eventos do agente traduzem-se para os do
   Co-Dev (`domain/acp-engine`), as escritas chegam ao editor como blocos (a mesma revisão: só o aceite vai ao disco) e
   os pedidos de permissão são os botões «Permitir» / «Recusar» da conversa.

   É a única conversa com um agente ACP (não há outro chat). Começar: o comando EXACTO no diálogo partilhado, auditado antes e com o
   resultado (sem auditoria não corre). O uso conta no plano da pessoa: o dxtutor não o mede nem o cobra (nada de
   `usage`), e a conversa diz-lho no 1.º turno. A7: leva imagens, retoma conversas e verifica no fim do turno. O que este
   motor não tem (pontos de restauro, regras de permissão do dxtutor) responde vazio. A9: o /backlog, o /project, o /debug, o
   /pricing e a arquitectura levam as ferramentas do dxtutor (`acpScopes`), servidas pela app só a essa conversa. */

import { ACP_PLAN_APPROVED, ACP_TOOLS, acpApproval, acpChangesFiles, acpDone, acpOption, acpOwnCheck, acpOwnCommand, acpPermission, acpPromptText, acpRunOf, acpSaved, acpSavedAgent, acpScopes, acpSession, acpUpdateEvents, isAcpSession, type AcpPermissionAsk, type AcpScope, type AcpToolInfo } from "../domain/acp-engine";
import { parseAgentEvent, parseHistory, type AgentEvent, type ApprovalRequest, type HistoryItem, type Permissions } from "../domain/agent-events";
import { parseTurnFile, validTurnDiff, type TurnDiffInfo } from "../domain/turn-diff";
import { roleOf } from "../domain/role-engines";
import { parseOffer, parseRefused, type AcpOffer } from "../domain/acp-offer";
import type { AgentGateway, AgentImage, AgentMissing } from "./ports";
import type { RoleChoice } from "./role-choice";

/** A7: os testes e o lint do projecto e o modo da conversa, para a verificação final do turno. */
export interface AcpChecks {
  tests: string | null;
  lint: string | null;
  mode: string;
}

type Decisions = Array<{ hunk: string; accept: boolean; reason?: string }>;

/** A linha do registo de auditoria do arranque. */
export interface AcpAudit {
  action: "agents.acp.start";
  command: string;
  scope: string;
  approved: boolean;
  reason: string;
  decidedAt: number;
  outcome?: "ok" | "failed";
}

/** Os comandos `agents_acp_*` e o evento `acp://event`. */
export interface AcpEngineBackend {
  available(): boolean;
  /** ADR-0010 G2a: com `issue`, os blocos aceites ficam ligados a ela no Project. */
  start(
    root: string,
    agent: string,
    command: string,
    issue?: string | null,
    where?: { worktree?: boolean; project?: string | null },
    /** A7: a conversa guardada a retomar (o `id` de `sessions`) */
    resume?: string,
    /** A9: as ferramentas do dxtutor que a conversa leva (uma retomada mantém as que tinha) */
    tools?: AcpScope[],
  ): Promise<{ run: string; label: string; command: string; root: string; optionsRefused?: { option: string; why: string }[]; images?: boolean; history?: unknown }>;
  prompt(run: string, text: string, images?: AgentImage[], checks?: AcpChecks, planning?: boolean): Promise<string>;
  /** A7: as conversas desta pasta que se podem retomar */
  sessions?(root: string): Promise<unknown>;
  /** ADR-0010 C4: o que a sessão oferece agora (modelo, esforço, comandos), depois de lhe pôr `choice` (`{}`: só pergunta). */
  options(run: string, choice: Record<string, string>): Promise<unknown>;
  cancel(run: string): Promise<void>;
  review(run: string, call: string, decisions: Decisions): Promise<void>;
  permission(run: string, request: string, option: string | null): Promise<void>;
  /** ADR-0010 G2b: `keepWorktree` deixa a worktree da issue. */
  stop(run: string, keepWorktree?: boolean): Promise<void>;
  /** ADR-0010 A2e: o que mudou no turno que acabou de responder (dado uma vez; `null`: nada, ou sem git). */
  turnDiff(run: string): Promise<unknown>;
  /** ADR-0010 A2e: um ficheiro do diff de um turno, do início dele à árvore que o diff nomeou. */
  turnFile(run: string, checkpoint: number, tree: string, path: string): Promise<unknown>;
  onEvent(cb: (e: unknown) => void): void;
}

/** Um agente instalado que fala ACP: `command` é a linha do catálogo que o backend aceita (`null`: não está instalado). */
export interface AcpEngineAgent {
  id: string;
  label: string;
  command: string | null;
  install: string;
}

export type AcpEngineKey =
  | "acpApproveTitle" | "acpHeading" | "acpWrites" | "acpOwnEdits" | "acpShell" | "acpOutside" | "acpTools" | "scopeFolder"
  | "outsidePolicy" | "noAudit" | "startFailed" | "missing" | "unknown" | "acpAuthNote"
  | "acpEditUnreviewed" | "acpEditDiffers" | "acpNotRecorded" | "acpAccount" | "acpAsks" | "acpOnlyAlways" | "acpIssue" | "acpUnlinked" | "acpClaimHeld"
  | "acpTurnDiffFailed" | "acpOptionRefused" | "acpShellReviewed" | "acpEditPutBack" | "acpShellKept" | "acpShellUnreviewable"
  | "acpAuthAgain" | "acpNoImages" | "acpNotKept"
  | "acpNoRewind" | "acpPlanRefused" | "acpPlanCommand" | "acpBriefRefused" | "acpPlanAsk";

export interface AcpEngineDeps {
  backend: AcpEngineBackend;
  agent(id: string): Promise<AcpEngineAgent | null>;
  approve(r: { title: string; command: string; scope: string; list: { heading: string; items: string[] } }): Promise<{ approved: boolean; reason: string; decidedAt: number }>;
  /** o registo de auditoria (`audit_record`): sem ele, o agente não arranca */
  audit(root: string, entry: AcpAudit): Promise<void>;
  /** a revisão de blocos do editor para a sessão (`services.proposals.externalHunks`) */
  hunks(session: string, review: (call: string, d: Decisions) => Promise<void>): { event(raw: unknown): void; close(): void } | null;
  /** ADR-0010 C4: o agente disse o que oferece (as opções dele e os comandos) */
  offered?(agent: string, offer: AcpOffer): void;
  /** A7: o que a verificação final corre e em que modo, lido em cada turno */
  checks?(): AcpChecks;
  /** «entra no programa»: a mensagem de um arranque recusado por falta de conta (`null`: não é isso) */
  authRefusal?(error: unknown, agent: AcpEngineAgent): string | null;
  /** a conta caducou a meio da conversa: abre a entrada no programa do fabricante (aprovada e auditada) */
  signIn?(agent: string): Promise<void>;
  copy(key: AcpEngineKey, params?: Record<string, string | number>): string;
}

interface Run {
  run: string;
  /** a pasta aberta (o contexto do 1.º turno diz-lha) */
  root: string;
  agent: string;
  label: string;
  /** ADR-0010 G2a: a issue do Project em que a conversa trabalha */
  issue: string | null;
  tools: Map<string, AcpToolInfo>;
  asks: Map<string, AcpPermissionAsk>;
  review: { event(raw: unknown): void; close(): void } | null;
  /** ADR-0010 C1: as escolhas da pessoa que o agente não aceitou (ditas no 1.º turno) */
  refused: { option: string; why: string }[];
  /** A7: o agente aceita imagens numa mensagem */
  images: boolean;
  /** A7: o que o agente repetiu ao retomar a conversa */
  history: HistoryItem[];
  turns: number;
  busy: boolean;
  /** o agente já recebeu o contexto do IDE (não vai antes de um comando dele: só o conhece no início do pedido) */
  briefed: boolean;
  /** A9: as ferramentas do dxtutor desta conversa */
  scopes: AcpScope[];
  /** C4: os nomes dos comandos do agente */
  commands: Set<string>;
  /** C4: escolhas feitas durante um turno, a pôr antes do seguinte */
  wanted: Record<string, string>;
  /** C4: a escolha que está a ser posta na sessão (o pedido seguinte espera por ela) */
  setting: Promise<void>;
  /** o modo plano (`/plano`): nada muda até a pessoa aprovar o plano */
  planning: boolean;
  /** as revisões recusadas pelo modo plano (chamada → ficheiro): não chegam ao editor */
  planCalls: Map<string, string>;
  /** o plano à espera da pessoa; `null` na resposta: o turno foi parado */
  plan: { id: string; answer(ok: boolean | null): void } | null;
}

type Handlers = Parameters<AgentGateway["subscribe"]>[0];
/** o erro que a conversa mostra, com o de baixo (`cause`) para quem depura */
const withCause = (message: string, cause: unknown): Error => Object.assign(new Error(message), { cause });
/** ADR-0010 C2: o agente que recusou o arranque por falta de conta (`null`: foi outra coisa) */
const needsSignIn = (e: unknown): string | null => {
  const id = (e as { signIn?: unknown } | null)?.signIn;
  return typeof id === "string" ? id : null;
};

export function makeAcpEngine(d: AcpEngineDeps) {
  const runs = new Map<string, Run>();
  const handlers = new Set<Handlers>();
  /** as corridas a fechar: retomar uma conversa espera que o programa que a tinha aberta saia */
  const closing = new Set<Promise<void>>();
  let listening = false;
  const event = (s: string, e: AgentEvent): void => handlers.forEach((h) => h.event(s, e));
  const approval = (s: string, r: ApprovalRequest): void => handlers.forEach((h) => h.approval(s, r));

  function offered(r: Run, raw: unknown): void {
    const o = parseOffer(raw);
    r.commands = new Set(o.commands.map((c) => c.name));
    d.offered?.(r.agent, o);
  }

  /** C4: põe na sessão o que a pessoa escolheu; o que o agente recusa diz-se no turno seguinte. */
  function settle(r: Run): Promise<void> {
    r.setting = r.setting.then(async () => {
      const choice = r.wanted;
      if (!Object.keys(choice).length) return;
      r.wanted = {};
      try {
        const o = await d.backend.options(r.run, choice);
        r.refused.push(...parseRefused(o));
        offered(r, o);
      } catch (e) {
        r.refused.push(...Object.keys(choice).map((option) => ({ option, why: String(e) })));
      }
    });
    return r.setting;
  }

  /** O modo plano recusa a edição e diz qual foi. */
  const planRefused = (r: Run, what: string): void =>
    event(acpSession(r.run), { kind: "notice", text: d.copy("acpPlanRefused", { label: r.label, path: what }) });

  /** Um bloco no modo plano: recusado logo, sem passar pelo editor. `false`: não é dele. */
  function planHunk(r: Run, raw: unknown): boolean {
    const h = (raw ?? {}) as Record<string, unknown>;
    if (h.kind === "hunk_start" && r.planning) r.planCalls.set(String(h.call), String(h.path ?? ""));
    if (h.kind === "hunk_review" && r.planning) {
      const call = String(h.call);
      const path = r.planCalls.get(call) ?? "";
      r.planCalls.set(call, path);
      planRefused(r, path);
      const reason = "plan mode: nothing changes until the person approves the plan";
      const hunks = Array.isArray(h.hunks) ? h.hunks.map(String) : [];
      void d.backend.review(r.run, call, hunks.map((hunk) => ({ hunk, accept: false, reason }))).catch(() => undefined);
      return true;
    }
    if (r.planning) return true;
    // the end of a review refused while planning can arrive after the approval: the editor never saw it
    const of = typeof h.call === "string" ? h.call : String(h.hunk ?? "").replace(/:[^:]*$/, "");
    return r.planCalls.has(of);
  }

  /** O fim de um turno no modo plano: a pessoa aprova o plano ou continua a planear (os botões do `exit_plan`). */
  async function askPlan(r: Run): Promise<boolean | null> {
    const s = acpSession(r.run);
    const id = `acp-exit-plan-${r.turns}`;
    const answer = new Promise<boolean | null>((resolve) => {
      r.plan = { id, answer: resolve };
    });
    approval(s, { call: { id, name: "exit_plan", input: {}, read_only: true, command: null }, reason: d.copy("acpPlanAsk"), dangerous: false, suggestedRule: null });
    const ok = await answer;
    r.plan = null;
    return ok;
  }

  /** Um evento `acp://event`; os das corridas de outros (o revisor independente) não são daqui. */
  function handle(raw: unknown): void {
    const e = (raw ?? {}) as Record<string, unknown>;
    const r = typeof e.run === "string" ? runs.get(e.run) : undefined;
    if (!r) return;
    const s = acpSession(r.run);
    if (e.kind === "offer") offered(r, e.offer);
    else if (e.kind === "update") for (const ev of acpUpdateEvents(e.update, r.tools)) event(s, ev);
    else if (e.kind === "hunk") {
      if (!planHunk(r, e.event)) r.review?.event(e.event);
    }
    else if (e.kind === "engine") {
      const own = parseAgentEvent({ session: s, event: e.event });
      if (own) event(s, own.event);
    }
    else if (e.kind === "notice") {
      const path = typeof e.path === "string" ? e.path : "";
      const key = e.code === "edit_unreviewed" ? "acpEditUnreviewed" : e.code === "edit_differs" ? "acpEditDiffers" : null;
      if (key) event(s, { kind: "notice", text: d.copy(key, { path }) });
      // A2c: a permissão dada que a auditoria não registou não chega ao agente
      // G2a: o bloco aceite ficou escrito, mas a issue não o conta
      // G2b: um ficheiro reservado por outra sessão aberta não muda
      else if (e.code === "claim_held") event(s, { kind: "notice", text: d.copy("acpClaimHeld", { path, error: String(e.error ?? "") }) });
      else if (e.code === "change_unlinked") event(s, { kind: "notice", text: d.copy("acpUnlinked", { key: r.issue ?? "", error: String(e.error ?? "") }) });
      else if (e.code === "permission_unrecorded") event(s, { kind: "notice", text: d.copy("acpNotRecorded", { title: path, error: String(e.error ?? "") }) });
      else if (e.code === "not_kept") event(s, { kind: "notice", text: d.copy("acpNotKept", { error: String(e.error ?? "") }) });
      else if (e.code === "brief_refused") event(s, { kind: "notice", text: d.copy("acpBriefRefused", { label: r.label, path }) });
      else if (e.code === "plan_command") event(s, { kind: "notice", text: d.copy("acpPlanCommand", { label: r.label, command: path }) });
      // 2026-12-22: o que a shell do agente escreveu foi reposto e proposto em blocos (ou não pôde ser)
      else if (e.code === "shell_reviewed") {
        const kept = String(e.kept ?? "");
        // no modo plano os blocos foram logo recusados (`planHunk` já o disse): não estão no editor
        if (path && !r.planning) event(s, { kind: "notice", text: d.copy(e.by === "edit" ? "acpEditPutBack" : "acpShellReviewed", { path }) });
        if (kept) event(s, { kind: "notice", text: d.copy("acpShellKept", { kept }) });
      } else if (e.code === "shell_unreviewable") event(s, { kind: "notice", text: d.copy("acpShellUnreviewable") });
    } else if (e.kind === "permission") {
      const p = acpPermission(e);
      if (!p) return;
      if (r.planning && typeof e.own !== "string" && acpChangesFiles(p.name)) {
        planRefused(r, p.title);
        void d.backend.permission(r.run, p.request, acpOption(p.options, false)).catch(() => undefined);
        return;
      }
      r.asks.set(p.request, p);
      if (typeof e.own === "string") return approval(s, acpOwnCheck(p, p.name.replace(/^acp_/, ""), e.own));
      const once = d.copy("acpAsks", { label: r.label });
      approval(s, acpApproval(p, p.purpose ? `${p.purpose} · ${once}` : once, r.label));
    }
  }

  function listen(): void {
    if (listening) return;
    listening = true;
    d.backend.onEvent(handle);
  }

  const of = (session: string): Run => {
    const r = runs.get(acpRunOf(session));
    if (!r) throw new Error(`sessão ACP desconhecida: ${session}`);
    return r;
  };

  async function start(root: string, id: string, issue: string | null = null, where: { worktree?: boolean; project?: string | null } = {}, resume?: string, scopes: AcpScope[] = []): Promise<string> {
    if (!d.backend.available() || !root) throw new Error("o agente pela tua conta precisa da app desktop com uma pasta aberta");
    const a = await d.agent(id);
    if (!a) throw new Error(d.copy("unknown", { agent: id }));
    if (!a.command) throw new Error(d.copy("missing", { label: a.label, install: a.install }));
    const command = a.command;
    // G2b: numa worktree, o pedido diz que é a da issue (o backend encontra-a)
    const scope = d.copy("scopeFolder", { path: where.worktree && issue ? `${root} · worktree ${issue}` : root });
    const decision = await d.approve({
      title: d.copy("acpApproveTitle", { label: a.label }),
      command,
      scope,
      list: { heading: d.copy("acpHeading"), items: [d.copy("acpWrites"), d.copy("acpOwnEdits"), d.copy("acpShell"), ...(scopes.length ? [d.copy("acpTools", { tools: scopes.map((s) => ACP_TOOLS[s]).join(", ") })] : []), d.copy("acpOutside")] },
    });
    const entry: AcpAudit = { action: "agents.acp.start", command, scope, approved: decision.approved, reason: decision.reason || d.copy("outsidePolicy"), decidedAt: decision.decidedAt };
    try {
      await d.audit(root, entry);
    } catch (e) {
      throw withCause(d.copy("noAudit", { error: String(e) }), e);
    }
    if (!decision.approved) throw new Error(d.copy("startFailed", { label: a.label, error: decision.reason || "recusado" }));
    listen();
    if (resume) await Promise.all(closing);
    let started: Awaited<ReturnType<AcpEngineBackend["start"]>>;
    try {
      started = await d.backend.start(root, a.id, command, issue, where.worktree ? { worktree: true, project: where.project ?? null } : undefined, resume, scopes);
    } catch (e) {
      void d.audit(root, { ...entry, outcome: "failed", reason: String(e) }).catch(() => {});
      const auth = d.authRefusal?.(e, a);
      if (auth) throw Object.assign(withCause(d.copy("acpAuthNote", { label: a.label, message: auth }), e), { signIn: a.id });
      throw withCause(d.copy("startFailed", { label: a.label, error: String(e) }), e);
    }
    void d.audit(root, { ...entry, outcome: "ok" }).catch(() => {});
    const session = acpSession(started.run);
    const r: Run = { run: started.run, root: started.root || root, agent: a.id, label: started.label || a.label, issue, tools: new Map(), asks: new Map(), review: null, refused: started.optionsRefused ?? [], images: !!started.images, history: parseHistory(started.history), turns: 0, busy: false, briefed: !!resume, scopes, commands: new Set(), wanted: {}, setting: Promise.resolve(), planning: false, planCalls: new Map(), plan: null };
    r.review = d.hunks(session, (call, decisions) => d.backend.review(r.run, call, decisions));
    runs.set(r.run, r);
    // C4: o que ele anunciou enquanto arrancava chegou antes de a corrida ser conhecida aqui: pergunta-se
    if (d.offered) void d.backend.options(r.run, {}).then((o) => { if (runs.has(r.run)) offered(r, o); }, () => {});
    return session;
  }

  /** A2e: o que o turno mudou, no fim do cartão. Pede-se quando o `prompt` responde, não vem por evento: um evento e a
   *  resposta de um comando chegam à página por caminhos diferentes, e o turno fecha com a resposta. Nunca falha o turno. */
  async function turnDiff(r: Run): Promise<void> {
    if (!runs.has(r.run)) return; // a conversa fechou a meio
    try {
      const v = (await d.backend.turnDiff(r.run)) as (TurnDiffInfo & Record<string, unknown>) | null;
      if (v && validTurnDiff(v)) event(acpSession(r.run), { kind: "turn_diff", checkpoint: v.checkpoint, tree: v.tree, files: v.files, more: v.more });
    } catch (e) {
      if (runs.has(r.run)) event(acpSession(r.run), { kind: "notice", text: d.copy("acpTurnDiffFailed", { error: e instanceof Error ? e.message : String(e) }) });
    }
  }

  async function send(session: string, text: string | null, images: AgentImage[] = []): Promise<void> {
    const r = of(session);
    const q = (text ?? "").trim();
    if (!q) throw new Error("o agente pela tua conta não repete o último pedido: escreve-o outra vez");
    if (r.busy) throw new Error("o agente ainda está a responder: espera pelo fim do turno ou interrompe-o");
    r.busy = true;
    // ADR-0010 D3: o uso conta no plano da pessoa, nunca como custo do dxtutor
    await settle(r);
    const first = r.turns++ === 0;
    const word = /^\/(\S+)/.exec(q)?.[1];
    const command = !!word && r.commands.has(word) && !acpOwnCommand(word, r.scopes);
    if (first) event(session, { kind: "notice", text: d.copy("acpAccount", { label: r.label }) });
    for (const o of r.refused.splice(0)) event(session, { kind: "notice", text: d.copy("acpOptionRefused", { label: r.label, option: o.option, why: o.why }) });
    // G2a: o que fica da issue (os blocos aceites) e o que não (movê-la é da pessoa)
    if (first && r.issue) event(session, { kind: "notice", text: d.copy("acpIssue", { label: r.label, key: r.issue }) });
    if (images.length && !r.images) event(session, { kind: "notice", text: d.copy("acpNoImages", { label: r.label }) });
    try {
      // C4: um comando do agente vai sozinho; o contexto fica para o pedido seguinte
      // 2026-12-22: no 1.º turno o agente sabe que corre no IDE (editar pela ferramenta dele, não pela shell; o `ide`)
      let reason: string;
      try {
        reason = await d.backend.prompt(r.run, acpPromptText(r.root, q, !command && !r.briefed, r.planning && !command), r.images ? images : [], d.checks?.(), r.planning);
        if (!command) r.briefed = true;
      } catch (e) {
        // a entrada na conta caducou a meio: diz-se com as palavras do agente e abre-se a entrada; a conversa fica
        const auth = d.authRefusal?.(e, { id: r.agent, label: r.label, command: null, install: "" });
        if (!auth) throw e;
        void d.signIn?.(r.agent).catch(() => {});
        throw withCause(d.copy("acpAuthAgain", { label: r.label, message: auth }), e);
      } finally {
        await turnDiff(r); // também num turno parado ou falhado: o que ficou no disco diz-se
      }
      if (r.planning && reason === "end_turn" && runs.has(r.run)) {
        const ok = await askPlan(r);
        if (ok === null) reason = "cancelled";
        else if (ok) {
          r.planning = false;
          event(session, { kind: "stream", event: { type: "text_delta", index: 0, text: "\n\n" } }); // o trabalho não se cola ao plano
          try {
            reason = await d.backend.prompt(r.run, ACP_PLAN_APPROVED, [], d.checks?.());
          } finally {
            await turnDiff(r);
          }
        }
      }
      event(session, acpDone(reason));
    } finally {
      r.busy = false;
      r.tools.clear();
    }
  }

  async function approve(session: string, request: string, allow: boolean): Promise<boolean> {
    const r = of(session);
    if (r.plan?.id === request) {
      r.plan.answer(allow);
      return true;
    }
    const p = r.asks.get(request);
    if (!p) return false;
    r.asks.delete(request);
    const option = acpOption(p.options, allow);
    if (allow && !option) event(session, { kind: "notice", text: d.copy("acpOnlyAlways", { label: r.label, title: p.title }) });
    await d.backend.permission(r.run, request, option);
    return true;
  }

  async function close(session: string, keepWorktree = false): Promise<boolean> {
    const r = runs.get(acpRunOf(session));
    if (!r) return false;
    runs.delete(r.run);
    r.plan?.answer(null);
    r.review?.close();
    const stopped = d.backend.stop(r.run, keepWorktree).catch(() => undefined); // já tinha saído
    closing.add(stopped);
    await stopped;
    closing.delete(stopped);
    return true;
  }

  const gateway: AgentGateway = {
    available: () => d.backend.available(),
    missing: (): AgentMissing | null => (d.backend.available() ? null : "browser"),
    start: (o) => start(o.root, o.provider.replace(/^acp:/, ""), o.issue || null, o.worktree ? { worktree: true, project: o.project ?? null } : {}, o.resume ?? undefined, acpScopes(o)),
    review: (s, call, decisions) => d.backend.review(of(s).run, call, decisions),
    sessions: async (root) => acpSaved(await d.backend.sessions?.(root)),
    history: async (s) => of(s).history,
    setPlan: async (s, on) => {
      of(s).planning = on;
    },
    checkpoints: async () => [],
    noRewind: (s) => {
      const r = runs.get(acpRunOf(s)); // fechada entretanto: sem razão a dar, e sem erro
      return r ? d.copy("acpNoRewind", { label: r.label }) : null;
    },
    rewind: () => Promise.reject(new Error("o agente pela tua conta não tem pontos de restauro do dxtutor: usa o Source Control")),
    turnFile: async (s, cp, tree, path) => {
      const f = parseTurnFile(await d.backend.turnFile(of(s).run, cp, tree, path));
      if (!f) throw new Error("the turn's diff came back in a form the IDE does not know");
      return f;
    },
    permissions: async (): Promise<Permissions> => ({
      project: { allow: [], deny: [] }, projectTrusted: false, user: { allow: [], deny: [] }, folder: { allow: [], deny: [] },
      projectFile: "", userFile: null, folderFile: null,
    }),
    savePermissions: () => Promise.reject(new Error("as permissões deste agente são as do programa dele")),
    extensions: () => Promise.reject(new Error("as extensões deste agente são as do programa dele")),
    trust: () => Promise.reject(new Error("as extensões deste agente são as do programa dele")),
    send: (s, text, _origin, images) => send(s, text, images),
    approve: (s, id, allow) => approve(s, id, allow),
    cancel: async (s) => {
      const r = runs.get(acpRunOf(s));
      if (!r) return false;
      if (r.plan) {
        r.plan.answer(null); // o agente já respondeu: só o plano espera
        return true;
      }
      await d.backend.cancel(r.run);
      return true;
    },
    setMode: async () => false,
    close: (s, keep) => close(s, !!keep),
    async subscribe(h) {
      listen();
      handlers.add(h);
      return () => {
        handlers.delete(h);
      };
    },
  };

  return {
    gateway,
    /** uma sessão deste motor */
    /** quem responde numa sessão deste motor (`null`: não é daqui) */
    labelOf: (session: string): string | null => runs.get(acpRunOf(session))?.label ?? null,
    /** o agente de uma sessão deste motor (`null`: não é daqui) */
    agentOf: (session: string): string | null => runs.get(acpRunOf(session))?.agent ?? null,
    /** C4: a pessoa escolheu para `agent`: já nas conversas paradas, antes do turno seguinte nas que respondem */
    choose: async (agent: string, choice: Record<string, string>): Promise<void> => {
      await Promise.all([...runs.values()].filter((r) => r.agent === agent).map((r) => {
        Object.assign(r.wanted, choice);
        return r.busy ? undefined : settle(r);
      }));
    },
    owns: (session: string | null | undefined): boolean => isAcpSession(session) && runs.has(acpRunOf(session as string)),
    /** para os testes: o evento como o backend o mandou */
    handle,
  };
}

export type AcpEngine = ReturnType<typeof makeAcpEngine>;

/** A porta que a conversa usa: o agente ACP escolhido (quando há um), senão o agente v2; uma conversa guardada volta a
 *  quem a tinha. Depois de começar, cada sessão vai a quem a abriu. `engine` recebe o arranque (o modo e o `/plano`: o papel,
 *  ADR-0010 G1); sem ele, diz o motor da conversa que o compositor vai abrir. */
export function routedGateway(
  v2: AgentGateway,
  acp: AcpEngine,
  engine: (o?: { mode?: string; planning?: boolean; issue?: boolean }) => string | null,
  acpReady: () => AgentMissing | null,
  /** ADR-0010 C2: o agente do papel não está pronto — a pessoa decide, nunca se troca calado */
  choice?: RoleChoice,
): AgentGateway {
  const by = (s: string): AgentGateway => (acp.owns(s) ? acp.gateway : v2);
  return {
    ...v2,
    available: () => (engine() ? acpReady() === null : v2.available()),
    missing: () => (engine() ? acpReady() : (v2.missing?.() ?? null)),
    // A7: as conversas dos dois motores numa lista só; a de um não falha a do outro
    sessions: async (root) => {
      const [a, b] = await Promise.allSettled([v2.sessions(root), acp.gateway.sessions(root)]);
      const all = [a, b].flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      const bad = [a, b].find((r) => r.status === "rejected");
      if (!all.length && bad?.status === "rejected") throw bad.reason;
      return all.sort((x, y) => y.updated - x.updated);
    },
    start: async ({ planning, ...o }) => {
      // A7: uma conversa guardada volta ao agente com quem foi, seja qual for o motor escolhido agora
      const saved = acpSavedAgent(o.resume);
      if (saved) return acp.gateway.start({ ...o, provider: `acp:${saved}` });
      const what = { mode: o.mode, planning, issue: !!o.issue };
      // uma do agente v2 retoma-se nele: o histórico é dele
      let e = o.resume ? null : engine(what);
      if (e && choice) e = await choice.resolve(roleOf(what), e);
      const tried: string[] = [];
      while (e) {
        try {
          return await acp.gateway.start({ ...o, provider: `acp:${e}` });
        } catch (err) {
          const id = needsSignIn(err);
          if (!id || !choice) throw err;
          tried.push(id);
          e = await choice.signedOut(roleOf(what), id, tried);
        }
      }
      return v2.start(o);
    },
    review: (s, call, decisions) => by(s).review(s, call, decisions),
    history: (s) => by(s).history(s),
    setPlan: (s, on) => by(s).setPlan(s, on),
    checkpoints: (s) => by(s).checkpoints(s),
    noRewind: (s) => by(s).noRewind?.(s) ?? null,
    rewind: (s, cp, conv) => by(s).rewind(s, cp, conv),
    turnFile: (s, cp, tree, path) => by(s).turnFile?.(s, cp, tree, path) ?? Promise.reject(new Error("no turn diff here")),
    send: (s, text, origin, images) => by(s).send(s, text, origin, images),
    approve: (s, id, allow, reason, remember) => by(s).approve(s, id, allow, reason, remember),
    cancel: (s) => by(s).cancel(s),
    setMode: (s, mode) => by(s).setMode(s, mode),
    close: (s, keep) => by(s).close(s, keep),
    interject: (s, text) => (acp.owns(s) ? Promise.resolve(false) : (v2.interject?.(s, text) ?? Promise.resolve(false))),
    async subscribe(h) {
      const offs = await Promise.all([v2.subscribe(h), acp.gateway.subscribe(h)]);
      return () => offs.forEach((f) => f());
    },
  };
}
