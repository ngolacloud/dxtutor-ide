/* ═════════ feature `project` — planning poker: the round, alone or over PairCode (ADR-0018 G5b) ═════════
   The host has the Project, so only the host opens a round and saves; the guest reads the issue and votes. The order
   of the messages is the secrecy: `voted` says «I have voted», `value` goes out only when BOTH have. */
import { canVote, estimate, isCard, newRound, revealed, topicOf, type Round } from "../domain/poker";
import type { Issue } from "../domain/types";
import type { PokerMsg } from "../../../app/pair-protocol";

export interface PokerDeps {
  /** The PairCode session now: this machine's role and the other person's name; `null` outside one. */
  session(): { me: "host" | "guest"; peer: string } | null;
  send(m: PokerMsg): void;
  /** Records the estimate; `false` when the Project refused it. */
  save(key: string, points: number): Promise<boolean>;
  changed(r: Round | null): void;
  /** The guest's round ended: with the estimate when one was saved. */
  ended(key: string, points: number | null): void;
  newId(): string;
}

export function makePoker(d: PokerDeps) {
  let r: Round | null = null;
  let saving = false;
  const set = (x: Round | null): void => d.changed((r = x));

  /** Both have voted: now, and only now, my value leaves. */
  const exchange = (x: Round): void => {
    if (x.mine !== null && x.peerVoted) d.send({ t: "poker", k: "value", id: x.id, v: x.mine });
  };
  const deal = (topic: Round["topic"]): void => {
    const s = d.session();
    const x = newRound(d.newId(), topic, "host", s ? s.peer : null);
    if (s) d.send({ t: "poker", k: "open", id: x.id, ...topic });
    set(x);
  };

  return {
    round: (): Round | null => r,
    /** Opens a vote on an issue. The guest has no Project of this session to estimate. */
    open(issue: Issue): void {
      if (d.session()?.me === "guest") return;
      deal(topicOf(issue));
    },
    pick(card: string): void {
      if (!r || !isCard(card)) return;
      if (revealed(r)) {
        if (r.role === "host") set({ ...r, final: card });
        return;
      }
      if (!canVote(r)) return;
      const first = r.mine === null;
      const x = { ...r, mine: card };
      if (x.peer !== null && first) {
        d.send({ t: "poker", k: "voted", id: x.id });
        exchange(x);
      }
      set(x);
    },
    /** The host deals the same issue again: a new round, so nothing of the old one can count in it. */
    again(): void {
      if (r?.role === "host") deal(r.topic);
    },
    async save(): Promise<void> {
      const x = r;
      const points = x && estimate(x);
      if (!x || points === null || saving) return;
      saving = true;
      try {
        if (!(await d.save(x.topic.key, points))) return;
      } finally {
        saving = false;
      }
      if (r?.id !== x.id) return;
      if (x.peer !== null) d.send({ t: "poker", k: "close", id: x.id, points });
      set(null);
    },
    close(): void {
      if (!r) return;
      if (r.peer !== null) d.send({ t: "poker", k: "close", id: r.id });
      set(null);
    },
    /** A message of the other machine, already checked at the door (`parsePeerMsg`). */
    receive(m: PokerMsg): void {
      const s = d.session();
      if (!s) return;
      if (m.k === "open") {
        if (s.me === "guest") set(newRound(m.id, { key: m.key, title: m.title, description: m.description, criteria: m.criteria }, "guest", s.peer));
        return;
      }
      if (!r || r.peer === null || m.id !== r.id) return;
      if (m.k === "voted") {
        if (r.peerVoted) return;
        const x = { ...r, peerVoted: true };
        exchange(x);
        set(x);
      } else if (m.k === "value") {
        // a value before my own vote breaks the order: it is not shown, or it would sway the vote
        if (r.mine === null || r.theirs !== null || !isCard(m.v)) return;
        set({ ...r, peerVoted: true, theirs: m.v, final: m.v === r.mine ? m.v : null });
      } else if (r.role === "guest") {
        const key = r.topic.key;
        set(null);
        d.ended(key, m.points ?? null);
      } else set({ ...r, peer: null, left: r.peer });
    },
    /** The session changed: without the other person the host goes on alone and the guest's round ends. */
    sessionChanged(): void {
      if (!r || r.peer === null || d.session()) return;
      if (r.role === "guest") set(null);
      else set({ ...r, peer: null, left: r.peer });
    },
  };
}
