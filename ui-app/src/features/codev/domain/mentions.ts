/* ═══════════ Co-Dev — domínio: as menções «@» do compositor (ADR-0018 G1) ═══════════
   O que se pode mencionar além de um ficheiro (um símbolo, um teste, uma issue, um commit, a saída de um terminal), o
   que o «@» escrito na caixa quer dizer, e o texto que cada menção leva ao agente. Puro: sem DOM, sem window. */

export const MENTION_KINDS = ["file", "symbol", "test", "issue", "commit", "terminal"] as const;
export type MentionKind = (typeof MENTION_KINDS)[number];

/** O que segue no pedido (vira um anexo `snippet` do compositor). */
export interface MentionSnippet {
  kind: Exclude<MentionKind, "file">;
  name: string;
  text: string;
  path?: string;
}

/** Uma linha da lista; o conteúdo só se lê quando a pessoa a escolhe (`null`: já não existe). */
export interface MentionItem {
  label: string;
  detail: string;
  load(): Promise<MentionSnippet | null>;
}

/** O texto que uma menção leva, no máximo (o resto é cortado, e o texto di-lo). */
export const MAX_MENTION = 40 * 1024;

const fold = (s: string): string =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** O «@…» que está a ser escrito antes do cursor: só no início ou depois de um espaço (um e-mail não abre nada). */
export function mentionQuery(text: string, caret: number): { at: number; q: string } | null {
  const m = /(?:^|\s)@([\p{L}\p{N}_./-]*)$/u.exec(text.slice(0, caret));
  return m ? { at: caret - m[1].length - 1, q: m[1] } : null;
}

/** Os tipos que casam com o que se escreveu (nome na língua da interface, ou o id em inglês). */
export function filterKinds(q: string, label: (k: MentionKind) => string): MentionKind[] {
  const f = fold(q);
  return MENTION_KINDS.filter((k) => !f || k.startsWith(f) || fold(label(k)).startsWith(f));
}

/** Os ficheiros cujo nome casa com o que se escreveu: primeiro os que começam assim. */
export function filterFiles(files: string[], q: string, max = 6): string[] {
  const f = fold(q);
  if (f.length < 2) return [];
  const name = (p: string): string => fold(p.slice(p.lastIndexOf("/") + 1));
  const hit = files.filter((p) => (f.includes("/") ? fold(p) : name(p)).includes(f));
  const first = (p: string): number => (name(p).startsWith(f) ? 0 : 1);
  return hit.sort((a, b) => first(a) - first(b) || a.length - b.length || a.localeCompare(b)).slice(0, max);
}

/** Corta e não deixa o conteúdo fechar o bloco onde vai (`</contexto>`): uma saída ou um commit é texto de outros. */
export function mentionText(text: string, max = MAX_MENTION, keep: "start" | "end" = "start"): string {
  const t = text.length <= max ? text : keep === "start" ? `${text.slice(0, max)}\n… (cortado)` : `(cortado) …\n${text.slice(-max)}`;
  return t.replace(/<\/(contexto|anexo)/gi, "<\\/$1");
}

/* ───── símbolos ───── */

export interface SymbolRef {
  name: string;
  kind: string;
  file: string;
  /** 1-based */
  line: number;
}

const DECL =
  /^\s*(?:(?:export|default|declare|abstract|async|public|private|protected|internal|static|final|sealed|open|override|data|partial|virtual|unsafe)\s+)*(function\*?|class|interface|type|enum|struct|trait|protocol|object|record|fun|func|def)\s+([A-Za-z_$][\w$]*)|^export\s+(?:const|let)\s+([A-Za-z_$][\w$]*)/;

/** As declarações de um ficheiro, para as linguagens que o backend não percorre (TS/JS, Java, Kotlin, C#, Swift…). */
export function declarations(file: string, text: string): SymbolRef[] {
  const out: SymbolRef[] = [];
  text.split("\n").forEach((l, i) => {
    const m = l.length < 400 ? DECL.exec(l) : null;
    if (m) out.push({ name: m[2] ?? m[3], kind: (m[1] ?? "const").replace("*", ""), file, line: i + 1 });
  });
  return out;
}

const indentOf = (l: string): number => l.length - l.trimStart().length;

