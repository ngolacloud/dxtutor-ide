/* ═══════════ Co-Dev — application ports (ADR-0002, Phase 3) ═══════════
   The use cases in this folder (`run-mission`, `tool-executor`, `live-chat`)
   depend ONLY on `domain/` and on the interfaces declared here. They never
   touch the DOM, `window`, Tauri or the legacy bridge — those are supplied, at
   composition time (`../index.ts`), by adapters over `infrastructure/
   legacy-bridge.ts` (for workspace/terminal/scm/…) and over `ui/chat-view.ts`
   (for the presenter and the approval gate).

   This is what makes the engine testable with fakes: give a fake `Workspace`,
   a fake `ChatPresenter` and a fake `ApprovalGate` and the mission runs with
   no browser. The dependency rule points inward: ports import `domain/`, never
   the other way round.

   `throw STOP` becomes `AbortSignal`: every long-running use case receives a
   `signal`; `beat()` and the live sampler observe `signal.aborted`. (The gate
   cancellation and the thrown STOP sentinel stay as they are because the same
   low-level helpers — `window.doTool`/`ask`/`beat`/`runState` — are shared with
   `features/board.ts`, a separate feature not covered by this ADR; see
   `../index.ts`.) */

import type { DictationMissing } from "../domain/dictation";
import type { ResumedIssue } from "../domain/agent-map";
import type { DebugStep } from "../domain/debug-steps";
import type { TurnDiffInfo, TurnFileDiff } from "../domain/turn-diff";
import type {
  Mode,
  FileEntry,
} from "../domain/types";
import type { VerifyCommand, VerifyKind } from "../domain/project-commands";
import type { ReplyLanguage } from "../domain/reply-language";
import type { AgentQuestion, AnsweredQuestion, AskedQuestion, QuestionAnswers } from "../domain/question";
import type { CodevCopy } from "./messages";
import type { AgentEvent, AgentOrigin, ApprovalRequest, Checkpoint, ExtensionsStatus, HistoryItem, Permissions, SessionSummary, Todo, TrustAsk, TrustKind } from "../domain/agent-events";
import type { LinesCheck, PlanPlace } from "../domain/plan-order";
import type { LiveSession, SubagentStep } from "../domain/agent-map";
import type { BacklogProposal } from "../domain/backlog";
import type { FetchedPlugin, PluginList } from "../domain/plugins";

/** H5c: an image attached to a message — its name and bytes in base64 (the backend reads the type and checks the size). */
export interface AgentImage {
  name: string;
  data: string;
}

/* ───────── infrastructure-shaped values the use cases pass around ───────── */

/** A provider card as the council/live-chat read it (colour, name, on-state). */
export interface ProviderInfo {
  name: string;
  model: string;
  on: boolean;
  col: string;
  ep: string;
  local?: boolean;
}

/** One running tool call, as the agent constructs it (richer than the domain's
 *  `ToolCall`, which only carries what the policy needs). */
export interface RuntimeTool {
  t: "read" | "edit" | "run";
  p?: string;
  cmd?: string;
  make?: (old: string) => string;
  content?: string;
}

/* ───────── opaque DOM handles (tokens the use cases pass back to the view) ─────────
   The use cases never read or build markup off these; they only hold them and
   hand them back to presenter methods. Concretely they are elements, but the
   application layer treats them as opaque. */
export type ToolHost = unknown;
export type ToolRef = unknown;
export type CardRef = { readonly tools: ToolHost; readonly body: ToolHost };

export interface Workspace {
  files(): Record<string, FileEntry>;
  write(path: string, content: string): void;
  diffStat(old: string | null, nw: string): { add: number; del: number };
  shortPath(p: string): string;
  normalizePath(p: string): string;
  openDiff(p: string, a: string, b: string, label: string): void;
  openTab(tab: { id: string; title?: string; kind?: string; path?: string }, activate?: boolean): void;
  root(): string;
}

/** Resultado de um comando corrido a sério (desktop com pasta real). */
export interface RealRun {
  ok: boolean;
  code: number | null;
  sum: string;
  /** exit code + caudas de stdout/stderr, para devolver ao modelo */
  out: string;
}

export interface Terminal {
  /** Terminal simulado do protótipo (sem pasta real). */
  exec(cmd: string): { ok: boolean; sum?: string } | undefined;
  /** Execução real quando há pasta aberta no desktop; `null` no protótipo. Opcional
   *  para os fakes dos testes que não a exercitam. */
  realRun?(): ((cmd: string) => Promise<RealRun>) | null;
}

