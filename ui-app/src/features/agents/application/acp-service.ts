/* ═════════ feature `agents` — caso de uso: um agente externo pelo Agent Client Protocol (W4) ═════════
   Começar (o comando EXACTO no diálogo partilhado, auditado antes e com o resultado; sem auditoria não corre),
   conversar (um pedido de cada vez; a transcrição das `session/update`), responder às permissões que o agente pede
   (a pessoa escolhe uma das opções que ele ofereceu; fechar = recusar) e parar. As escritas do agente NÃO passam
   por aqui: vão do backend à revisão de hunks do editor (`hunks`), e as decisões voltam ao backend por ela — também
   as edições que ele escreve sozinho (o pedido de permissão com o diff vira revisão no backend). Os avisos
   (`notice`) dizem o que não se pôde rever. */

import { acpCommand, parseAuthRefusal, parsePermission, reduceUpdate, stopNote, type AcpRun } from "../domain/acp";
import type { AgentCli } from "../domain/agents";
import type { AcpBackend, ApprovalPort, AuditPort, Copy, NotifierPort, WorkspacePort } from "./ports";

export interface AcpDeps {
  backend: AcpBackend;
  human: ApprovalPort;
  /** a pessoa escolhe uma opção de permissão (`null`: fechou sem escolher) */
  choose(title: string, options: { id: string; label: string; detail?: string }[]): Promise<string | null>;
  audit: AuditPort;
  workspace: WorkspacePort;
  notifier: NotifierPort;
  copy: Copy;
  /** abre a revisão de hunks do editor à sessão `acp:<run>`; as decisões vão a `review` */
  hunks(session: string, review: (call: string, d: Array<{ hunk: string; accept: boolean; reason?: string }>) => Promise<void>): { event(raw: unknown): void; close(): void } | null;
  /** ADR-0010 A1: abre a entrada na conta do programa do agente num terminal (`agents.signIn`) */
  signIn?(agent: string): Promise<void>;
  /** ADR-0010 A1: a CLI do agente, para tentar outra vez (`agents.detect`) */
  cliOf?(agent: string): Promise<AgentCli | undefined>;
  now?: () => number;
}

