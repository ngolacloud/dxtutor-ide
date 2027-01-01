/* ═══════════ Co-Dev — caso de uso: as worktrees do Co-Dev (Multi Co-Dev, fase 3) ═══════════
   Com mais de uma sessão Co-Dev (ou uma issue que já tem a sua), a sessão da issue trabalha numa
   worktree git própria, no ramo da issue, fora da pasta do projecto. As regras vivem no Rust: aqui pede-se
   o plano (`codev_worktree_plan`), mostra-se o comando exacto no diálogo de aprovação partilhado, regista-se
   a recusa no registo de auditoria (a aprovação e o resultado regista-os o Rust, antes de correr) e cria-se.

   Também: a lista das worktrees (as guardadas com alterações e as deixadas por um crash, oferecidas para
   limpar — com aprovação), os ficheiros de uma worktree só de leitura, o commit no ramo dela (o secret
   scan pode pedir um motivo, `guard`) e as reservas de ficheiros por sessão. Sem DOM, sem window. */

import { ptWorktreeCopy, type WorktreeCopy } from "./worktree-messages";
import { cleanable, claimsBySession, kept, refOf, worktreeLabel, type FileClaim, type ListedWorktree, type Placement, type WorktreeFile, type WorktreeInfo, type WorktreePlan, type WorktreeRef } from "../domain/worktrees";

export interface WorktreeGateway {
  /** `project` (H2): o projecto do workspace em que a issue está. `from` (fase 5b): de onde começa um ramo novo. */
  plan(root: string, key: string, project?: string, from?: string | null): Promise<WorktreePlan>;
  create(root: string, key: string, command: string, decidedAt: number, project?: string, from?: string | null): Promise<WorktreeInfo>;
  list(root: string): Promise<ListedWorktree[]>;
  remove(root: string, key: string, command: string, decidedAt: number): Promise<{ removed: boolean; dirty: string[] }>;
  file(root: string, key: string, path: string): Promise<WorktreeFile>;
  commit(root: string, key: string, message: string): Promise<string>;
  claims(root: string): Promise<FileClaim[]>;
}

/** O pedido ao diálogo partilhado (`app/approval.ts`), pela forma (sem o importar). */
export interface WorktreeApproval {
  title: string;
  command: string;
  scope?: string;
  destructive?: boolean;
  /** fase 5b: o que a worktree recebe do setup e de onde começa o ramo novo, antes do comando */
  list?: { heading: string; items: string[]; note?: string };
}

/** O cartão das worktrees a serem criadas (features/worktrees), pela forma. `fail` espera pela pessoa: true = tentar
 *  outra vez o mesmo comando aprovado, false = cancelar. */
export interface CreatingPort {
  begin(key: string, title: string, project?: string): void;
  fail(key: string, error: string, project?: string): Promise<boolean>;
  finish(key: string, project?: string): void;
}

export interface WorktreesDeps {
  gateway: WorktreeGateway;
  /** A pasta aberta (no disco); `null` sem pasta. */
  root(): string | null;
  approve(req: WorktreeApproval): Promise<{ approved: boolean; reason: string; decidedAt: number }>;
  /** O registo de auditoria (`audit_record`): só as recusas passam por aqui; o resto regista-o o Rust.
   *  `project`: o projecto do workspace em cujo registo fica (quem e os segredos a mascarar são os do workspace). */
  audit(root: string, entry: { feature: string; action: string; command: string; scope?: string; approved: boolean; reason?: string; decidedAt?: number }, project?: string): Promise<void>;
  /** Um commit que o secret scan bloqueou pede um motivo ao humano (`services.protect.guard`). */
  guard<T>(f: () => Promise<T>): Promise<T>;
  /** Abre um texto só de leitura, ao lado de outro (a tab de diferenças do editor). */
  openReadOnly(abs: string, before: string, after: string, label: string): void;
  /** W3: abre os blocos de uma sessão numa worktree para os decidir no editor, sobre o ficheiro de lá (`now`: o texto
   *  dele agora; `""` se ainda não existe). Sem ela, a proposta vê-se só de leitura (`openReadOnly`). */
  review?(session: string, ref: WorktreeRef, path: string, file: { abs: string; now: string }): void;
  /** Pede um texto ao humano (a mensagem do commit); `null`: cancelou. */
  ask(question: string, initial: string): Promise<string | null>;
  notify(message: string): void;
  /** ADR-0014 P2b: a commit was made (the backend linked it to its issue): the Project on screen reads it again */
  committed?(): void;
  copy?: WorktreeCopy;
  /** fase 5b: de onde começa o ramo novo de uma worktree (`{from: null}` = o HEAD; `null` = fechou sem escolher).
   *  Sem ele, o HEAD. */
  chooseFrom?(root: string): Promise<{ from: string | null } | null>;
  /** fase 5b: a lista do diálogo de aprovação (o setup, o ponto de partida) */
  approvalList?(plan: WorktreePlan): WorktreeApproval["list"];
  /** fase 5b: os passos da criação à vista, e «tentar outra vez» quando falha; sem ele, uma falha só se diz */
  creating?: CreatingPort;
}