/** Comandos de verificação do projecto aberto (detectados por `domain/project-commands`). */
export interface Verify {
  /** Há pasta real aberta (os comandos detectados substituem o `cargo test` do exemplo). */
  real(): boolean;
  command(kind: VerifyKind): VerifyCommand | null;
}

export interface ProviderGateway {
  providers(): Record<string, ProviderInfo>;
  connected(): string[];
  activeProvider(): string;
  provFor(role: string): string;
  trackUsage(key: string, tok: number): void;
  speakerLabel(role: string): string;
  agentSys(): string;
  activeAgentName(): string;
  isDesktop(): boolean;
  sample(): Sampler | null;
}

/** The passage of time, as the engine sees it: `now()` for durations and
 *  `beat(ms, signal)` for the paced waits between tool calls. `beat` observes
 *  `signal.aborted` (the AbortSignal path) and the shared `RUN.stop`/pause
 *  state; it throws the STOP sentinel to unwind a stopped run. */
export interface Clock {
  now(): number;
  beat(ms: number, signal: AbortSignal): Promise<void>;
}

/** Everything a live-chat tool needs to delegate edits to an isolated worktree. */
export interface Harness {
  check(path: string): void;
  cmd(cmd: string): void;
  delegate(): ((writes: [string, string][]) => Promise<{ status: string; patch?: string; error?: string }>) | undefined;
}

export interface Notifier {
  log(tag: string, msg: string): void;
  note(msg: string): void;
  toast(msg: string): void;
}

/* ───────── live sampler (Claude ao vivo) ───────── */
export interface SampleMsg {
  role: string;
  content?: unknown;
}
export interface SampleOpts {
  tools?: unknown[];
  signal?: AbortSignal | null;
  onText?: (x: { text: string }) => void;
  cache?: boolean;
}
export interface SampleResult {
  text?: string;
  [k: string]: unknown;
}
export type Sampler = (input: string | SampleMsg[], o?: SampleOpts) => Promise<SampleResult>;

/* ───────── chat / live-chat state ───────── */
export interface ChatStore {
  messages(): { role: string; content: string }[];
  activeTabPath(): string | null;
}

/* ═══════════ presentation ports ═══════════
   The view owns every byte of HTML and all DOM/run-control side-effects. Each
   method mirrors a chunk that was inline in the old engine; the use cases call
   them with plain data and hold the returned handles. */

export interface ChatPresenter {
  /* general transcript + run control */
  scrollMsgs(): void;
  userMessage(text: string): void;
  beginRun(label: string): void;
  endRun(): void;
  startAbort(): AbortSignal;
  trackFile(path: string): void;
  phase(n: number, label: string): void;
  revealTerminal(): void;
  /** The shared stop sentinel (`STOP` of features/codev.ts); thrown to unwind a run the human
   *  stopped. Shared with `features/board.ts`, so it stays a value rather than an
   *  `AbortError`. */
  stopValue(): unknown;

  /* tool lines */
  toolLine(host: ToolHost, name: string, arg: unknown): ToolRef;
  toolOk(ref: ToolRef): void;
  toolNoChange(host: ToolHost, shortPath: string): void;
  toolEdit(host: ToolHost, o: { create: boolean; shortPath: string; add: number; del: number; onDiff: () => void }): ToolRef;
  toolRun(host: ToolHost, cmd: string): ToolRef;
  /** `quiet`: an error the agent gets back to correct itself (a bad input, a stale read, a rule's refusal) — shown
   *  discreetly, folded to one line, as it asks nothing of the human. */
  toolRunResult(ref: ToolRef, ok: boolean, sum: string, opts?: { quiet?: boolean }): void;

