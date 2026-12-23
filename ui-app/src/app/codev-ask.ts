/* ═════════ dxtutor IDE — `codev.ask` registry (A2.4) ═════════
   The one way other features ask Co-Dev, without a window global: the Co-Dev feature
   registers its implementation here; the editor menu, the shortcuts and the panel import
   this module and call it. Unset (Co-Dev not loaded) → the calls do nothing. */

import type { AskRequest } from "../features/codev/domain/ask";

let impl: ((r: AskRequest) => Promise<void>) | null = null;
let fromEditor: (() => void) | null = null;

/** ADR-0020 L3: a debugging conversation (`/debug …`) that takes over the open F5 session. */
export interface Investigator {
  /** the agent with the live debugger is there (the desktop app, a model with tools) */
  available(): boolean;
  /** Opens the conversation; the promise ends with its first turn. `null`: it could not. */
  start(request: string): Promise<boolean> | null;
}
let investigator: Investigator | null = null;
/** One question to the model in use, with no tools; its whole answer goes to who asked. `null`: no model here. */
export type Answerer = (prompt: string) => Promise<string> | null;
let answerer: Answerer | null = null;

export const codevAsk = {
  /** Co-Dev: registers the implementation. */
  register(ask: (r: AskRequest) => Promise<void>, editor: () => void): void {
    impl = ask;
    fromEditor = editor;
  },
  available: (): boolean => impl !== null,
  /** Co-Dev: registers who investigates; gives back the previous one (the self-test puts it back). */
  registerInvestigator(i: Investigator | null): Investigator | null {
    const before = investigator;
    investigator = i;
    return before;
  },
  canInvestigate: (): boolean => investigator?.available() ?? false,
  investigate: (request: string): Promise<boolean> | null => investigator?.start(request) ?? null,
  /** Co-Dev: registers who answers outside the chat; gives back the previous one (the self-test puts it back). */
  registerAnswerer(a: Answerer | null): Answerer | null {
    const before = answerer;
    answerer = a;
    return before;
  },
  /** An answer for a view of the feature that asks (ADR-0014 P6: the comments on a PR's lines), not for the chat. */
  answer: (prompt: string): Promise<string> | null => answerer?.(prompt) ?? null,
  /** Ask Co-Dev: intent + context + scope (see features/codev/domain/ask.ts). */
  ask(r: AskRequest): Promise<void> {
    return impl ? impl(r) : Promise.resolve();
  },
  /** Ctrl+I / «Enviar selecção ao Co-Dev»: the editor's selection (or file) as context. */
  fromEditor(): void {
    fromEditor?.();
  },
};
