/* ═══════════ feature Explain · Code-Review · Under-the-Hood — domínio (regra) ═══════════
   `reviewFindings`: a regra de revisão baseada em padrões (correcção, segurança,
   performance e as regras do projecto) extraída de `features/codereview.ts`. PURA —
   recebe `content`/`ext`/`path` e devolve `Finding[]` ordenado por severidade. Sem
   `FS`, sem `window`, sem DOM. As regras só olham para o conteúdo do ficheiro: a regra
   do E0382 do lexer de demonstração e o `dsLint` preso a `desktop/src/` saíram
   (ADR-0006, R1c1); a das cores fixas passou a valer para qualquer CSS/TS/JS.

   Os textos `t`/`why`/`fix` são HTML que a tab de Code review mostra tal-e-qual; vêm do
   catálogo `application/rule-messages.ts`, pela porta `say`, na língua da interface. */

import type { Finding, ReviewInput, Severity } from "./types";
import { SEV_ORDER } from "./scoring";

/** Ficheiros onde uma cor hexadecimal escrita à mão foge aos tokens do tema. */
const COLOUR_EXT = ["css", "scss", "less", "ts", "tsx", "js", "jsx", "vue", "svelte"];

/** Cores hexadecimais fixas, linha a linha; as definições de tokens (`--x: #…`) não contam. */
export function fixedColours(content: string): { line: number; hex: string }[] {
  const out: { line: number; hex: string }[] = [];
  content.split("\n").forEach((l, i) => {
    if (/^\s*--[\w-]+\s*:/.test(l)) return;
    const m = l.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/);
    if (m) out.push({ line: i + 1, hex: m[0] });
  });
  return out;
}

export type RuleId = "clone" | "unwrap" | "limit" | "inner" | "invoke" | "any" | "colour" | "fk" | "root" | "latest" | "layer" | "health" | "limits" | "secret";
/** O texto de uma regra na língua da interface (o título, o porquê ou a correcção). */
export type RuleCopy = (key: `${RuleId}_t` | `${RuleId}_why` | `${RuleId}_fix`, params?: Record<string, string>) => string;

export function reviewFindings(input: ReviewInput, say: RuleCopy): Finding[] {
  const { path, content, ext } = input;
  const ls = content.split("\n");
  const out: Finding[] = [];
  const add = (l: number, sev: Severity, rule: RuleId, params?: Record<string, string>) => out.push({ l, sev, t: say(`${rule}_t`, params), why: say(`${rule}_why`, params), fix: say(`${rule}_fix`, params) });
  const each = (re: RegExp, fn: (l: number, x: string) => void) => ls.forEach((x, i) => { if (re.test(x)) fn(i + 1, x); });
  if (ext === "rs") {
    each(/for \w+ in \w+\.clone\(\)/, l => add(l, "bug", "clone"));
    each(/\.unwrap\(\)/, l => { if (!/#\[test\]|tests\//.test(content.slice(0, 200)) && !/test/.test(path)) add(l, "risk", "unwrap"); });
    each(/SELECT .* LIMIT/, l => { if (!/ORDER BY/.test(ls[l - 1])) add(l, "bug", "limit"); });
  }
  if (["ts", "js", "jsx"].includes(ext)) {
    each(/innerHTML\s*=.*\$\{/, l => add(l, "risk", "inner"));
    if (/await invoke/.test(content) && !/try\s*\{/.test(content)) add(ls.findIndex(x => /await invoke/.test(x)) + 1, "risk", "invoke");
    each(/:\s*any\b/, l => add(l, "style", "any"));
  }
  if (COLOUR_EXT.includes(ext)) fixedColours(content).forEach(v => add(v.line, "style", "colour", { hex: v.hex }));
  if (ext === "sql") {
    const idx = content.match(/CREATE INDEX[^;]*/g) || [];
    each(/REFERENCES\s+(\w+)/, (l, x) => { const col = (x.match(/^\s*(\w+)/) || [])[1]; if (col && !idx.some(s => new RegExp("\\(\\s*" + col).test(s))) add(l, "perf", "fk", { col }); });
  }
  if (/Dockerfile$/.test(path)) {
    if (!/^USER /m.test(content) && !/nonroot|unprivileged/.test(content)) add(1, "risk", "root");
    each(/^FROM \S+:latest/, l => add(l, "risk", "latest"));
    if (/COPY src/.test(content) && /cargo build/.test(content)) add(ls.findIndex(x => /COPY src/.test(x)) + 1, "perf", "layer");
  }
  if (/docker-compose\.yml$/.test(path)) each(/^ {6}- [a-z][\w-]*$/, l => { if (/depends_on/.test(ls.slice(Math.max(0, l - 4), l).join(""))) add(l, "risk", "health"); });
  if (/deploy\/k8s\/.*\.yaml$/.test(path)) {
    if (/kind: Deployment/.test(content) && !/resources:/.test(content)) add(ls.findIndex(x => /kind: Deployment/.test(x)) + 1, "risk", "limits");
    if (/stringData:/.test(content)) add(ls.findIndex(x => /stringData:/.test(x)) + 1, "risk", "secret");
  }
  return out.sort((a, b) => SEV_ORDER.indexOf(a.sev) - SEV_ORDER.indexOf(b.sev));
}