  /* live chat */
  providerOff(name: string): void;
  providerNeedsDesktop(name: string, ep: string): void;
  liveUnavailable(): void;
  thinking(speaker: string): CardRef;
  /** ADR-0010 C2: quem responde, dito depois de a sessão abrir (a pessoa pode ter escolhido outro ao começar) */
  speaks?(ref: CardRef, speaker: string): void;
  assistantText(ref: CardRef, text: string): void;
  liveError(ref: CardRef, aborted: boolean, code: string | undefined, msg: string): void;
  refreshCtx(): void;
  /* agente v2 (ADR-0003, F4) — opcionais para os fakes dos testes antigos */
  /** Resumo do raciocínio do modelo (thinking `summarized`), discreto, no cartão. */
  agentReasoning?(ref: CardRef, text: string): void;
  /** Nota no rodapé do cartão: uso/custo, fallback, repetição, fim anormal. */
  agentNote?(ref: CardRef, key: string, text: string): void;
  /** RF-G06: the question the agent stopped on, shown apart (the answer is the human's next message). */
  /** `onAnswer`: what was answered in the card, before it goes as that message (ADR-0024 N4). */
  agentQuestion?(ref: CardRef, q: AgentQuestion, onAnswer?: (said: AnsweredQuestion[]) => void): void;
  /** O pedido de permissão como pergunta, com o que vai acontecer por inteiro (`body`); `careful`: o piso de
   *  segurança do Co-Dev pede atenção. A linha da ferramenta volta ao normal quando a pessoa decide. */
  toolAsk?(ref: ToolRef, ask: { title: string; body: string; code: boolean; careful?: string }): void;
  /** Porque é que uma chamada pede aprovação (`dangerous`: piso de segurança). */
  toolReason?(ref: ToolRef, reason: string, dangerous: boolean): void;
  /** What a sub-agent (`task`) is doing now: one line under its card, replaced on every step. */
  toolProgress?(ref: ToolRef, text: string, done: boolean): void;
  /** A lista de tarefas do agente (substitui a anterior no cartão). */
  agentTodos?(ref: CardRef, todos: Todo[]): void;
  /** O plano proposto (markdown), dentro do pedido de aprovação. */
  agentPlan?(ref: ToolRef, markdown: string): void;
  /** Botão «ver diff» numa linha de ferramenta. */
  toolDiffLink?(ref: ToolRef, onDiff: () => void): void;
  /** The report of a turn (HARNESS-07), built from its events: a collapsible block. */
  agentReport?(ref: CardRef, title: string, markdown: string): void;
  /** `/backlog`/`/project`: the backlog or the Project plan Co-Dev proposed, with what the human can do with it. */
  backlogProposal?(ref: CardRef, proposal: BacklogProposal): void;
  /** Live hunks waiting for a decision (RF-CODEV-STREAM): a bar on the tool line with
   *  «accept all / reject all / open in the editor». `settle` replaces it with the outcome
   *  when the review ends (from the chat or from the editor). */
  /** RF-S01/S08 (F3.2/F3.3): Co-Dev started writing a block — «Writing `path` 40–52», a link that
   *  opens the file, and where the block falls in the approved plan. One line per tool call. */
  hunkWriting?(ref: CardRef, info: { path: string; start: number; end: number; place: PlanPlace; lines?: LinesCheck }, open: () => void): void;
  /** RF-G07: after Stop, the files the turn left changed — «keep» or «discard» (back to the turn's
   *  checkpoint). `settle` replaces the bar with the outcome. */
  stopReview?(ref: CardRef, info: { checkpoint: number; files: string[] }, on: { keep(): void; discard(): void }): { settle(label: string): void };
  /** Phase 3: «N files changed +A −R · Open diff» at the end of the turn's card. */
  turnDiff?(ref: CardRef, info: TurnDiffInfo, open: () => void, steps?: DebugStep[]): void;
  hunkReview?(
    ref: ToolRef,
    /** `outside`: RF-G08 — blocks of the call outside the lines the plan gave for the file (a warning, never a block).
     *  `violations`: RF-A03/A04 — the rules it breaks: «accept» stays off until the architect's override. */
    info: { path: string; count: number; reason: string; outside?: { n: number; planned: string }; violations?: string[]; where?: string },
    on: { acceptAll(): void; rejectAll(): void; open(): void; override?(): void },
  ): { settle(label: string): void; unblock?(adr: string): void };
}

/** The approval gate: the human say-so on edits, commands and plans. Backed by the transcript's `ask` (shared with board.ts), so its cancellation
 *  stays on the legacy `RUN.pend` path rather than taking a signal. */
export interface ApprovalGate {
  ask<T>(host: ToolHost, btns: Array<{ l: string; v: T; pri?: unknown; done?: string }>): Promise<T>;
  /** As perguntas de um agente a meio do turno, num cartão da conversa. `decide` entrega a resposta (`null`: saltou)
   *  e devolve o erro a mostrar, ou `null`. Acaba quando a resposta foi entregue; parar a execução rejeita. */
  questions?(ref: CardRef, form: QuestionForm, decide: (a: QuestionAnswers | null) => Promise<string | null>): Promise<void>;
}

