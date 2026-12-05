/* ═════════ feature `worktrees` — domínio: de onde um ramo novo começa («a partir de», fases 5a/5b) ═════════
   O `git_refs` como pontos de partida para o ramo novo de uma worktree (do Co-Dev ou de um agente externo). PURO. */

/** Um ponto de partida: o ramo actual (o HEAD da árvore principal), outro ramo local, um remoto ou uma tag. */
export interface BaseRef {
  ref: string;
  kind: "head" | "branch" | "remote" | "tag";
}

/** A resposta do `git_refs`, pela forma. */
export interface RefsDto {
  head?: string | null;
  branches?: { name: string; current?: boolean }[];
  remoteBranches?: { remote: string; name: string }[];
  tags?: { name: string }[];
}

/** O `git_refs` como pontos de partida: o ramo actual, os outros locais, os remotos (sem o `HEAD` de um remoto), as tags. */
export function baseRefs(r: RefsDto): BaseRef[] {
  const out: BaseRef[] = [];
  if (r.head) out.push({ ref: r.head, kind: "head" });
  for (const b of r.branches ?? []) if (b.name !== r.head) out.push({ ref: b.name, kind: "branch" });
  for (const b of r.remoteBranches ?? []) if (b.name !== "HEAD") out.push({ ref: `${b.remote}/${b.name}`, kind: "remote" });
  for (const t of r.tags ?? []) out.push({ ref: t.name, kind: "tag" });
  return out;
}

/** O `from` que o plano recebe: nada para o ramo actual (o HEAD), o nome para os outros. */
export const fromOf = (b: BaseRef | undefined): string | null => (b && b.kind !== "head" ? b.ref : null);
