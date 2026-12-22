/* ═════════ feature `project` — small formatters the board and the issue panel share ═════════ */

import { esc } from "../../../core";

export const KIND_MARK: Record<string, string> = { story: "▣", bug: "●", task: "☑", spike: "⚑" };

export const initials = (n: string): string =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

export const avatar = (n: string): string => (n ? `<span class="pj-av" title="${esc(n)}">${esc(initials(n))}</span>` : "");

export const fmtDate = (ms: number): string => new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
