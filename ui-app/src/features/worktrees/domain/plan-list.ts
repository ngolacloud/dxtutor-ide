/* ═════════ feature `worktrees` — domínio: o que o diálogo de aprovação mostra antes do comando (fase 5b) ═════════
   O plano de uma worktree nova traz o setup da pessoa (ligações e cópias), as entradas que ficam de fora e o ponto
   de partida do ramo novo. Aqui escolhem-se as chaves dos textos; quem desenha traduz. PURO. */

export interface PlanSetup {
  from?: string | null;
  setup?: { kind: string; path: string }[];
  skipped?: { kind: string; path: string; reason: string }[];
}

/** Um texto por chave e parâmetros. */
export interface Line {
  key: string;
  params?: Record<string, string>;
}

const SKIP: Record<string, string> = {
  missing: "skipMissing", not_ignored: "skipNotIgnored", not_a_file: "skipNotFile", too_big: "skipTooBig", no_links: "skipNoLinks",
};

/** A lista: o cabeçalho, os itens (o que a worktree recebe) e a nota (o ponto de partida e o que fica de fora);
 *  `null` quando não há nada a dizer (sem setup e a partir do HEAD). */
export function planList(p: PlanSetup): { heading: Line; items: Line[]; note: Line[] } | null {
  const items = (p.setup ?? []).filter((s) => s.kind !== "exclude").map((s): Line => ({ key: s.kind === "link" ? "planLink" : "planCopy", params: { path: s.path } }));
  const note: Line[] = [];
  if (p.from) note.push({ key: "planFrom", params: { from: p.from } });
  for (const s of p.skipped ?? []) note.push({ key: "planSkipped", params: { path: s.path, why: SKIP[s.reason] ?? "skipMissing" } });
  if (!items.length && !note.length) return null;
  return { heading: { key: "planHeading" }, items: items.length ? items : [{ key: "planNone" }], note };
}
