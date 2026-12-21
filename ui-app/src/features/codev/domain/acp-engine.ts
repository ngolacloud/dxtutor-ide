/* ═══════════ Co-Dev — domínio: um agente ACP como motor do painel (ADR-0010 A2) ═══════════
   O Co-Dev pode conversar com um agente de outro fabricante pela conta da pessoa (Agent Client Protocol), com a MESMA
   conversa, revisão de blocos e aprovações do agente v2. Aqui traduz-se o que o backend ACP emite (`acp://event`:
   `session/update` em bruto, os blocos já no formato do Co-Dev, os avisos e os pedidos de permissão) para os
   `AgentEvent`/`ApprovalRequest` que a conversa já sabe desenhar, e o fim do turno (o `stopReason` do `session/prompt`)
   para o `done`. Puro: sem DOM, sem Tauri. */

import type { AgentEvent, ApprovalRequest, TurnOutcome } from "./agent-events";

/** As sessões do Co-Dev que correm num agente ACP: `codev-acp:<corrida>` (não se confundem com as `acp:<corrida>` do
 *  separador de agentes nem com as do agente v2). */
export const ACP_SESSION = "codev-acp:";
export const isAcpSession = (s: string | null | undefined): boolean => !!s && s.startsWith(ACP_SESSION);
export const acpSession = (run: string): string => ACP_SESSION + run;
export const acpRunOf = (session: string): string => (isAcpSession(session) ? session.slice(ACP_SESSION.length) : session);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const textOf = (c: unknown): string => (isObj(c) && c.type === "text" && typeof c.text === "string" ? c.text : "");
/** O texto do conteúdo de uma ferramenta (`content: [{type: "content", content: {type: "text", text}}]`). */
function toolText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .map((c) => (isObj(c) ? (c.type === "content" ? textOf(c.content) : textOf(c)) : ""))
    .filter(Boolean)
    .join("\n");
}

/** O que o Co-Dev sabe de uma ferramenta do agente: o nome (o `kind` do ACP) e a descrição (o título, o ficheiro). */
export interface AcpToolInfo {
  name: string;
  title: string;
}

/** Uma `session/update` em eventos do Co-Dev; `tools` guarda o nome de cada ferramenta até ao resultado. O que não se
 *  conhece fica de fora (nunca rebenta). */
export function acpUpdateEvents(update: unknown, tools: Map<string, AcpToolInfo>): AgentEvent[] {
  if (!isObj(update)) return [];
  switch (update.sessionUpdate) {
    case "agent_message_chunk": {
      const text = textOf(update.content);
      return text ? [{ kind: "stream", event: { type: "text_delta", index: 0, text } }] : [];
    }
    case "agent_thought_chunk": {
      const text = textOf(update.content);
      return text ? [{ kind: "stream", event: { type: "thinking_delta", index: 0, text } }] : [];
    }
    case "tool_call": {
      const id = String(update.toolCallId ?? "");
      if (!id) return [];
      const name = `acp_${String(update.kind ?? "other")}`;
      const title = String(update.title ?? update.kind ?? "tool");
      const loc = Array.isArray(update.locations) && isObj(update.locations[0]) ? String(update.locations[0].path ?? "") : "";
      tools.set(id, { name, title });
      const started: AgentEvent = { kind: "tool_start", id, name, input: { description: title, ...(loc ? { path: loc } : {}) } };
      return [started, ...ended(id, update, tools)];
    }
    case "tool_call_update": {
      const id = String(update.toolCallId ?? "");
      const t = tools.get(id);
      if (t && typeof update.title === "string" && update.title) t.title = update.title;
      return id ? ended(id, update, tools) : [];
    }
    case "plan": {
      const todos = Array.isArray(update.entries)
        ? update.entries.filter(isObj).map((p) => ({ content: String(p.content ?? ""), status: String(p.status ?? "pending") }))
        : [];
      return [{ kind: "tool_start", id: "acp-plan", name: "todo_write", input: { todos } }];
    }
    default:
      return [];
  }
}

/** O resultado de uma ferramenta, quando o estado diz que acabou. */
function ended(id: string, u: Record<string, unknown>, tools: Map<string, AcpToolInfo>): AgentEvent[] {
  if (u.status !== "completed" && u.status !== "failed") return [];
  const t = tools.get(id) ?? { name: "acp_other", title: "" };
  tools.delete(id);
  const content = toolText(u.content) || t.title;
  return [{ kind: "tool_result", id, name: t.name, is_error: u.status === "failed", content }];
}

/** O fim do turno: o `stopReason` do `session/prompt`. */
export function acpDone(stopReason: string): AgentEvent {
  const outcome: TurnOutcome =
    stopReason === "cancelled"
      ? { type: "cancelled" }
      : stopReason === "refusal"
        ? { type: "refused", details: null }
        : stopReason === "max_turn_requests"
          ? { type: "iteration_limit" }
          : { type: "done", truncated: stopReason === "max_tokens" };
  return { kind: "done", outcome };
}

/** Um pedido de permissão do agente: as opções que ELE ofereceu ficam para a resposta. */
export interface AcpPermissionAsk {
  request: string;
  title: string;
  /** o nome da ferramenta no Co-Dev (`acp_<kind>`) */
  name: string;
  options: { optionId: string; name: string; kind: string }[];
}

export function acpPermission(raw: unknown): AcpPermissionAsk | null {
  if (!isObj(raw)) return null;
  const request = typeof raw.request === "string" ? raw.request : "";
  if (!request || !Array.isArray(raw.options)) return null;
  const options = raw.options
    .filter(isObj)
    .map((o) => ({ optionId: String(o.optionId ?? ""), name: String(o.name ?? o.optionId ?? ""), kind: String(o.kind ?? "") }))
    .filter((o) => o.optionId);
  if (!options.length) return null;
  const tc = isObj(raw.toolCall) ? raw.toolCall : {};
  return { request, options, title: String(tc.title ?? tc.kind ?? "?"), name: `acp_${String(tc.kind ?? "other")}` };
}

/** O pedido de aprovação que a conversa mostra («Permitir» / «Recusar»): nunca «permitir sempre» — a regra que fica
 *  seria a do programa do agente, fora do dxtutor. */
export function acpApproval(p: AcpPermissionAsk, reason: string): ApprovalRequest {
  return {
    // só um comando leva o «$ …» do cartão; o resto diz o que o agente quer fazer
    call: { id: p.request, name: p.name, input: { description: p.title }, read_only: false, command: p.name === "acp_execute" ? p.title : null },
    reason,
    dangerous: true,
    suggestedRule: null,
  };
}

/** A opção que responde a «Permitir» / «Recusar»: a de uma vez, nunca a «sempre». Sem ela, `null` (o backend responde
 *  `cancelled`: recusar). */
export function acpOption(options: AcpPermissionAsk["options"], allow: boolean): string | null {
  return options.find((o) => o.kind === (allow ? "allow_once" : "reject_once"))?.optionId ?? null;
}