/** O bloco que começa na linha `line` (1-based), pela indentação: serve para chavetas e para Python. No máximo `max`. */
export function blockAt(text: string, line: number, max = 200): { start: number; end: number; text: string } {
  const lines = text.split("\n");
  const i = Math.min(Math.max(line, 1), lines.length) - 1;
  const base = indentOf(lines[i]);
  let end = i;
  // uma declaração de uma só linha acaba nela
  const oneLine = /[;}]\s*$/.test(lines[i]) && !/[{(]\s*$/.test(lines[i]);
  for (let j = i + 1; !oneLine && j < lines.length && j - i < max; j++) {
    const l = lines[j];
    if (!l.trim()) continue;
    if (indentOf(l) > base) {
      end = j;
      continue;
    }
    if (!/^\s*([)\]}>]|end\b|where\b|\{)/.test(l)) break;
    end = j;
    // «) {» ou «{» abre o corpo; «}» fecha-o
    if (!/[{:(]\s*$|^\s*where\b/.test(l)) break;
  }
  return { start: i + 1, end: end + 1, text: lines.slice(i, end + 1).join("\n") };
}

/** A linha do símbolo no texto que está no editor: a que o tem mais perto de onde o disco o viu. */
export function nearestLine(text: string, name: string, line: number): number | null {
  const at = text
    .split("\n")
    .map((l, i) => (l.includes(name) ? i + 1 : 0))
    .filter(Boolean);
  return at.length ? at.reduce((a, b) => (Math.abs(b - line) < Math.abs(a - line) ? b : a)) : null;
}

export function symbolSnippet(s: SymbolRef, text: string): MentionSnippet | null {
  const line = nearestLine(text, s.name, s.line);
  if (!line) return null;
  const b = blockAt(text, line);
  return { kind: "symbol", name: s.name, path: s.file, text: mentionText(`${s.kind} ${s.name} — ${s.file}:${b.start}-${b.end}\n${b.text}`) };
}

/* ───── testes ───── */

export interface TestRef {
  name: string;
  file: string | null;
  line: number | null;
  status: "passed" | "failed" | "skipped" | "idle";
  output: string;
}

export function testSnippet(t: TestRef, code: string | null): MentionSnippet {
  const where = t.file ? ` — ${t.file}${t.line ? `:${t.line}` : ""}` : "";
  const last = t.status === "idle" ? "ainda não correu nesta sessão" : t.status;
  const parts = [`teste ${t.name}${where}`, `último resultado: ${last}`];
  if (t.output.trim()) parts.push(`saída:\n${mentionText(t.output.trim(), 12 * 1024, "end")}`);
  if (code && t.line) parts.push(`código:\n${blockAt(code, t.line).text}`);
  return { kind: "test", name: t.name, ...(t.file ? { path: t.file } : {}), text: mentionText(parts.join("\n")) };
}

/* ───── issues ───── */

export interface IssueRef {
  key: string;
  title: string;
  state: string;
  text: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** As issues do Project (`project_load`), as por acabar primeiro. */
export function issueRefs(project: unknown): IssueRef[] {
  const rows = isObj(project) ? list(project.issues).filter(isObj) : [];
  const refs = rows
    .filter((i) => str(i.key))
    .map((i) => {
      const story = [str(i.storyAs) && `Como ${str(i.storyAs)}`, str(i.storyWant) && `quero ${str(i.storyWant)}`, str(i.storySo) && `para ${str(i.storySo)}`].filter(Boolean).join(", ");
      const crit = list(i.acceptance)
        .filter(isObj)
        .map((c) => `- [${c.done === true ? "x" : " "}] ${str(c.text)}`);
      const names = (k: string): string => list(i[k]).filter((x) => typeof x === "string").join(", ");
      const parts = [
        `issue ${str(i.key)} (${str(i.kind)}, ${str(i.state)}): ${str(i.title)}`,
        story,
        str(i.description),
        crit.length ? `critérios de aceitação:\n${crit.join("\n")}` : "",
        names("requirements") && `requisitos: ${names("requirements")}`,
        names("scope") && `âmbito: ${names("scope")}`,
        str(i.blocked) && `bloqueada: ${str(i.blocked)}`,
      ];
      return { key: str(i.key), title: str(i.title), state: str(i.state), text: parts.filter(Boolean).join("\n") };
    });
  return [...refs.filter((r) => r.state !== "done"), ...refs.filter((r) => r.state === "done")];
}

/* ───── terminal ───── */

export const TERMINAL_LINES = 200;

/** O fim da saída de um terminal, sem as linhas vazias do ecrã. */
export function terminalTail(text: string, lines = TERMINAL_LINES): string {
  return text.replace(/\s+$/, "").split("\n").slice(-lines).join("\n");
}
