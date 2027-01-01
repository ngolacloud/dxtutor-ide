/* ═══════════ Co-Dev — domínio: um agente ACP como motor do painel (ADR-0010 A2) ═══════════
   O Co-Dev pode conversar com um agente de outro fabricante pela conta da pessoa (Agent Client Protocol), com a MESMA
   conversa, revisão de blocos e aprovações do agente v2. Aqui traduz-se o que o backend ACP emite (`acp://event`:
   `session/update` em bruto, os blocos já no formato do Co-Dev, os avisos e os pedidos de permissão) para os
   `AgentEvent`/`ApprovalRequest` que a conversa já sabe desenhar, e o fim do turno (o `stopReason` do `session/prompt`)
   para o `done`. Puro: sem DOM, sem Tauri. */

import type { AgentEvent, ApprovalRequest, SessionSummary, TurnOutcome } from "./agent-events";

/** As sessões do Co-Dev que correm num agente ACP: `codev-acp:<corrida>` (não se confundem com as
 *  do agente v2). */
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
  /** o comando tal como vai correr (com as linhas dele); o título do agente pode juntá-las numa só */
  command: string | null;
  /** para que é, nas palavras do agente */
  purpose: string;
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
  const input = isObj(tc.rawInput) ? tc.rawInput : {};
  const title = String(tc.title ?? tc.kind ?? "?");
  const name = `acp_${String(tc.kind ?? "other")}`;
  const typed = typeof input.command === "string" && input.command.trim() ? input.command : null;
  return {
    request,
    options,
    title,
    name,
    command: name === "acp_execute" ? typed ?? title : null,
    purpose: typeof input.description === "string" && input.description !== title ? input.description.trim() : "",
  };
}

/** O pedido de aprovação que a conversa mostra («Permitir» / «Recusar»): nunca «permitir sempre» — a regra que fica
 *  seria a do programa do agente, fora do dxtutor. */
export function acpApproval(p: AcpPermissionAsk, reason: string, asker?: string): ApprovalRequest {
  return {
    // só um comando leva o «$ …» do cartão; o resto diz o que o agente quer fazer
    call: { id: p.request, name: p.name, input: { description: p.title }, read_only: false, command: p.command },
    reason,
    dangerous: true,
    suggestedRule: null,
    ...(asker ? { asker } : {}),
  };
}

/** A opção que responde a «Permitir» / «Recusar»: a de uma vez, nunca a «sempre». Sem ela, `null` (o backend responde
 *  `cancelled`: recusar). */
export function acpOption(options: AcpPermissionAsk["options"], allow: boolean): string | null {
  return options.find((o) => o.kind === (allow ? "allow_once" : "reject_once"))?.optionId ?? null;
}

/** ADR-0010 A9: para que é uma conversa que leva ferramentas do dxtutor — os nomes que o backend conhece
 *  (`acp_tools::SCOPES`) — e a ferramenta de cada uma, dita no diálogo do arranque. */
export type AcpScope = "architecture" | "backlog" | "debug" | "pricing" | "workflow";
export const ACP_TOOLS: Record<AcpScope, string> = {
  architecture: "arch_propose",
  backlog: "backlog_propose, project_propose",
  debug: "debugger",
  pricing: "pricing",
  workflow: "workflow_propose",
};
export function acpScopes(o: { architecture?: boolean; backlog?: boolean; debug?: boolean; pricing?: boolean; workflow?: boolean }): AcpScope[] {
  return (Object.keys(ACP_TOOLS) as AcpScope[]).filter((k) => !!o[k]);
}
/** Os comandos que o dxtutor explica ao agente, mesmo que ele tenha um com o mesmo nome. */
export function acpOwnCommand(word: string | undefined, scopes: readonly AcpScope[]): boolean {
  const s = word === "project" ? "backlog" : word;
  return !!s && s !== "architecture" && (scopes as readonly string[]).includes(s);
}

/** O que o agente da conta tem de saber do dxtutor antes do 1.º pedido (2026-12-22): o programa dele não sabe que corre
 *  dentro de um IDE em que o código só muda pelo editor. Sem isto, o `claude-agent-acp` editava pela própria shell
 *  (`python3 -c`, `sed`, `cat >`) e nada chegava à revisão de blocos. Vai em inglês (é para o modelo, não para a pessoa)
 *  e só no 1.º turno: a sessão do agente guarda-o. */
