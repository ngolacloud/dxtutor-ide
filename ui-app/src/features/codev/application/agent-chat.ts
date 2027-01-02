/* ═══════════ Co-Dev — caso de uso: conversa com o agente v2 (ADR-0003, F4) ═══════════
   O loop vive no backend (`tutor-agent`, comandos `codev_agent_*`); aqui só se abre a
   sessão, se envia a mensagem e se traduz cada evento do turno para o presenter:
   texto em streaming, raciocínio resumido, linhas de ferramenta com o resultado real,
   pedidos de aprovação (com razão e «permitir sempre» quando a política o oferece) e o
   custo. Sem DOM, sem window, sem Tauri — tudo pelas portas (`AgentChatDeps`). */

import type { AgentChatDeps, AgentImage, CardRef, QuestionForm, ToolRef } from "./ports";
import { ptCopy, type CodevCopy } from "./messages";
import type { AgentEvent, ApprovalRequest, TrustKind } from "../domain/agent-events";
import { DEBUG_TOOL, debugCall, debugResult, type DebugStep } from "../domain/debug-steps";
import type { EngineReason } from "../domain/engine-reason";
import { ago, askKind, callDiff, describeCall, describeSession, isNoToolsError, originFor, outcomeNotice, parseTodos, summarizeResult } from "../domain/agent-events";
import { askedQuestions, questionParts, questionsOf, typedAnswer, type AnsweredQuestion, type AskedQuestion, type QuestionAnswers } from "../domain/question";
import type { BacklogProposal } from "../domain/backlog";
import { costUSD, formatUsage } from "../domain/pricing";
import { proseOnly } from "../domain/prose";
import { parseSteps, type PlanStep } from "../domain/run-state";
import { linesInPlan, placeInPlan, plannedLabel, plannedLines } from "../domain/plan-order";
import type { SubagentStep } from "../domain/agent-map";

/** O turno em curso: cartão, segmentos de texto (um por pedido ao modelo), ferramentas. */
interface Turn {
  card: CardRef;
  segments: string[];
  reasoning: string;
  tools: Map<string, ToolRef>;
  finish: () => void;
  /** O modelo não tem tool calling nativo: a mensagem vai pelo protocolo de texto. */
  noTools?: boolean;
  /** Live hunks: the file of each call that streams hunks. */
  hunkPaths: Map<string, string>;
  /** ADR-0020 L2: what the Co-Dev did in the F5 session in this turn. */
  debugSteps: DebugStep[];
  /** RF-G08: blocks of each call outside the lines the plan gave for their file */
  planOutside: Map<string, number>;
  /** What each sub-agent (`task` call) has done so far, for the line under its card. */
  subs: Map<string, SubProgress>;
}

/** A sub-agent's progress: its role, the tool it runs now, how many it called and the tokens it read and wrote. */
interface SubProgress {
  role: string;
  tool: string;
  calls: number;
  tokens: number;
}

/** Tokens as people read them: 950, 12k, 1.2M. */
function tokensLabel(n: number): string {
  return n < 1000 ? String(n) : n < 1_000_000 ? `${Math.round(n / 1000)}k` : `${(n / 1_000_000).toFixed(1)}M`;
}

/** One line for the validation of Auto's provisional changes. */
function validationNote(e: Extract<AgentEvent, { kind: "validation" }>, copy: CodevCopy): string {
  const note = validationStatus(e, copy);
  // W1: what a check wrote was put back — the Dev is told which files
  const restored = [...new Set([...e.baseline, ...e.checks].flatMap((c) => c.restored ?? []))];
  return restored.length ? note + " " + copy("validRestored", { files: restored.map((f) => "`" + f + "`").join(", ") }) : note;
}

const failedList = (checks: readonly { command: string; ok: boolean; summary: string }[]): string =>
  checks.filter((c) => !c.ok).map((c) => "`" + c.command + "` — " + c.summary).join("; ");

function validationStatus(e: Extract<AgentEvent, { kind: "validation" }>, copy: CodevCopy): string {
  const cmds = (e.checks.length ? e.checks : e.baseline).map((c) => "`" + c.command + "`").join(", ");
  if (e.accepted) {
    const list = failedList(e.checks);
    switch (e.status) {
      case "running":
      case "passed":
        return copy("checkPassed", { cmds });
      case "repairing":
        return copy("checkFixing", { list });
      case "failed":
        return copy("checkFailed", { list });
      case "skipped":
        return list ? copy("checkPartial", { list }) : copy("checkSkipped");
    }
  }
  switch (e.status) {
    case "running":
      return e.baseline.length ? copy("validRunning", { cmds }) : copy("validBaseline");
    case "passed":
      return copy("validPassed", { cmds });
    case "repairing":
      return copy("validRepairing", { list: failedList(e.checks) });
    case "failed":
      return copy("validFailed", { list: failedList(e.checks) });
    case "skipped":
      return copy("validSkipped");
  }
}

