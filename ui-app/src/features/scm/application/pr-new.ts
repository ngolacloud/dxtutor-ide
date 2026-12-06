/* ═════════ feature `scm` — application: «Create pull request» from the Source Control (UI phase 7b) ═════════
   The current branch, proposed into a base the backend offers (the remote's default, or a branch with an open pull
   request: a stacked pull request). The form keeps the base, the title, the body and «draft»; «✦» asks the cheap model
   for the title and the body (from the commits and the diff the backend reads). «Create» plans again with the final
   title, shows the exact commands in the shared approval dialog, audits them before and with the result, and the
   backend runs them only if they are still the approved ones (the secret scan of the commits first: a finding asks the
   person through the shared guard). Nothing is ever forced; nothing happens without the approval. No DOM, no window. */

import { defaultTitle, blocked, type PrDraft, type PrOpened, type PrPlan } from "../domain/pr-new";
import { draftUsage } from "../domain/git-ai";
import type { ApprovalDecision, ApprovalRequest, ScmAuditPort } from "./extras-ports";

export interface PrNewPort {
  plan(root: string, base: string | null, title: string, draft: boolean): Promise<PrPlan>;
  create(root: string, base: string, title: string, body: string, draft: boolean, expected: string): Promise<PrOpened>;
  draft(root: string, base: string, provider: string, model: string | null): Promise<PrDraft>;
}

export type Say = (key: string, params?: Record<string, string | number>) => string;

export interface PrNewState {
  plan: PrPlan | null;
  base: string | null;
  title: string;
  body: string;
  draft: boolean;
  loading: boolean;
  busy: "ai" | "create" | null;
  error: string | null;
  opened: PrOpened | null;
}

export interface PrNewDeps {
  git: PrNewPort;
  root(): string | null;
  /** the Co-Dev's provider and model (null: none set) */
  model(): { provider: string; model: string } | null;
  human: { approve(r: ApprovalRequest): Promise<ApprovalDecision>; toast(m: string): void };
  audit: ScmAuditPort;
  /** runs `f`; a secret-scan refusal asks the person (the shared protect guard) and runs it again if allowed */
  guard<T>(f: () => Promise<T>): Promise<T>;
  openTab(): void;
  changed(): Promise<void>;
  say: Say;
}

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function makePrNew(deps: PrNewDeps) {
  const { git, root, model, human, audit, guard, openTab, changed, say } = deps;
  const st: PrNewState = { plan: null, base: null, title: "", body: "", draft: false, loading: false, busy: null, error: null, opened: null };
  let titleTouched = false;
  let seq = 0;
  const subs = new Set<() => void>();
  const emit = (): void => subs.forEach((f) => f());

  /** Reads the plan of the current branch into the chosen base (none yet: the suggested one). */
  async function load(): Promise<void> {
    const r = root();
    if (!r) return;
    const mine = ++seq;
    st.loading = true; st.error = null; emit();
    try {
      const p = await git.plan(r, st.base, st.title, st.draft);
      if (mine !== seq) return;
      st.plan = p; st.base = p.base;
      if (!titleTouched && !st.title.trim()) st.title = defaultTitle(p);
    } catch (e) {
      if (mine !== seq) return;
      st.plan = null; st.error = msg(e);
    }
    st.loading = false; emit();
  }

  async function draftWithAi(): Promise<boolean> {
    const r = root(), p = st.plan;
    if (!r || !p || st.busy) return false;
    const m = model();
    if (!m || !m.provider) { human.toast(say("aiNoModel")); return false; }
    st.busy = "ai"; emit();
    try {
      const d = await git.draft(r, p.base, m.provider, m.model || null);
      st.title = d.title; st.body = d.body; titleTouched = true;
      human.toast(say(d.template ? "prDraftedTemplate" : "prDrafted", { n: d.commits, usage: draftUsage(d) }));
      return true;
    } catch (e) {
      human.toast(say("aiFailed", { e: msg(e) }));
      return false;
    } finally {
      st.busy = null; emit();
    }
  }

  async function create(): Promise<boolean> {
    const r = root();
    if (!r || !st.plan || st.busy) return false;
    const why = blocked(st.plan, st.title, false);
    if (why) { human.toast(say(why, { n: st.plan.existing?.number ?? 0 })); return false; }
    const title = st.title.trim(), body = st.body, draft = st.draft;
    let p: PrPlan;
    try { p = await git.plan(r, st.base, title, draft); } catch (e) { st.error = msg(e); emit(); human.toast(st.error); return false; }
    st.plan = p; st.base = p.base;
    const again = blocked(p, title, false);
    if (again) { emit(); human.toast(say(again, { n: p.existing?.number ?? 0 })); return false; }
    const scope = say("prScope", { b: p.branch, base: p.base, r: p.remote, n: p.total });
    const d = await human.approve({ title: say(draft ? "prApproveDraft" : "prApprove", { b: p.branch, base: p.base }), command: p.display, scope });
    const row = { action: "git.pr.create", command: p.display, scope, approved: d.approved, reason: d.reason, decidedAt: d.decidedAt };
    if (!d.approved) { void audit.record(r, row).catch(() => undefined); return false; }
    try { await audit.record(r, { ...row, outcome: "sent" }); } catch (e) { human.toast(say("notAudited", { e: msg(e) })); return false; }
    st.busy = "create"; st.error = null; emit();
    let failed: string | null = null;
    try {
      const o = await guard(() => git.create(r, p.base, title, body, draft, p.display));
      void audit.record(r, { ...row, command: `${p.display}\n# opened #${o.number} ${o.url}`, outcome: "ok" }).catch(() => undefined);
      st.opened = o;
      human.toast(say(o.masked ? "prOpenedMasked" : "prOpened", { n: o.number, m: o.masked }));
      return true;
    } catch (e) {
      void audit.record(r, { ...row, outcome: "failed" }).catch(() => undefined);
      failed = msg(e);
      human.toast(say("prFailed", { e: failed.split("\n")[0] }));
      return false;
    } finally {
      st.busy = null; emit();
      await changed();
      await load();
      // the plan is read again; what the backend refused stays on the form
      if (failed && !st.error) { st.error = failed; emit(); }
    }
  }

  return {
    state: (): PrNewState => st,
    subscribe(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; },
    /** opens the tab on a fresh form for the current branch */
    open: async (): Promise<void> => {
      st.plan = null; st.base = null; st.title = ""; st.body = ""; st.draft = false; st.opened = null; st.error = null; titleTouched = false;
      openTab();
      await load();
    },
    load,
    setBase: async (b: string): Promise<void> => { if (b && b !== st.base) { st.base = b; st.opened = null; await load(); } },
    setTitle: (v: string): void => { st.title = v; titleTouched = true; },
    setBody: (v: string): void => { st.body = v; },
    setDraft: (on: boolean): void => { st.draft = on; emit(); },
    draftWithAi,
    create,
  };
}

export type PrNew = ReturnType<typeof makePrNew>;
