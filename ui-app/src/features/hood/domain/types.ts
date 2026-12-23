/* ═══════════ feature `hood` — domain: the shapes of the real «under the hood» (A8, docs/v2/UI-AUDIT.md item 7) ═══════════
   They mirror the backend (serde camelCase): `hood_line_asm`, `hood_python_bytecode`, `hood_java_bytecode`, `measure_growth`
   (tutor_eval::hood), `compile_pipeline`, `run_measured`, `trace_execution`. PURE: no DOM, no window. */

export type Lang = "rust" | "python" | "java";

export interface LineCode { line: number; funcs: string[]; instructions: string[] }
export interface LineAsm { ok: boolean; profile: string; lines: LineCode[]; total: number; notes: string }

export interface LineOps { line: number; scope: string; ops: string[] }
export interface Bytecode { ok: boolean; version: string; lines: LineOps[]; notes: string }

/** What the compiler reads (`hood_syntax`, G9a): every token and node of the tree with its line; the nodes come in the
 *  order they are written, a node's parent is the last one before it with a smaller depth. */
export interface SyntaxToken { line: number; kind: string; text: string }
export interface SyntaxNode { line: number; endLine: number; depth: number; kind: string; name: string }
export interface Syntax { ok: boolean; tokens: SyntaxToken[]; nodes: SyntaxNode[]; notes: string }

export interface GrowthSample { n: number; ms: number }
export interface Growth {
  ok: boolean;
  samples: GrowthSample[];
  bigO: string | null;
  rSquared: number | null;
  confidence: string | null;
  ranking: Array<[string, number]>;
  baselineMs: number;
  notes: string;
}

export interface Pipeline { mir: string; llvmIr: string; asm: string; binaryBytes: number; disasm: string; notes: string }

export interface Measured {
  run: { ok: boolean; stdout: string; stderr: string };
  telemetry: { wallMs: number; cpuUserMs: number; cpuSysMs: number; peakRssKb: number; ioReadBlocks: number; ioWriteBlocks: number; exitCode: number; samples: Array<{ tMs: number; rssKb: number }> };
}

export interface TraceVar { name: string; value: string; ty: string; at?: string | null }
/** An object on the heap, read from the running program: `id` is its address, `to` the object an item points to. */
export interface HeapItem { key: string; value: string; to?: string | null }
export interface HeapObject { id: string; ty: string; note: string; items: HeapItem[]; more: number }
export interface TraceStep { line: number; event: string; func: string; depth: number; locals: TraceVar[]; stdoutLen: number; thread: number; tUs: number; heap?: HeapObject[] | null }
/** A stretch of a thread on a line. `idle`: most of it off the CPU (`null`: not measured, or too short to tell);
 *  `unfinished`: the line had not finished when the trace was stopped; `count`: how many short ones are drawn as this. */
export interface ThreadSpan { line: number; fromUs: number; toUs: number; idle: boolean | null; unfinished: boolean; step: number; count: number }
export interface ThreadLane { id: number; name: string; spans: ThreadSpan[] }
export interface Trace { supported: boolean; notes: string; steps: TraceStep[]; stdout: string; threads: ThreadLane[] }
