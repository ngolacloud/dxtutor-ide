/* ═════════ dxtutor IDE — adaptador tipado: agente Co-Dev v2 (ADR-0003, F4) ═════════
   Cliente dos comandos `codev_agent_*` (src-tauri/src/commands/codev_agent.rs) e dos três
   eventos que o turno emite. Os payloads dos eventos chegam como `unknown` e quem os
   consome (o adaptador da feature Co-Dev) estreita-os para o seu contrato — esta camada só
   sabe nomes de comandos, argumentos e eventos. Ver IPC-MATRIX.md §10b. */

import { invoke, listen } from "./core";
import { currentLocale } from "../../app/i18n";

export interface StartAgentArgs {
  root: string;
  /** `claude`/`codex`/`gemini`/`ollama` (F8). */
  provider?: string | null;
  model?: string | null;
  effort?: string | null;
  testCmd?: string | null;
  lintCmd?: string | null;
  mode?: string | null;
  /** Retomar a sessão gravada com este id. */
  resume?: string | null;
  /** Hunks ao vivo (docs/v2/RF-CODEV-STREAM.md): edições revistas hunk a hunk no editor. */
  reviewEdits?: boolean;
  /** A issue do Project em que esta conversa trabalha (as alterações aceites ficam ligadas a ela). */
  issue?: string | null;
  /** A língua em que o Co-Dev responde (`en`/`ptAO`); por omissão, a da interface. Fica gravada com a sessão. */
  language?: string | null;
  /** Sessão de arquitectura (conjunto 9): só estas levam a ferramenta `arch_propose`. Fica gravada com a sessão. */
  architecture?: boolean;
  /** Sessão de backlog (conjunto 11, `/backlog` e `/project`): só estas levam `backlog_propose` e
   *  `project_propose`. Fica gravada com a sessão. */
  backlog?: boolean;
  /** A1 (toolset 22): a debugging session (`/debug`): only these carry the `debug` tool (the real debugger). */
  debug?: boolean;
  /** A2 (toolset 23): a pricing session (`/pricing`): only these carry the `pricing` tool. */
  pricing?: boolean;
  /** ADR-0022: a conversation that draws the workflows (`/workflow`): only these carry `workflow_propose`. */
  workflow?: boolean;
  /** H2: the project of the workspace the session works in (relative; `null` or `"."`: the whole workspace). */
  project?: string | null;
  /** Multi Co-Dev (fase 3): a sessão da issue trabalha na worktree dela (o backend encontra-a; tem de existir). */
  worktree?: boolean;
  /** H7: Anthropic's web search server tool (only with the Claude provider). Saved with the session. */
  webSearch?: boolean;
  /** H7: a long-context conversation (Claude with a 1M model only; the backend decides and records it). */
  longContext?: boolean;
  /** The read-only sub-agents on the provider's light model (the backend decides and records it). */
  lightSubagents?: boolean;
  /** Cost and performance settings the person chose (`tutor_agent::session::Tuning`). Saved with the session. */
  tuning?: object;
}

/** Abre uma sessão; devolve o id. Falha se faltar a chave do provedor ou a pasta não existir. */
export const startAgent = (a: StartAgentArgs): Promise<string> =>
  invoke<string>("codev_agent_start", {
    root: a.root,
    model: a.model ?? null,
    effort: a.effort ?? null,
    testCmd: a.testCmd ?? null,
    lintCmd: a.lintCmd ?? null,
    mode: a.mode ?? null,
    resume: a.resume ?? null,
    provider: a.provider ?? null,
    reviewEdits: a.reviewEdits ?? false,
    issue: a.issue ?? null,
    language: a.language ?? currentLocale(),
    architecture: a.architecture ?? false,
    backlog: a.backlog ?? false,
    project: a.project ?? null,
    ...(a.debug ? { debug: true } : {}),
    ...(a.pricing ? { pricing: true } : {}),
    ...(a.workflow ? { workflow: true } : {}),
    ...(a.worktree ? { worktree: true } : {}),
    ...(a.webSearch ? { webSearch: true } : {}),
    ...(a.longContext ? { longContext: true } : {}),
    ...(a.lightSubagents ? { lightSubagents: true } : {}),
    ...(a.tuning ? { tuning: a.tuning } : {}),
  });

/** As sessões gravadas do projecto (mais recentes primeiro) — `Vec<SessionSummary>`. */
export const listAgentSessions = (root: string): Promise<unknown> => invoke<unknown>("codev_agent_sessions", { root });

