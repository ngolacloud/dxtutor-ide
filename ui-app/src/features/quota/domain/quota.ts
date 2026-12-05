/* ═════════ feature `quota` — domínio: o que as quotas dos fornecedores dizem ═════════
   O backend (`quota_status`) devolve o que cada fonte disse da última vez: os cabeçalhos de limite da última resposta
   de cada provedor do Co-Dev (por minuto, da API) e os limites do plano do Codex CLI (5 h e semana). Aqui: validar o
   que chega, saber se uma janela já repôs, escolher a que vai para a barra de estado e dizer quanto falta.
   PURO: sem DOM, sem `window`; a hora entra por argumento. */

export interface QuotaWindow {
  /** `requests`, `tokens`, `input_tokens`, `output_tokens` (API) ou `primary`/`secondary` (plano do Codex CLI) */
  id: string;
  minutes: number | null;
  limit: number | null;
  remaining: number | null;
  /** 0–100 (pode passar de 100) */
  usedPercent: number | null;
  /** segundos desde 1970 */
  resetsAt: number | null;
}

export interface QuotaSnapshot {
  /** `claude`, `codex`, `gemini`, `gateway` (provedores do Co-Dev) ou `codex-cli` */
  source: string;
  origin: "headers" | "session";
  windows: QuotaWindow[];
  readAt: number;
  limited: boolean;
  plan: string | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** O que o backend devolveu, só com o que tem forma; uma janela sem números fica de fora. */
export function parseSnapshots(raw: unknown): QuotaSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const out: QuotaSnapshot[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const source = str(o.source);
    if (!source) continue;
    const windows: QuotaWindow[] = [];
    for (const w of Array.isArray(o.windows) ? o.windows : []) {
      if (!w || typeof w !== "object") continue;
      const x = w as Record<string, unknown>;
      const id = str(x.id);
      const win: QuotaWindow = {
        id: id ?? "",
        minutes: num(x.minutes),
        limit: num(x.limit),
        remaining: num(x.remaining),
        usedPercent: num(x.usedPercent),
        resetsAt: num(x.resetsAt),
      };
      if (id && (win.usedPercent !== null || win.remaining !== null)) windows.push(win);
    }
    if (!windows.length) continue;
    out.push({
      source,
      origin: o.origin === "session" ? "session" : "headers",
      windows,
      readAt: num(o.readAt) ?? 0,
      limited: o.limited === true,
      plan: str(o.plan),
    });
  }
  return out;
}

/** O gasto que vale agora: uma janela cuja hora de reposição já passou repôs (0 %). `null` = a fonte não o diz. */
export function usedNow(w: QuotaWindow, now: number): { used: number | null; reset: boolean } {
  if (w.resetsAt !== null && w.resetsAt <= now) return { used: 0, reset: true };
  return { used: w.usedPercent, reset: false };
}

export interface Headline {
  source: string;
  span: QuotaWindow;
  used: number;
  limited: boolean;
}

/** A janela que vai para a barra de estado: a mais gasta do provedor activo do Co-Dev; sem ele, a mais gasta de
 *  todas (o id do provedor É o da fonte: `claude`, `codex`, `gemini`, `gateway`). Um 429 ainda por repor ganha sempre (é o que trava). Sem nenhum número, `null` (a barra esconde-se). */
export function headline(snaps: QuotaSnapshot[], active: string, now: number): Headline | null {
  const pick = (list: QuotaSnapshot[]): Headline | null => {
    let best: Headline | null = null;
    for (const s of list) {
      for (const w of s.windows) {
        const u = usedNow(w, now);
        if (u.used === null) continue;
        const limited = s.limited && !u.reset;
        const score = (limited ? 1000 : 0) + u.used;
        const bestScore = best ? (best.limited ? 1000 : 0) + best.used : -1;
        if (score > bestScore) best = { source: s.source, span: w, used: u.used, limited };
      }
    }
    return best;
  };
  const mine = snaps.filter((s) => s.source === active);
  return pick(mine) ?? pick(snaps);
}

/** Quanto falta para repor, compacto: `45m`, `2h05`, `3d4h`; `null` sem hora ou se já passou. */
export function untilReset(resetsAt: number | null, now: number): string | null {
  if (resetsAt === null) return null;
  const s = resetsAt - now;
  if (s <= 0) return null;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h${String(m % 60).padStart(2, "0")}`;
  return `${Math.floor(h / 24)}d${h % 24}h`;
}

/** O nome da janela, pela duração (o plano do Codex: 300 min = 5 h, 10080 = semana) ou pelo que a API limita. */
export type WindowKind = "h5" | "week" | "hours" | "days" | "requests" | "tokens" | "input_tokens" | "output_tokens" | "other";
export function windowKind(w: QuotaWindow): WindowKind {
  if (w.minutes !== null) {
    if (w.minutes === 300) return "h5";
    if (w.minutes === 10080) return "week";
    return w.minutes % 1440 === 0 ? "days" : "hours";
  }
  return (["requests", "tokens", "input_tokens", "output_tokens"] as const).find((k) => k === w.id) ?? "other";
}

/** A ordem do popover: o provedor activo primeiro, depois os outros pelo nome. */
export function ordered(snaps: QuotaSnapshot[], active: string): QuotaSnapshot[] {
  return [...snaps].sort((a, b) => Number(b.source === active) - Number(a.source === active) || a.source.localeCompare(b.source));
}

/** Há quanto tempo se leu, no mesmo formato (`<1m` abaixo de um minuto). */
export function elapsed(readAt: number, now: number): string {
  const s = Math.max(0, now - readAt);
  if (s < 60) return "<1m";
  return untilReset(now + Math.floor(s / 60) * 60, now) ?? "<1m";
}