/** As perguntas de um agente da conta da pessoa. */
export interface QuestionForm {
  who: string;
  message: string;
  questions: AskedQuestion[];
}

/* ───────── composed dependency bundles handed to the use cases ───────── */

export interface ToolDeps {
  /** Os textos para o humano na língua da interface (`./messages`); sem ela, os de antes (português). */
  copy?: CodevCopy;
  workspace: Workspace;
  terminal: Terminal;
  providers: ProviderGateway;
  notifier: Notifier;
  presenter: ChatPresenter;
  gate: ApprovalGate;
  clock: Clock;
  rules: import("../domain/policy").CommandRules;
  mode(): Mode;
  /** A edição escreve-se SEMPRE no editor, bloco a bloco (as propostas locais): o humano decide cada bloco quando o
   *  modo pede; senão (`auto`) os blocos aplicam-se à vista, como no Auto do agente v2 (W2, AUDIT-harness-2 F4). */
  proposals: {
    propose(path: string, content: string, reason: string, opts?: { auto?: boolean }): Promise<{ applied: number; rejected: number; total: number }>;
  };
}

/** O agente v2 em Rust (comandos `codev_agent_*` e os seus eventos). */
/** ADR-0017: what the agent v2 is missing (see `AgentGateway.missing`). */
export type AgentMissing = "browser" | "folder" | "provider" | "legacy";

export interface AgentGateway {
  /** Desktop, pasta real aberta, provedor com agente v2 e harness v2 ligado (o antigo fica
   *  atrás de uma flag). */
  available(): boolean;
  /** ADR-0017: why it is not available — `browser`, `folder` (no folder open), `provider` (no agent provider
   *  active), `legacy` (the old Co-Dev is on); `null` when it is. Optional: test fakes may leave it out. */
  missing?(): AgentMissing | null;
  /** RF-A03/A04: the architect's override of a change under review that breaks the rules. */
  override?(session: string, call: string, adr: string): Promise<void>;
  start(o: {
    root: string;
    /** `claude`/`codex`/`gemini`/`ollama` (F8). Numa retoma vale o gravado na sessão. */
    provider: string;
    model: string;
    effort: string;
    testCmd: string | null;
    lintCmd: string | null;
    mode: string;
    resume?: string | null;
    /** Live hunks: edits stream into the editor and are decided hunk by hunk. */
    reviewEdits?: boolean;
    /** The Project issue this conversation works on (accepted changes are linked to it). */
    issue?: string | null;
    /** An architecture session (toolset 9): only these carry `arch_propose`. */
    architecture?: boolean;
    /** A backlog session (toolset 11, `/backlog` and `/project`): only these carry `backlog_propose`/`project_propose`. */
    backlog?: boolean;
    /** A1 (toolset 22, `/debug`): a debugging session — only these carry the `debug` tool (the real debugger). */
    debug?: boolean;
    /** A2 (toolset 23, `/pricing`): a pricing session — only these carry the `pricing` tool. */
    pricing?: boolean;
    /** ADR-0022 (`/workflow`): only these carry the `workflow_propose` tool. */
    workflow?: boolean;
    /** H2: the project of the workspace the session works in (relative; `null`: the whole workspace). */
    project?: string | null;
    /** Multi Co-Dev (phase 3): the issue's session works in its worktree (the backend finds it). */
    worktree?: boolean;
    /** ADR-0010 G1: `/plano` — a conversa é do papel Planner (o motor dele escolhe-se à parte; o agente v2 ignora-o). */
    planning?: boolean;
  }): Promise<string>;
  /** Decides the hunks of a `hunk_review` (hunks without a decision count as rejected). */
  review(session: string, call: string, decisions: Array<{ hunk: string; accept: boolean; reason?: string }>): Promise<void>;
  /** As sessões gravadas do projecto. */
  sessions(root: string): Promise<SessionSummary[]>;
  /** O histórico simplificado de uma sessão aberta. */
  history(session: string): Promise<HistoryItem[]>;
  setPlan(session: string, on: boolean): Promise<void>;
  checkpoints(session: string): Promise<Checkpoint[]>;
  /** Why this session never has checkpoints, and what to use instead (`null` or absent: it can have them). */
  noRewind?(session: string): string | null;
  /** With `conversation`, the conversation goes back too («Rewind to here»). */
  rewind(session: string, checkpoint: number, conversation?: boolean): Promise<string>;
  /** Phase 3: one file of a turn's diff (from the turn's checkpoint to the tree its `turn_diff` named). */
  turnFile?(session: string, checkpoint: number, tree: string, path: string): Promise<TurnFileDiff>;
  /** The project's and the user's permission rules (`.dxtutor/permissions.json`). */
  permissions(root: string): Promise<Permissions>;
  savePermissions(root: string, rules: { allow: string[]; deny: string[] }): Promise<void>;
  extensions(root: string): Promise<ExtensionsStatus>;
  trust(root: string, kind: TrustKind, ask?: TrustAsk): Promise<void>;
  /** Signs in to a remote MCP server (OAuth, a human action: the browser opens; audited in the backend). */
  mcpSignIn?(root: string, server: string): Promise<void>;
  mcpSignOut?(root: string, server: string): Promise<void>;
  /** Approves the changed definition of an MCP tool (`hash`: the one the human reviewed). */
  mcpApproveTool?(root: string, server: string, tool: string, hash: string): Promise<void>;
  /** H7: the person's plugins (fetch for review, install what was reviewed, remove). */
  plugins?(): Promise<PluginList>;
  pluginFetch?(root: string, source: string, path: string | null, ref?: string | null): Promise<FetchedPlugin>;
  pluginInstall?(root: string, staging: string, fingerprint: string, reason: string | null): Promise<void>;
  pluginRemove?(root: string, name: string): Promise<boolean>;
  /** `origin`: the human request (RF-G01); `text: null` («try again») keeps the last one; `images` (H5c) go with the
   *  message. */
  send(session: string, text: string | null, origin?: AgentOrigin, images?: AgentImage[]): Promise<void>;
  approve(session: string, toolUseId: string, allow: boolean, reason?: string, remember?: boolean): Promise<boolean>;
  cancel(session: string): Promise<boolean>;
  /** H7: a message written while the turn runs enters it; `false`: no turn runs (send it as a turn of its own). */
  interject?(session: string, text: string): Promise<boolean>;
  setMode(session: string, mode: string): Promise<boolean>;
  /** Fase 3: com `keepWorktree`, a worktree da sessão fica (a mesma issue recomeça nela). */
  close(session: string, keepWorktree?: boolean): Promise<boolean>;
  /** Liga os três eventos do agente; devolve a função que os desliga. */
  subscribe(h: {
    event(session: string, e: AgentEvent): void;
    approval(session: string, r: ApprovalRequest): void;
    error(session: string, message: string): void;
    /** A step of a sub-agent of a `task` call (`{kind: "subagent", call, step}`). */
    subagent?(session: string, call: string, step: SubagentStep): void;
  }): Promise<() => void>;
}