/** As sessões abertas nesta execução da app (o mapa de agentes) — `Vec<LiveSession>`. */
export const liveAgentSessions = (): Promise<unknown> => invoke<unknown>("codev_agent_live");

/** O histórico simplificado de uma sessão aberta — `Vec<HistoryItem>`. */
export const agentHistory = (sessionId: string): Promise<unknown> => invoke<unknown>("codev_agent_history", { sessionId });

/** Envia uma mensagem (`text: null` repete a partir do histórico). Responde por eventos. */
/** `origin`: the human request the turn answers (`{kind, issue?, scope?}`, RF-G01). */
/** `images` (H5c): the images attached to the message, in base64 (the backend checks each). */
export const sendAgent = (
  sessionId: string,
  text: string | null,
  origin?: { kind: string; issue?: string; scope?: string[] },
  images?: Array<{ name: string; data: string }>,
): Promise<void> => invoke<void>("codev_agent_send", { sessionId, text, origin: origin ?? null, images: images?.length ? images : null });

/** `driver`: who drives a PairCode session when the human decides (RF-P04; `null` outside one). */
export const approveAgent = (sessionId: string, toolUseId: string, allow: boolean, reason?: string, remember?: boolean, driver?: string | null): Promise<boolean> =>
  invoke<boolean>("codev_agent_approve", { sessionId, toolUseId, allow, reason: reason ?? null, remember: remember ?? false, driver: driver ?? null });

/** Uma decisão de um `hunk_review`. */
export interface HunkDecision {
  hunk: string;
  accept: boolean;
  reason?: string;
}

/** Decide os hunks de um `hunk_review`; hunks sem decisão contam como recusados. */
export const reviewAgentHunks = (sessionId: string, call: string, decisions: HunkDecision[], driver?: string | null): Promise<void> =>
  invoke<void>("codev_agent_review", { sessionId, call, decisions, driver: driver ?? null });

/** RF-A03/A04: the architect's override of a change under review that breaks the rules (an accepted ADR). */
export const overrideAgentViolation = (sessionId: string, call: string, adr: string): Promise<void> =>
  invoke<void>("codev_agent_override", { sessionId, call, adr });

/** H7: a mensagem escrita com o turno a correr entra nele; `false`: nenhum turno corre. */
export const interjectAgent = (sessionId: string, text: string): Promise<boolean> => invoke<boolean>("codev_agent_interject", { sessionId, text });
export const cancelAgent = (sessionId: string): Promise<boolean> => invoke<boolean>("codev_agent_cancel", { sessionId });

export const setAgentMode = (sessionId: string, mode: string): Promise<boolean> =>
  invoke<boolean>("codev_agent_set_mode", { sessionId, mode });

export const closeAgent = (sessionId: string, keepWorktree?: boolean): Promise<boolean> =>
  invoke<boolean>("codev_agent_close", keepWorktree ? { sessionId, keepWorktree: true } : { sessionId });

/** `codev-agent://event` `{session, event}` — eventos do loop. */
export const onAgentEvent = (h: (payload: unknown) => void): Promise<() => void> => listen("codev-agent://event", h);
/** `codev-agent://approval` `{session, request}` — uma chamada à espera de decisão. */
export const onAgentApproval = (h: (payload: unknown) => void): Promise<() => void> => listen("codev-agent://approval", h);
/** `codev-agent://error` `{session, error}` — o turno falhou. */
export const onAgentError = (h: (payload: unknown) => void): Promise<() => void> => listen("codev-agent://error", h);

/** Liga/desliga o modo plano (só leitura até o plano ser aprovado). */
export const setAgentPlan = (sessionId: string, on: boolean): Promise<void> => invoke<void>("codev_agent_set_plan", { sessionId, on });

/** Os checkpoints de ficheiros da sessão — `Vec<Checkpoint>`. */
export const listAgentCheckpoints = (sessionId: string): Promise<unknown> => invoke<unknown>("codev_agent_checkpoints", { sessionId });

/** Repõe os ficheiros como estavam no checkpoint; com `conversation`, a conversa volta também
 *  («Rewind to here»). Devolve o resumo. */
export const rewindAgent = (sessionId: string, checkpoint: number, conversation = false): Promise<string> =>
  invoke<string>("codev_agent_rewind", { sessionId, checkpoint, conversation });