export function acpIdeContext(root: string): string {
  return [
    "[dxtutor] You are running inside the dxtutor IDE, as the engine of its Co-Dev panel.",
    `- The folder open in the editor is ${root}: work there.`,
    "- Change files ONLY with your own file edit/write tool. dxtutor shows each edit to the person as blocks of lines in the editor, and only the blocks they accept reach the disk.",
    "- Never write or change files through the shell (`sed -i`, `cat >`, `echo >`, `tee`, `python -c`, heredocs, scripts that write files). Use the shell only to read, build and run tests; if a command writes project files, dxtutor puts them back and asks the person, so it only costs time.",
    "- Never add AI attribution to commits or pull requests (no `Co-Authored-By` trailer for an AI, no «Generated with…» line): the commits are the person's.",
    "- dxtutor's own knowledge is the MCP tool `ide` (server `dxtutor`): the project's specification, backlog, git and CI, read-only (its description lists the actions). Use it before guessing about the project.",
    "",
    "The person's request:",
  ].join("\n");
}

/** ADR-0010 A7: as conversas dos agentes da conta que se podem retomar (`agents_acp_sessions`), como as do agente v2. */
export function acpSaved(raw: unknown): SessionSummary[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isObj).flatMap((s) =>
    typeof s.id === "string" && acpSavedAgent(s.id) && typeof s.updated === "number"
      ? [{ id: s.id, title: String(s.title ?? "") || "…", messages: Number(s.messages) || 0, model: "", created: Number(s.created) || 0, updated: s.updated, agent: String(s.label ?? s.agent ?? "") }]
      : [],
  );
}
/** O agente de uma conversa guardada (`acp:<agente>:<sessão dele>`); `null`: é uma do agente v2. */
export const acpSavedAgent = (id: string | null | undefined): string | null => /^acp:([^:]+):./.exec(id ?? "")?.[1] ?? null;

/** A7: o dxtutor (não o agente) pergunta antes de correr uma verificação do projecto no fim do turno; A9: ou antes de uma
 *  ferramenta sua que o agente pediu (lançar o depurador): não é um comando, por isso não leva o «$ …». */
export function acpOwnCheck(p: AcpPermissionAsk, tool: string, reason: string): ApprovalRequest {
  if (tool !== "run_tests" && tool !== "lint")
    return { call: { id: p.request, name: tool, input: { description: p.title }, read_only: false, command: null }, reason, dangerous: false, suggestedRule: null };
  return { call: { id: p.request, name: tool, input: {}, read_only: false, command: p.title }, reason, dangerous: false, suggestedRule: null };
}

/** O modo plano num agente da conta: o programa dele não tem o `exit_plan`, por isso diz-se-lhe em cada pedido. A recusa
 *  das edições é do motor (`acp-engine.ts`), não desta instrução. Acaba na marca que separa o que a pessoa escreveu. */
export const ACP_PLAN_NOTE = [
  "[dxtutor] Plan mode is on. Investigate read-only: read and search as much as you need, but do not create, edit or delete files, and run no command that changes anything. dxtutor refuses every edit, and every command it cannot tell only reads, until the person approves the plan.",
  "Do not start the work. End your answer with the plan: the steps in order, the files each one touches, and how it will be verified. If something only the person can decide is missing, ask it.",
  "",
  "The person's request:",
].join("\n");

/** O pedido que segue quando a pessoa aprova o plano. */
export const ACP_PLAN_APPROVED = [
  "[dxtutor] The person approved the plan. Plan mode is off: you may edit files now.",
  "",
  "The person's request:",
  "Carry out the approved plan.",
].join("\n");

/** As ferramentas do agente que mudam ficheiros (o `kind` do ACP): recusadas no modo plano sem perguntar. */
export const acpChangesFiles = (name: string): boolean => ["acp_edit", "acp_delete", "acp_move"].includes(name);

/** O texto que vai ao agente: no 1.º turno, o contexto do IDE antes do pedido; no modo plano, a nota dele; depois, o
 *  pedido tal como veio. */
export function acpPromptText(root: string, text: string, first: boolean, planning = false): string {
  const q = planning ? `${ACP_PLAN_NOTE}\n${text}` : text;
  return first && root ? `${acpIdeContext(root)}\n${q}` : q;
}