export function makeAcpRuns(d: AcpDeps) {
  const now = d.now ?? (() => Date.now());
  const runs = new Map<string, AcpRun>();
  const reviews = new Map<string, { event(raw: unknown): void; close(): void }>();
  const listeners = new Set<() => void>();
  const emit = (): void => listeners.forEach((f) => f());
  const set = (id: string, f: (r: AcpRun) => AcpRun): void => {
    const r = runs.get(id);
    if (r) { runs.set(id, f(r)); emit(); }
  };
  const note = (id: string, text: string, tone: "info" | "error" = "info"): void =>
    set(id, (r) => ({ ...r, entries: [...r.entries, { kind: "note", text, tone }] }));

  let authSeq = 0;
  /** ADR-0010 A1: o agente pediu a entrada na conta ao abrir — fica uma conversa parada com o pedido, para a pessoa
   *  entrar no programa dele e tentar outra vez. Uma de cada vez por agente. */
  function needsSignIn(cli: AgentCli, command: string, root: string, error: unknown): AcpRun | null {
    const auth = parseAuthRefusal(error, { agent: cli.id, label: cli.label });
    if (!auth) return null;
    for (const [id, r] of runs) if (r.agent === cli.id && r.auth && r.stopped) runs.delete(id);
    const t = now();
    const run: AcpRun = {
      id: `acp-auth-${cli.id}-${++authSeq}`, agent: cli.id, label: cli.label, command, root, startedAt: t, lastAt: t,
      busy: false, stopped: true, auth,
      entries: [{ kind: "note", text: d.copy("acpAuthNote", { label: cli.label, message: auth.message }), tone: "error" }],
    };
    runs.set(run.id, run);
    emit();
    return run;
  }

  /** Começa o ponto de entrada ACP de `cli` na pasta aberta. */
  async function start(cli: AgentCli): Promise<AcpRun | null> {
    const root = d.workspace.root();
    if (!d.backend.available() || !root) { d.notifier.toast(d.copy("needFolder")); return null; }
    const acp = cli.acp;
    if (!acp) { d.notifier.toast(d.copy("acpNone", { label: cli.label })); return null; }
    if (!acp.found) { d.notifier.toast(d.copy("missing", { label: acp.program, install: acp.install })); return null; }
    const command = acpCommand(acp);
    const scope = d.copy("scopeFolder", { path: root });
    const decision = await d.human.approve({
      title: d.copy("acpApproveTitle", { label: cli.label }),
      command,
      scope,
      list: { heading: d.copy("acpHeading"), items: [d.copy("acpWrites"), d.copy("acpOwnEdits"), d.copy("acpShell"), d.copy("acpOutside")] },
    });
    const entry = { action: "agents.acp.start", command, scope, approved: decision.approved, reason: decision.reason || d.copy("outsidePolicy"), decidedAt: decision.decidedAt };
    try { await d.audit.record(root, entry); } catch (e) { d.notifier.toast(d.copy("noAudit", { error: String(e) })); return null; }
    if (!decision.approved) return null;
    let started: Awaited<ReturnType<AcpBackend["start"]>>;
    try {
      started = await d.backend.start(root, cli.id, command);
    } catch (e) {
      void d.audit.record(root, { ...entry, outcome: "failed", reason: String(e) }).catch(() => {});
      const waiting = needsSignIn(cli, command, root, e);
      if (waiting) return waiting;
      d.notifier.toast(d.copy("startFailed", { label: cli.label, error: String(e) }));
      return null;
    }
    void d.audit.record(root, { ...entry, outcome: "ok" }).catch(() => {});
    const t = now();
    const run: AcpRun = { id: started.run, agent: cli.id, label: cli.label, command: started.command, root: started.root, entries: [], busy: false, startedAt: t, lastAt: t, stopped: false };
    runs.set(run.id, run);
    const h = d.hunks(`acp:${run.id}`, (call, decisions) => d.backend.review(run.id, call, decisions));
    if (h) reviews.set(run.id, h);
    for (const o of started.optionsRefused ?? []) note(run.id, d.copy("acpOptionRefused", { label: cli.label, option: o.option, why: o.why }), "error");
    emit();
    return run;
  }

  /** Um evento `acp://event` do backend. */
  async function handle(raw: unknown): Promise<void> {
    const e = (raw ?? {}) as Record<string, unknown>;
    const id = typeof e.run === "string" ? e.run : "";
    if (!runs.has(id)) return;
    set(id, (r) => ({ ...r, lastAt: now() }));
    if (e.kind === "update") set(id, (r) => ({ ...r, entries: reduceUpdate(r.entries, e.update) }));
    else if (e.kind === "hunk") reviews.get(id)?.event(e.event);
    else if (e.kind === "notice") {
      // o backend diz o que não pôde rever: uma edição sem pergunta, ou uma que não ficou como foi aceite
      const path = typeof e.path === "string" ? e.path : "";
      if (e.code === "edit_unreviewed") note(id, d.copy("acpEditUnreviewed", { path }), "error");
      else if (e.code === "edit_differs") note(id, d.copy("acpEditDiffers", { path }), "error");
      // A2c: a permissão dada que a auditoria não registou não chega ao agente
      else if (e.code === "permission_unrecorded") note(id, d.copy("acpNotRecorded", { title: path, error: String(e.error ?? "") }), "error");
      else if (e.code === "shell_reviewed") {
        const kept = String(e.kept ?? "");
        if (path) note(id, d.copy(e.by === "edit" ? "acpEditPutBack" : "acpShellReviewed", { path }));
        if (kept) note(id, d.copy("acpShellKept", { kept }), "error");
      } else if (e.code === "shell_unreviewable") note(id, d.copy("acpShellUnreviewable"), "error");
    }
    else if (e.kind === "permission") {
      const p = parsePermission(e);
      if (!p) return;
      const r = runs.get(id)!;
      const chosen = await d.choose(
        d.copy("acpPermission", { label: r.label, title: p.title }),
        p.options.map((o) => ({ id: o.optionId, label: o.name, detail: o.kind })),
      );
      note(id, chosen ? d.copy("acpAllowed", { title: p.title, option: p.options.find((o) => o.optionId === chosen)?.name ?? chosen }) : d.copy("acpRefused", { title: p.title }));
      try { await d.backend.permission(id, p.request, chosen); } catch (err) { note(id, String(err), "error"); }
    }
  }

  /** Um pedido ao agente; um de cada vez. */
  async function prompt(id: string, text: string): Promise<void> {
    const r = runs.get(id);
    const q = text.trim();
    if (!r || r.stopped || r.busy || !q) return;
    set(id, (x) => ({ ...x, busy: true, entries: [...x.entries, { kind: "you", text: q }] }));
    try {
      const reason = await d.backend.prompt(id, q);
      const n = stopNote(reason);
      if (n) note(id, d.copy("acpStopReason", { reason: n }));
    } catch (e) {
      const auth = parseAuthRefusal(e, { agent: r.agent, label: r.label });
      if (auth) {
        // a entrada caducou a meio da conversa: a pessoa entra outra vez e reenvia
        note(id, d.copy("acpAuthNote", { label: r.label, message: auth.message }), "error");
        set(id, (x) => ({ ...x, auth }));
      } else {
        note(id, String(e), "error");
        set(id, (x) => ({ ...x, stopped: /exited/.test(String(e)) ? true : x.stopped }));
      }
    } finally {
      set(id, (x) => ({ ...x, busy: false }));
    }
  }

  /** ADR-0010 A1: «Entrar no <programa>» — abre a entrada na conta do próprio programa num terminal. */
  async function signIn(id: string): Promise<void> {
    const r = runs.get(id);
    if (!r?.auth || !d.signIn) return;
    await d.signIn(r.agent);
  }

  /** ADR-0010 A1: «Tentar outra vez» — com a conversa parada à espera da entrada, abre-a de novo (outra aprovação: o
   *  arranque é auditado como sempre); com a conversa viva, só tira o aviso (a pessoa reenvia o pedido). */
  async function retry(id: string): Promise<AcpRun | null> {
    const r = runs.get(id);
    if (!r?.auth) return null;
    if (!r.stopped) { set(id, (x) => ({ ...x, auth: null })); return r; }
    const cli = await d.cliOf?.(r.agent);
    if (!cli) { d.notifier.toast(d.copy("unknown", { agent: r.agent })); return null; }
    const next = await start(cli);
    if (next && next.id !== id) { runs.delete(id); emit(); }
    return next;
  }

  async function cancel(id: string): Promise<void> {
    try { await d.backend.cancel(id); } catch (e) { note(id, String(e), "error"); }
  }

  async function stop(id: string): Promise<void> {
    const r = runs.get(id);
    if (!r || r.stopped) return;
    try { await d.backend.stop(id); } catch { /* já tinha saído */ }
    reviews.get(id)?.close();
    reviews.delete(id);
    set(id, (x) => ({ ...x, stopped: true, busy: false }));
  }

  return {
    start,
    handle,
    prompt,
    signIn,
    retry,
    cancel,
    stop,
    runs: (): AcpRun[] => [...runs.values()],
    get: (id: string): AcpRun | undefined => runs.get(id),
    dismiss(id: string): void {
      if (runs.get(id)?.stopped) { runs.delete(id); emit(); }
    },
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
}

export type AcpRuns = ReturnType<typeof makeAcpRuns>;