/** A cache de um pedido do agente e o seu custo, para o `ctx` da barra de estado. */
export interface UsageDetail {
  cacheRead: number;
  cacheWrite: number;
  cost: number | null;
}

export interface AgentChatDeps {
  /** ADR-0022 W1: a issue em que ficou uma sessão retomada, como o backend a repôs (`null`: nenhuma). */
  resumed?(session: string): Promise<ResumedIssue | null>;
  /** Asks the human before something that cannot be undone from the chat (RF-G07: discarding a stopped turn). */
  confirm?(message: string): Promise<boolean>;
  /** Multi Co-Dev (fase 3): onde a sessão trabalha, quando não é a árvore principal («⎇ ramo · worktree»):
   *  a revisão de hunks di-lo. */
  where?(): string | null;
  /** Os textos para o humano na língua da interface (`./messages`); sem ela, os de antes (português). */
  copy?: CodevCopy;
  gateway: AgentGateway;
  presenter: ChatPresenter;
  gate: ApprovalGate;
  verify: Verify;
  workspace: Pick<Workspace, "root">;
  /** O agente escreve no disco: depois de cada turno a árvore do editor relê-o. */
  reloadFromDisk(): Promise<void>;
  /** O provedor activo (o seletor de modelo da conversa). */
  provider(): string;
  /** O esforço escolhido no compositor (só o Claude o usa). Por omissão `high`. */
  effort?(): string;
  model(): string;
  mode(): string;
  speaker(): string;
  /** ADR-0010 A2: the agent of the person's account the conversation runs on (`""`: the agent v2) — another one is
   *  another session. */
  engine?(): string;
  /** Segundos desde a época (relógio injectado para os testes). */
  nowSecs(): number;
  /** Abre um diff (antes/depois) numa tab do editor. */
  openDiff(path: string, before: string, after: string, label: string): void;
  /** O uso real de cada pedido do agente (tokens de entrada — com os de cache — e de saída):
   *  alimenta o contador de uso (custo das issues no Board) e o `ctx` (ADR-0006, R3c). O
   *  `detail` traz a parte lida e escrita da cache e o custo do pedido (`null` sem preço). */
  onUsage?(input: number, output: number, detail?: UsageDetail): void;
  /** Toolset 9: does a new session start as an architecture session (Studio open, or a first
   *  request about architecture)? Only those carry `arch_propose`. */
  architecture?(firstRequest: string): boolean;
  /** H2: the current project of the workspace (relative; `null`: the root or no workspace). */
  project?(): string | null;
  /** Live hunks in the editor (RF-CODEV-STREAM); absent → edits are approved per call. */
  hunks?: HunkSink;
  /** Saves what the editor has to disk before the agent reads it (autosave flush). */
  flush?(): Promise<void>;
  /** The Run view of the harness (A3): every event of the turn, and when a turn starts. */
  run?: { event(session: string, e: AgentEvent): void; turnStarted(): void };
  /** RF-P03: may this side approve the agent's proposals (PairCode: only the driver)? */
  canApprove?(): boolean;
  /** The Agent map: what this chat asked each session, and when a session closes. */
  agentMap?: AgentMapSink;
  /** ADR-0024 N4: what the person answered to this session's questions, before the turn that gets it starts (the project's
   *  brief keeps it); and when a turn starts and ends (the next phase is proposed between turns). */
  phases?: { answered(said: AnsweredQuestion[]): Promise<void>; started(): void; ended(): void };
  /** Phase 3: the panel beside the editor with a turn's diff (absent: the card has no «Open diff»). */
  turnDiff?: { open(session: string, info: TurnDiffInfo, steps?: DebugStep[]): void };
}

