/* ═════════ feature `inbox` — domínio: o que espera pela pessoa (fase 6 da UI de agentes) ═════════
   Uma lista só, juntada do que os donos dizem no acto: as conversas do Co-Dev à espera de uma decisão (uma
   aprovação, uma pergunta) ou com hunks por rever, as que acabaram um turno que ainda não se viu, os agentes
   externos que acabaram ou que estão calados há muito (as CLIs não dizem se esperam: a palavra é «calado», nunca
   «à tua espera»), as worktrees cuja criação falhou e os passos da autonomia que pararam. Cada item tem um id que
   muda quando volta a acontecer (um turno novo, outra tentativa, outro silêncio) — é isso que decide uma
   notificação nova. PURO: sem DOM nem window. */

import { statusOf, type AgentRun } from "../../agents/domain/agents";

export type Kind = "decision" | "review" | "worktree" | "autonomy" | "failed" | "quiet" | "finished";

/** Uma conversa do Co-Dev aberta (o que o `services.codevWork` diz). */
export interface CodevSource {
  id: number;
  issue: string | null;
  request: string;
  state: "idle" | "working" | "waiting" | "done" | "failed";
  asks?: "decision" | "review" | null;
  selected: boolean;
  ended: number | null;
}

/** Uma worktree cuja criação falhou e espera pela pessoa. */
export interface WorktreeSource {
  id: string;
  title: string;
  error: string;
  attempt: number;
}

/** Um passo da autonomia que parou. */
export interface StopSource {
  ref: string;
  label: string;
  text: string;
  at: number;
}

export interface InboxInput {
  codev: CodevSource[];
  agents: AgentRun[];
  worktrees: WorktreeSource[];
  stops: StopSource[];
  now: number;
  /** quando a pessoa viu cada coisa pela última vez (`codev:<id>`, `agent:<id>` → ms) */
  seen: ReadonlyMap<string, number>;
}

export interface InboxItem {
  /** muda quando volta a acontecer (decide a notificação) */
  id: string;
  kind: Kind;
  /** «Co-Dev · DX-1», o pedido, o agente, a worktree, a issue */
  title: string;
  /** a razão, quando o dono a deu (o erro, o texto do passo); vazio: a da espécie */
  detail: string;
  /** o que o clique abre: `codev:<id>`, `agent:<id>`, `worktree:<id>`, `autonomy:<ref>` */
  target: string;
  /** a pessoa pode tirá-lo da caixa sem fazer nada (uma decisão ou uma revisão, não: esperam mesmo) */
  dismissable: boolean;
}

/** Um agente calado há tanto tempo entra na caixa (5 s é «calado» na faixa; aqui é preciso mais). */
export const QUIET_INBOX_MS = 30_000;

/** A ordem: o que nada deixa andar primeiro; o que só se quer saber no fim. */
export const RANK: Record<Kind, number> = { decision: 0, review: 1, worktree: 2, autonomy: 3, failed: 4, quiet: 5, finished: 6 };

const firstLine = (s: string, max = 60): string => {
  const l = (s.split("\n").find((x) => x.trim()) ?? "").trim();
  return l.length > max ? l.slice(0, max - 1) + "…" : l;
};

const codevTitle = (c: CodevSource): string => (c.issue ? `Co-Dev · ${c.issue}` : firstLine(c.request) || "Co-Dev");

/** Os itens, pela ordem da caixa (dentro da mesma espécie, a ordem dos donos). */
export function buildInbox(inp: InboxInput): InboxItem[] {
  const out: InboxItem[] = [];
  for (const c of inp.codev) {
    const target = `codev:${c.id}`;
    const asks = c.asks ?? (c.state === "waiting" ? "decision" : null);
    if (asks) {
      out.push({ id: `${asks}:${target}`, kind: asks, title: codevTitle(c), detail: "", target, dismissable: false });
      continue;
    }
    // um turno acabado que não se viu (a conversa à vista conta como vista)
    if ((c.state === "done" || c.state === "failed") && !c.selected && c.ended !== null && c.ended > (inp.seen.get(target) ?? 0)) {
      out.push({ id: `turn:${target}:${c.ended}`, kind: c.state === "failed" ? "failed" : "finished", title: codevTitle(c), detail: "", target, dismissable: true });
    }
  }
  for (const r of inp.agents) {
    const target = `agent:${r.id}`;
    const status = statusOf(r, inp.now);
    if (r.exitedAt !== null) {
      if (r.exitedAt > (inp.seen.get(target) ?? 0)) {
        out.push({ id: `exit:${target}:${r.exitedAt}`, kind: status === "failed" ? "failed" : "finished", title: r.label, detail: r.code !== null ? `exit ${r.code}` : "", target, dismissable: true });
      }
    } else if (inp.now - r.lastOutputAt >= QUIET_INBOX_MS && r.lastOutputAt > (inp.seen.get(target) ?? 0)) {
      out.push({ id: `quiet:${target}:${r.lastOutputAt}`, kind: "quiet", title: r.label, detail: "", target, dismissable: true });
    }
  }
  for (const w of inp.worktrees) {
    out.push({ id: `worktree:${w.id}:${w.attempt}`, kind: "worktree", title: w.title, detail: w.error, target: `worktree:${w.id}`, dismissable: true });
  }
  for (const s of inp.stops) {
    out.push({ id: `autonomy:${s.ref}:${s.at}`, kind: "autonomy", title: s.label, detail: s.text, target: `autonomy:${s.ref}`, dismissable: true });
  }
  return out.map((x, i) => ({ x, i })).sort((a, b) => RANK[a.x.kind] - RANK[b.x.kind] || a.i - b.i).map((p) => p.x);
}

/** O que nada deixa andar (o contador fica a cor de aviso). */
export const blocking = (k: Kind): boolean => k === "decision" || k === "review" || k === "worktree" || k === "autonomy";

/** Os itens que não estavam antes (os ids conhecidos são os da última vez). */
export function arrivals(known: ReadonlySet<string>, items: InboxItem[]): InboxItem[] {
  return items.filter((i) => !known.has(i.id));
}

/** O que a notificação diz: um item, ou quantos e os três primeiros. `reason` dá a frase da espécie. */
export function notification(
  items: InboxItem[],
  reason: (i: InboxItem) => string,
  many: (n: number) => string,
): { title: string; body: string } | null {
  if (!items.length) return null;
  const ordered = [...items].sort((a, b) => RANK[a.kind] - RANK[b.kind]);
  if (ordered.length === 1) return { title: ordered[0].title, body: reason(ordered[0]) };
  return { title: many(ordered.length), body: ordered.slice(0, 3).map((i) => `${i.title} — ${reason(i)}`).join("\n") };
}

/** Há quanto tempo («agora», «4m», «2h»). */
export function since(at: number, now: number): string {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return "";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}
