/* ═════════ feature `costs` — domínio ═════════
   O que cada agente custou e quanto do trabalho teve de ser refeito (o `agent_costs` do backend, que mede; aqui só se
   lê e se escolhe o que mostrar). Puro. */

export interface AgentCost {
  agent: string;
  model: string;
  turns: number;
  tokensIn: number;
  tokensOut: number;
  cacheRead: number;
  cacheWrite: number;
  costUsd: number;
  /** voltas sem preço conhecido: o custo não as conta */
  unpriced: number;
  judged: number;
  firstTime: number;
  firstTimePct: number | null;
  costPerGood: number | null;
  rejected: number;
  repairs: number;
  failed: number;
  undone: number;
  cachePct: number | null;
  /** já há voltas avaliadas que cheguem para comparar */
  enough: boolean;
}
export interface Who { agent: string; model: string }
export type Advice =
  | { code: "cheaper"; args: { from: Who; to: Who; saving: number; fromPct: number; toPct: number } }
  | { code: "rework"; args: { who: Who; pct: number; rejected: number; repairs: number; failed: number; undone: number } }
  | { code: "cache"; args: { who: Who; pct: number } }
  | { code: "unpriced"; args: { who: Who; turns: number } }
  | { code: "wait"; args: { need: number; have: number; most: number } };
export interface DayCost { day: number; costUsd: number; tokens: number; turns: number }
export interface AgentCosts {
  since: number;
  /** a primeira volta alguma vez gravada: antes dela nada foi medido */
  first: number | null;
  minJudged: number;
  rows: AgentCost[];
  days: DayCost[];
  advice: Advice[];
}

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export const DAY = 86_400_000;

export const tokensOf = (r: AgentCost): number => r.tokensIn + r.tokensOut + r.cacheRead + r.cacheWrite;

export interface Leaders { cost: AgentCost | null; tokens: AgentCost | null; quality: AgentCost | null; value: AgentCost | null }
const top = (rows: AgentCost[], by: (r: AgentCost) => number): AgentCost | null =>
  rows.reduce<AgentCost | null>((a, r) => (a && by(a) >= by(r) ? a : r), null);

/** Quem gastou mais e quem acerta mais. A qualidade só compara quem já tem voltas avaliadas que cheguem. */
export function leaders(rows: AgentCost[]): Leaders {
  const ready = rows.filter((r) => r.enough);
  return {
    cost: top(rows.filter((r) => r.costUsd > 0), (r) => r.costUsd),
    tokens: top(rows.filter((r) => tokensOf(r) > 0), tokensOf),
    quality: top(ready, (r) => r.firstTimePct ?? 0),
    value: top(ready.filter((r) => r.costPerGood !== null), (r) => -(r.costPerGood ?? 0)),
  };
}

export const fmtTokens = (n: number): string =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
/** Um custo pequeno não aparece como zero. */
export const fmtUsd = (n: number): string => (n > 0 && n < 0.01 ? "<$0.01" : `$${n.toFixed(2)}`);