/** What the agent chat tells the Agent map (the events themselves it hears by itself). */
export interface AgentMapSink {
  turn(session: string, info: { request: string; model: string; issue: string | null }): void;
  closed(session: string): void;
}

/** The Agent map's view of the backend: the events of EVERY agent session (with the sub-agents'
 *  progress) and the sessions open now (`codev_agent_live`). */
export interface AgentMapGateway {
  available(): boolean;
  subscribe(h: {
    event(session: string, e: AgentEvent | null, sub: { call: string; step: SubagentStep } | null): void;
    error(session: string, message: string): void;
  }): Promise<() => void>;
  live(): Promise<LiveSession[]>;
}

/** Where the agent chat sends the hunk events of a turn. */
export interface HunkSink {
  event(session: string, e: AgentEvent): void;
  /** Accept or reject every open hunk of a call (the chat's review bar). */
  decideAll(call: string, accept: boolean): void;
  /** Shows a file's hunks in the editor. */
  open(path: string): void;
  /** Registers what to do when a call's review ends (to settle the chat bar). */
  onSettled(call: string, f: (label: string) => void): void;
  /** RF-A03/A04: asks for the architect's override of a call that breaks the rules … */
  override?(call: string): Promise<boolean>;
  /** … and tells when it was granted (to unblock the chat bar). */
  onOverridden?(call: string, f: (adr: string) => void): void;
}

