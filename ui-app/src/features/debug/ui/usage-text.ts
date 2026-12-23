/* ═══════════ feature `debug` — ui: uma anomalia em palavras ═══════════
   O título, a evidência com os números e o conselho de uma `Finding`, no idioma da interface — os mesmos no pane, no
   diário e no pedido ao Co-Dev. Puro: devolve texto, não markup. */
import { fmtBytes, fmtDur, type Finding, type Place } from "../domain/usage";
import type { UsageKey } from "./usage-messages";

export type TU = (k: UsageKey, p?: Record<string, string | number>) => string;

const placeText = (t: TU, p: Place | null | undefined): string => (p ? `${p.func || "?"} (${p.file.split("/").pop() || ""}:${p.line})` : t("start"));
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

export function findingText(t: TU, f: Finding): { title: string; evidence: string; hint: string } {
  const p: Record<string, string | number> = { from: placeText(t, f.from), to: placeText(t, f.to), t: fmtDur(f.n.ms ?? 0) };
  if (f.n.mem !== undefined) p.mem = fmtBytes(f.n.mem);
  if (f.n.disk !== undefined) p.disk = fmtBytes(f.n.disk);
  if (f.n.cpuMs !== undefined) p.cpu = fmtDur(f.n.cpuMs);
  if (f.n.gpuMs !== undefined) p.gpu = fmtDur(f.n.gpuMs);
  if (f.n.hits !== undefined) p.hits = f.n.hits;
  const e = f.kind === "memGrowth" && f.n.hits !== undefined ? "eMemHits" : (`e${cap(f.kind)}` as UsageKey);
  return { title: t(f.kind), evidence: t(e, p), hint: t(`h${cap(f.kind)}` as UsageKey) };
}
