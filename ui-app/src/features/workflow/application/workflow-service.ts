/* ═════════ feature `workflow` — casos de uso: ler, mudar, propor, activar ═════════
   A pessoa muda um rascunho; só o `save` escreve o ficheiro, e só o que ela tem à vista. O backend valida e recusa. */
import type { Loaded, Proposal, WorkflowFile } from "../domain/workflow";

export interface WorkflowDeps {
  root(): string | null;
  load(root: string): Promise<Loaded>;
  save(root: string, file: WorkflowFile, seen: string | null, on: boolean): Promise<Loaded>;
}
export interface WorkflowState {
  folder: boolean;
  busy: boolean;
  error: string | null;
  loaded: Loaded | null;
  /** o que está à vista (com as mudanças por gravar) */
  draft: WorkflowFile | null;
  dirty: boolean;
  proposal: Proposal | null;
  /** o workflow escolhido */
  at: string | null;
}
const said = (e: unknown): string => (e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e));

export function makeWorkflow(deps: WorkflowDeps, changed: () => void) {
  const empty = (): WorkflowState => ({ folder: true, busy: false, error: null, loaded: null, draft: null, dirty: false, proposal: null, at: null });
  let s = empty();
  let of: string | null = null;
  let asked = 0;
  const shown = (): WorkflowFile | null => s.proposal?.file ?? s.draft;
  const pick = (): void => {
    const f = shown();
    if (!f?.workflows.some((w) => w.id === s.at)) s.at = f?.default ?? null;
  };
  async function run(work: (root: string) => Promise<Loaded>, keepDraft = false): Promise<boolean> {
    const root = deps.root();
    const mine = ++asked;
    s.folder = !!root;
    s.error = null;
    s.busy = !!root;
    changed();
    if (!root) return false;
    let ok = false;
    try {
      const loaded = await work(root);
      if (mine !== asked) return false;
      s.loaded = loaded;
      if (!keepDraft || !s.dirty) { s.draft = loaded.file; s.dirty = false; }
      s.error = loaded.error;
      ok = true;
    } catch (e) {
      if (mine !== asked) return false;
      s.error = said(e);
    }
    s.busy = false;
    pick();
    changed();
    return ok;
  }
  /** Outra pasta: nada do que estava à vista é dela. */
  const refresh = (): Promise<boolean> => {
    if (of !== deps.root()) { s = empty(); of = deps.root(); }
    return run(deps.load, true);
  };
  const save = (on: boolean): Promise<boolean> => {
    const file = s.draft, seen = s.loaded?.hash ?? null;
    if (!file || !s.loaded || of !== deps.root()) return refresh().then(() => false);
    return run((root) => deps.save(root, file, seen, on));
  };
  return {
    state: (): Readonly<WorkflowState> => s,
    shown,
    refresh,
    save,
    choose: (id: string): void => { s.at = id; changed(); },
    edit: (f: WorkflowFile): void => { if (s.proposal) return; s.draft = f; s.dirty = true; pick(); changed(); },
    revert: (): void => { if (s.loaded) { s.draft = s.loaded.file; s.dirty = false; s.error = s.loaded.error; pick(); changed(); } },
    async propose(p: Proposal): Promise<void> {
      if (!s.loaded || of !== deps.root()) await refresh();
      s.proposal = p;
      s.at = p.file.default;
      changed();
    },
    discard: (): void => { s.proposal = null; pick(); changed(); },
    /** Aceitar é gravar a proposta e activá-la; se o backend recusa, ela continua à vista. */
    async accept(): Promise<boolean> {
      const p = s.proposal;
      if (!p || !s.loaded) return false;
      const seen = s.loaded.hash;
      const ok = await run((root) => deps.save(root, p.file, seen, true));
      if (ok) { s.proposal = null; s.draft = s.loaded!.file; s.dirty = false; pick(); changed(); }
      return ok;
    },
  };
}
