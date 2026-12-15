/* ═════════ feature `agents` — caso de uso: um agente externo pelo Agent Client Protocol (W4) ═════════
   Começar (o comando EXACTO no diálogo partilhado, auditado antes e com o resultado; sem auditoria não corre),
   conversar (um pedido de cada vez; a transcrição das `session/update`), responder às permissões que o agente pede
   (a pessoa escolhe uma das opções que ele ofereceu; fechar = recusar) e parar. As escritas do agente NÃO passam
   por aqui: vão do backend à revisão de hunks do editor (`hunks`), e as decisões voltam ao backend por ela — também
   as edições que ele escreve sozinho (o pedido de permissão com o diff vira revisão no backend). Os avisos
   (`notice`) dizem o que não se pôde rever. */

import { acpCommand, parsePermission, reduceUpdate, stopNote, type AcpRun } from "../domain/acp";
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
      d.notifier.toast(d.copy("startFailed", { label: cli.label, error: String(e) }));
      return null;
    }
    void d.audit.record(root, { ...entry, outcome: "ok" }).catch(() => {});
    const t = now();
    const run: AcpRun = { id: started.run, agent: cli.id, label: cli.label, command: started.command, root: started.root, entries: [], busy: false, startedAt: t, lastAt: t, stopped: false };
    runs.set(run.id, run);
    const h = d.hunks(`acp:${run.id}`, (call, decisions) => d.backend.review(run.id, call, decisions));
    if (h) reviews.set(run.id, h);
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
      note(id, String(e), "error");
      set(id, (x) => ({ ...x, stopped: /exited/.test(String(e)) ? true : x.stopped }));
    } finally {
      set(id, (x) => ({ ...x, busy: false }));
    }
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
