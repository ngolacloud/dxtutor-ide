/* ═════════ feature `lsp` — quem usa esta função: caso de uso (ADR-0018, G2) ═════════
   Pede ao backend a conta de cada função do ficheiro Rust à vista, com o texto do ecrã, quando ele abre e
   depois de uma pausa na escrita: nunca a cada tecla. Uma resposta de um pedido antigo não conta. */

import { placeUsages, usesOf, type FnUsage, type Relations } from "../domain/usages";
import { keyToAbsolute } from "../domain/paths";
import type { LineNote } from "../../../app/line-lens";
import type { Reference } from "./lsp-client";
import type { WorkspacePort } from "./ports";
import type { UsagesKey } from "./usages-messages";

export interface UsagesDeps {
  port: {
    usages(root: string, file: string, code: string): Promise<FnUsage[]>;
    relations(root: string, symbol: string): Promise<Relations>;
  };
  workspace: WorkspacePort;
  /** as notas mudaram: o editor volta a desenhá-las */
  redraw(): void;
  notify(message: string): void;
  copy(key: UsagesKey, p?: Record<string, string | number>): string;
  /** corre `f` daqui a `ms`; devolve como se cancela */
  later(ms: number, f: () => void): () => void;
  /** ligado ou desligado, guardado entre sessões */
  pref: { get(): boolean; set(on: boolean): void };
}

export const PAUSE_MS = 1200;

export function makeUsages(d: UsagesDeps) {
  let shown: { key: string; root: string; usages: FnUsage[] } | null = null;
  let cancel: (() => void) | null = null;
  let seq = 0;

  async function refresh(): Promise<void> {
    const mine = ++seq, key = d.workspace.currentFileKey(), root = d.workspace.diskRoot();
    const code = key?.endsWith(".rs") ? d.workspace.text(key) : null;
    const file = key && root ? keyToAbsolute(key, d.workspace.virtualPrefix(), root) : null;
    if (!key || !root || !file || code === null || !d.pref.get()) return;
    try {
      const usages = await d.port.usages(root, file, code);
      // só uma lista serve: o que aqui fica lê-se em cada pintura, e um erro lá parava a escrita dos blocos do Co-Dev
      if (mine !== seq || d.workspace.diskRoot() !== root || !Array.isArray(usages)) return;
      shown = { key, root, usages };
      d.redraw();
    } catch {
      /* sem a conta não há notas: o editor funciona na mesma, e um aviso a cada pausa seria ruído */
    }
  }

  const schedule = (ms = PAUSE_MS): void => {
    cancel?.();
    cancel = d.later(ms, () => { cancel = null; void refresh(); });
  };

  const current = (key: string): FnUsage[] => (d.pref.get() && shown?.key === key && shown.root === d.workspace.diskRoot() ? shown.usages : []);

  const label = (u: FnUsage): string => {
    const uses = u.uses === 0 ? d.copy("none") : u.uses === 1 ? d.copy("one") : d.copy("many", { n: u.uses });
    return u.definitions > 1 && u.uses ? d.copy("shared", { uses, d: u.definitions }) : uses;
  };

  return {
    schedule,
    refresh,
    notes: (key: string, lines: readonly string[]): LineNote[] =>
      placeUsages(current(key), lines).map(({ line, usage }) => ({ line, text: label(usage), id: usage.name })),
    /** O nome da função que se define na linha (a paleta, com o cursor nela). */
    functionAt: (line: number): string | null => {
      const key = d.workspace.currentFileKey(), text = key ? d.workspace.text(key) : null;
      return key && text !== null ? placeUsages(current(key), text.split("\n")).find((p) => p.line === line)?.usage.name ?? null : null;
    },
    /** Os sítios onde o nome se usa, para a lista. */
    async list(symbol: string): Promise<Reference[] | null> {
      const root = d.workspace.diskRoot();
      if (!root) return null;
      try {
        const prefix = d.workspace.virtualPrefix();
        return usesOf(await d.port.relations(root, symbol)).map((r) => {
          const key = prefix + r.file, text = d.workspace.text(key);
          return { key, label: r.file, line: r.line, character: r.col - 1, preview: (text?.split("\n")[r.line - 1] ?? "").trim() };
        });
      } catch (e) {
        d.notify(d.copy("failed", { error: String(e) }));
        return null;
      }
    },
    toggle(): void {
      const on = !d.pref.get();
      d.pref.set(on);
      d.notify(d.copy(on ? "on" : "off"));
      d.redraw();
      if (on) void refresh();
    },
  };
}