/** Phase 3: one file of a turn's diff — `FileDiff` (the patch and both versions). */
export const agentTurnFile = (sessionId: string, checkpoint: number, tree: string, path: string): Promise<unknown> =>
  invoke<unknown>("codev_agent_turn_file", { sessionId, checkpoint, tree, path });
/** ADR-0010 A2e: what the ACP turn that just ended changed — `TurnDiff`, or `null` (given once). */
export const acpTurnDiff = (run: string): Promise<unknown> => invoke<unknown>("agents_acp_turn_diff", { run });
/** ADR-0010 A2e: one file of an ACP turn's diff — `FileDiff`. */
export const acpTurnFile = (run: string, checkpoint: number, tree: string, path: string): Promise<unknown> =>
  invoke<unknown>("agents_acp_turn_file", { run, checkpoint, tree, path });

/** As regras de permissões do projecto e do utilizador — `PermissionsView`. */
export const agentPermissions = (root: string): Promise<unknown> => invoke<unknown>("codev_agent_permissions", { root });

/** Grava as regras do projecto (`.dxtutor/permissions.json`) e aplica-as às sessões abertas. */
export const saveAgentPermissions = (root: string, rules: { allow: string[]; deny: string[] }): Promise<void> =>
  invoke<void>("codev_agent_save_permissions", { root, rules });

/** O que o projecto define para o agente (comandos, skills, hooks, MCP) — `ExtensionsStatus`. */
export const agentExtensions = (root: string): Promise<unknown> => invoke<unknown>("codev_agent_extensions", { root });

/** Confia nos hooks (`"hooks"`), nos servidores MCP (`"mcp"`), … ou numa skill/comando do projecto (`"skill:<pasta>"`,
 *  `"command:<nome>"`), tal como estão. `ask`: o motivo (obrigatório com um achado alto da análise de integridade) e a
 *  impressão do que a pessoa reviu. */
export const trustAgentFile = (root: string, kind: string, ask?: { reason?: string; fingerprint?: string | null }): Promise<void> =>
  invoke<void>("codev_agent_trust", { root, kind, ask: ask ? { reason: ask.reason ?? null, fingerprint: ask.fingerprint ?? null } : null });

/** Signs in to a remote MCP server (OAuth through the browser; the tokens stay in the OS keychain). */
export const mcpSignIn = (root: string, server: string): Promise<unknown> => invoke<unknown>("codev_mcp_sign_in", { root, server });

/** Signs out of a remote MCP server (its tokens leave the keychain). */
export const mcpSignOut = (root: string, server: string): Promise<void> => invoke<void>("codev_mcp_sign_out", { root, server });

/** Approves the changed definition of an MCP tool — the one reviewed (`hash`). */
export const mcpApproveTool = (root: string, server: string, tool: string, hash: string): Promise<void> =>
  invoke<void>("codev_mcp_approve_tool", { root, server, tool, hash });

/** H7: the person's plugins, as installed (`{dir, plugins}`). */
export const listPlugins = (): Promise<unknown> => invoke<unknown>("codev_plugins");

/** H7: fetches a plugin (`owner/repo` or an https:// git URL; `path` = its folder, `gitRef` = a branch or tag) for review. */
export const fetchPlugin = (root: string, source: string, path: string | null, gitRef: string | null = null): Promise<unknown> =>
  invoke<unknown>("codev_plugin_fetch", { root, source, path, gitRef });

/** H7: installs a fetched plugin — the files reviewed (`fingerprint`); `reason` with a high finding. */
export const installPlugin = (root: string, staging: string, fingerprint: string, reason: string | null): Promise<unknown> =>
  invoke<unknown>("codev_plugin_install", { root, staging, fingerprint, reason });

/** H7: removes an installed plugin. */
export const removePlugin = (root: string, name: string): Promise<boolean> => invoke<boolean>("codev_plugin_remove", { root, name });
/** H7: a form an MCP server opened in the middle of a call (`codev-agent://elicit`), and the person's answer. */
export const onAgentElicit = (h: (payload: unknown) => void): Promise<() => void> => listen("codev-agent://elicit", h);
export const replyAgentElicit = (root: string, request: string, action: "accept" | "decline" | "cancel", content?: Record<string, unknown>): Promise<boolean> =>
  invoke<boolean>("codev_agent_elicit_reply", { root, request, action, content: content ?? null });
