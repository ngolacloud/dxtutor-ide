/* ═════════ dxtutor IDE — who drives a PairCode session (docs/v2/RF-DELONIX-PLANO.md F6.2/F6.3) ═════════
   RF-P03: during a session only the driver runs an issue with Co-Dev or approves its proposals;
   RF-P04: the audit log says who was driving when a change was accepted. `pair.ts` registers how
   to read its state here; Co-Dev and the Project import this module (no window global).
   Outside a session everything is allowed, as before. */

import type { PokerMsg } from "./pair-protocol";

export interface PairView {
  /** A PairCode session is connected. */
  inSession: boolean;
  /** Who drives now (`host` or `guest`). */
  driver: "host" | "guest";
  /** This machine's role. */
  me: "host" | "guest";
  /** The other person's name. */
  peer: string;
}

let read: (() => PairView | null) | null = null;
/* RF-S09: Co-Dev's live hunks go to the guest, who draws them in its editor */
let codevSend: ((e: unknown) => void) | null = null;
let codevReceive: ((e: unknown) => void) | null = null;
/* ADR-0018 G5b: the planning poker's votes, both ways, and when the session starts or ends */
let pokerSend: ((m: PokerMsg) => void) | null = null;
let pokerReceive: ((m: PokerMsg) => void) | null = null;
let onSession: (() => void) | null = null;

/** The hunk events the guest mirrors (the overlay's events; nothing else of the agent). */
export const MIRRORED_KINDS = ["hunk_start", "hunk_chunk", "hunk_end", "hunk_review", "hunk_applied", "hunk_rejected", "hunk_stale", "validation", "done"];

export const pairState = {
  /** `pair.ts`: how to read the session. */
  register(f: () => PairView | null): void {
    read = f;
  },
  view(): PairView | null {
    const v = read?.() ?? null;
    return v && v.inSession ? v : null;
  },
  /** May this machine drive Co-Dev (run an issue, approve a proposal)? */
  canDrive(): boolean {
    const v = pairState.view();
    return !v || v.driver === v.me;
  },
  /** `pair.ts`: how to send a Co-Dev event to the guest (only while hosting a live session). */
  registerCodevSend(f: (e: unknown) => void): void {
    codevSend = f;
  },
  /** Co-Dev (on the guest): what to do with an event from the host's Co-Dev. */
  onCodev(f: (e: unknown) => void): void {
    codevReceive = f;
  },
  /** Co-Dev (on the host): a live hunk event, mirrored to the guest when there is one. */
  codevOut(e: { kind: string }): void {
    if (MIRRORED_KINDS.includes(e.kind)) codevSend?.(e);
  },
  /** `pair.ts` (on the guest): an event from the host's Co-Dev. */
  codevIn(e: unknown): void {
    codevReceive?.(e);
  },
  /** `pair.ts`: how to send a vote to the other person. */
  registerPokerSend(f: (m: PokerMsg) => void): void {
    pokerSend = f;
  },
  /** The Project: what to do with the other person's votes, and with a session that changed. */
  onPoker(receive: (m: PokerMsg) => void, sessionChanged: () => void): void {
    pokerReceive = receive;
    onSession = sessionChanged;
  },
  pokerOut(m: PokerMsg): void {
    pokerSend?.(m);
  },
  pokerIn(m: PokerMsg): void {
    pokerReceive?.(m);
  },
  /** `pair.ts`: the session started, ended or changed hands. */
  changed(): void {
    onSession?.();
  },
  /** Whose machine holds the git of this session, when it is not this one (the guest works on the host's
   *  repository): the Source Control operations stop there and say it. */
  gitAt(): string | null {
    const v = pairState.view();
    return v && v.me === "guest" ? v.peer : null;
  },
  /** Who drives, for the audit log (`null` outside a session). */
  driver(): string | null {
    return pairState.view()?.driver ?? null;
  },
};

/** The message when the navigator tries to drive Co-Dev. */
export const NAVIGATOR_MESSAGE = "Na sessão PairCode só quem conduz executa issues com o Co-Dev e aprova as propostas dele: pede o controlo.";
