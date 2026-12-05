/* ═════════ feature `preview` — caso de uso: os separadores de pré-visualização ═════════
   Um separador por origem (abrir `localhost:3000/admin` com `localhost:3000` aberto navega esse separador). Antes de
   carregar, no desktop, pergunta se a porta escuta: sem nada a escutar, o separador di-lo em vez de mostrar uma
   moldura vazia (a página da moldura é de outra origem: o erro dela não se lê). Cada navegação tem um número; uma
   resposta de uma navegação velha não pinta. */

import { candidates, listening, parsePreviewUrl, type Candidate, type PreviewError } from "../domain/url";
import type { PreviewDeps } from "./ports";

export type PreviewState = "empty" | "checking" | "down" | "loading" | "shown";

export interface PreviewTab {
  id: string;
  url: string | null;
  origin: string | null;
  label: string;
  port: number | null;
  state: PreviewState;
  /** o último endereço escrito que não se aceitou */
  error: PreviewError | null;
  /** muda a cada navegação e recarga: a vista volta a carregar a moldura quando muda */
  nonce: number;
}

export type OpenResult = { ok: true; id: string } | { ok: false; error: PreviewError };

export function makePreview(deps: PreviewDeps) {
  const tabs = new Map<string, PreviewTab>();
  const subs = new Set<() => void>();
  let seq = 0;
  const changed = (): void => subs.forEach((f) => f());

  async function check(t: PreviewTab): Promise<void> {
    const mine = ++t.nonce;
    if (!deps.workspace.desktop() || t.port === null) {
      t.state = "loading";
      changed();
      return;
    }
    t.state = "checking";
    changed();
    let up: boolean | null;
    try {
      up = listening(await deps.ports.list(deps.workspace.root()), t.port);
    } catch {
      up = null;
    }
    if (mine !== t.nonce || !tabs.has(t.id)) return;
    t.state = up === false ? "down" : "loading";
    changed();
  }

  function navigate(id: string, input: string): PreviewError | null {
    const t = tabs.get(id);
    if (!t) return "invalid";
    const r = parsePreviewUrl(input);
    if (!r.ok) {
      t.error = r.error;
      changed();
      return r.error;
    }
    t.error = null;
    t.url = r.value.url;
    t.origin = r.value.origin;
    t.label = r.value.label;
    t.port = r.value.port;
    void check(t);
    return null;
  }

  return {
    /** Abre (ou reaproveita, pela origem) um separador. Sem endereço, abre um vazio para se escrever. */
    open(input?: string): OpenResult {
      if (input === undefined || !input.trim()) {
        const id = `preview:${++seq}`;
        tabs.set(id, { id, url: null, origin: null, label: "", port: null, state: "empty", error: null, nonce: 0 });
        changed();
        return { ok: true, id };
      }
      const r = parsePreviewUrl(input);
      if (!r.ok) return { ok: false, error: r.error };
      const same = [...tabs.values()].find((t) => t.origin === r.value.origin);
      const id = same?.id ?? `preview:${++seq}`;
      if (!same) tabs.set(id, { id, url: null, origin: null, label: "", port: null, state: "empty", error: null, nonce: 0 });
      navigate(id, input);
      return { ok: true, id };
    },
    navigate,
    /** Volta a carregar (e a perguntar se a porta escuta). */
    reload(id: string): void {
      const t = tabs.get(id);
      if (t?.url) void check(t);
    },
    /** A moldura acabou de carregar a navegação `nonce`. */
    loaded(id: string, nonce: number): void {
      const t = tabs.get(id);
      if (!t || t.nonce !== nonce || t.state !== "loading") return;
      t.state = "shown";
      changed();
    },
    openExternal(id: string): void {
      const t = tabs.get(id);
      if (t?.url) deps.external.open(t.url);
    },
    close(id: string): void {
      if (tabs.delete(id)) changed();
    },
    get: (id: string): PreviewTab | null => tabs.get(id) ?? null,
    has: (id: string): boolean => tabs.has(id),
    /** O que a paleta oferece (vazio sem backend: escreve-se o endereço). */
    async candidates(runPorts: number[]): Promise<Candidate[]> {
      if (!deps.workspace.desktop()) return [];
      try {
        return candidates(await deps.ports.list(deps.workspace.root()), runPorts);
      } catch {
        return [];
      }
    },
    onChange(f: () => void): () => boolean {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}

export type PreviewService = ReturnType<typeof makePreview>;
