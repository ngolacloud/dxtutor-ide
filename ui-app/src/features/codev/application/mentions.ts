/* ═══════════ Co-Dev — aplicação: as listas das menções «@» (ADR-0018 G1) ═══════════
   Junta as fontes (portas) às regras do domínio: o que se mostra em cada lista e o que cada escolha leva. As listas
   são só leitura; o conteúdo lê-se no momento da escolha, para ser o de agora. */

import {
  declarations,
  issueRefs,
  mentionText,
  symbolSnippet,
  terminalTail,
  testSnippet,
  type MentionItem,
  type MentionKind,
  type SymbolRef,
  type TestRef,
} from "../domain/mentions";

export interface MentionSources {
  /** Os ficheiros abertos na app, por caminho relativo (o texto do editor, também por gravar). */
  files(): string[];
  text(rel: string): string | null;
  /** Os símbolos que o backend percorre (Rust, Go, Python); vazio sem pasta. */
  symbols(): Promise<SymbolRef[]>;
  tests(): Promise<TestRef[]>;
  project(): Promise<unknown>;
  commits(): Promise<Array<{ hash: string; short: string; subject: string; author: string; date: string }>>;
  show(hash: string): Promise<string>;
  terminals(): Array<{ label: string; text(): string; selection(): string }>;
}

/** As extensões que o `list_symbols` já cobre, e as que se lêem aqui. */
const BACKEND = /\.(rs|go|py)$/i;
const HERE = /\.(tsx?|jsx?|mjs|cjs|vue|svelte|java|kts?|cs|swift|php|dart|scala|rb)$/i;
const MAX_SYMBOLS = 5000;

const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

export function makeMentions(src: MentionSources) {
  async function symbols(): Promise<MentionItem[]> {
    const backend = await src.symbols();
    const out = [...backend];
    const seen = backend.length > 0;
    let n = 0;
    for (const f of src.files()) {
      if (out.length >= MAX_SYMBOLS) break;
      if (!HERE.test(f) && (seen || !BACKEND.test(f))) continue;
      out.push(...declarations(f, src.text(f) ?? ""));
      // a thread da UI não espera por um repositório inteiro
      if (++n % 40 === 0) await pause();
    }
    return out.slice(0, MAX_SYMBOLS).map((s) => ({
      label: s.name,
      detail: `${s.kind} · ${s.file}:${s.line}`,
      load: async () => {
        const text = src.text(s.file);
        return text === null ? null : symbolSnippet(s, text);
      },
    }));
  }

  async function tests(): Promise<MentionItem[]> {
    const rank = { failed: 0, idle: 1, passed: 1, skipped: 1 };
    const all = await src.tests();
    return [...all]
      .sort((a, b) => rank[a.status] - rank[b.status])
      .map((t) => ({
        label: t.name,
        detail: [t.status === "failed" ? "✕" : t.status === "passed" ? "✓" : "", t.file ? `${t.file}${t.line ? `:${t.line}` : ""}` : ""].filter(Boolean).join(" "),
        load: async () => testSnippet(t, t.file ? src.text(t.file) : null),
      }));
  }

  return {
    async list(kind: Exclude<MentionKind, "file">): Promise<MentionItem[]> {
      switch (kind) {
        case "symbol":
          return symbols();
        case "test":
          return tests();
        case "issue":
          return issueRefs(await src.project()).map((i) => ({
            label: `${i.key} ${i.title}`,
            detail: i.state,
            load: async () => ({ kind: "issue", name: i.key, text: mentionText(i.text) }),
          }));
        case "commit":
          return (await src.commits()).map((c) => ({
            label: c.subject,
            detail: `${c.short} · ${c.author} · ${c.date}`,
            load: async () => {
              const text = (await src.show(c.hash)).trim();
              return text ? { kind: "commit", name: c.short, text: mentionText(text) } : null;
            },
          }));
        case "terminal":
          return src.terminals().flatMap((t) => {
            const item = (detail: string, read: () => string): MentionItem => ({
              label: t.label,
              detail,
              load: async () => {
                const text = read().trim();
                return text ? { kind: "terminal", name: t.label, text: mentionText(text, undefined, "end") } : null;
              },
            });
            const sel = t.selection();
            return [...(sel.trim() ? [item("selection", () => sel)] : []), item("tail", () => terminalTail(t.text()))];
          });
      }
    },
  };
}

export type Mentions = ReturnType<typeof makeMentions>;
