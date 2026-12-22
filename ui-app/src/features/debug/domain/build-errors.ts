/* ═══════════ feature `debug` — domain: os erros de uma compilação que falhou (2026-12-22) ═══════════
   O F5 compila antes de depurar (`cargo build`, `go build`, `gcc`…). Quando a compilação falha, o «Debug assistant»
   mostra os erros um a um, cada um com o sítio para abrir no editor. Lê os formatos que os compiladores usam:
   o longo do rustc (`error[E0599]: …` e, linhas abaixo, `--> src/lib.rs:59:32`), o curto do rustc e o do gcc/clang/go
   (`src/lib.rs:150:10: error: …`, `./main.go:5:2: undefined: x`). Os avisos (`warning`) ficam de fora. PURO. */

export interface BuildError {
  file: string;
  line: number;
  col: number;
  msg: string;
}

/** A mensagem do motor (`buildFailed`/`buildFailedCmd`) é «O «cmd» falhou — …:\n<saída>»: só essa conta, e a
 *  saída vem depois da 1.ª linha. Outra mensagem com várias linhas (um erro do adaptador) não é uma compilação. */
export function splitBuildMessage(msg: string): { head: string; out: string } | null {
  const i = msg.indexOf("\n");
  if (i < 0) return null;
  const head = msg.slice(0, i);
  return /» (failed|falhou) — /.test(head) ? { head, out: msg.slice(i + 1) } : null;
}

const HEAD = /^(error|warning|note|help)(\[[A-Z]?\d+\])?:\s*(.*)$/;
const ARROW = /^\s*-->\s*(.+?):(\d+):(\d+)\s*$/;
const INLINE = /^\s*((?:[A-Za-z]:)?[\w.\-/\\]+\.[A-Za-z0-9]+):(\d+):(?:(\d+):)?\s*(?:(error|warning|note|fatal error)\s*(?:\[[A-Z]?\d+\])?:\s*)?(.+)$/;

/** Os erros da saída de um compilador, pela ordem, sem repetidos, no máximo `max`. */
export function parseBuildErrors(out: string, max = 20): BuildError[] {
  const errs: BuildError[] = [];
  const seen = new Set<string>();
  const push = (e: BuildError): void => {
    const k = `${e.file}:${e.line}:${e.col}`;
    if (seen.has(k) || errs.length >= max) return;
    seen.add(k);
    errs.push(e);
  };
  let head: { sev: string; msg: string } | null = null;
  for (const raw of out.split("\n")) {
    const line = raw.replace(/\r$/, "");
    const h = HEAD.exec(line);
    if (h) {
      /* um `note:`/`help:` pertence ao erro de cima; «could not compile» é o resumo, não um erro */
      if (h[1] === "error") head = /^(could not compile|aborting due to)/.test(h[3]) ? null : { sev: "error", msg: h[3] };
      else if (h[1] === "warning") head = { sev: "warning", msg: h[3] };
      continue;
    }
    const a = ARROW.exec(line);
    if (a) {
      if (head && head.sev === "error") push({ file: a[1], line: +a[2], col: +a[3], msg: head.msg });
      head = null;
      continue;
    }
    const m = INLINE.exec(line);
    if (m && !/^https?:/.test(m[1])) {
      const sev = m[4] || "error";
      if (sev === "error" || sev === "fatal error") push({ file: m[1], line: +m[2], col: m[3] ? +m[3] : 1, msg: m[5].trim() });
    }
  }
  return errs;
}
