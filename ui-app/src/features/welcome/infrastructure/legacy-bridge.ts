/* ═════════ feature `welcome` — legacy bridge (r23 F6) ═════════
   O ÚNICO ficheiro da feature `welcome` que toca em `window` (A8): a app desktop (`DXR`: abrir uma pasta, a
   pasta pessoal), e o PairCode. Tudo lido NO ACTO (o desktop e o PairCode
   avaliam depois desta feature). O quadro saiu do window na U7p15: o `openBoard` vem por import (o
   `features/board.ts` avalia antes desta feature, por isso o import não muda a ordem). */

import { isDesktop } from "../../../platform/tauri/core";
import { openBoard as boardOpen } from "../../board";
import { hoodCmd } from "../../codereview"; /* U7p25 */
/* U7p19: a paleta vem por import (o `features/palette.ts` avalia antes desta feature) */
import { palette as palOpen } from "../../palette";

interface PaletteItem { l: string; d?: string; run: () => void }
interface Globals {
  DXR?: { open?: (path?: string) => Promise<void> | void; info?: { home?: string }; reopenFailed?: { path: string; error: string } | null };
  PAIR?: { ui?: { open: () => void; tab: (t: "start" | "join") => void } };
}
const G = window as unknown as Globals;

export const desktop = (): boolean => isDesktop() && !!G.DXR;
export const home = (): string | null => G.DXR?.info?.home ?? null;
/** the folder of the last session that did not reopen at startup (`bridge.ts` start) */
export const reopenFailed = (): { path: string; error: string } | null => G.DXR?.reopenFailed ?? null;
export const openFolder = async (path?: string): Promise<void> => { await G.DXR?.open?.(path); };

export const palette = (pre: string): void => palOpen(pre);
export const pick = (ph: string, items: PaletteItem[]): void => palOpen("", { ph, items });
export const textPrompt = (ph: string, initial = ""): Promise<string | null> =>
  new Promise((res) => {
    let done = false;
    palOpen(initial, { ph, verb: "OK", text: (q) => { done = true; res(q); } });
    const watch = setInterval(() => { const pal = document.getElementById("pal"); if (done) { clearInterval(watch); return; } if (!pal || !pal.classList.contains("show")) { clearInterval(watch); res(null); } }, 300);
  });

export const pair = (tab: "start" | "join"): void => { const ui = G.PAIR?.ui; if (!ui) return; ui.open(); ui.tab(tab); };
export const openBoard = (): void => { boardOpen(); };
export const hood = (): void => { hoodCmd(); };
