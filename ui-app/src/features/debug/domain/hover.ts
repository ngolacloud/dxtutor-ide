/* ADR-0020 L4 — o valor ao passar o rato: que expressão está debaixo dele. Só nomes e campos (`total`,
   `self.order.head`, `p->x`), até ao nome apontado: nunca uma chamada, uma macro ou um caminho `a::b` — passar o rato
   não pode correr código do programa. PURO: sem DOM, sem window, sem Tauri. */

const WORD = /[A-Za-z0-9_]/;
const KEYWORDS = new Set((
  "as async await break case catch chan class const continue crate default defer delete do dyn else enum extern fallthrough false fn for func go goto if impl import in "
  + "interface let loop map match mod move mut namespace new nil null nullptr package pub range ref return select sizeof static struct switch template throw trait true "
  + "try type typedef typename union unsafe use using var void volatile where while"
).split(" "));

/** Dentro de um comentário de linha ou de um texto entre aspas? */
function quiet(before: string, py: boolean): boolean {
  if (py) {
    let q = "";
    for (let i = 0; i < before.length; i++) {
      const c = before[i]!;
      if (q) { if (c === "\\") i++; else if (c === q) q = ""; }
      else if (c === '"' || c === "'") q = c;
      else if (c === "#") return true;
    }
    return !!q;
  }
  let str = false;
  for (let i = 0; i < before.length; i++) {
    const c = before[i];
    if (str) { if (c === "\\") i++; else if (c === '"') str = false; }
    else if (c === '"') { if (!(before[i - 1] === "'" && (before[i + 1] === "'" || i === before.length - 1))) str = true; }
    else if (c === "/" && before[i + 1] === "/") return true;
  }
  return str || /^\s*(\/\*|\*)/.test(before);
}

/** L5: o campo `a.b` em Python, lido do que o objecto guarda. `a.b` podia ser uma `property` (ou um `__getattr__`), que
 *  corre código do programa; o que não está guardado no objecto não mostra valor. */
export const pythonField = (parts: string[]): string =>
  parts.slice(1).reduce((of, name) => `object.__getattribute__(${of}, "__dict__")["${name}"]`, parts[0]!);

/** (`py`: em Python o comentário é `#` e o texto também se escreve entre plicas.) A expressão debaixo do carácter `offset` e os nomes que a compõem, ou `null`. */
export function hoverExpression(text: string, offset: number, py = false): { expression: string; parts: string[] } | null {
  const from = text.lastIndexOf("\n", offset - 1) + 1, nl = text.indexOf("\n", offset);
  const line = text.slice(from, nl < 0 ? text.length : nl), at = offset - from;
  if (!WORD.test(line[at] ?? "")) return null;
  let a = at, b = at + 1;
  while (a > 0 && WORD.test(line[a - 1]!)) a--;
  while (b < line.length && WORD.test(line[b]!)) b++;
  const after = line.slice(b);
  if (/^\s*(\(|::|!\s*[([{])/.test(after) || /^::</.test(after)) return null;
  const parts = [line.slice(a, b)];
  let start = a;
  for (;;) {
    const sep = line.slice(0, start).match(/(\.|->)$/)?.[0];
    if (!sep) break;
    const end = start - sep.length;
    let s = end;
    while (s > 0 && WORD.test(line[s - 1]!)) s--;
    if (s === end) return null; // `f().x`, `v[0].x`, `1..n`: the root is not a name
    parts.unshift(line.slice(s, end));
    start = s;
  }
  if (line.slice(0, start).endsWith("::") || parts.some((p) => /^\d/.test(p)) || KEYWORDS.has(parts[0]!) || quiet(line.slice(0, start), py)) return null;
  return { expression: line.slice(start, b), parts };
}

/** O valor que se lê: o adaptador responde a uma estrutura com o tipo e o endereço (`Lru<int> @ 0x17…`), que não dizem nada. */
function readable(v: { type?: string; value: string }): string {
  const rest = v.type && v.value.startsWith(v.type) ? v.value.slice(v.type.length) : v.value;
  return /^\s*(@ 0x[0-9a-fA-F]+)?\s*$/.test(rest) ? "" : v.value;
}

/** O cartão: `nome: tipo = valor` e, por baixo, os primeiros campos. */
export function hoverText(name: string, v: { type: string; value: string }, kids: Array<{ name: string; type?: string; value: string }>, max = 8): string {
  const cut = (s: string, n: number): string => (s.length > n ? s.slice(0, n - 1) + "…" : s), own = readable(v);
  const head = `${name}${v.type ? `: ${v.type}` : ""}${own ? ` = ${cut(own, 300)}` : ""}`;
  return [head, ...kids.slice(0, max).map((k) => `  ${k.name} = ${cut(readable(k) || "{…}", 120)}`), ...(kids.length > max ? [`  … +${kids.length - max}`] : [])].join("\n");
}
