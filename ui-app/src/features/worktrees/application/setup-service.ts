/* ═════════ feature `worktrees` — caso de uso: ler e gravar o setup do repositório aberto ═════════
   O setup é da pessoa (a configuração da app, por repositório), por isso gravar não pede aprovação: cada worktree
   nova é que mostra no plano aprovado o que recebe. Os problemas de um setup inválido vêm do Rust, um por linha. */
import { lines, parseState, type SetupState } from "../domain/setup";
import type { SetupDeps } from "./ports";

export type SetupResult = { ok: true; state: SetupState } | { ok: false; error: string };

export interface WorktreeSetup {
  available(): boolean;
  load(): Promise<SetupResult>;
  save(linkText: string, copyText: string): Promise<SetupResult>;
}

export function makeWorktreeSetup(d: SetupDeps): WorktreeSetup {
  const root = (): string | null => (d.backend.available() ? d.workspace.root() : null);
  const answer = (raw: unknown): SetupResult => {
    const state = parseState(raw);
    return state ? { ok: true, state } : { ok: false, error: "unexpected answer" };
  };
  return {
    available: () => root() !== null,
    async load() {
      const r = root();
      if (!r) return { ok: false, error: "no folder" };
      try {
        return answer(await d.backend.get(r));
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    async save(linkText, copyText) {
      const r = root();
      if (!r) return { ok: false, error: "no folder" };
      try {
        return answer(await d.backend.save(r, lines(linkText), lines(copyText)));
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
  };
}
