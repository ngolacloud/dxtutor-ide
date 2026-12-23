/* ═══════════ feature `debug` — domínio: o diário da sessão no assistente (#pc-dbg) ═══════════
   O protótipo mostrava, no painel «Debug assistant», um diário do que se passou («Looking at», «Evidence»,
   «Verdict»…) ao lado do estado. Na app real o diário nasce das mudanças da sessão VERDADEIRA: começou, parou
   num sítio, correu, saiu — nada inventado. `feedStep` compara o estado anterior com o novo e diz que entrada
   (se alguma) acrescentar. PURO: sem DOM, sem `window`. */

import type { Session } from "./session";
import type { Finding, Leg, Meter } from "./usage";

/** O tipo da entrada — a cor e a etiqueta na vista (as mesmas do protótipo). */
export type FeedKind = "look" | "stop" | "run" | "evidence" | "ok" | "root" | "tip";

export interface FeedEntry {
  kind: FeedKind;
  /** a chave do texto e os parâmetros (a vista traduz) */
  key: string;
  params: Record<string, string | number>;
  /** quando (ms do relógio da página), para a hora na vista */
  at: number;
  /** o que custou chegar aqui (uma paragem), quando se mediu */
  leg?: Leg;
  /** `tip`: a anomalia, e o seu número na medição (o pedido ao Co-Dev leva-o) */
  finding?: { i: number; f: Finding };
}

/** O que a vista precisa da sessão anterior para comparar. */
export interface FeedMark { id: string; status: Session["status"]; where: string; exited: boolean }

export const feedMark = (s: Session | null): FeedMark | null =>
  s ? { id: s.id, status: s.status, where: s.stop ? `${s.stop.file}:${s.stop.line}:${s.stop.reason}` : "", exited: !!s.stop?.exited } : null;

const base = (p: string): string => p.split("/").pop() || p;

/** A entrada que a passagem `prev` → `next` merece, ou `null` (nada de novo). */
export function feedStep(prev: FeedMark | null, next: Session | null, at: number, msg: string): FeedEntry | null {
  if (!next) {
    if (!prev) return null;
    return msg ? { kind: "ok", key: "feedEnded", params: { msg }, at } : { kind: "ok", key: "feedStopped", params: {}, at };
  }
  const program = base(next.program);
  if (!prev || prev.id !== next.id) return { kind: "look", key: "feedStart", params: { program, engine: next.engine === "dap" ? next.adapter || "lldb-dap" : "gdb" }, at };
  const st = next.stop;
  if (next.status === "stopped" && st && !st.exited) {
    const where = `${st.file}:${st.line}:${st.reason}`;
    if (prev.status === "stopped" && prev.where === where) return null;
    const exc = /exception|panic|signal/i.test(st.reason) || !!next.panic;
    return {
      kind: exc ? "evidence" : "stop",
      /* as variáveis locais do frame — nunca o número de grupos (Locals/Globals/Registers): numa chaveta de fecho
         não há nenhuma, e o diário dizia «3 variables in scope» com a árvore Locals vazia (2026-12-22) */
      key: exc ? "feedPanic" : next.locals.length ? "feedAt" : "feedAtNoVars",
      params: { func: st.func || "?", at: `${base(st.file || "")}:${st.line}`, reason: st.reason, vars: next.locals.length },
      at,
    };
  }
  if (next.status === "running" && prev.status !== "running") return { kind: "run", key: "feedRunning", params: { program }, at };
  return null;
}

/** O diário guarda as últimas `max` entradas (a sessão longa não cresce sem fim). */
export function feedPush(feed: FeedEntry[], e: FeedEntry | null, max = 200): FeedEntry[] {
  if (!e) return feed;
  const out = [...feed, e];
  return out.length > max ? out.slice(out.length - max) : out;
}

/** Uma paragem leva o custo do troço que lá chegou (o último medido). */
export function feedCost(e: FeedEntry | null, m: Meter | null): FeedEntry | null {
  const leg = m && m.since === null ? m.legs[m.legs.length - 1] : undefined;
  return e && leg && leg.to && (e.kind === "stop" || e.kind === "evidence") ? { ...e, leg } : e;
}

/** As anomalias que apareceram desde as `seen` já contadas. */
export const feedFindings = (seen: number, m: Meter | null, at: number): FeedEntry[] =>
  (m?.findings ?? []).slice(seen).map((f, k) => ({ kind: "tip", key: f.kind, params: {}, at, finding: { i: seen + k, f } }));
