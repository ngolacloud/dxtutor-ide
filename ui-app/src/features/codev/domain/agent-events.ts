/* ═══════════ Co-Dev — domínio: o protocolo do agente v2 (ADR-0003, F4) ═══════════
   O que um turno do agente Rust (`tutor-agent`) emite, espelhando o serde de
   `AgentEvent`/`StreamEvent`/`TurnOutcome` e do `ApprovalRequest` do `codev_agent`.
   Puro: sem DOM, sem Tauri. Os payloads chegam do IPC como `unknown`; `parse*` estreita-os
   e devolve `null` para formas desconhecidas (o adaptador ignora-as em vez de rebentar). */

import { validTurnDiff, type TurnDiffInfo } from "./turn-diff";

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
  /** A parte de `cache_creation_input_tokens` escrita com TTL de 1 hora (custa 2× a entrada). */
  cache_creation_1h_input_tokens?: number;
  /** H7: searches of the web search server tool (each costs $0.01 on top of the tokens). */
  web_search_requests?: number;
}

export type StreamEvent =
  | { type: "message_start"; model: string }
  | { type: "block_start"; index: number; kind: { type: string; id?: string; name?: string } }
  | { type: "text_delta"; index: number; text: string }
  | { type: "thinking_delta"; index: number; text: string }
  | { type: "tool_input_delta"; index: number; partial_json: string }
  | { type: "block_stop"; index: number }
  | { type: "usage" }
  | { type: "ping" };

export type TurnOutcome =
  | { type: "done"; truncated: boolean }
  | { type: "refused"; details: { category?: string | null; explanation?: string } | null }
  | { type: "cancelled" }
  | { type: "iteration_limit" }
  | { type: "stuck"; tool: string; times: number };

/** RF-A03/A04: an architect's rule a change under review breaks (`tutor_agent::conformance::Violation`). */
export interface RuleViolation {
  rule: string;
  message: string;
  path: string;
  line?: number | null;
}

export type AgentEvent =
  | { kind: "stream"; event: StreamEvent }
  | { kind: "retrying"; attempt: number; reason: string }
  | { kind: "tool_start"; id: string; name: string; input: Record<string, unknown> }
  | { kind: "tool_result"; id: string; name: string; is_error: boolean; content: string }
  | { kind: "usage"; request: Usage; turn: Usage }
  | { kind: "served_by"; model: string }
  | { kind: "checkpoint"; id: number; label: string }
  | { kind: "notice"; text: string }
  /** The agent asked instead of choosing (`ask_human`, RF-G06): the human answers next. */
  | { kind: "question"; text: string; /** conjunto 27: as perguntas com as opções (`askedQuestions`) */ questions?: unknown }
  | { kind: "report"; title: string; markdown: string }
  /** Phase 3: what the turn changed (before `done`; never for a stopped turn — that is `stop_review`). */
  | ({ kind: "turn_diff" } & TurnDiffInfo)
  | HunkEvent
  | { kind: "done"; outcome: TurnOutcome };

/* ── live hunks (docs/v2/RF-CODEV-STREAM.md §3) ── */

export type HunkOp = "replace" | "insert" | "delete" | "create";
export interface LineRange {
  start: number;
  end: number;
}
export interface ValidationCheck {
  command: string;
  ok: boolean;
  summary: string;
  /** W1: files the check wrote, put back as they were (the validation never changes the project) */
  restored?: string[];
}
export type HunkEvent =
  | { kind: "hunk_start"; hunk: string; call: string; path: string; op: HunkOp; range: LineRange; base: string | null; old: string }
  | { kind: "hunk_chunk"; hunk: string; text: string }
  | { kind: "hunk_end"; hunk: string; text: string; lines: { added: number; removed: number } }
  | { kind: "hunk_review"; call: string; hunks: string[]; reason: string; why?: string; violations?: RuleViolation[] }
  /** `before`: the file's text before the block, when the writer already has it (local proposals write
   *  first); `null` = do not record it again for Ctrl+Z; absent = read it from the editor (the backend). */
  | { kind: "hunk_applied"; hunk: string; provisional: boolean; fingerprint: string; before?: string | null }
  | { kind: "hunk_rejected"; hunk: string; by: "human" | "rule" | "validation" | "cancel"; reason: string }
  | { kind: "hunk_stale"; hunk: string; path: string }
  | { kind: "validation"; status: "running" | "passed" | "repairing" | "failed" | "skipped"; checks: ValidationCheck[]; baseline: ValidationCheck[]; /** the final check of changes the person accepted: nothing is undone */ accepted?: boolean }
  /** RF-G07: the human stopped the turn and it left these files changed (keep, or back to `checkpoint`). */
  | { kind: "stop_review"; checkpoint: number; files: string[] };

