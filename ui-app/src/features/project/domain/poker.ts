/* ═════════ feature `project` — planning poker: the deck, the round and what similar issues say (ADR-0018 G5b) ═════════
   One round is one vote on one issue. In a PairCode session the two people vote apart: a vote is only announced
   (`voted`) until both have voted, and only then does its value leave the machine. Alone, the card is the estimate.
   Pure: no DOM, no window, no Tauri. */
import type { Issue } from "./types";

export const DECK = ["0", "1", "2", "3", "5", "8", "13", "21", "?"] as const;
export type Card = (typeof DECK)[number];
export const isCard = (v: string): v is Card => (DECK as readonly string[]).includes(v);

/** What the other person needs to read to vote; it is all that leaves this machine about the issue. */
export interface Topic { key: string; title: string; description: string; criteria: string[] }

export interface Round {
  id: string;
  topic: Topic;
  /** The host has the Project: it opens the round and saves the estimate. */
  role: "host" | "guest";
  /** The other person's name; `null` when estimating alone. */
  peer: string | null;
  mine: Card | null;
  peerVoted: boolean;
  theirs: Card | null;
  /** After the reveal, the card the host is about to save. */
  final: Card | null;
  /** The other person left in the middle of the vote. */
  left: string | null;
}

export const MAX_DESCRIPTION = 2000;
export const MAX_CRITERIA = 20;

export const topicOf = (i: Issue): Topic => ({
  key: i.key, title: i.title, description: i.description.slice(0, MAX_DESCRIPTION), criteria: i.acceptance.slice(0, MAX_CRITERIA).map((c) => c.text.slice(0, 300)),
});

export const newRound = (id: string, topic: Topic, role: Round["role"], peer: string | null): Round =>
  ({ id, topic, role, peer, mine: null, peerVoted: false, theirs: null, final: null, left: null });

/** Both cards are on the table (alone there is nothing to reveal). */
export const revealed = (r: Round): boolean => r.peer !== null && r.mine !== null && r.theirs !== null;
/** A vote can change until the other person has voted too: from then on its value may already have left. */
export const canVote = (r: Round): boolean => r.peer === null || r.mine === null || !r.peerVoted;

/** The estimate «Save» would record, or `null` when there is none yet (nothing chosen, or a «?»). */
export function estimate(r: Round): number | null {
  if (r.role !== "host") return null;
  const c = r.peer === null ? r.mine : revealed(r) ? r.final : null;
  return c === null || c === "?" ? null : Number(c);
}

const words = (s: string): Set<string> =>
  new Set(s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
const shared = (a: Set<string>, b: Set<string>): number => [...a].filter((x) => b.has(x)).length;

/** The finished, estimated issues most like this one: same component, same files, words of the title. The kind and the
 *  epic only break ties — alone they say nothing about size. */
export function similar(all: readonly Issue[], key: string, max = 5): Issue[] {
  const me = all.find((i) => i.key === key);
  if (!me) return [];
  const w = words(me.title), scope = new Set(me.scope);
  return all
    .filter((i) => i.key !== key && i.state === "done" && i.points !== null)
    .map((i) => {
      const like = (me.component && i.component === me.component ? 3 : 0) + Math.min(3, shared(w, words(i.title))) * 2 + Math.min(2, shared(scope, new Set(i.scope))) * 2;
      return { i, like, tie: (i.kind === me.kind ? 1 : 0) + (me.epic && i.epic === me.epic ? 1 : 0) };
    })
    .filter((x) => x.like > 0)
    .sort((a, b) => b.like + b.tie - (a.like + a.tie) || b.i.updated - a.i.updated)
    .slice(0, max)
    .map((x) => x.i);
}
