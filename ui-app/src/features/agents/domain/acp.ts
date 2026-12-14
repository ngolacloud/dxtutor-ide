/* ═════════ feature `agents` — domínio do Agent Client Protocol (W4, puro) ═════════
   Um agente externo que fala ACP escreve PELO EDITOR: cada `fs/write_text_file` chega como hunks à mesma revisão do
   Co-Dev (o backend, `acp_host.rs`). Aqui fica o que a conversa com ele mostra — a transcrição feita das
   `session/update` (texto, raciocínio, chamadas de ferramentas e o plano) — e o comando que a pessoa aprova. Sem DOM,
   sem window, sem Tauri. */

import type { AgentCli } from "./agents";

/** O ponto de entrada ACP de uma CLI do catálogo (o backend diz-o no `agents_detect`). */
export interface AcpCli {
  program: string;
  args: string[];
  /** onde está no PATH da shell de login; `null`: não instalado */
  found: string | null;
  install: string;
}

/** A linha que corre, tal como o backend a compõe (o `agents_acp_start` só corre se for a aprovada). */
export function acpCommand(acp: AcpCli): string {
  return [acp.found ?? acp.program, ...acp.args].join(" ");
}

/** A CLI tem um ponto de entrada ACP instalado. */
export const speaksAcp = (cli: AgentCli): boolean => !!cli.acp?.found;

export type ToolStatus = "pending" | "in_progress" | "completed" | "failed";

/** Uma linha da transcrição. */
export type AcpEntry =
  | { kind: "you"; text: string }
  | { kind: "agent"; text: string }
  | { kind: "thought"; text: string }
  | { kind: "tool"; id: string; title: string; tool: string; status: ToolStatus }
  | { kind: "plan"; items: { content: string; status: string }[] }
  | { kind: "note"; text: string; tone: "info" | "error" };

/** Uma conversa ACP. */
export interface AcpRun {
  /** o id do backend (`acp-N`) */
  id: string;
  agent: string;
  label: string;
  command: string;
  root: string;
  entries: AcpEntry[];
  /** um turno a correr */
  busy: boolean;
  startedAt: number;
  /** o último sinal do agente */
  lastAt: number;
  /** parado pela pessoa ou porque o agente saiu */
  stopped: boolean;
}

/** O máximo de linhas guardadas (as mais antigas saem). */
export const MAX_ENTRIES = 400;

const TOOL_STATUS: ToolStatus[] = ["pending", "in_progress", "completed", "failed"];
const statusOf = (v: unknown, fallback: ToolStatus): ToolStatus => (TOOL_STATUS.includes(v as ToolStatus) ? (v as ToolStatus) : fallback);
const textOf = (content: unknown): string => {
  const c = content as { type?: string; text?: unknown } | null;
  return c && c.type === "text" && typeof c.text === "string" ? c.text : "";
};

function push(entries: AcpEntry[], e: AcpEntry): AcpEntry[] {
  const out = [...entries, e];
  return out.length > MAX_ENTRIES ? out.slice(out.length - MAX_ENTRIES) : out;
}

/** Junta um pedaço de texto à última linha do mesmo tipo, ou começa outra. */
function append(entries: AcpEntry[], kind: "agent" | "thought", text: string): AcpEntry[] {
  if (!text) return entries;
  const last = entries[entries.length - 1];
  if (last && last.kind === kind) return [...entries.slice(0, -1), { kind, text: last.text + text }];
  return push(entries, { kind, text });
}

/** Uma `session/update` (o objecto com `sessionUpdate`) aplicada à transcrição; o que não se conhece fica de fora. */
export function reduceUpdate(entries: AcpEntry[], update: unknown): AcpEntry[] {
  const u = (update ?? {}) as Record<string, unknown>;
  switch (u.sessionUpdate) {
    case "agent_message_chunk":
      return append(entries, "agent", textOf(u.content));
    case "agent_thought_chunk":
      return append(entries, "thought", textOf(u.content));
    case "tool_call": {
      const id = String(u.toolCallId ?? "");
      const title = String(u.title ?? u.kind ?? "tool");
      return push(entries, { kind: "tool", id, title, tool: String(u.kind ?? "other"), status: statusOf(u.status, "pending") });
    }
    case "tool_call_update": {
      const id = String(u.toolCallId ?? "");
      return entries.map((e) =>
        e.kind === "tool" && e.id === id
          ? { ...e, status: statusOf(u.status, e.status), title: typeof u.title === "string" && u.title ? u.title : e.title }
          : e,
      );
    }
    case "plan": {
      const items = Array.isArray(u.entries)
        ? (u.entries as Record<string, unknown>[]).map((p) => ({ content: String(p.content ?? ""), status: String(p.status ?? "pending") }))
        : [];
      const rest = entries.filter((e) => e.kind !== "plan");
      return push(rest, { kind: "plan", items });
    }
    default:
      return entries;
  }
}

/** O que diz o fim de um turno (`null`: acabou normalmente). */
export function stopNote(reason: string): string | null {
  return reason === "end_turn" ? null : reason;
}

/** Um pedido de permissão do agente. */
export interface AcpPermission {
  request: string;
  title: string;
  options: { optionId: string; name: string; kind: string }[];
}

export function parsePermission(e: Record<string, unknown>): AcpPermission | null {
  if (typeof e.request !== "string" || !Array.isArray(e.options)) return null;
  const tc = (e.toolCall ?? {}) as Record<string, unknown>;
  const options = (e.options as Record<string, unknown>[])
    .filter((o) => typeof o.optionId === "string")
    .map((o) => ({ optionId: String(o.optionId), name: String(o.name ?? o.optionId), kind: String(o.kind ?? "") }));
  return { request: e.request, title: String(tc.title ?? tc.toolCallId ?? "tool"), options };
}
