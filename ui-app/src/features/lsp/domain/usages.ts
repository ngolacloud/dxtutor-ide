/* ═════════ feature `lsp` — quem usa esta função (ADR-0018, G2) ═════════
   O backend conta por NOME (`tutor_eval::codemap`), sem servidor de linguagem; aqui decide-se em que linha do
   texto à vista fica cada conta. PURO. */

/** `codemap::FnUsage`. */
export interface FnUsage {
  name: string;
  kind: string;
  line: number;
  uses: number;
  /** quantas definições têm este nome: com mais de uma, os usos não são só desta */
  definitions: number;
}

/** `codemap::SymbolRef` e o que se lê de `codemap::Relations`. */
export interface SymbolRef { file: string; line: number; col: number }
export interface Relations { definitions: SymbolRef[]; references: SymbolRef[] }

const FN = /(?:^|[^\w])fn\s+(?:r#)?([A-Za-z_]\w*)/;

/** Onde está agora cada função contada: o texto muda a cada tecla e a conta só chega depois. A n-ésima definição
 *  de um nome é a n-ésima linha `fn nome`; com outro número de linhas (uma apagada, um exemplo num comentário),
 *  só fica a que continua na linha dela. */
export function placeUsages(usages: readonly FnUsage[], lines: readonly string[]): { line: number; usage: FnUsage }[] {
  if (!usages.length) return [];
  const at = new Map<string, number[]>();
  lines.forEach((l, i) => {
    const name = FN.exec(l)?.[1];
    if (name) at.set(name, [...(at.get(name) ?? []), i + 1]);
  });
  const total = new Map<string, number>(), seen = new Map<string, number>();
  for (const u of usages) total.set(u.name, (total.get(u.name) ?? 0) + 1);
  const out: { line: number; usage: FnUsage }[] = [];
  for (const u of usages) {
    const n = seen.get(u.name) ?? 0, where = at.get(u.name) ?? [];
    seen.set(u.name, n + 1);
    const line = where.length === total.get(u.name) ? where[n] : where.find((l) => l === u.line);
    if (line) out.push({ line, usage: u });
  }
  return out;
}

/** Os usos: as ocorrências do nome que não são uma definição dele. */
export function usesOf(r: Relations): SymbolRef[] {
  const key = (s: SymbolRef): string => `${s.file}:${s.line}:${s.col}`;
  const defs = new Set(r.definitions.map(key));
  return r.references.filter((s) => !defs.has(key(s)));
}
