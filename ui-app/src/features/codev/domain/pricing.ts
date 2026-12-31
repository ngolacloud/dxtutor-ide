/* ═══════════ Co-Dev — domínio: custo real de um turno (ADR-0003, F4) ═══════════
   Preço por milhão de tokens (API da Anthropic, primeira parte; tabela lida em 2026-12-31).
   As leituras de cache têm preço próprio por modelo; as escritas de cache custam 1,25× a
   entrada com TTL de 5 min e 2× com TTL de 1 hora (o prefixo do Co-Dev do IDE). Modelo
   desconhecido → sem custo (só tokens). Igual ao `cost.rs` do `tutor-agent`. Puro. */

import type { Usage } from "./agent-events";

interface Price {
  input: number;
  output: number;
  cacheRead: number;
}

export const PRICES: Record<string, Price> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-fable-5-1": { input: 10, output: 50, cacheRead: 0.25 },
  "claude-fable-5": { input: 10, output: 50, cacheRead: 1 },
  "claude-opus-5-6": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-7": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-6": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2 },
  "claude-sonnet-4-6": { input: 3, output: 15, cacheRead: 0.3 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheRead: 0.1 },
};

/** H7: one search of Anthropic's web search server tool ($10 per 1,000), as `WEB_SEARCH_USD` in `cost.rs`. */
export const WEB_SEARCH_USD = 0.01;

/** Custo em dólares, ou `null` se o modelo não estiver na tabela. */
export function costUSD(model: string, u: Usage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const M = 1_000_000;
  const write1h = Math.min(u.cache_creation_1h_input_tokens ?? 0, u.cache_creation_input_tokens);
  const write5m = u.cache_creation_input_tokens - write1h;
  return (
    (u.input_tokens * p.input +
      u.output_tokens * p.output +
      u.cache_read_input_tokens * p.cacheRead +
      write5m * p.input * 1.25 +
      write1h * p.input * 2) /
      M +
    (u.web_search_requests ?? 0) * WEB_SEARCH_USD
  );
}

const k = (n: number): string =>
  n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);

/** As palavras da linha de uso, na língua da interface. */
export type UsageCopy = (key: "usageIn" | "usageCached" | "usageOut", params: { n: string }) => string;

/** Linha de uso para o rodapé do cartão: `12.3k entrada (8k da cache) · 900 saída · $0.0123`. */
export function formatUsage(model: string, u: Usage, say: UsageCopy): string {
  const inTotal = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens;
  let s = say("usageIn", { n: k(inTotal) });
  if (u.cache_read_input_tokens > 0) s += ` (${say("usageCached", { n: k(u.cache_read_input_tokens) })})`;
  s += ` · ${say("usageOut", { n: k(u.output_tokens) })}`;
  const c = costUSD(model, u);
  if (c !== null) s += ` · $${c.toFixed(c < 0.01 ? 4 : c < 1 ? 3 : 2)}`;
  return s;
}

/** A percentagem da entrada que veio da cache (lida), ou `null` sem entrada. */
export function cacheHitPercent(input: number, cacheRead: number): number | null {
  if (input <= 0) return null;
  return Math.round((Math.min(cacheRead, input) / input) * 100);
}