/** What the live-hunk use case needs from the world. */
export interface HunkReviewDeps {
  /** RF-E07: a hunk was applied to `path`; `before` is the file's text it replaced (Ctrl+Z). */
  applied?(path: string, before: string): void;
  /** RF-E08: a block was applied or Auto's validation ended — the recorded change sets may have changed. */
  recorded?(): void;
  /** Os textos para o humano na língua da interface (`./messages`); sem ela, os de antes (português). */
  copy?: CodevCopy;
  review(session: string, call: string, decisions: Array<{ hunk: string; accept: boolean; reason?: string }>): Promise<void>;
  /** RF-A03/A04: the architect's override of a call that breaks the rules (`codev_agent_override`). */
  override?(session: string, call: string, adr: string): Promise<void>;
  /** Asks the human for the accepted ADR that allows the deviation; `null` when cancelled. */
  askAdr?(violations: string): Promise<string | null>;
  flush(): Promise<void>;
  reloadFromDisk(): Promise<void>;
  editor: {
    /** The view of a file changed: redraw it if it is on screen. */
    repaint(path: string): void;
    /** Opens a file of the project (relative path) in the editor. */
    open(path: string): void;
    /** The relative path of the file on screen, or `null`. */
    current(): string | null;
    /** Scrolls so view line `line` (0-based) is visible. */
    reveal(line: number): void;
    /** Points at a block the human was taken to (it may have been on screen already). */
    mark?(hunk: string): void;
    /** Takes the human to the first of these blocks of a session drawn elsewhere (a worktree's tab); `false`: none. */
    elsewhere?(session: string, hunks: Array<{ id: string; path: string }>): boolean;
    /** W3 (F6): shows a proposed new file AS IT IS TYPED — it does not exist on disk (nor in the editor's
     *  files) until accepted, so it is a tab of its own, redrawn by `repaint(path)`. */
    openNew(path: string): void;
  };
  /** Runs `f` every `ms`; returns how to stop it. */
  every(ms: number, f: () => void): () => void;
  /** Characters per second of the typing (40 by default). */
  pace(): number;
  notify(msg: string): void;
  /** Stops the turn (Esc). */
  cancel(): void;
}
export interface LiveDeps {
  workspace: Workspace;
  providers: ProviderGateway;
  notifier: Notifier;
  presenter: ChatPresenter;
  harness: Harness;
  /** Opcional: sem ele (browser, sem pasta), o chat não oferece run_tests/design_lint (ADR-0006, R2d). */
  verify?: Verify;
  chat: ChatStore;
  modeLabel(): string;
  projectRules(): string;
  refresh(): void;
  tool: (t: RuntimeTool, host: ToolHost, role?: string, signal?: AbortSignal) => Promise<unknown>;
  /** A língua da interface: o modelo responde nela (`domain/reply-language`); sem ela, português. */
  replyLanguage?(): ReplyLanguage;
  /** Na app desktop sem pasta aberta: `true` — o modelo é avisado de que não há ficheiros (não «o workspace está
   *  vazio») e o `list_files` di-lo. Omisso (o browser, os testes antigos): o FS da página é o workspace. */
  noFolder?(): boolean;
  /** O texto que diz que outro fornecedor respondeu (o escolhido não pode: sem chave ou desligado). */
  answeredBy?(used: string, chosen: string): string;
  /** O que se mostra quando o fornecedor falha sem dizer porquê. */
  unknownError?(): string;
}


/* ───────── ditado local (whisper.cpp no backend) ───────── */
export interface DictationStatus {
  ready: boolean;
  binary: string | null;
  model: string | null;
  recorder: string | null;
  missing: DictationMissing[];
  recording: boolean;
  device: number | null;
  /** `macos`, `linux`, `windows`: os comandos de instalação são os desse sistema. */
  os: string;
}

/** Microfone → texto sem sair da máquina. `available()` é falso fora do desktop. */
export interface DictationPort {
  available(): boolean;
  status(): Promise<DictationStatus>;
  start(): Promise<void>;
  /** Pára e transcreve (`lang`: `pt`, `en`, … ou `auto`). */
  stop(lang: string): Promise<string>;
  cancel(): Promise<void>;
}

/** A parte desktop do Co-Dev (ADR-0004, U4h5), injectada pela app Tauri em `desktopPorts.codev`.
 *  Os membros são opcionais (preenchem-nos módulos desktop diferentes: os modelos reais e as
 *  demos) e cada um recebe a versão simulada (`virtual`). */
export interface CodevDesktop {
  /** a nota «desktop» por baixo do painel do agente */
  updateAgentUI?(virtual: () => void): void;
  /** «Test connection» contra o modelo real */
  testProv?(k: string, btn: HTMLElement, virtual: (k: string, btn: HTMLElement) => void): unknown;
  /** o endereço que a pessoa pôs num fornecedor («» = o de origem), para o backend o usar (só o do Ollama) */
  saveEndpoint?(k: string, ep: string): Promise<void>;
  /** estado de cada provedor (local / live / no key) */
  provState?(k: string, virtual: (k: string) => string): string;
  /** a página Settings com as chaves reais (providers.json) e as capacidades do backend */
  settings?(t: unknown, host: HTMLElement, virtual: (t: unknown, host: HTMLElement) => void): void;
}