export function makeAgentChat(deps: AgentChatDeps) {
  const { gateway, presenter, gate } = deps;
  const copy = deps.copy ?? ptCopy;
  let session: string | null = null;
  /** `provedor|modelo` com que a sessão abriu: se o seletor mudar, abre-se outra. */
  let sessionKey: string | null = null;
  /** ADR-0017 D4: the folder the session works in — another folder opened (the Co-Dev's new project, or File › Open
   *  Folder) means another session there; the old one stays with its folder (`/retomar` there). */
  let sessionRoot: string | null = null;
  /** Provedor+modelo sem tool calling nativo (descoberto no 1.º pedido) → harness antigo. */
  const noTools = new Set<string>();
  const key = (): string => `${deps.provider()}|${deps.model()}${deps.engine ? `|${deps.engine()}` : ""}`;
  let turn: Turn | null = null;
  /** the messages sent so far: which `send` is the latest */
  let sends = 0;
  /* RF-S08 (F3.3): the plan `exit_plan` proposed in this session and the files written since it */
  let planSteps: PlanStep[] = [];
  let planTouched: string[] = [];
  /** The Project issue the session works on (set when the conversation starts from one). */
  let issueKey: string | null = null;
  /** H2: the project of the workspace the issue is in (the issue says it: the current one may be another). */
  let issueProject: string | null = null;
  /** F4: the issue's scope and prompt template version, sent with its origin (RF-G03/B04). */
  let issueExtra: { scope?: string[]; template?: string } = {};
  let inIssue = false;
  /** Toolset 11: this conversation is a backlog session (`/backlog`, `/project`): it carries their tools. */
  let backlogScope = false;
  /** A1 (toolset 22): this conversation is a debugging session (`/debug`): it carries the `debug` tool.
   *  A2 (toolset 23): a pricing session (`/pricing`): it carries the `pricing` tool. */
  let toolScope: "debug" | "pricing" | "workflow" | null = null;
  /** Multi Co-Dev (fase 3): a sessão desta issue trabalha na worktree dela (o backend resolve-a). */
  let inWorktree = false;
  /** O fecho da última sessão (o backend pode demorar: espera que o turno pare). */
  let closingNow: Promise<unknown> = Promise.resolve();
  let unsubscribe: (() => void) | null = null;

  // the chat keeps prose: long code blocks go to the editor, not the reply (RF-CODEV-STREAM §7)
  const text = (t: Turn): string => proseOnly(t.segments.filter((s) => s !== "").join("\n\n"), copy("codeInEditor"));

  const toolRef = (t: Turn, id: string, name: string, label: string): ToolRef => {
    let r = t.tools.get(id);
    if (!r) {
      r = presenter.toolLine(t.card.tools, name, label);
      t.tools.set(id, r);
    }
    return r;
  };

  function onEvent(s: string, e: AgentEvent): void {
    const t = turn;
    if (!t || s !== session) return;
    if (e.kind.startsWith("hunk_") || e.kind === "validation") deps.hunks?.event(s, e);
    deps.run?.event(s, e);
    switch (e.kind) {
      case "hunk_start": {
        const first = !t.hunkPaths.has(e.call);
        t.hunkPaths.set(e.call, e.path);
        // RF-G08: every block against the lines the plan gave for its file
        const lines = linesInPlan(planSteps, e.path, e.range.start, e.range.end);
        if (lines.kind === "out") t.planOutside.set(e.call, (t.planOutside.get(e.call) ?? 0) + 1);
        // RF-S01/S08: one «Writing path a–b» line per call, against the plan
        if (first) {
          const place = placeInPlan(planSteps, planTouched, e.path);
          if (!planTouched.includes(e.path)) planTouched.push(e.path);
          const sink = deps.hunks;
          presenter.hunkWriting?.(t.card, { path: e.path, start: e.range.start, end: e.range.end, place, lines }, () => sink?.open(e.path));
        }
        break;
      }
      case "hunk_review": {
        const path = t.hunkPaths.get(e.call) ?? "";
        const ref = toolRef(t, e.call, "edit", path);
        const reason = e.reason;
        presenter.toolReason?.(ref, reason, false);
        const sink = deps.hunks;
        if (sink && presenter.hunkReview) {
          const n = t.planOutside.get(e.call) ?? 0;
          const outside = n ? { n, planned: plannedLabel(plannedLines(planSteps, path)) } : undefined;
          const violations = e.violations?.length ? e.violations.map((v) => v.message) : undefined;
          const where = deps.where?.() ?? undefined;
          const bar = presenter.hunkReview(ref, { path, count: e.hunks.length, reason, outside, violations, ...(where ? { where } : {}) }, {
            acceptAll: () => sink.decideAll(e.call, true),
            rejectAll: () => sink.decideAll(e.call, false),
            open: () => sink.open(path),
            ...(violations && sink.override ? { override: () => { void sink.override?.(e.call); } } : {}),
          });
          sink.onSettled(e.call, (label) => bar.settle(label));
          if (violations) sink.onOverridden?.(e.call, (adr: string) => bar.unblock?.(adr));
        }
        break;
      }
      case "validation":
        presenter.agentNote?.(t.card, "validation", validationNote(e, copy));
        break;
      case "stop_review": {
        // RF-G07: keep what the stopped turn wrote, or go back to its checkpoint (the files only)
        const sess = s;
        const cp = e.checkpoint;
        if (!presenter.stopReview) break;
        const bar = presenter.stopReview(t.card, { checkpoint: cp, files: e.files }, {
          keep: () => bar.settle(copy("stopKept")),
          discard: () => {
            void (async () => {
              if (deps.confirm && !await deps.confirm(copy("stopDiscardConfirm", { n: e.files.length, id: cp }))) return;
              try {
                await gateway.rewind(sess, cp, false);
                await deps.reloadFromDisk();
                bar.settle(copy("stopDiscarded", { id: cp }));
              } catch (err: unknown) {
                presenter.agentNote?.(t.card, "notice", err instanceof Error ? err.message : String(err));
              }
            })();
          },
        });
        break;
      }
      case "report":
        presenter.agentReport?.(t.card, e.title, e.markdown);
        break;
      case "turn_diff": {
        // phase 3: what the turn changed, at the end of its card; the diff opens in the panel beside the editor
        const info = { checkpoint: e.checkpoint, tree: e.tree, files: e.files, more: e.more };
        const sess = s;
        const panel = deps.turnDiff;
        // ADR-0020 L2: with the steps of the debugger that led to it
        const steps = t.debugSteps;
        if (steps.length) presenter.turnDiff?.(t.card, info, () => panel?.open(sess, info, steps), steps);
        else presenter.turnDiff?.(t.card, info, () => panel?.open(sess, info));
        break;
      }
      case "stream": {
        const ev = e.event;
        if (ev.type === "message_start") t.segments.push("");
        else if (ev.type === "text_delta") {
          if (!t.segments.length) t.segments.push("");
          t.segments[t.segments.length - 1] += ev.text;
          presenter.assistantText(t.card, text(t));
        } else if (ev.type === "thinking_delta") {
          t.reasoning += ev.text;
          presenter.agentReasoning?.(t.card, t.reasoning);
        }
        break;
      }
      case "retrying":
        // o pedido vai ser repetido: o parcial deste pedido é descartado
        if (t.segments.length) t.segments[t.segments.length - 1] = "";
        presenter.assistantText(t.card, text(t) || "…");
        presenter.agentNote?.(t.card, "retry", copy("retrying", { reason: e.reason }));
        break;
      case "tool_start":
        if (e.name === "exit_plan") {
          planSteps = parseSteps(e.input.steps);
          planTouched = [];
        }
        if (e.name === DEBUG_TOOL) t.debugSteps = debugCall(t.debugSteps, e.id, e.input);
        if (e.name === "todo_write") presenter.agentTodos?.(t.card, parseTodos(e.input));
        else toolRef(t, e.id, e.name, describeCall(e.name, e.input));
        break;
      case "checkpoint":
        presenter.agentNote?.(t.card, "checkpoint", copy("checkpointSaved", { id: e.id }));
        break;
      case "notice":
        presenter.agentNote?.(t.card, "notice", e.text);
        break;
      case "question":
        // RF-G06: the agent stopped to ask; the answer is the human's next message
        {
          const q = { ...questionParts(e.text), questions: askedQuestions(e.questions) };
          const mine: NonNullable<typeof asked> = { questions: questionsOf(q), said: null };
          asked = mine;
          if (presenter.agentQuestion) presenter.agentQuestion(t.card, q, (said) => void (mine.said = said));
          else presenter.agentNote?.(t.card, "question", copy("questionNote", { text: e.text }));
        }
        break;
      case "tool_result":
        if (e.name === DEBUG_TOOL) t.debugSteps = debugResult(t.debugSteps, e.id, e.content, e.is_error);
        if (e.name === "task") subProgress(t, e.id, null, true);
        // an error goes back to the model, which corrects itself: kept whole but quiet, folded to one line (it asks
        // nothing of the human — a red ✖ on every slip read as a decision to take, 2026-12-22)
        // a call refused before it ran has no card yet: name it by the file its blocks were for
        if (e.name !== "todo_write") presenter.toolRunResult(toolRef(t, e.id, e.name, t.hunkPaths.get(e.id) ?? ""), !e.is_error, summarizeResult(e.content, copy, e.is_error ? 600 : 140), { quiet: e.is_error });
        break;
      case "usage":
        presenter.agentNote?.(t.card, "usage", formatUsage(deps.model(), e.turn, copy));
        deps.onUsage?.(e.request.input_tokens + e.request.cache_read_input_tokens + e.request.cache_creation_input_tokens, e.request.output_tokens, {
          cacheRead: e.request.cache_read_input_tokens,
          cacheWrite: e.request.cache_creation_input_tokens,
          cost: costUSD(deps.model(), e.request),
        });
        break;
      case "served_by":
        presenter.agentNote?.(t.card, "fallback", copy("servedBy", { model: e.model }));
        break;
      case "done": {
        if (!text(t)) presenter.assistantText(t.card, e.outcome.type === "done" ? copy("noText") : "");
        const n = outcomeNotice(e.outcome, copy);
        if (n) presenter.agentNote?.(t.card, "outcome", n);
        t.finish();
        break;
      }
    }
  }

  /** A sub-agent's step: the card of its `task` says what it does now (the AI never works out of sight). */
  function onSubagent(s: string, call: string, step: SubagentStep | null): void {
    const t = turn;
    if (!t || s !== session) return;
    subProgress(t, call, step, false);
  }

  function subProgress(t: Turn, call: string, step: SubagentStep | null, done: boolean): void {
    const p = t.subs.get(call) ?? { role: "explorer", tool: "", calls: 0, tokens: 0 };
    if (step?.type === "started") p.role = step.role;
    else if (step?.type === "tool_start") {
      p.calls++;
      p.tool = (step.name + " " + describeCall(step.name, step.input)).trim().slice(0, 90);
    } else if (step?.type === "tool_result") p.tool = "";
    else if (step?.type === "usage")
      p.tokens += step.turn.input_tokens + step.turn.cache_read_input_tokens + step.turn.cache_creation_input_tokens + step.turn.output_tokens;
    t.subs.set(call, p);
    // the card is born with the call (`tool_start`, which the loop sends before the sub-agent starts)
    const ref = t.tools.get(call);
    if (!ref) return;
    const args = { role: p.role, tool: p.tool, n: p.calls, tokens: tokensLabel(p.tokens) };
    const line = done || !p.calls ? copy(done ? "subDone" : "subStarting", args) : copy(p.tool ? "subRunning" : "subDone", args);
    presenter.toolProgress?.(ref, line, done);
  }

  async function onApproval(s: string, r: ApprovalRequest): Promise<void> {
    const t = turn;
    if (!t || s !== session) return;
    const isPlan = r.call.name === "exit_plan";
    const label = isPlan ? copy("planProposed") : describeCall(r.call.name, r.call.input, r.call.command);
    const ref = toolRef(t, r.call.id, r.call.name, label);
    // RF-P03: in a PairCode session only the driver approves; refusing is always safe
    if (deps.canApprove && !deps.canApprove()) {
      presenter.agentNote?.(t.card, "pair", copy("pairOnlyDriver"));
      await gateway.approve(s, r.call.id, false, "na sessão PairCode só quem conduz aprova: o humano deste lado não conduz");
      return;
    }
    if (isPlan) {
      // an agent of the person's account wrote the plan in its answer, already above: only the buttons
      if (typeof r.call.input.plan === "string") presenter.agentPlan?.(ref, r.call.input.plan);
      const ok = await gate
        .ask<boolean>(ref, [
          { l: copy("planApprove"), v: true, pri: true, done: copy("planApproved") },
          { l: copy("planKeep"), v: false, done: copy("planKept") },
        ])
        .catch(() => false);
      await gateway.approve(s, r.call.id, ok, ok ? undefined : "o humano quer continuar a planear: ajusta o plano");
      return;
    }
    // why the Co-Dev stopped to ask: the line stays after the decision, so it says it was a question
    // the request reads as a question: who asks, what it does (the whole command), and why
    const kind = askKind(r.call.name, r.call.command);
    const who = r.asker ?? "Co-Dev";
    const title = { run: "askRun", change: "askChange", read: "askRead", web: "askWeb", other: "askOther" } as const;
    presenter.toolAsk?.(ref, {
      title: copy(title[kind], { who, tool: r.asker ? label : r.call.name }),
      body: r.call.command ?? label.replace(/^\$ /, ""),
      code: kind === "run",
      ...(r.dangerous && !r.asker ? { careful: copy("askCareful") } : {}),
    });
    presenter.toolReason?.(ref, r.asker ? r.reason : copy("askedWhy", { reason: r.reason }), r.dangerous && !r.asker);
    const diff = callDiff(r.call.name, r.call.input);
    if (diff && diff.path) {
      presenter.toolDiffLink?.(ref, () => deps.openDiff(diff.path, diff.before, diff.after, copy("agentProposal")));
    }
    type Choice = "allow" | "always" | "deny";
    const btns: Array<{ l: string; v: Choice; pri?: boolean; done: string }> = [
      { l: copy("allow"), v: "allow", pri: true, done: copy("allowed") },
    ];
    if (r.suggestedRule && !r.dangerous) {
      btns.push({ l: copy("allowAlways"), v: "always", done: copy("allowedAlways", { rule: r.suggestedRule }) });
    }
    btns.push({ l: copy("deny"), v: "deny", done: copy("denied") });
    // parado enquanto esperava (o gate rejeita) → recusa
    const v: Choice = await gate.ask<Choice>(ref, btns).catch((): Choice => "deny");
    await gateway.approve(s, r.call.id, v !== "deny", v === "deny" ? "o humano recusou" : undefined, v === "always");
  }

  function onError(s: string, message: string): void {
    const t = turn;
    if (!t || s !== session) return;
    if (isNoToolsError(message)) {
      noTools.add(sessionKey ?? key());
      t.noTools = true;
      presenter.assistantText(
        t.card,
        copy("noNativeTools", { model: deps.model() }),
      );
    } else presenter.liveError(t.card, false, undefined, message);
    t.finish();
  }

  async function ensureSubscribed(): Promise<void> {
    if (!unsubscribe) {
      unsubscribe = await gateway.subscribe({
        event: onEvent,
        approval: (s, r) => void onApproval(s, r),
        error: onError,
        subagent: onSubagent,
      });
    }
  }

  async function ensureSession(firstRequest = "", planning = false): Promise<string> {
    await ensureSubscribed();
    if (session && (sessionKey !== key() || sessionRoot !== deps.workspace.root())) {
      // o seletor de modelo mudou, ou a pasta: outra sessão, do mesmo tipo
      const b = backlogScope;
      const d = toolScope;
      reset();
      backlogScope = b;
      toolScope = d;
    }
    if (!session) {
      sessionKey = key();
      sessionRoot = deps.workspace.root();
      session = await gateway.start({
        root: deps.workspace.root(),
        provider: deps.provider(),
        model: deps.model(),
        effort: deps.effort?.() ?? "high",
        testCmd: deps.verify.command("test")?.cmd ?? null,
        lintCmd: deps.verify.command("lint")?.cmd ?? null,
        mode: deps.mode(),
        reviewEdits: !!deps.hunks,
        issue: issueKey,
        architecture: deps.architecture?.(firstRequest) ?? false,
        project: inIssue ? issueProject : (deps.project?.() ?? null),
        backlog: backlogScope,
        ...(toolScope ? { [toolScope]: true } : {}),
        ...(inWorktree ? { worktree: true } : {}),
        // ADR-0010 G1: a conversa que o `/plano` abre é do Planner (numa conversa já aberta, fica nela)
        ...(planning ? { planning: true } : {}),
      });
    }
    return session;
  }

  /** ADR-0024 N4: the question the last turn stopped on, and what was answered in its card. The next message of the person
   *  answers it, unless it is a command or dxtutor wrote it. */
  let asked: { questions: AskedQuestion[]; said: AnsweredQuestion[] | null } | null = null;
  function takeAnswer(q: string, own: boolean): AnsweredQuestion[] {
    const a = asked;
    asked = null;
    if (!a || own || q.trim().startsWith("/")) return [];
    return a.said ?? typedAnswer(a.questions, q);
  }

  /** Envia uma mensagem do utilizador e espera pelo fim do turno. `false` se o modelo não
   *  tem tool calling nativo — quem chama reenvia pelo harness antigo. */
  /** `opts.echoed`: the person's message is already in the conversation (ADR-0017: it was shown before the folder
   *  was made); `opts.text`: what the model receives when it is more than what the person wrote (the IDE context);
   *  `opts.own`: dxtutor wrote it, so it answers no question of the agent. */
  async function send(q: string, images?: AgentImage[], opts?: { echoed?: boolean; text?: string; own?: boolean }): Promise<boolean> {
    let fallback = false;
    const said = takeAnswer(q, !!opts?.own);
    const mine = ++sends;
    if (!opts?.echoed) presenter.userMessage(images?.length ? `${q}\n\n🖼 ${images.map((i) => i.name).join(", ")}` : q);
    const card = presenter.thinking(deps.speaker());
    presenter.beginRun("Agente Co-Dev");
    deps.run?.turnStarted();
    deps.phases?.started();
    const signal = presenter.startAbort();
    try {
      const id = await ensureSession(q);
      presenter.speaks?.(card, deps.speaker());
      if (said.length) await deps.phases?.answered(said).catch(() => undefined);
      deps.agentMap?.turn(id, { request: q, model: deps.model(), issue: issueKey });
      await new Promise<void>((resolve) => {
        const tt: Turn = {
          card,
          segments: [],
          reasoning: "",
          tools: new Map(),
          hunkPaths: new Map(), debugSteps: [],
          subs: new Map(),
          planOutside: new Map(),
          finish: () => {
            fallback = !!tt.noTools;
            resolve();
          },
        };
        turn = tt;
        signal.addEventListener("abort", () => void gateway.cancel(id), { once: true });
        // the backend reads the disk: save what the editor shows first
        (deps.flush ? deps.flush() : Promise.resolve())
          .catch(() => undefined)
          .then(() => {
            const origin = issueKey ? { ...originFor(issueKey), ...issueExtra } : originFor(null);
            const text = opts?.text ?? q;
            return images?.length ? gateway.send(id, text, origin, images) : gateway.send(id, text, origin);
          })
          .catch((e: unknown) => {
          presenter.liveError(card, false, undefined, e instanceof Error ? e.message : String(e));
          resolve();
        });
      });
    } catch (e: unknown) {
      presenter.liveError(card, false, undefined, e instanceof Error ? e.message : String(e));
    } finally {
      // the turn of a conversation closed meanwhile can end late: it never touches the turn that came after it
      if (mine === sends) {
        turn = null;
        presenter.endRun();
      }
      await deps.reloadFromDisk().catch(() => undefined);
      presenter.refreshCtx();
      presenter.scrollMsgs();
      if (mine === sends) deps.phases?.ended();
    }
    if (fallback) reset();
    return !fallback;
  }

  /** `/retomar`: lista as conversas anteriores do projecto e retoma a escolhida — o
   *  backend reabre-a com o prefixo gravado; aqui redesenha-se a conversa. */
  async function resumeMenu(): Promise<void> {
    const card = presenter.thinking(deps.speaker());
    try {
      const list = await gateway.sessions(deps.workspace.root());
      if (!list.length) {
        presenter.assistantText(card, copy("noSessions"));
        return;
      }
      presenter.assistantText(card, copy("pickSession"));
      const now = deps.nowSecs();
      const btns = list.slice(0, 6).map((s, i) => ({ l: describeSession(s, now, copy), v: s.id, pri: i === 0 }));
      const pick = await gate.ask<string>(card.tools, [...btns, { l: copy("cancel"), v: "" }]).catch(() => "");
      if (!pick) return;
      if (session && session !== pick) {
        void gateway.close(session);
        deps.agentMap?.closed(session);
      }
      await ensureSubscribed();
      sessionKey = key();
      sessionRoot = deps.workspace.root();
      session = await gateway.start({
        root: deps.workspace.root(),
        provider: deps.provider(),
        model: deps.model(),
        effort: deps.effort?.() ?? "high",
        testCmd: null,
        lintCmd: null,
        mode: deps.mode(),
        resume: pick,
        reviewEdits: !!deps.hunks,
      });
      // ADR-0022 W1: what the conversation before this one worked on is not this one's; its own issue comes back
      const back = (await deps.resumed?.(session).catch(() => null)) ?? null;
      issueKey = back?.key ?? null;
      issueProject = back?.project ?? null;
      issueExtra = {};
      inIssue = !!back;
      inWorktree = back?.worktree ?? false;
      backlogScope = false;
      toolScope = null;
      const was = list.find((s) => s.id === pick)?.issue ?? null;
      for (const h of await gateway.history(session)) {
        if (h.role === "user") presenter.userMessage(h.text);
        else {
          const c = presenter.thinking(deps.speaker());
          presenter.assistantText(c, h.text || copy("toolsOnly"));
          if (h.tools.length) presenter.agentNote?.(c, "tools", copy("toolCalls", { n: h.tools.length, list: h.tools.join(", ") }));
        }
      }
      const end = presenter.thinking(deps.speaker());
      presenter.assistantText(end, back ? copy("resumedIssue", { key: back.key }) : copy("resumed"));
      if (was && !back) presenter.agentNote?.(end, "issue", copy("resumedIssueGone", { key: was }));
    } catch (e: unknown) {
      presenter.liveError(card, false, undefined, e instanceof Error ? e.message : String(e));
    } finally {
      presenter.scrollMsgs();
    }
  }

  /** `/plano <pedido>`: liga o modo plano (só leitura até o plano ser aprovado) e envia. */
  async function plan(q: string): Promise<void> {
    asked = null; // a request of its own, not the answer
    try {
      const id = await ensureSession(q, true);
      await gateway.setPlan(id, true);
    } catch (e: unknown) {
      const c = presenter.thinking(deps.speaker());
      presenter.liveError(c, false, undefined, e instanceof Error ? e.message : String(e));
      return;
    }
    await send(q);
  }

  /** `/reverter`: lista os checkpoints da sessão e repõe os ficheiros do escolhido. */
  async function rewindMenu(): Promise<void> {
    const card = presenter.thinking(deps.speaker());
    try {
      const never = session ? gateway.noRewind?.(session) : null;
      if (never) {
        presenter.assistantText(card, never);
        return;
      }
      const list = session ? await gateway.checkpoints(session) : [];
      if (!list.length) {
        presenter.assistantText(card, copy("noCheckpoints"));
        return;
      }
      presenter.assistantText(card, copy("pickCheckpoint"));
      const now = deps.nowSecs();
      const btns = [...list].reverse().slice(0, 8).map((c) => ({ l: `#${c.id} · ${c.label} · ${ago(c.created, now, copy)}`, v: c.id }));
      const pick = await gate.ask<number>(card.tools, [...btns, { l: copy("cancel"), v: 0 }]).catch(() => 0);
      if (!pick || !session) return;
      const msg = await gateway.rewind(session, pick);
      await deps.reloadFromDisk().catch(() => undefined);
      presenter.agentNote?.(card, "rewind", msg.charAt(0).toUpperCase() + msg.slice(1) + ".");
    } catch (e: unknown) {
      presenter.liveError(card, false, undefined, e instanceof Error ? e.message : String(e));
    } finally {
      presenter.scrollMsgs();
    }
  }

  /** `/comandos`: o que o projecto define para o agente, e confiança nos hooks/MCP. */
  async function commandsMenu(): Promise<void> {
    const card = presenter.thinking(deps.speaker());
    try {
      const root = deps.workspace.root();
      const x = await gateway.extensions(root);
      const lines: string[] = [];
      lines.push(
        x.commands.length
          ? copy("commandsHeader") + "\n" + x.commands.map((c) => `- \`/${c.name}\` — ${c.description}`).join("\n")
          : copy("noCommands"),
      );
      if (x.skills.length) lines.push("**Skills** (`.dxtutor/skills/`):\n" + x.skills.map((k) => `- ${k.name} — ${k.description}`).join("\n"));
      const state = (f: { present: boolean; trusted: boolean }) => (!f.present ? copy("notDefined") : f.trusted ? copy("trusted") : copy("toTrust"));
      lines.push(`**Hooks** (\`.dxtutor/hooks.json\`): ${state(x.hooks)}`);
      lines.push(copy("mcpLine", { servers: x.mcpServers.length ? x.mcpServers.join(", ") : copy("none"), state: state(x.mcp) }));
      // a remote server that asked for a sign-in, or tools held until their new definition is approved
      for (const s of x.mcpDetails ?? []) {
        const what = [
          ...(s.active && s.auth === "needs_sign_in" ? [copy("mcpNeedsSignIn")] : []),
          ...(s.active && s.pending.length ? [copy("mcpPending", { n: s.pending.length, list: s.pending.map((c) => c.tool).join(", ") })] : []),
        ];
        if (what.length) lines.push(copy("mcpAttention", { server: s.name, what: what.join("; ") }));
      }
      if (x.sandbox?.present) lines.push(copy("sandboxLine", { state: state(x.sandbox) }));
      if (x.llm?.present) lines.push(copy("llmLine", { state: state(x.llm) }));
      if (x.permissions?.present) lines.push(copy("permissionsLine", { state: state(x.permissions) }));
      // S1: what the integrity scan holds back, and what it found something in — reviewed and trusted in Co-Dev run
      const integrity = x.integrity ?? [];
      const withheld = integrity.filter((r) => r.withheld);
      if (withheld.length) lines.push(copy("integrityWithheld", { list: withheld.map((r) => `\`${r.key}\``).join(", ") }));
      const flagged = integrity.filter((r) => !r.withheld && !r.trusted && r.findings.length);
      if (flagged.length) {
        lines.push(copy("integrityAttention", {
          list: flagged.map((r) => `\`${r.key}\` (${r.findings.length})`).join(", "),
        }));
      }
      lines.push(copy("builtinCommands"));
      presenter.assistantText(card, lines.join("\n\n"));
      const pending: Array<{ l: string; v: TrustKind | "" }> = [];
      // a config with a high finding is trusted only in Co-Dev run, where the findings are shown and a reason asked
      const blocked = (k: "hooks" | "mcp") => integrity.some((r) => r.kind === k && r.blocking);
      if (x.hooks.present && !x.hooks.trusted && !blocked("hooks")) pending.push({ l: copy("trustHooks"), v: "hooks" });
      if (x.mcp.present && !x.mcp.trusted && !blocked("mcp")) pending.push({ l: copy("trustMcp"), v: "mcp" });
      if (x.sandbox?.present && !x.sandbox.trusted) pending.push({ l: copy("trustSandbox"), v: "sandbox" });
      if (x.llm?.present && !x.llm.trusted) pending.push({ l: copy("trustLlm"), v: "llm" });
      if (x.permissions?.present && !x.permissions.trusted) pending.push({ l: copy("trustPermissions"), v: "permissions" });
      if (!pending.length) return;
      presenter.agentNote?.(card, "trust", copy("trustWarn"));
      const pick = await gate.ask<TrustKind | "">(card.tools, [...pending, { l: copy("notNow"), v: "" }]).catch(() => "" as const);
      if (!pick) return;
      await gateway.trust(root, pick);
      reset(); // a próxima mensagem abre uma sessão nova, já com eles ligados
      presenter.agentNote?.(card, "trusted", copy(pick === "hooks" ? "trustedHooks" : pick === "mcp" ? "trustedMcp" : pick === "llm" ? "trustedLlm" : pick === "permissions" ? "trustedPermissions" : "trustedSandbox"));
    } catch (e: unknown) {
      presenter.liveError(card, false, undefined, e instanceof Error ? e.message : String(e));
    } finally {
      presenter.scrollMsgs();
    }
  }

  /** F4 (RF-B03): an issue goes to the agent with the exact prompt the IDE assembled from the
   *  project's template, its scope and the template version — in a new session that knows it. */
  function issue(r: { key: string; text: string; scope: string[]; template: string; project?: string }, where?: { worktree?: boolean; keepWorktree?: boolean }): Promise<boolean> {
    reset({ keepWorktree: !!where?.keepWorktree });
    issueKey = r.key;
    inIssue = true;
    issueProject = r.project ?? null;
    issueExtra = { scope: r.scope, template: r.template };
    inWorktree = !!where?.worktree;
    return send(r.text);
  }

  /** `/backlog <contexto>` and `/project <contexto>` (toolset 11): a backlog session — a new one, except that
   *  `/project` goes on in the backlog session that is open (the model already read the draft there). The
   *  backend expands the command into its instructions. */
  function backlog(q: string): Promise<boolean> {
    const goOn = backlogScope && !!session && /^\/project(\s|$)/.test(q.trim());
    if (!goOn) {
      reset();
      backlogScope = true;
    }
    return send(q);
  }

  /** `/debug <symptom>` (A1, toolset 22): always a new debugging session — the backend expands the command into
   *  its method (reproduce, hypotheses, the real debugger, the fix, the proof) and gives it the `debug` tool. */
  function debug(q: string): Promise<boolean> {
    reset();
    toolScope = "debug";
    return send(q);
  }

  /** `/pricing <context>` (A2, toolset 23): always a new pricing session — the backend expands the command into its
   *  method (measure, ask once, research marked as such, the host's arithmetic, the document) and gives it the
   *  `pricing` tool. */
  function pricing(q: string): Promise<boolean> {
    reset();
    toolScope = "pricing";
    return send(q);
  }

  /** `/workflow <request>` (ADR-0022): always a new conversation, with the `workflow_propose` tool. */
  function workflow(q: string): Promise<boolean> {
    reset();
    toolScope = "workflow";
    return send(q);
  }

  /** A proposal of this session's backlog tools: in the card of the turn that made it (or a card of its own). */
  function showProposal(p: BacklogProposal): void {
    const card = turn?.card ?? presenter.thinking(deps.speaker());
    presenter.backlogProposal?.(card, p);
    presenter.scrollMsgs();
  }

  /** As perguntas do agente a meio do turno desta conversa, no cartão dele. `false`: não há turno em que as pôr. */
  function askForm(form: QuestionForm, decide: (a: QuestionAnswers | null) => Promise<string | null>): boolean {
    if (!turn || !gate.questions) return false;
    // parar a execução tira o cartão; o backend já cancelou a pergunta
    void gate.questions(turn.card, form, decide).catch(() => undefined);
    return true;
  }

  /** Fecha a sessão. Fase 3: com `keepWorktree`, a worktree dela fica (a mesma issue recomeça nela);
   *  sem isso, sai se não tiver alterações por commitar. Devolve o fecho (que o backend pode demorar). */
  function reset(o?: { keepWorktree?: boolean }): Promise<unknown> {
    if (session) {
      closingNow = Promise.resolve(o?.keepWorktree ? gateway.close(session, true) : gateway.close(session)).catch(() => undefined);
      deps.agentMap?.closed(session);
    }
    session = null;
    asked = null;
    sessionKey = null;
    planSteps = [];
    planTouched = [];
    issueKey = null;
    inIssue = false;
    issueProject = null;
    issueExtra = {};
    backlogScope = false;
    toolScope = null;
    inWorktree = false;
    return closingNow;
  }

  return {
    available: (): boolean => gateway.available() && !noTools.has(key()),
    /** ADR-0017 D3: why the conversation goes on without the agent — the gateway's reason, or `tools` when this
     *  provider and model have no native tool calling; `null` when the agent is there. */
    missing: (): EngineReason | null => gateway.missing?.() ?? (noTools.has(key()) ? "tools" : null),
    send,
    resumeMenu,
    plan,
    rewindMenu,
    commandsMenu,
    issue,
    backlog,
    debug,
    pricing,
    workflow,
    showProposal,
    askForm,
    /** A modebar mudou: vale a partir da próxima decisão da sessão em curso. */
    modeChanged(mode: string): void {
      if (session) void gateway.setMode(session, mode);
    },
    /** Nova conversa: fecha a sessão (o histórico vive no backend). */
    reset: (): Promise<unknown> => reset(),
    /** O fecho da última sessão (fase 3: a worktree dela só se relê depois). */
    closing: (): Promise<unknown> => closingNow,
    /** The open session, if any (the harness view acts on it). */
    sessionId: (): string | null => session,
    /** Multi Co-Dev: the Project issue this conversation works on (it holds the issue's scope). */
    issueKey: (): string | null => issueKey,
    /** H7: what the person wrote while the turn runs enters it (shown as theirs); `false`: no turn of this
     *  conversation runs, or the backend cannot take it — the caller queues it. */
    async interject(text: string): Promise<boolean> {
      const q = text.trim();
      if (!q || !session || !turn || !gateway.interject) return false;
      const ok = await gateway.interject(session, q).catch(() => false);
      if (ok) presenter.userMessage(q);
      return ok;
    },
    /** Stops the turn in progress (Esc in the editor overlay). */
    cancel(): void {
      if (session) void gateway.cancel(session);
    },
  };
}

export type AgentChat = ReturnType<typeof makeAgentChat>;
