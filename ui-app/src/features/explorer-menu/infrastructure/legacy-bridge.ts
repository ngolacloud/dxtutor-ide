/* Explorer menu — infrastructure: the ONLY file of the feature that touches `window` (A8): the terminal of the bottom
   panel (`DXR.term`, desktop). The chat's prompt handler and focus come from `services.codev`. */

import { services } from "../../../app/services";

interface Term {
  open?: (cwd: string) => void;
  runTask?: (line: string, o?: { cwd?: string; label?: string }) => unknown;
}
const G = window as unknown as { DXR?: { term?: Term } };

export const bridge = {
  term: (): Term | null => G.DXR?.term ?? null,
  /** as if typed in the chat: `/backlog …` opens a backlog session (and shows the conversation) */
  sendPrompt: (q: string): void => services.codev!.handlePrompt(q),
  /** shows the conversation and puts the cursor in the composer */
  focusChat: (): void => services.codev!.focusAgent(),
};