export interface PendingCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  read_only: boolean;
  command: string | null;
}

export interface ApprovalRequest {
  call: PendingCall;
  reason: string;
  /** Piso de segurança: não há «permitir sempre». */
  dangerous: boolean;
  suggestedRule: string | null;
  /** Quem pede, quando não é o Co-Dev: um agente da conta da pessoa (o motivo já vem escrito por inteiro). */
  asker?: string;
}

/** O que um pedido de permissão quer fazer, para a pergunta do cartão. */
export type AskKind = "run" | "change" | "read" | "web" | "other";

export function askKind(name: string, command: string | null): AskKind {
  if (command) return "run";
  switch (name) {
    case "bash": case "run_tests": case "acp_execute":
      return "run";
    case "edit": case "write": case "acp_edit": case "acp_delete": case "acp_move":
      return "change";
    case "read": case "glob": case "grep": case "acp_read": case "acp_search":
      return "read";
    case "web_fetch": case "web_search": case "acp_fetch":
      return "web";
    default:
      return "other";
  }
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";

/** `{session, event}` do evento `codev-agent://event`. */
export function parseAgentEvent(payload: unknown): { session: string; event: AgentEvent } | null {
  if (!isObj(payload) || !str(payload.session) || !isObj(payload.event)) return null;
  const e = payload.event;
  const known = ["stream", "retrying", "tool_start", "tool_result", "usage", "served_by", "checkpoint", "notice", "question", "report", "done", "stop_review", "turn_diff"];
  if (str(e.kind) && HUNK_KINDS.includes(e.kind)) {
    return validHunkEvent(e) ? { session: payload.session, event: e as unknown as AgentEvent } : null;
  }
  if (!str(e.kind) || !known.includes(e.kind)) return null;
  if (e.kind === "stream" && !(isObj(e.event) && str(e.event.type))) return null;
  if ((e.kind === "tool_start" || e.kind === "tool_result") && !(str(e.id) && str(e.name))) return null;
  if (e.kind === "done" && !(isObj(e.outcome) && str(e.outcome.type))) return null;
  if (e.kind === "stop_review" && !(num(e.checkpoint) && Array.isArray(e.files) && e.files.every(str))) return null;
  if (e.kind === "turn_diff" && !validTurnDiff(e)) return null;
  return { session: payload.session, event: e as unknown as AgentEvent };
}

const HUNK_KINDS = ["hunk_start", "hunk_chunk", "hunk_end", "hunk_review", "hunk_applied", "hunk_rejected", "hunk_stale", "validation"];
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Checks the fields the overlay relies on, so a malformed event is dropped, not drawn. */
function validHunkEvent(e: Record<string, unknown>): boolean {
  switch (e.kind) {
    case "hunk_start":
      return (
        str(e.hunk) && str(e.call) && str(e.path) && str(e.old) &&
        ["replace", "insert", "delete", "create"].includes(e.op as string) &&
        isObj(e.range) && num(e.range.start) && num(e.range.end)
      );
    case "hunk_chunk":
    case "hunk_end":
      return str(e.hunk) && str(e.text);
    case "hunk_review":
      return str(e.call) && Array.isArray(e.hunks) && e.hunks.every(str) && str(e.reason);
    case "hunk_applied":
      return str(e.hunk) && typeof e.provisional === "boolean";
    case "hunk_rejected":
      return str(e.hunk) && ["human", "rule", "validation", "cancel"].includes(e.by as string) && str(e.reason);
    case "hunk_stale":
      return str(e.hunk) && str(e.path);
    case "validation":
      return ["running", "passed", "repairing", "failed", "skipped"].includes(e.status as string) && Array.isArray(e.checks) && Array.isArray(e.baseline);
    default:
      return false;
  }
}

/** `{session, request}` do evento `codev-agent://approval`. */
export function parseApproval(payload: unknown): { session: string; request: ApprovalRequest } | null {
  if (!isObj(payload) || !str(payload.session) || !isObj(payload.request)) return null;
  const r = payload.request;
  if (!isObj(r.call) || !str(r.call.id) || !str(r.call.name) || !str(r.reason)) return null;
  const input = isObj(r.call.input) ? r.call.input : {};
  return {
    session: payload.session,
    request: {
      call: {
        id: r.call.id,
        name: r.call.name,
        input,
        read_only: r.call.read_only === true,
        command: str(r.call.command) ? r.call.command : null,
      },
      reason: r.reason,
      dangerous: r.dangerous === true,
      suggestedRule: str(r.suggestedRule) ? r.suggestedRule : null,
    },
  };
}

/** Provedores com agente v2 (F8): o backend escolhe o adaptador — Anthropic para o Claude,
 *  Chat Completions OpenAI-compatível para Codex/OpenAI, Gemini e Ollama; o gateway da organização na API
 *  que ele fala (o modelo é uma rota dele; só existe no desktop, quando a política tem um gateway). */
export const AGENT_PROVIDERS: readonly string[] = ["claude", "codex", "gemini", "ollama", "gateway"];

export const isAgentProvider = (p: string): boolean => AGENT_PROVIDERS.includes(p);

/** Prefixo do erro de um modelo sem tool calling nativo (`codev_agent::NO_TOOLS_MARK`): a
 *  conversa recua para o protocolo de texto do harness antigo. */
export const NO_TOOLS_MARK = "[sem-ferramentas] ";

export const isNoToolsError = (e: string): boolean => e.startsWith(NO_TOOLS_MARK);

/** `{session, error}` do evento `codev-agent://error`. */
export function parseAgentError(payload: unknown, unknown = "erro desconhecido"): { session: string; error: string } | null {
  if (!isObj(payload) || !str(payload.session)) return null;
  return { session: payload.session, error: str(payload.error) ? payload.error : unknown };
}

const OWN_TOOLS = ["arch_propose", "backlog_propose", "project_propose", "debugger", "pricing", "workflow_propose"];
/** Rótulo curto de uma chamada para a linha de ferramenta: `$ cargo test`, `src/a.rs`, … */
export function describeCall(name: string, input: Record<string, unknown>, command?: string | null): string {
  const s = (k: string): string => (str(input[k]) ? (input[k] as string) : "");
  if (command) return "$ " + command;
  // ADR-0010 A9: one of dxtutor's tools an account agent asked for: the request says it in one line
  if (OWN_TOOLS.includes(name) && s("description")) return s("description");
  switch (name) {
    // a command the policy let through arrives without its preview: the card still says what runs
    case "bash":
      return s("command") ? "$ " + s("command") : "";
    // a sub-agent: its role (or the project's agent) and what it was asked, in a few words
    case "task": {
      const who = s("agent") || s("role");
      return (who ? who + " · " : "") + (s("description") || s("prompt").split("\n")[0].slice(0, 80));
    }
    case "read":
    case "edit":
    case "write":
      return s("path");
    case "glob":
      return s("pattern") + (s("path") ? ` · ${s("path")}` : "");
    case "grep":
      return `/${s("pattern")}/` + (s("glob") ? ` ${s("glob")}` : "") + (s("path") ? ` · ${s("path")}` : "");
    case "git_diff":
      return (input.staged === true ? "--staged " : "") + s("path");
    case "backlog_propose":
      return `${s("title")} → .dxtutor/backlog.json (${Array.isArray(input.issues) ? input.issues.length : 0} issues)`;
    case "workflow_propose":
      return Array.isArray(input.workflows) ? input.workflows.map((w) => (isObj(w) && str(w.name) ? w.name : "")).filter(Boolean).join(", ") : "";
    case "ide": {
      const a = input.args && typeof input.args === "object" ? (input.args as Record<string, unknown>) : {};
      // H4: the Platform/SRE/DevOps actions name a runbook step, an incident, a folder or a namespace
      const keys = ["key", "project", "filter", "sha", "path", "step", "id", "title", "severity", "kind", "dir", "env", "context", "namespace", "deployment"];
      const detail = keys.map((k) => (typeof a[k] === "string" || typeof a[k] === "number" ? String(a[k]) : "")).filter(Boolean).join(" ");
      return s("action") + (detail ? ` ${detail}` : "");
    }
    case "web_search":
    case "tool_search":
      return s("query");
    case "web_fetch":
      return s("url") + (typeof input.offset === "number" && input.offset > 0 ? ` @${input.offset}` : "");
    case "project_propose":
      return `${s("method") || "—"} · ${Array.isArray(input.sprints) ? input.sprints.length : 0} sprints`;
    default:
      // ADR-0010 A2: a tool of an agent of the person's account (ACP) — its own title says what it does
      return name.startsWith("acp_") ? s("description") || s("path") : "";
  }
}

/** As frases do resultado de uma ferramenta e do fim de um turno, na língua da interface (a composição dá-as). */
export type TurnTextKey =
  | "resultLines" | "resultMoreOne" | "resultMore" | "itemOne" | "itemMany" | "cutByTokens" | "modelRefused" | "modelRefusedWhy"
  | "cancelled" | "stepLimit" | "stuckTurn";
export type TurnCopy = (key: TurnTextKey, params?: Record<string, string | number>) => string;

/** A JSON answer said by its shape (`{ items, total }`, `3 itens`): its first line alone is a lone `{`. */
function jsonShape(content: string, say: TurnCopy): string | null {
  const t = content.trim();
  if (!/^[[{]/.test(t)) return null;
  let v: unknown;
  try {
    v = JSON.parse(t);
  } catch {
    return null;
  }
  if (Array.isArray(v)) return v.length === 1 ? say("itemOne") : say("itemMany", { n: v.length });
  if (!v || typeof v !== "object") return null;
  const keys = Object.keys(v);
  return keys.length ? `{ ${keys.slice(0, 4).join(", ")}${keys.length > 4 ? ", …" : ""} }` : "{}";
}

/** Uma linha de resumo do resultado de uma ferramenta (o detalhe fica no histórico). */
export function summarizeResult(content: string, say: TurnCopy, max = 140): string {
  const rows = content.split("\n").filter((l) => l.trim() !== "");
  const lines = rows.length;
  const shape = jsonShape(content, say);
  if (shape) return lines > 1 ? say("resultLines", { shape, n: lines }) : shape;
  const first = rows[0] ?? "";
  const head = first.length > max ? first.slice(0, max - 1) + "…" : first;
  return lines > 2 ? say("resultMore", { head, n: lines - 1 }) : lines > 1 ? say("resultMoreOne", { head }) : head;
}

/** Texto para o fim de um turno que não terminou normalmente (ou `null` se terminou). */
export function outcomeNotice(o: TurnOutcome, say: TurnCopy): string | null {
  switch (o.type) {
    case "done":
      return o.truncated ? say("cutByTokens") : null;
    case "refused":
      return o.details && o.details.category ? say("modelRefusedWhy", { category: o.details.category }) : say("modelRefused");
    case "cancelled":
      return say("cancelled");
    case "iteration_limit":
      return say("stepLimit");
    case "stuck":
      return say("stuckTurn", { tool: o.tool, n: o.times });
  }
}

/** Uma sessão gravada (espelho de `tutor_agent::session::SessionSummary`, camelCase). */
export interface SessionSummary {
  id: string;
  title: string;
  messages: number;
  model: string;
  created: number;
  updated: number;
  /** ADR-0010 A7: o agente da conta com quem foi a conversa (omisso: o agente v2) */
  agent?: string;
  /** ADR-0022 W1: a issue em que a conversa trabalhava (a chave que tinha) */
  issue?: string | null;
}

/** Uma entrada do histórico simplificado de uma sessão retomada. */
export interface HistoryItem {
  role: "user" | "assistant";
  text: string;
  tools: string[];
}

export function parseSessions(v: unknown): SessionSummary[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (s): s is SessionSummary =>
      isObj(s) &&
      str(s.id) &&
      str(s.title) &&
      typeof s.messages === "number" &&
      typeof s.updated === "number",
  );
}

export function parseHistory(v: unknown): HistoryItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((h) => isObj(h) && (h.role === "user" || h.role === "assistant") && str(h.text))
    .map((h) => {
      const o = h as Record<string, unknown>;
      return {
        role: o.role as "user" | "assistant",
        text: o.text as string,
        tools: Array.isArray(o.tools) ? (o.tools.filter(str) as string[]) : [],
      };
    });
}

/** Os textos do tempo relativo e da linha de uma sessão: quem chama dá os da língua da interface. */
export type WhenCopy = (key: "agoNow" | "agoMin" | "agoH" | "agoDay" | "agoDays" | "sessionLine", params?: Record<string, string | number>) => string;

/** Há quanto tempo: «agora», «há 5 min», «há 3 h», «há 2 dias». */
export function ago(thenSecs: number, nowSecs: number, copy: WhenCopy): string {
  const d = Math.max(0, nowSecs - thenSecs);
  if (d < 60) return copy("agoNow");
  if (d < 3600) return copy("agoMin", { n: Math.floor(d / 60) });
  if (d < 86400) return copy("agoH", { n: Math.floor(d / 3600) });
  const days = Math.floor(d / 86400);
  return copy(days === 1 ? "agoDay" : "agoDays", { n: days });
}

/** Rótulo de uma sessão na lista de retoma (texto simples). */
export function describeSession(s: SessionSummary, nowSecs: number, copy: WhenCopy): string {
  const t = s.title.length > 60 ? s.title.slice(0, 59) + "…" : s.title;
  return copy("sessionLine", { title: [...(s.issue ? [s.issue] : []), t, ...(s.agent ? [s.agent] : [])].join(" · "), when: ago(s.updated, nowSecs, copy), n: s.messages });
}

/** Uma tarefa da lista do agente (`todo_write`). */
export interface Todo {
  content: string;
  status: "pending" | "in_progress" | "completed";
}

/** A lista de tarefas a partir do input de um `todo_write` (entradas inválidas ignoradas). */
export function parseTodos(input: Record<string, unknown>): Todo[] {
  const a = input.todos;
  if (!Array.isArray(a)) return [];
  return a
    .filter((t) => isObj(t) && str(t.content))
    .map((t) => {
      const o = t as Record<string, unknown>;
      const st = o.status === "completed" || o.status === "in_progress" ? o.status : "pending";
      return { content: o.content as string, status: st };
    });
}

/** Um checkpoint de ficheiros (espelho de `codev_agent::CheckpointView`). */
export interface Checkpoint {
  id: number;
  label: string;
  created: number;
  /** A conversa também pode voltar a este ponto («Rewind to here»). */
  conversation: boolean;
}

export function parseCheckpoints(v: unknown): Checkpoint[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((c) => isObj(c) && typeof c.id === "number" && str(c.label) && typeof c.created === "number")
    .map((c) => {
      const o = c as Record<string, unknown>;
      return { id: o.id as number, label: o.label as string, created: o.created as number, conversation: o.conversation === true };
    });
}

/** As regras de permissões (espelho de `codev_agent::PermissionsView`). */
export interface Permissions {
  project: { allow: string[]; deny: string[] };
  /** The project's file is trusted as it is now: only then do its allow rules count. */
  projectTrusted: boolean;
  user: { allow: string[]; deny: string[] };
  /** The user's «Allow always» rules for this folder (kept beside the trust store, never in the repository). */
  folder: { allow: string[]; deny: string[] };
  projectFile: string;
  userFile: string | null;
  folderFile: string | null;
}

export function parsePermissions(v: unknown): Permissions {
  const o = isObj(v) ? v : {};
  const rules = (x: unknown) => {
    const r = isObj(x) ? x : {};
    const list = (a: unknown) => (Array.isArray(a) ? (a.filter(str) as string[]) : []);
    return { allow: list(r.allow), deny: list(r.deny) };
  };
  return {
    project: rules(o.project),
    projectTrusted: o.projectTrusted === true,
    user: rules(o.user),
    folder: rules(o.folder),
    projectFile: str(o.projectFile) ? o.projectFile : "",
    userFile: str(o.userFile) ? o.userFile : null,
    folderFile: str(o.folderFile) ? o.folderFile : null,
  };
}

/** O diff a mostrar num pedido de aprovação de edit/write (`null` para as outras ferramentas). */
export function callDiff(name: string, input: Record<string, unknown>): { path: string; before: string; after: string } | null {
  const s = (k: string): string => (str(input[k]) ? (input[k] as string) : "");
  if (name === "edit") return { path: s("path"), before: s("old_string"), after: s("new_string") };
  if (name === "write") return { path: s("path"), before: "", after: s("content") };
  return null;
}

/** Os ficheiros do projecto que só contam depois de o humano confiar neles (`codev_agent_trust`). */
export type TrustKind = "hooks" | "mcp" | "sandbox" | "llm" | "permissions" | `skill:${string}` | `command:${string}` | `agent:${string}`;

/** What the person decided when trusting (S1): the reason (the backend requires it when the integrity scan found
 *  something high) and the fingerprint of what they reviewed (a change since is refused). */
export interface TrustAsk {
  reason?: string;
  fingerprint?: string | null;
}

/** One finding of the integrity scan (mirror of `tutor_agent::integrity::Finding`). */
export interface IntegrityFinding {
  rule: string;
  category: "injection" | "secrets" | "network" | "destructive" | "obfuscation";
  severity: "high" | "medium";
  file: string;
  line: number;
  excerpt: string;
}

/** What the integrity scan found in one project skill, command, hooks or MCP config
 *  (mirror of `tutor_agent::integrity::Report`). `key` is what `codev_agent_trust` takes. */
export interface IntegrityReport {
  /** `plugin` (H7): the report of a plugin fetched for installing (never in the project's list) */
  kind: "skill" | "command" | "agent" | "hooks" | "mcp" | "plugin";
  name: string;
  key: string;
  fingerprint: string | null;
  files: string[];
  unread: string[];
  findings: IntegrityFinding[];
  blocking: boolean;
  trusted: boolean;
  /** a skill or command not given to the model until it is trusted */
  withheld: boolean;
}

/** O que o projecto define para o agente (espelho de `codev_agent::ExtensionsStatus`). */
export interface ExtensionsStatus {
  commands: Array<{ name: string; description: string }>;
  skills: Array<{ name: string; description: string }>;
  hooks: { present: boolean; trusted: boolean };
  mcp: { present: boolean; trusted: boolean };
  /** H1: `.dxtutor/sandbox.json` (what loosens the OS sandbox counts only when trusted). */
  sandbox: { present: boolean; trusted: boolean };
  /** `.dxtutor/llm.json`: the project's model-call policy (it may only tighten; its gateway URL counts only when
   *  trusted). Optional: an older backend does not send it. */
  llm?: { present: boolean; trusted: boolean };
  /** `.dxtutor/permissions.json`: its allow rules count only when trusted, its deny rules always. Optional: an
   *  older backend does not send it. */
  permissions?: { present: boolean; trusted: boolean };
  mcpServers: string[];
  /** Each MCP server with its transport, its sign-in state and the tools waiting for approval (an older
   *  backend does not send it: empty). */
  mcpDetails?: McpServerInfo[];
  /** S1: the integrity scan of each project skill, command, hooks and MCP config (an older backend: empty). */
  integrity?: IntegrityReport[];
}

/** How a server is signed in to (mirror of `tutor_agent::mcp::AuthState`). */
export type McpAuth = "none" | "header" | "signed_in" | "signed_out" | "needs_sign_in";

/** A tool's definition, as pinned or as the server now announces it. */
export interface McpToolDefinition {
  hash: string;
  description: string;
  inputSchema: unknown;
}

/** A tool whose definition changed (or that appeared) since it was pinned: held until the human approves. */
export interface McpPendingChange {
  tool: string;
  old: McpToolDefinition | null;
  new: McpToolDefinition;
}

/** One MCP server (mirror of `codev_mcp::McpServerInfo`). */
export interface McpServerInfo {
  name: string;
  transport: "stdio" | "http";
  url: string | null;
  auth: McpAuth;
  project: boolean;
  active: boolean;
  pending: McpPendingChange[];
}

const AUTHS: McpAuth[] = ["none", "header", "signed_in", "signed_out", "needs_sign_in"];

function parseToolDefinition(v: unknown): McpToolDefinition | null {
  if (!isObj(v) || !str(v.hash)) return null;
  return { hash: v.hash as string, description: str(v.description) ? (v.description as string) : "", inputSchema: v.inputSchema ?? null };
}

export function parseMcpServers(v: unknown): McpServerInfo[] {
  if (!Array.isArray(v)) return [];
  return v.filter((s) => isObj(s) && str(s.name)).map((s) => {
    const o = s as Record<string, unknown>;
    const pending = Array.isArray(o.pending)
      ? o.pending.flatMap((c) => {
          if (!isObj(c) || !str(c.tool)) return [];
          const now = parseToolDefinition(c.new);
          return now ? [{ tool: c.tool as string, old: parseToolDefinition(c.old), new: now }] : [];
        })
      : [];
    return {
      name: o.name as string,
      transport: o.transport === "http" ? "http" : "stdio",
      url: str(o.url) ? (o.url as string) : null,
      auth: AUTHS.includes(o.auth as McpAuth) ? (o.auth as McpAuth) : "none",
      project: o.project === true,
      active: o.active !== false,
      pending,
    };
  });
}

/** Whether a server has something for the human: a sign-in to do, or tool changes to review. */
export const mcpNeedsAttention = (s: McpServerInfo): boolean =>
  s.active && (s.pending.length > 0 || (s.transport === "http" && (s.auth === "needs_sign_in" || s.auth === "signed_out")));

const CATEGORIES: IntegrityFinding["category"][] = ["injection", "secrets", "network", "destructive", "obfuscation"];
const REPORT_KINDS: IntegrityReport["kind"][] = ["skill", "command", "agent", "hooks", "mcp", "plugin"];

export function parseIntegrity(v: unknown): IntegrityReport[] {
  if (!Array.isArray(v)) return [];
  const strs = (a: unknown): string[] => (Array.isArray(a) ? (a.filter(str) as string[]) : []);
  return v.flatMap((r) => {
    if (!isObj(r) || !str(r.key) || !str(r.name) || !REPORT_KINDS.includes(r.kind as IntegrityReport["kind"])) return [];
    const findings = Array.isArray(r.findings)
      ? r.findings.flatMap((f) => {
          if (!isObj(f) || !str(f.rule) || !str(f.file)) return [];
          return [{
            rule: f.rule as string,
            category: CATEGORIES.includes(f.category as IntegrityFinding["category"]) ? (f.category as IntegrityFinding["category"]) : "injection",
            // anything the UI does not know is shown as high: never «ok» by default
            severity: f.severity === "medium" ? ("medium" as const) : ("high" as const),
            file: f.file as string,
            line: typeof f.line === "number" ? f.line : 0,
            excerpt: str(f.excerpt) ? (f.excerpt as string) : "",
          }];
        })
      : [];
    return [{
      kind: r.kind as IntegrityReport["kind"],
      name: r.name as string,
      key: r.key as string,
      fingerprint: str(r.fingerprint) ? (r.fingerprint as string) : null,
      files: strs(r.files),
      unread: strs(r.unread),
      findings,
      blocking: r.blocking === true || findings.some((f) => f.severity === "high"),
      trusted: r.trusted === true,
      withheld: r.withheld === true,
    }];
  });
}

/** The trust kind of an integrity report (`hooks`/`mcp`, or the report's own key for a skill or command). */
export const integrityTrustKind = (r: IntegrityReport): TrustKind =>
  r.kind === "hooks" ? "hooks" : r.kind === "mcp" ? "mcp" : (r.key as TrustKind);

export function parseExtensions(v: unknown): ExtensionsStatus {
  const o = isObj(v) ? v : {};
  const list = (a: unknown) =>
    Array.isArray(a)
      ? a.filter((x) => isObj(x) && str(x.name)).map((x) => ({ name: (x as Record<string, unknown>).name as string, description: str((x as Record<string, unknown>).description) ? ((x as Record<string, unknown>).description as string) : "" }))
      : [];
  const ft = (x: unknown) => ({ present: isObj(x) && x.present === true, trusted: isObj(x) && x.trusted === true });
  return {
    commands: list(o.commands),
    skills: list(o.skills),
    hooks: ft(o.hooks),
    mcp: ft(o.mcp),
    sandbox: ft(o.sandbox),
    ...(isObj(o.llm) ? { llm: ft(o.llm) } : {}),
    ...(isObj(o.permissions) ? { permissions: ft(o.permissions) } : {}),
    mcpServers: Array.isArray(o.mcpServers) ? (o.mcpServers.filter(str) as string[]) : [],
    mcpDetails: parseMcpServers(o.mcpDetails),
    integrity: parseIntegrity(o.integrity),
  };
}

/** The human request a turn answers (RF-G01, docs/v2/RF-DELONIX-PLANO.md F1.1): without one the
 *  backend blocks the turn's actions («bloqueada: sem pedido»). Who asked is filled by the backend
 *  from the project's git user. `scope`: the files the request may change (RF-G03). */
export interface AgentOrigin {
  kind: "chat" | "editor" | "issue";
  issue?: string;
  scope?: string[];
}

/** The origin of a message typed in a conversation: the issue it was opened for, or the chat. */
export const originFor = (issueKey: string | null): AgentOrigin =>
  issueKey ? { kind: "issue", issue: issueKey } : { kind: "chat" };

