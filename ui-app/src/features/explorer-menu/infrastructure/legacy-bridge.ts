/* Explorer menu — infrastructure: the ONLY file of the feature that touches `window` (A8). The terminal of the bottom
   panel (`DXR.term`, desktop) and the chat's prompt handler and focus (`handlePrompt`, `focusAgent`, published by `features/codev.ts`). */

import { callGlobal } from "../../../app/actions";

interface Term {
  open?: (cwd: string) => void;
  runTask?: (line: string, o?: { cwd?: string; label?: string }) => unknown;
}
const G = window as unknown as { DXR?: { term?: Term } };

export const bridge = {
  term: (): Term | null => G.DXR?.term ?? null,
  /** as if typed in the chat: `/backlog …` opens a backlog session (and shows the conversation) */
  sendPrompt: (q: string): void => void callGlobal("handlePrompt", q),
  /** shows the conversation and puts the cursor in the composer */
  focusChat: (): void => void callGlobal("focusAgent"),
};