/** Os argumentos opcionais do plano e da criação: só os que existem (as chamadas sem projecto nem `from` ficam iguais). */
type Extra = [] | [string] | [string | undefined, string];
const extra = (project?: string, from?: string | null): Extra => (from ? [project, from] : project ? [project] : []);

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function makeWorktrees(deps: WorktreesDeps) {
  const copy = deps.copy ?? ptWorktreeCopy;
  let listed: ListedWorktree[] = [];
  let claims: FileClaim[] = [];
  const listeners = new Set<() => void>();
  const changed = (): void => listeners.forEach((f) => f());

  /** Onde vai a sessão da issue `key`: a worktree que já existe; uma nova, aprovada, quando `needed`; ou a
   *  árvore principal. Um ramo novo pergunta antes de onde começa (fase 5b); a criação mostra os passos e, se falha,
   *  espera pela pessoa. Nunca lança. */
  async function prepare(key: string, needed: boolean, project?: string): Promise<Placement> {
    const root = deps.root();
    if (!root) return needed ? { kind: "unavailable", reason: "no folder" } : { kind: "main" };
    let plan: WorktreePlan;
    try {
      plan = await deps.gateway.plan(root, key, ...extra(project));
    } catch (e: unknown) {
      // alone, the session works in the main tree as always; next to another, it does not start
      if (!needed) return { kind: "main" };
      deps.notify(copy("wtFailed", { key, error: msg(e) }));
      return { kind: "refused" };
    }
    if (!plan.available) return needed ? { kind: "unavailable", reason: plan.reason ?? "" } : { kind: "main" };
    if (plan.exists) return existing(plan);
    if (!needed) return { kind: "main" };
    let from: string | null = null;
    if (plan.newBranch && deps.chooseFrom) {
      const c = await deps.chooseFrom(root);
      if (!c) {
        deps.notify(copy("wtNoBase", { key }));
        return { kind: "refused" };
      }
      if (c.from) {
        from = c.from;
        try {
          plan = await deps.gateway.plan(root, key, ...extra(project, from));
        } catch (e: unknown) {
          deps.notify(copy("wtFailed", { key, error: msg(e) }));
          return { kind: "refused" };
        }
        if (!plan.available) return { kind: "unavailable", reason: plan.reason ?? "" };
        if (plan.exists) return existing(plan);
      }
    }
    const list = deps.approvalList?.(plan);
    const req: WorktreeApproval = { title: copy("wtTitle", { key }), command: plan.command, scope: copy("wtScope", { branch: plan.branch, path: plan.path }), ...(list ? { list } : {}) };
    const d = await deps.approve(req);
    if (!d.approved) {
      await deps.audit(root, { feature: "codev", action: "worktree.create", command: plan.command, scope: req.scope, approved: false, decidedAt: d.decidedAt }, ...(project ? [project] : [])).catch(() => undefined);
      deps.notify(copy("wtRefused", { key }));
      return { kind: "refused" };
    }
    const title = `${project ? `${key} (${project})` : key} · ${plan.branch}`;
    for (;;) {
      deps.creating?.begin(key, title, project);
      try {
        const w = await deps.gateway.create(root, key, plan.command, d.decidedAt, ...extra(project, from));
        deps.creating?.finish(key, project);
        void refresh();
        return { kind: "worktree", created: true, ref: refOf(w) };
      } catch (e: unknown) {
        // the Rust audited the attempt; trying again runs the same approved command (a changed repository refuses it)
        if (deps.creating && (await deps.creating.fail(key, msg(e), project))) continue;
        deps.notify(copy("wtFailed", { key, error: msg(e) }));
        return { kind: "refused" };
      }
    }
  }

  /** A worktree que já existe para o plano (nada a correr nem a aprovar). */
  const existing = (plan: WorktreePlan): Placement => ({
    kind: "worktree", created: false,
    ref: { key: plan.key, branch: plan.branch || null, path: plan.path, dir: listed.find((w) => w.key === plan.key)?.dir ?? plan.path },
  });

  /** Relê as worktrees e as reservas (erros: fica o que havia). */
  async function refresh(): Promise<void> {
    const root = deps.root();
    if (!root) {
      listed = [];
      claims = [];
      return changed();
    }
    const [l, c] = await Promise.all([deps.gateway.list(root).catch(() => null), deps.gateway.claims(root).catch(() => null)]);
    if (l) listed = l;
    if (c) claims = c;
    changed();
  }

  /** Ao abrir uma pasta: as worktrees de uma execução anterior (sem sessão) são ditas ao humano. */
  async function workspaceOpened(): Promise<void> {
    await refresh();
    const left = kept(listed);
    if (left.length) deps.notify(copy("wtLeftovers", { n: left.length, keys: left.map(worktreeLabel).join(", ") }));
  }

  /** Depois de uma sessão com worktree fechar: diz se ficou (alterações por commitar) ou saiu. */
  async function sessionClosed(ref: WorktreeRef): Promise<void> {
    const before = listed.find((x) => x.key === ref.key);
    await refresh();
    const w = listed.find((x) => x.key === ref.key);
    if (w && !w.session && w.dirty.length) deps.notify(copy("wtKept", { key: worktreeLabel(w), files: w.dirty.slice(0, 4).join(", ") + (w.dirty.length > 4 ? " …" : "") }));
    else if (!w) deps.notify(copy("wtRemoved", { key: before ? worktreeLabel(before) : ref.key, branch: ref.branch ?? "?" }));
  }

  /** Como se lê a worktree de nome `key`. */
  const labelOf = (key: string): string => worktreeLabel(listed.find((w) => w.key === key) ?? { key });

  /** Um ficheiro da worktree de nome `key`, só de leitura: como estava onde o ramo saiu, e como está. */
  async function openFile(key: string, path: string): Promise<void> {
    const root = deps.root();
    if (!root) return;
    const label = labelOf(key);
    try {
      const f = await deps.gateway.file(root, key, path);
      deps.openReadOnly(f.abs, f.before ?? "", f.now ?? "", copy("wtReadOnly", { key: label, branch: f.branch ?? "?" }));
    } catch (e: unknown) {
      deps.notify(copy("wtNoFile", { key: label, path, error: msg(e) }));
    }
  }

  /** A proposta de uma revisão de hunks de uma sessão numa worktree, só de leitura: o ficheiro de lá e o
   *  texto com os blocos aplicados (`proposed`, a partir do actual). */
  async function openProposal(ref: WorktreeRef, path: string, proposed: (now: string) => string, session?: string): Promise<void> {
    const root = deps.root();
    if (!root) return;
    try {
      const f = await deps.gateway.file(root, ref.key, path);
      const now = f.now ?? "";
      if (session && deps.review) return deps.review(session, ref, path, { abs: f.abs, now });
      deps.openReadOnly(f.abs, now, proposed(now), copy("wtProposal", { key: labelOf(ref.key), branch: ref.branch ?? f.branch ?? "?" }));
    } catch (e: unknown) {
      deps.notify(copy("wtNoFile", { key: labelOf(ref.key), path, error: msg(e) }));
    }
  }

  /** E1: uma sessão numa worktree segue-se ao vivo — a proposta do ficheiro que está a escrever, só de leitura,
   *  redesenhada a cada bloco. O ficheiro lê-se uma vez por revisão (`forgetLive` quando um bloco é aplicado,
   *  porque o ficheiro de lá mudou); um que ainda não existe é o texto vazio. Sem avisos: seguir não é pedir. */
  const live = new Map<string, Promise<WorktreeFile>>();
  async function followLive(ref: WorktreeRef, path: string, proposed: (now: string) => string, session?: string): Promise<void> {
    const root = deps.root();
    if (!root) return;
    const k = `${ref.key}\u0000${path}`;
    let f = live.get(k);
    if (!f) {
      f = deps.gateway.file(root, ref.key, path);
      live.set(k, f);
    }
    try {
      const file = await f;
      const now = file.now ?? "";
      if (session && deps.review) return deps.review(session, ref, path, { abs: file.abs, now });
      deps.openReadOnly(file.abs, now, proposed(now), copy("wtProposal", { key: labelOf(ref.key), branch: ref.branch ?? file.branch ?? "?" }));
    } catch {
      live.delete(k);
    }
  }
  function forgetLive(key: string): void {
    for (const k of [...live.keys()]) if (k.startsWith(`${key}\u0000`)) live.delete(k);
  }

  /** «Commit» da faixa: tudo o que a worktree tem, no ramo dela (nada é integrado). */
  async function commit(key: string): Promise<void> {
    const root = deps.root();
    const w = listed.find((x) => x.key === key);
    if (!root) return;
    const branch = w?.branch ?? "?";
    const [label, issue] = [labelOf(key), w?.issue ?? key];
    const m = await deps.ask(copy("wtCommitAsk", { key: label, branch }), `${issue}: `);
    if (!m || !m.trim() || m.trim() === `${issue}:`) return;
    try {
      const sha = await deps.guard(() => deps.gateway.commit(root, key, m.trim()));
      deps.notify(copy("wtCommitted", { key: label, sha, branch }));
      deps.committed?.();
    } catch (e: unknown) {
      deps.notify(msg(e));
    }
    await refresh();
  }

  /** Limpa uma worktree sem sessão (aprovado; o Rust audita antes e com o resultado). Com alterações por
   *  commitar, fica — o Rust nunca força. */
  async function cleanup(key: string): Promise<void> {
    const root = deps.root();
    const w = listed.find((x) => x.key === key && !x.session);
    if (!root || !w || !w.remove) return;
    const req: WorktreeApproval = { title: copy("wtRemoveTitle", { key: worktreeLabel(w) }), command: w.remove, scope: copy("wtRemoveScope", { path: w.path, branch: w.branch ?? "?" }) };
    const d = await deps.approve(req);
    if (!d.approved) {
      await deps.audit(root, { feature: "codev", action: "worktree.remove", command: w.remove, scope: req.scope, approved: false, decidedAt: d.decidedAt }, ...(w.project ? [w.project] : [])).catch(() => undefined);
      return;
    }
    try {
      const r = await deps.gateway.remove(root, key, w.remove, d.decidedAt);
      deps.notify(r.removed ? copy("wtRemoved", { key: worktreeLabel(w), branch: w.branch ?? "?" }) : copy("wtKept", { key: worktreeLabel(w), files: r.dirty.slice(0, 4).join(", ") }));
    } catch (e: unknown) {
      deps.notify(msg(e));
    }
    await refresh();
  }

  /** ADR-0022 W1: a worktree em que uma sessão aberta trabalha, para uma conversa retomada (`null`: nenhuma). */
  async function ofSession(session: string): Promise<WorktreeRef | null> {
    await refresh();
    const w = listed.find((x) => x.session === session);
    return w ? refOf(w) : null;
  }

  return {
    ofSession,
    prepare,
    refresh,
    workspaceOpened,
    sessionClosed,
    openFile,
    openProposal,
    followLive,
    forgetLive,
    commit,
    cleanup,
    /** Todas as worktrees do Co-Dev listadas. */
    listed: (): ListedWorktree[] => listed,
    /** As que não têm sessão aberta (guardadas, ou deixadas por um crash). */
    kept: (): ListedWorktree[] => kept(listed),
    /** A worktree com este nome (a que a lista conhece). */
    of: (key: string): ListedWorktree | undefined => listed.find((w) => w.key === key),
    cleanable,
    /** Os ficheiros reservados por uma sessão. */
    claimsOf: (session: string): string[] => claimsBySession(claims).get(session) ?? [],
    onChange(f: () => void): () => void {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
}

export type Worktrees = ReturnType<typeof makeWorktrees>;
