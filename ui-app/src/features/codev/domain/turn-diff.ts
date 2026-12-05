/* ═══════════ Co-Dev — domínio: o diff de um turno (fase 3 do chat) ═══════════
   No fim de um turno que mudou ficheiros, o backend emite `turn_diff` (do checkpoint do turno à árvore escrita
   quando ele acabou): o cartão diz «N ficheiros alterados +A −R» e o painel ao lado do editor mostra cada
   ficheiro. Aqui: as formas, o resumo e as linhas de um patch unificado. PURO. */

export interface TurnDiffFile {
  path: string;
  /** `A` created, `M` changed, `D` deleted. */
  status: string;
  /** `null`: a binary file. */
  added: number | null;
  removed: number | null;
}

export interface TurnDiffInfo {
  checkpoint: number;
  tree: string;
  files: TurnDiffFile[];
  /** Files beyond the ones listed. */
  more: number;
}

/** One file of the diff, as the backend gives it on request. */
export interface TurnFileDiff {
  patch: string;
  before: string | null;
  after: string | null;
  binary: boolean;
  truncated: boolean;
}

export interface TurnDiffSummary {
  files: number;
  added: number;
  removed: number;
}

export function summarizeTurn(d: TurnDiffInfo): TurnDiffSummary {
  let added = 0;
  let removed = 0;
  for (const f of d.files) {
    added += f.added ?? 0;
    removed += f.removed ?? 0;
  }
  return { files: d.files.length + d.more, added, removed };
}

export type PatchRow =
  | { kind: "hunk"; text: string }
  | { kind: "add"; text: string; line: number }
  | { kind: "del"; text: string; line: number }
  | { kind: "ctx"; text: string; old: number; line: number }
  | { kind: "note"; text: string };

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/;

/** The rows of a unified patch (git's headers dropped), with the line number on each side. */
export function patchRows(patch: string): PatchRow[] {
  const rows: PatchRow[] = [];
  let old = 0;
  let cur = 0;
  let inHunk = false;
  for (const l of patch.split("\n")) {
    const h = HUNK.exec(l);
    if (h) {
      old = Number(h[1]);
      cur = Number(h[2]);
      inHunk = true;
      rows.push({ kind: "hunk", text: l });
      continue;
    }
    if (!inHunk) {
      if (l.startsWith("Binary files ")) rows.push({ kind: "note", text: l });
      continue;
    }
    if (l.startsWith("\\")) rows.push({ kind: "note", text: l.slice(1).trim() });
    else if (l.startsWith("+")) rows.push({ kind: "add", text: l.slice(1), line: cur++ });
    else if (l.startsWith("-")) rows.push({ kind: "del", text: l.slice(1), line: old++ });
    else if (l.startsWith(" ") || l === "") rows.push({ kind: "ctx", text: l.slice(1), old: old++, line: cur++ });
  }
  // the patch's own last newline is not a context line
  const last = rows[rows.length - 1];
  if (last && last.kind === "ctx" && last.text === "" && patch.endsWith("\n")) rows.pop();
  return rows;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const nullableNum = (v: unknown): v is number | null => v === null || (typeof v === "number" && Number.isFinite(v));

/** Is this a well-formed `turn_diff` event (the fields the card and the panel rely on)? */
export function validTurnDiff(e: Record<string, unknown>): boolean {
  return (
    typeof e.checkpoint === "number" &&
    typeof e.tree === "string" &&
    typeof e.more === "number" &&
    Array.isArray(e.files) &&
    e.files.every((f) => isObj(f) && typeof f.path === "string" && typeof f.status === "string" && nullableNum(f.added) && nullableNum(f.removed))
  );
}

/** The backend's `FileDiff`, or `null`. */
export function parseTurnFile(v: unknown): TurnFileDiff | null {
  if (!isObj(v) || typeof v.patch !== "string") return null;
  const text = (x: unknown): string | null => (typeof x === "string" ? x : null);
  return { patch: v.patch, before: text(v.before), after: text(v.after), binary: v.binary === true, truncated: v.truncated === true };
}
