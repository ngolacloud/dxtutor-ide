/* ═══════════ Co-Dev — domínio: os parâmetros de custo e desempenho ═══════════
   O que a pessoa escolhe nas Definições › Custo e desempenho. Cada parâmetro tem efeito no backend
   (`tutor_agent::session::Tuning`) e vale para as conversas novas; um que não está escolhido (`null`) fica com o valor do
   harness. Puro. */
import type { Effort } from "./composer";

export interface Tuning {
  /** pára antes de uma volta custar mais do que isto (USD) */
  turnUsd: number | null;
  /** pedidos ao modelo numa volta */
  maxRequests: number | null;
  /** caracteres do resultado de uma ferramenta que entram na conversa */
  resultChars: number | null;
  /** resume a conversa quando um pedido passa estes tokens */
  compactAt: number | null;
  /** o esforço dos sub-agentes (`null`: o da conversa) */
  subagentEffort: Effort | null;
}
export const NO_TUNING: Tuning = { turnUsd: null, maxRequests: null, resultChars: null, compactAt: null, subagentEffort: null };

/** O que se pode escolher em cada um (`null`: o valor do harness). */
export const CHOICES: { [K in keyof Tuning]: Array<Tuning[K]> } = {
  turnUsd: [null, 0.25, 0.5, 1, 2, 5, 10],
  maxRequests: [20, 40, null, 120, 200],
  resultChars: [8_000, 15_000, null, 60_000],
  compactAt: [50_000, 100_000, null, 300_000],
  subagentEffort: [null, "low", "medium", "high"],
};

/** O gravado (ou escrito por outra versão) → só o que se pode escolher. */
export function parseTuning(raw: string | null): Tuning {
  let v: Record<string, unknown> = {};
  try {
    const p: unknown = JSON.parse(raw ?? "{}");
    if (p && typeof p === "object") v = p as Record<string, unknown>;
  } catch {
    /* ilegível: os valores do harness */
  }
  return Object.fromEntries((Object.keys(CHOICES) as Array<keyof Tuning>).map((k) => [k, (CHOICES[k] as unknown[]).includes(v[k]) ? v[k] : null])) as unknown as Tuning;
}

/** A escolha de um `<select>` (`""`: o valor do harness). */
export const withChoice = (t: Tuning, k: keyof Tuning, value: string): Tuning => ({ ...t, [k]: CHOICES[k].find((c) => String(c ?? "") === value) ?? null });

/** O que vai ao backend: só o que foi escolhido; nada escolhido, nada vai. */
export function sentTuning(t: Tuning): Partial<Tuning> | null {
  const chosen = Object.entries(t).filter(([, v]) => v !== null);
  return chosen.length ? (Object.fromEntries(chosen) as Partial<Tuning>) : null;
}

export interface CostSetup { effort: Effort; lightSubagents: boolean; tuning: Tuning }
export const PRESETS = {
  economy: { effort: "medium", lightSubagents: true, tuning: { turnUsd: 1, maxRequests: 40, resultChars: 15_000, compactAt: 100_000, subagentEffort: "low" } },
  balanced: { effort: "high", lightSubagents: true, tuning: NO_TUNING },
  thorough: { effort: "xhigh", lightSubagents: false, tuning: { ...NO_TUNING, maxRequests: 120 } },
} satisfies Record<string, CostSetup>;
export type PresetId = keyof typeof PRESETS;
export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];
/** O perfil que as escolhas de agora formam, ou `null` (à medida). */
export const presetOf = (c: CostSetup): PresetId | null =>
  PRESET_IDS.find((id) => {
    const p: CostSetup = PRESETS[id];
    return p.effort === c.effort && p.lightSubagents === c.lightSubagents && (Object.keys(CHOICES) as Array<keyof Tuning>).every((k) => p.tuning[k] === c.tuning[k]);
  }) ?? null;
