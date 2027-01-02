// ADR-0010 A2: um agente ACP (com a conta da pessoa) como motor da conversa do Co-Dev — a tradução dos eventos, o
// arranque aprovado e auditado (sem auditoria não corre), as permissões de uma vez, o fim do turno e o encaminhador
// entre o agente v2 e o ACP.
import { test, expect } from "vitest";
import { ACP_PLAN_APPROVED, ACP_PLAN_NOTE, acpDone, acpIdeContext, acpOption, acpPermission, acpPromptText, acpScopes, acpUpdateEvents, isAcpSession, type AcpToolInfo } from "../src/features/codev/domain/acp-engine";
import { makeAcpEngine, routedGateway, type AcpAudit, type AcpChecks, type AcpEngineBackend } from "../src/features/codev/application/acp-engine";
import { makeAcpOffers } from "../src/features/codev/application/acp-offers";
import { currentName, effortOption, modelOption, parseOffer, type AcpOffer } from "../src/features/codev/domain/acp-offer";
import type { AgentGateway } from "../src/features/codev/application/ports";
import { describeCall, type AgentEvent, type ApprovalRequest } from "../src/features/codev/domain/agent-events";

const text = (t: string) => ({ type: "text", text: t });

test("as session/update viram eventos do Co-Dev (o que não se conhece fica de fora)", () => {
  const tools = new Map<string, AcpToolInfo>();
  expect(acpUpdateEvents({ sessionUpdate: "agent_message_chunk", content: text("Olá") }, tools)).toEqual([
    { kind: "stream", event: { type: "text_delta", index: 0, text: "Olá" } },
  ]);
  expect(acpUpdateEvents({ sessionUpdate: "agent_thought_chunk", content: text("a pensar") }, tools)).toEqual([
    { kind: "stream", event: { type: "thinking_delta", index: 0, text: "a pensar" } },
  ]);
  expect(acpUpdateEvents({ sessionUpdate: "tool_call", toolCallId: "c1", kind: "read", title: "Ler main.rs", locations: [{ path: "/w/main.rs" }], status: "pending" }, tools)).toEqual([
    { kind: "tool_start", id: "c1", name: "acp_read", input: { description: "Ler main.rs", path: "/w/main.rs" } },
  ]);
  expect(acpUpdateEvents({ sessionUpdate: "tool_call_update", toolCallId: "c1", status: "in_progress" }, tools)).toEqual([]);
  expect(
    acpUpdateEvents({ sessionUpdate: "tool_call_update", toolCallId: "c1", status: "completed", content: [{ type: "content", content: text("fn main() {}") }] }, tools),
  ).toEqual([{ kind: "tool_result", id: "c1", name: "acp_read", is_error: false, content: "fn main() {}" }]);
  expect(tools.size).toBe(0);
  // uma ferramenta que nasce já acabada (e falhada) dá o início e o resultado
  expect(acpUpdateEvents({ sessionUpdate: "tool_call", toolCallId: "c2", kind: "execute", title: "cargo test", status: "failed" }, tools)).toEqual([
    { kind: "tool_start", id: "c2", name: "acp_execute", input: { description: "cargo test" } },
    { kind: "tool_result", id: "c2", name: "acp_execute", is_error: true, content: "cargo test" },
  ]);
  expect(acpUpdateEvents({ sessionUpdate: "plan", entries: [{ content: "Escrever o teste", status: "pending", priority: "high" }] }, tools)).toEqual([
    { kind: "tool_start", id: "acp-plan", name: "todo_write", input: { todos: [{ content: "Escrever o teste", status: "pending" }] } },
  ]);
  for (const odd of [null, 3, "x", { sessionUpdate: "available_commands_update" }, { sessionUpdate: "agent_message_chunk", content: { type: "image" } }, { sessionUpdate: "tool_call" }])
    expect(acpUpdateEvents(odd, tools)).toEqual([]);
});

test("o stopReason do session/prompt é o fim do turno", () => {
  expect(acpDone("end_turn")).toEqual({ kind: "done", outcome: { type: "done", truncated: false } });
  expect(acpDone("max_tokens")).toEqual({ kind: "done", outcome: { type: "done", truncated: true } });
  expect(acpDone("cancelled")).toEqual({ kind: "done", outcome: { type: "cancelled" } });
  expect(acpDone("refusal")).toEqual({ kind: "done", outcome: { type: "refused", details: null } });
  expect(acpDone("max_turn_requests")).toEqual({ kind: "done", outcome: { type: "iteration_limit" } });
});

test("permissões: só as opções de uma vez; sem «permitir uma vez», nenhuma (recusa)", () => {
  const p = acpPermission({
    request: "perm-1",
    toolCall: { toolCallId: "c3", kind: "execute", title: "npm test" },
    options: [
      { optionId: "always", name: "Sempre", kind: "allow_always" },
      { optionId: "once", name: "Uma vez", kind: "allow_once" },
      { optionId: "no", name: "Não", kind: "reject_once" },
    ],
  })!;
  expect(p).toMatchObject({ request: "perm-1", title: "npm test", name: "acp_execute" });
  expect(acpOption(p.options, true)).toBe("once");
  expect(acpOption(p.options, false)).toBe("no");
  expect(acpOption([{ optionId: "always", name: "Sempre", kind: "allow_always" }], true)).toBeNull();
  expect(acpPermission({ request: "perm-2", options: [] })).toBeNull();
  expect(acpPermission({ options: [{ optionId: "x", kind: "allow_once" }] })).toBeNull();
  expect(isAcpSession("codev-acp:r1")).toBe(true);
  expect(isAcpSession("acp:r1")).toBe(false);
});

function rig(o: { approve?: boolean; audit?: boolean; stopReason?: string; fails?: boolean | string; diff?: () => Promise<unknown>; options?: AcpEngineBackend["options"]; offered?: (agent: string, o: AcpOffer) => void; during?: () => void; checks?: () => AcpChecks } = {}) {
  const calls: string[] = [];
  let emit: (e: unknown) => void = () => undefined;
  const audits: AcpAudit[] = [];
  const hunkEvents: unknown[] = [];
  const plannings: boolean[] = [];
  let reviewer: ((call: string, d: Array<{ hunk: string; accept: boolean }>) => Promise<void>) | null = null;
  const backend: AcpEngineBackend = {
    available: () => true,
    start: async (root, agent, command, issue, where, resume, tools) => {
      if (resume) {
        calls.push(`resume ${root} ${agent} ${resume}`);
        return { run: "r1", label: "Gemini CLI", command, root, images: true, history: [{ role: "user", text: "olá", tools: [] }] };
      }
      const wt = where?.worktree ? ` worktree${where.project ? ` ${where.project}` : ""}` : "";
      calls.push(`start ${root} ${agent} ${command}${issue ? ` issue ${issue}` : ""}${wt}${tools?.length ? ` tools ${tools.join()}` : ""}`);
      return { run: "r1", label: "Gemini CLI", command, root };
    },
    prompt: async (run, t, images, checks, planning) => {
      plannings.push(!!planning);
      calls.push(`prompt ${run} ${t}${images?.length ? ` +${images.map((i) => i.name).join()}` : ""}${checks ? ` ${JSON.stringify(checks)}` : ""}`);
      emit({ run, kind: "update", update: { sessionUpdate: "agent_message_chunk", content: text("feito") } });
      o.during?.();
      if (o.fails) throw new Error(typeof o.fails === "string" ? o.fails : "o agente saiu");
      return o.stopReason ?? "end_turn";
    },
    options: o.options ?? (async () => null),
    sessions: async () => [{ id: "acp:gemini:abc", agent: "gemini", label: "Gemini CLI", session: "abc", root: "/w", title: "corrige", messages: 2, created: 1, updated: 50 }, { id: "x" }],
    cancel: async (run) => void calls.push(`cancel ${run}`),
    review: async (run, call, d) => void calls.push(`review ${run} ${call} ${JSON.stringify(d)}`),
    permission: async (run, req, opt) => void calls.push(`permission ${run} ${req} ${opt}`),
    stop: async (run, keep) => void calls.push(`stop ${run}${keep ? " keep" : ""}`),
    turnDiff: () => o.diff?.() ?? Promise.resolve(null),
    turnFile: async (run, cp, tree, path) => {
      calls.push(`turnFile ${run} ${cp} ${tree} ${path}`);
      return path === "odd" ? { nope: 1 } : { patch: "@@ -1 +1 @@", before: "a", after: "b", binary: false, truncated: false };
    },
    onEvent: (cb) => {
      emit = cb;
    },
  };
  const engine = makeAcpEngine({
    backend,
    agent: async (id) => (id === "gemini" ? { id, label: "Gemini CLI", command: "/usr/bin/gemini --experimental-acp", install: "npm i -g @google/gemini-cli" } : id === "codex" ? { id, label: "Codex", command: null, install: "npm i -g codex" } : null),
    approve: async (r) => {
      calls.push(`approve ${r.title} | ${r.command} | ${r.scope}`);
      return { approved: o.approve ?? true, reason: "", decidedAt: 7 };
    },
    audit: async (_root, e) => {
      if (o.audit === false) throw new Error("disco cheio");
      audits.push(e);
    },
    hunks: (session, review) => {
      calls.push(`hunks ${session}`);
      reviewer = review;
      return { event: (raw) => void hunkEvents.push(raw), close: () => void calls.push(`hunks closed ${session}`) };
    },
    authRefusal: (e) => (/ACP_AUTH_REQUIRED/.test(String(e)) ? "Please run /login" : null),
    signIn: async (id) => void calls.push(`signIn ${id}`),
    ...(o.offered ? { offered: o.offered } : {}),
    ...(o.checks ? { checks: o.checks } : {}),
    copy: (k, p) => `${k}${p ? " " + JSON.stringify(p) : ""}`,
  });
  const events: Array<[string, AgentEvent]> = [];
  const approvals: Array<[string, ApprovalRequest]> = [];
  void engine.gateway.subscribe({ event: (s, e) => void events.push([s, e]), approval: (s, r) => void approvals.push([s, r]), error: () => undefined });
  const start = () =>
    engine.gateway.start({ root: "/w", provider: "acp:gemini", model: "gemini", effort: "high", testCmd: null, lintCmd: null, mode: "assist" });
  return { engine, calls, plannings, audits, events, approvals, hunkEvents, emit: (e: unknown) => emit(e), start, reviewer: () => reviewer };
}

test("arranque: o comando exacto no diálogo, auditado antes e com o resultado; a sessão é codev-acp:<corrida>", async () => {
  const r = rig();
  const s = await r.start();
  expect(s).toBe("codev-acp:r1");
  expect(r.calls).toEqual([
    'approve acpApproveTitle {"label":"Gemini CLI"} | /usr/bin/gemini --experimental-acp | scopeFolder {"path":"/w"}',
    "start /w gemini /usr/bin/gemini --experimental-acp",
    "hunks codev-acp:r1",
  ]);
  expect(r.audits.map((a) => [a.action, a.approved, a.outcome ?? null])).toEqual([
    ["agents.acp.start", true, null],
    ["agents.acp.start", true, "ok"],
  ]);
  expect(r.audits[0].command).toBe("/usr/bin/gemini --experimental-acp");
  expect(r.engine.owns(s)).toBe(true);
  expect(r.engine.owns("codev-acp:outra")).toBe(false);
});

test("sem auditoria não corre; recusado não corre; não instalado nem desconhecido não pergunta", async () => {
  const noAudit = rig({ audit: false });
  await expect(noAudit.start()).rejects.toThrow(/noAudit/);
  expect(noAudit.calls.some((c) => c.startsWith("start"))).toBe(false);
  const refused = rig({ approve: false });
  await expect(refused.start()).rejects.toThrow(/startFailed/);
  expect(refused.calls.some((c) => c.startsWith("start"))).toBe(false);
  expect(refused.audits).toEqual([expect.objectContaining({ approved: false })]);
  const missing = rig();
  await expect(missing.engine.gateway.start({ root: "/w", provider: "acp:codex", model: "", effort: "", testCmd: null, lintCmd: null, mode: "assist" })).rejects.toThrow(/missing/);
  await expect(missing.engine.gateway.start({ root: "/w", provider: "acp:outro", model: "", effort: "", testCmd: null, lintCmd: null, mode: "assist" })).rejects.toThrow(/unknown/);
  expect(missing.calls).toEqual([]);
});

test("um turno: o aviso da conta no 1.º, o texto do agente e o fim; os eventos de outras corridas não entram", async () => {
  const r = rig();
  const s = await r.start();
  r.emit({ run: "outra", kind: "update", update: { sessionUpdate: "agent_message_chunk", content: text("não é daqui") } });
  await r.engine.gateway.send(s, "corrige o teste");
  // o 1.º turno leva o contexto do IDE antes do pedido; o 2.º, só o pedido
  expect(r.calls).toContain(`prompt r1 ${acpIdeContext("/w")}\ncorrige o teste`);
  expect(r.events.map(([, e]) => e.kind)).toEqual(["notice", "stream", "done"]);
  expect(r.events[0]).toEqual([s, { kind: "notice", text: 'acpAccount {"label":"Gemini CLI"}' }]);
  expect(r.events[2][1]).toEqual({ kind: "done", outcome: { type: "done", truncated: false } });
  // o 2.º turno já não repete o aviso; nenhum `usage` (o dxtutor não mede o plano da pessoa)
  await r.engine.gateway.send(s, "e agora o lint");
  expect(r.calls).toContain("prompt r1 e agora o lint");
  expect(r.events.filter(([, e]) => e.kind === "notice")).toHaveLength(1);
  expect(r.events.some(([, e]) => e.kind === "usage")).toBe(false);
  await expect(r.engine.gateway.send(s, null)).rejects.toThrow();
});

test("os blocos vão à revisão do editor e as decisões voltam à corrida; os avisos dizem o que não se reviu", async () => {
  const r = rig();
  const s = await r.start();
  r.emit({ run: "r1", kind: "hunk", event: { kind: "hunk_start", hunk: "h1" } });
  expect(r.hunkEvents).toEqual([{ kind: "hunk_start", hunk: "h1" }]);
  await r.reviewer()!("call-1", [{ hunk: "h1", accept: true }]);
  expect(r.calls).toContain('review r1 call-1 [{"hunk":"h1","accept":true}]');
  r.emit({ run: "r1", kind: "notice", code: "edit_unreviewed", path: "src/a.rs" });
  r.emit({ run: "r1", kind: "notice", code: "outro", path: "src/b.rs" });
  r.emit({ run: "r1", kind: "notice", code: "permission_unrecorded", path: "run the tests", error: "disk full" });
  expect(r.events).toEqual([
    [s, { kind: "notice", text: 'acpEditUnreviewed {"path":"src/a.rs"}' }],
    [s, { kind: "notice", text: 'acpNotRecorded {"title":"run the tests","error":"disk full"}' }],
  ]);
});

test("um pedido de permissão é o «Permitir / Recusar» da conversa, respondido com a opção de uma vez", async () => {
  const r = rig();
  const s = await r.start();
  const options = [
    { optionId: "always", name: "Sempre", kind: "allow_always" },
    { optionId: "once", name: "Uma vez", kind: "allow_once" },
    { optionId: "no", name: "Não", kind: "reject_once" },
  ];
  r.emit({ run: "r1", kind: "permission", request: "perm-1", toolCall: { kind: "execute", title: "npm test" }, options });
  expect(r.approvals).toHaveLength(1);
  const [sess, ask] = r.approvals[0];
  expect(sess).toBe(s);
  expect(ask).toMatchObject({ call: { id: "perm-1", name: "acp_execute", command: "npm test" }, dangerous: true, suggestedRule: null });
  expect(ask.asker).toBeTruthy(); // quem pergunta é o agente: não é um aviso de perigo do Co-Dev
  expect(await r.engine.gateway.approve(s, "perm-1", true)).toBe(true);
  expect(r.calls).toContain("permission r1 perm-1 once");
  expect(await r.engine.gateway.approve(s, "perm-1", true)).toBe(false); // já respondido
  r.emit({ run: "r1", kind: "permission", request: "perm-2", toolCall: { kind: "edit", title: "a.rs" }, options });
  await r.engine.gateway.approve(s, "perm-2", false);
  expect(r.calls).toContain("permission r1 perm-2 no");
  // o comando é o que vai correr, com as linhas dele, mesmo que o título as junte
  r.emit({ run: "r1", kind: "permission", request: "perm-l", toolCall: { kind: "execute", title: "a b", rawInput: { command: "a\nb", description: "Junta" } }, options });
  expect(r.approvals.at(-1)![1]).toMatchObject({ call: { command: "a\nb" }, reason: expect.stringMatching(/^Junta · /) });
  // só «sempre»: recusa-se, e a conversa diz porquê
  r.emit({ run: "r1", kind: "permission", request: "perm-3", toolCall: { kind: "edit", title: "b.rs" }, options: [options[0]] });
  await r.engine.gateway.approve(s, "perm-3", true);
  expect(r.calls).toContain("permission r1 perm-3 null");
  expect(r.events.at(-1)?.[1]).toMatchObject({ kind: "notice", text: expect.stringContaining("acpOnlyAlways") });
});

test("interromper e fechar vão à corrida; fechada, deixa de ser deste motor", async () => {
  const r = rig();
  const s = await r.start();
  expect(await r.engine.gateway.cancel(s)).toBe(true);
  expect(await r.engine.gateway.close(s)).toBe(true);
  expect(r.calls.slice(-3)).toEqual(["cancel r1", "hunks closed codev-acp:r1", "stop r1"]);
  expect(r.engine.owns(s)).toBe(false);
  expect(await r.engine.gateway.close(s)).toBe(false);
});

test("o encaminhador: sem agente da conta tudo é do v2; com ele as conversas simples vão ao ACP e as com ferramentas do dxtutor ficam no v2", async () => {
  const r = rig();
  const v2calls: string[] = [];
  const v2 = {
    available: () => false,
    missing: () => "provider",
    start: async (o: { provider: string; backlog?: boolean }) => {
      v2calls.push(`start ${o.provider}${o.backlog ? " backlog" : ""}`);
      return "v2-1";
    },
    send: async (s: string, t: string | null) => void v2calls.push(`send ${s} ${t}`),
    subscribe: async () => () => undefined,
  } as unknown as AgentGateway;
  let engine: string | null = null;
  let ready: "folder" | null = null;
  const g = routedGateway(v2, r.engine, () => engine, () => ready);
  const o = { root: "/w", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "assist" };
  expect(g.available()).toBe(false);
  expect(g.missing?.()).toBe("provider");
  expect(await g.start(o)).toBe("v2-1");
  engine = "gemini";
  expect(g.available()).toBe(true); // a conta da pessoa não precisa de um provedor com chave
  ready = "folder";
  expect(g.missing?.()).toBe("folder");
  ready = null;
  const s = await g.start(o);
  expect(s).toBe("codev-acp:r1");
  // A9: com o agente da conta escolhido, nenhum comando volta ao modelo com chave
  expect(await g.start({ ...o, backlog: true })).toBe("codev-acp:r1");
  expect(r.calls.at(-2)).toContain("tools backlog");
  await g.send(s, "olá");
  await g.send("v2-1", "olá");
  expect(r.calls).toContain(`prompt r1 ${acpIdeContext("/w")}\nolá`);
  expect(v2calls).toEqual(["start claude", "send v2-1 olá"]);
  expect(await g.interject!(s, "mais")).toBe(false); // a meio do turno não entra: vai na fila
});

test("ADR-0010 G1: o encaminhador escolhe pelo papel — o /plano vai ao motor do Planner, o resto ao do Coder; o campo não chega ao v2", async () => {
  const r = rig();
  const v2opts: Array<Record<string, unknown>> = [];
  const v2 = {
    available: () => true,
    start: async (o: Record<string, unknown>) => (v2opts.push(o), "v2-1"),
    subscribe: async () => () => undefined,
  } as unknown as AgentGateway;
  const asked: Array<{ mode?: string; planning?: boolean } | undefined> = [];
  // o Coder no modelo com chave, o Planner no agente da conta
  const g = routedGateway(v2, r.engine, (o) => (asked.push(o), o?.planning ? "gemini" : null), () => null);
  const o = { root: "/w", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "assist" };
  expect(await g.start(o)).toBe("v2-1");
  expect(await g.start({ ...o, planning: true })).toBe("codev-acp:r1");
  // A9: uma sessão de backlog segue o mesmo papel; uma conversa guardada do v2 retoma-se nele (nem se pergunta o motor)
  expect(await g.start({ ...o, backlog: true })).toBe("v2-1");
  expect(await g.start({ ...o, planning: true, resume: "20261229-1" })).toBe("v2-1");
  expect(asked).toEqual([{ mode: "assist", planning: undefined, issue: false }, { mode: "assist", planning: true, issue: false }, { mode: "assist", planning: undefined, issue: false }]);
  expect(v2opts.every((x) => !("planning" in x))).toBe(true);
});

test("ADR-0010 G2a: uma issue na própria pasta vai ao motor do papel Issues, com a chave", async () => {
  const r = rig();
  const v2opts: Array<Record<string, unknown>> = [];
  const v2 = {
    available: () => true,
    start: async (o: Record<string, unknown>) => (v2opts.push(o), "v2-1"),
    subscribe: async () => () => undefined,
  } as unknown as AgentGateway;
  const g = routedGateway(v2, r.engine, (o) => (o?.issue ? "gemini" : null), () => null);
  const o = { root: "/w", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "assist" };
  const s = await g.start({ ...o, issue: "DX-7" });
  expect(s).toBe("codev-acp:r1");
  expect(r.calls).toContain("start /w gemini /usr/bin/gemini --experimental-acp issue DX-7");
  // o 1.º turno diz o que conta para a issue e o que fica para a pessoa
  await g.send(s, "faz a DX-7");
  const notices = r.events.filter(([, e]) => e.kind === "notice").map(([, e]) => (e as { text: string }).text);
  expect(notices.some((t) => t.startsWith("acpIssue") && t.includes("DX-7"))).toBe(true);
  // um bloco aceite que a issue não conta: a conversa diz porquê
  r.emit({ run: "r1", kind: "notice", code: "change_unlinked", error: "sem base" });
  expect(r.events.at(-1)?.[1]).toMatchObject({ kind: "notice", text: expect.stringContaining("acpUnlinked") });
  expect((r.events.at(-1)?.[1] as { text: string }).text).toContain("sem base");
});

test("ADR-0010 G2b: uma issue numa worktree vai ao agente da conta, que corre lá; fechar deixa ou tira a worktree", async () => {
  const r = rig();
  const v2 = {
    available: () => true,
    start: async () => "v2-1",
    subscribe: async () => () => undefined,
  } as unknown as AgentGateway;
  const g = routedGateway(v2, r.engine, (o) => (o?.issue ? "gemini" : null), () => null);
  const o = { root: "/w", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "assist" };
  const s = await g.start({ ...o, issue: "DX-7", worktree: true, project: "api" });
  expect(s).toBe("codev-acp:r1");
  // o backend encontra a worktree pela issue: a UI só diz que a quer (e de que projecto), nunca o caminho
  expect(r.calls).toContain("start /w gemini /usr/bin/gemini --experimental-acp issue DX-7 worktree api");
  // um ficheiro reservado por outra sessão: a conversa diz qual e porquê
  r.emit({ run: "r1", kind: "notice", code: "claim_held", path: "src/a.rs", error: "reservado pela DX-3" });
  expect((r.events.at(-1)?.[1] as { text: string }).text).toMatch(/acpClaimHeld.*src\/a\.rs.*DX-3/);
  // fechar para recomeçar a mesma issue deixa a worktree; o fecho normal tira-a se estiver limpa
  expect(await g.close!(s, true)).toBe(true);
  expect(r.calls.at(-1)).toBe("stop r1 keep");
  const s2 = await g.start({ ...o, issue: "DX-7", worktree: true });
  expect(await g.close!(s2)).toBe(true);
  expect(r.calls.at(-1)).toBe("stop r1");
});

test("ADR-0010 G2a: uma conversa sem issue não leva issue ao arranque nem o aviso dela", async () => {
  const r = rig();
  const s = await r.start();
  await r.engine.gateway.send(s, "olá");
  expect(r.calls.find((c) => c.startsWith("start "))).not.toContain("issue");
  expect(r.events.some(([, e]) => e.kind === "notice" && (e as { text: string }).text.startsWith("acpIssue"))).toBe(false);
});

test("o contexto do IDE para o agente da conta: a pasta, editar pela ferramenta dele (blocos), nunca pela shell, o `ide`", () => {
  const c = acpIdeContext("/home/ana/loja");
  expect(c).toContain("/home/ana/loja");
  expect(c).toMatch(/ONLY with your own file edit\/write tool/);
  expect(c).toMatch(/blocks of lines in the editor/);
  expect(c).toMatch(/Never write or change files through the shell/);
  for (const w of ["sed -i", "cat >", "python -c"]) expect(c).toContain(w);
  expect(c).toMatch(/MCP tool `ide` \(server `dxtutor`\)/);
  expect(c).toMatch(/Never add AI attribution to commits or pull requests/);
  expect(acpPromptText("/w", "olá", true)).toBe(`${acpIdeContext("/w")}\nolá`);
  expect(acpPromptText("/w", "olá", false)).toBe("olá");
  expect(acpPromptText("", "olá", true)).toBe("olá");
});

test("o que a shell do agente escreveu: reposto e em blocos (dito), o que ficou sem revisão e a pasta sem git", async () => {
  const r = rig();
  const s = await r.start();
  r.emit({ run: "r1", kind: "notice", code: "shell_reviewed", path: "greet.txt, new.txt", kept: "" });
  r.emit({ run: "r1", kind: "notice", code: "shell_reviewed", path: "", kept: "logo.png (binário)" });
  r.emit({ run: "r1", kind: "notice", code: "shell_unreviewable", path: "" });
  r.emit({ run: "r1", kind: "notice", code: "shell_reviewed", by: "edit", path: "main.rs", kept: "" });
  r.emit({ run: "r1", kind: "notice", code: "brief_refused", path: "docs/spec/brief.md" });
  expect(r.events).toEqual([
    [s, { kind: "notice", text: 'acpShellReviewed {"path":"greet.txt, new.txt"}' }],
    [s, { kind: "notice", text: 'acpShellKept {"kept":"logo.png (binário)"}' }],
    [s, { kind: "notice", text: "acpShellUnreviewable" }],
    [s, { kind: "notice", text: 'acpEditPutBack {"path":"main.rs"}' }],
    [s, { kind: "notice", text: expect.stringMatching(/^acpBriefRefused .*"path":"docs\/spec\/brief\.md"/) as unknown as string }],
  ]);
});

const DIFF = { checkpoint: 2, tree: "a".repeat(40), files: [{ path: "a.txt", status: "M", added: 1, removed: 0 }], more: 0 };

test("ADR-0010 A2e: o que o turno mudou vem antes do fim dele, também num turno parado ou falhado; nada mudado, nada dito", async () => {
  const kinds = (r: ReturnType<typeof rig>) => r.events.map(([, e]) => e.kind);
  const r = rig({ diff: async () => DIFF });
  const s = await r.start();
  await r.engine.gateway.send(s, "muda");
  expect(kinds(r).slice(-2)).toEqual(["turn_diff", "done"]);
  expect(r.events.at(-2)).toEqual([s, { kind: "turn_diff", ...DIFF }]);

  const stopped = rig({ diff: async () => DIFF, stopReason: "cancelled" });
  await stopped.engine.gateway.send(await stopped.start(), "muda");
  expect(kinds(stopped).slice(-2)).toEqual(["turn_diff", "done"]);

  const failed = rig({ diff: async () => DIFF, fails: true });
  await expect(failed.engine.gateway.send(await failed.start(), "muda")).rejects.toThrow("o agente saiu");
  expect(kinds(failed).at(-1)).toBe("turn_diff");

  for (const odd of [null, { checkpoint: 1 }, "x"]) {
    const none = rig({ diff: async () => odd });
    await none.engine.gateway.send(await none.start(), "muda");
    expect(kinds(none)).not.toContain("turn_diff");
    expect(kinds(none).at(-1)).toBe("done");
  }
});

test("ADR-0010 A2e: um diff que não se calcula é um aviso e o turno acaba na mesma; numa conversa fechada a meio, nada", async () => {
  const r = rig({ diff: () => Promise.reject(new Error("git: bad object")) });
  await r.engine.gateway.send(await r.start(), "muda");
  expect(r.events.slice(-2).map(([, e]) => e)).toEqual([
    { kind: "notice", text: 'acpTurnDiffFailed {"error":"git: bad object"}' },
    { kind: "done", outcome: { type: "done", truncated: false } },
  ]);
  let asked = 0;
  const closed = rig({ diff: async () => (asked++, DIFF), fails: true });
  const s = await closed.start();
  const turn = closed.engine.gateway.send(s, "muda").catch(() => undefined);
  await closed.engine.gateway.close(s);
  await turn;
  expect(asked).toBe(0);
});

test("ADR-0010 A2e: o ficheiro do diff pede-se a quem abriu a sessão", async () => {
  const r = rig();
  const v2 = { turnFile: async (s: string) => ({ patch: `v2 ${s}`, before: null, after: null, binary: false, truncated: false }), subscribe: async () => () => undefined } as unknown as AgentGateway;
  const g = routedGateway(v2, r.engine, () => "gemini", () => null);
  const s = await r.start();
  expect((await g.turnFile!(s, 2, "t", "a.txt")).after).toBe("b");
  expect(r.calls.at(-1)).toBe("turnFile r1 2 t a.txt");
  expect((await g.turnFile!("v2-1", 2, "t", "a.txt")).patch).toBe("v2 v2-1");
  await expect(g.turnFile!(s, 2, "t", "odd")).rejects.toThrow(/form/);
});

/* ───── ADR-0010 C4: o modelo, o esforço e os comandos do agente ───── */

const RAW = {
  options: [
    { id: "model", name: "Model", category: "model", current: "opus", values: [{ value: "opus", name: "Opus", description: "o maior" }, { value: "haiku", name: "Haiku" }] },
    { id: "effort", category: "thought_level", current: "high", values: [{ value: "high" }, { value: "max", name: "Max" }] },
    { id: "empty", category: "model_config", values: [] },
  ],
  commands: [{ name: "review", description: "Revê", hint: "um PR" }, { name: "two words" }, 3],
  refused: [],
};

test("C4: a oferta lê-se do que o agente anunciou; o que não se percebe fica de fora", () => {
  const o = parseOffer(RAW);
  expect(o.options.map((x) => x.id)).toEqual(["model", "effort"]);
  expect([currentName(modelOption(o)), currentName(effortOption(o))]).toEqual(["Opus", "high"]);
  expect(o.commands).toEqual([{ name: "review", description: "Revê", hint: "um PR" }]);
  for (const odd of [null, 3, [], { options: "x" }]) expect(parseOffer(odd)).toEqual({ options: [], commands: [] });
  expect(modelOption(null)).toBeNull();
});

test("C4: a oferta chega ao arrancar e quando muda; um comando do agente vai sozinho e o contexto fica para o pedido seguinte", async () => {
  const seen: Array<[string, AcpOffer]> = [];
  const r = rig({ options: async () => RAW, offered: (a, o) => seen.push([a, o]) });
  const s = await r.start();
  await new Promise((f) => setTimeout(f, 0));
  expect(seen.map(([a, o]) => [a, o.commands.length])).toEqual([["gemini", 1]]);
  r.emit({ run: "r1", kind: "offer", offer: { ...RAW, commands: [] } });
  r.emit({ run: "outra", kind: "offer", offer: RAW });
  expect(seen).toHaveLength(2);
  r.emit({ run: "r1", kind: "offer", offer: RAW });
  await r.engine.gateway.send(s, "/review 12");
  await r.engine.gateway.send(s, "/usr/bin está vazio?");
  await r.engine.gateway.send(s, "e agora");
  expect(r.calls.filter((c) => c.startsWith("prompt"))).toEqual(["prompt r1 /review 12", `prompt r1 ${acpIdeContext("/w")}\n/usr/bin está vazio?`, "prompt r1 e agora"]);
});

test("C4: a escolha vai logo a uma conversa parada; a meio de um turno, antes do seguinte; a recusada diz-se", async () => {
  const order: string[] = [];
  let choose: () => void = () => undefined;
  const r = rig({
    options: async (_run, c) => {
      if (Object.keys(c).length) order.push(JSON.stringify(c));
      return { ...RAW, refused: c.effort ? [{ option: "effort", why: "o modelo não o tem" }] : [] };
    },
    during: () => { order.push("turno"); choose(); choose = () => undefined; },
  });
  const s = await r.start();
  await r.engine.choose("gemini", { model: "haiku" });
  await r.engine.choose("codex", { model: "x" }); // outro agente: nada
  choose = () => void r.engine.choose("gemini", { effort: "max" });
  await r.engine.gateway.send(s, "um");
  expect(order).toEqual(['{"model":"haiku"}', "turno"]);
  await r.engine.gateway.send(s, "dois");
  expect(order).toEqual(['{"model":"haiku"}', "turno", '{"effort":"max"}', "turno"]);
  expect(r.events.some(([, e]) => e.kind === "notice" && e.text.startsWith("acpOptionRefused") && e.text.includes("o modelo não o tem"))).toBe(true);
});

test("C4: a escolha fica guardada por agente, junta às que já lá estavam, e volta atrás se não se guardar", async () => {
  const disk: Record<string, Record<string, string>> = { a: { fast: "on" }, b: {} };
  let json: string | null = null;
  const applied: string[] = [];
  let fail = false;
  const errors: unknown[] = [];
  const make = () => makeAcpOffers({
    load: () => json,
    save: (j) => (json = j),
    chosen: async (id) => disk[id],
    saveChosen: async (id, c) => { if (fail) throw new Error("disco"); disk[id] = c; },
    apply: async (id, c) => void applied.push(`${id} ${JSON.stringify(c)}`),
    changed: () => undefined,
    failed: (e) => errors.push(e),
  });
  const o = make();
  expect(o.of("a")).toBeNull();
  o.learned("a", parseOffer(RAW));
  o.learned("a", { options: parseOffer(RAW).options }); // o teste de ligação não sabe dos comandos: ficam
  expect(o.of("a")!.commands).toHaveLength(1);
  const both = [o.choose("a", "model", "haiku"), o.choose("a", "effort", "max")];
  expect(currentName(modelOption(o.of("a")))).toBe("Haiku"); // vê-se logo
  await Promise.all(both);
  expect(disk).toEqual({ a: { fast: "on", model: "haiku", effort: "max" }, b: {} });
  expect(applied).toEqual(['a {"model":"haiku"}', 'a {"effort":"max"}']);
  // outra janela da app: a escolha e a oferta continuam lá
  expect(currentName(modelOption(make().of("a")))).toBe("Haiku");
  expect(make().of("b")).toBeNull();
  fail = true;
  await o.choose("a", "model", "opus");
  expect(currentName(modelOption(o.of("a")))).toBe("Haiku");
  expect(errors).toHaveLength(1);
  // mudada nas Definições: mostra-se e vai às conversas abertas
  await o.chosen("a", { model: "opus" });
  expect(currentName(modelOption(o.of("a")))).toBe("Opus");
  expect(applied.at(-1)).toBe('a {"model":"opus"}');
  json = "{estragado";
  expect(make().of("a")).toBeNull();
});

test("A7: /retomar junta as conversas dos dois motores e cada uma volta ao seu", async () => {
  const r = rig();
  const started: unknown[] = [];
  const v2 = {
    sessions: async () => [{ id: "s-1", title: "antiga", messages: 1, model: "m", created: 1, updated: 10 }],
    start: async (o: unknown) => (started.push(o), "s-1"),
  } as unknown as AgentGateway;
  const g = routedGateway(v2, r.engine, () => null, () => null);
  expect((await g.sessions("/w")).map((s) => [s.id, s.agent])).toEqual([["acp:gemini:abc", "Gemini CLI"], ["s-1", undefined]]);
  const o = { root: "/w", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "assist" };
  // com o modelo com chave escolhido, a conversa do agente volta ao agente (com a aprovação do arranque)
  const s = await g.start({ ...o, resume: "acp:gemini:abc" });
  expect(s).toBe("codev-acp:r1");
  expect(r.calls[0]).toContain("approve acpApproveTitle");
  expect(r.calls).toContain("resume /w gemini acp:gemini:abc");
  expect(await g.history(s)).toEqual([{ role: "user", text: "olá", tools: [] }]);
  // o agente já conhece o IDE: o pedido vai tal como foi escrito, com a imagem
  await g.send(s, "e agora?", undefined, [{ name: "ecra.png", data: "AAAA" }]);
  expect(r.calls).toContain("prompt r1 e agora? +ecra.png");
  expect(await g.start({ ...o, resume: "s-1" })).toBe("s-1");
  expect(started).toHaveLength(1);
});

test("A7: um agente sem imagens recebe a mensagem sem elas, e diz-se", async () => {
  const r = rig();
  const s = await r.start();
  await r.engine.gateway.send(s, "vê isto", undefined, [{ name: "ecra.png", data: "AAAA" }]);
  expect(r.calls.some((c) => c.startsWith("prompt r1") && !c.includes("ecra.png"))).toBe(true);
  expect(r.events.some(([, e]) => e.kind === "notice" && e.text.startsWith("acpNoImages"))).toBe(true);
});

test("A7: a verificação final leva os comandos e o modo de agora, e é o dxtutor que pergunta", async () => {
  let mode = "manual";
  const r = rig({ checks: () => ({ tests: "npm test", lint: null, mode }) });
  const s = await r.start();
  await r.engine.gateway.send(s, "muda");
  mode = "assist";
  await r.engine.gateway.send(s, "outra");
  expect(r.calls.filter((c) => c.startsWith("prompt")).map((c) => c.slice(c.lastIndexOf("{")))).toEqual([
    '{"tests":"npm test","lint":null,"mode":"manual"}',
    '{"tests":"npm test","lint":null,"mode":"assist"}',
  ]);
  const options = [{ optionId: "y", name: "Allow", kind: "allow_once" }, { optionId: "n", name: "Reject", kind: "reject_once" }];
  r.emit({ run: "r1", kind: "permission", request: "check-1", own: "modo Manual", toolCall: { toolCallId: "check-1", kind: "run_tests", title: "npm test" }, options });
  expect(r.approvals.at(-1)![1]).toEqual({ call: { id: "check-1", name: "run_tests", input: {}, read_only: false, command: "npm test" }, reason: "modo Manual", dangerous: false, suggestedRule: null });
  await r.engine.gateway.approve(s, "check-1", true);
  expect(r.calls.at(-1)).toBe("permission r1 check-1 y");
  r.emit({ run: "r1", kind: "engine", event: { kind: "validation", status: "passed", checks: [], baseline: [], accepted: true } });
  expect(r.events.at(-1)![1]).toMatchObject({ kind: "validation", accepted: true });
});

test("ADR-0010 A8: a conta que caduca a meio da conversa diz-se com as palavras do agente e abre a entrada; outra falha fica como é", async () => {
  const r = rig({ fails: "ACP_AUTH_REQUIRED: Please run /login" });
  const s = await r.start();
  await expect(r.engine.gateway.send(s, "olá")).rejects.toThrow(/^acpAuthAgain .*Please run \/login/);
  expect(r.calls).toContain("signIn gemini");
  expect(r.engine.owns(s)).toBe(true); // a conversa fica: a pessoa entra e reenvia
  expect(r.engine.agentOf(s)).toBe("gemini");
  expect(r.engine.agentOf("codev-acp:outra")).toBeNull();
  const other = rig({ fails: true });
  await expect(other.engine.gateway.send(await other.start(), "olá")).rejects.toThrow(/^o agente saiu/);
  expect(other.calls.some((c) => c.startsWith("signIn"))).toBe(false);
});

test("ADR-0010 A9: /backlog, /project, /debug, /pricing e a arquitectura correm no agente da conta com as ferramentas do dxtutor", async () => {
  const o = { root: "/w", provider: "acp:gemini", model: "gemini", effort: "high", testCmd: null, lintCmd: null, mode: "assist" };
  for (const [flag, tools] of [["backlog", "backlog"], ["debug", "debug"], ["pricing", "pricing"], ["architecture", "architecture"]] as const) {
    const r = rig();
    await r.engine.gateway.start({ ...o, [flag]: true });
    expect(r.calls).toContain(`start /w gemini /usr/bin/gemini --experimental-acp tools ${tools}`);
  }
  // uma conversa simples não leva nenhuma
  const plain = rig();
  await plain.start();
  expect(plain.calls).toContain("start /w gemini /usr/bin/gemini --experimental-acp");
  expect(acpScopes({ debug: true, architecture: true })).toEqual(["architecture", "debug"]);
});

test("ADR-0010 A9: o comando do dxtutor leva o contexto mesmo que o agente tenha um com o mesmo nome", async () => {
  const r = rig({ offered: () => undefined, options: async () => ({ options: [], commands: [{ name: "debug", description: "d" }], refused: [] }) });
  const o = { root: "/w", provider: "acp:gemini", model: "gemini", effort: "high", testCmd: null, lintCmd: null, mode: "assist" };
  const s = await r.engine.gateway.start({ ...o, debug: true });
  await new Promise((f) => setTimeout(f));
  await r.engine.gateway.send(s, "/debug rebenta");
  expect(r.calls).toContain(`prompt r1 ${acpIdeContext("/w")}\n/debug rebenta`);
  // lançar o depurador: pergunta o dxtutor, e não é um comando de shell
  r.emit({ run: "r1", kind: "permission", request: "tool-1", own: "lança o teste x", toolCall: { toolCallId: "tool-1", kind: "debugger", title: "debugger start x" }, options: [{ optionId: "y", name: "Allow", kind: "allow_once" }] });
  expect(r.approvals.at(-1)?.[1]).toMatchObject({ reason: "lança o teste x", call: { name: "debugger", command: null, input: { description: "debugger start x" } } });
  const call = r.approvals.at(-1)![1].call;
  expect(describeCall(call.name, call.input, call.command)).toBe("debugger start x");
});

/** Uma conversa em modo plano; `step` responde aos botões do plano quando eles aparecem. */
const untilPlan = async (r: ReturnType<typeof rig>, n = 1): Promise<ApprovalRequest> => {
  await expect.poll(() => r.approvals.filter(([, a]) => a.call.name === "exit_plan").length).toBe(n);
  return r.approvals.filter(([, a]) => a.call.name === "exit_plan")[n - 1][1];
};
const prompts = (r: ReturnType<typeof rig>): string[] => r.calls.filter((c) => c.startsWith("prompt "));

test("/plano: o agente recebe a nota do modo plano; só depois de aprovado recebe a ordem de executar", async () => {
  const r = rig();
  const s = await r.start();
  await r.engine.gateway.setPlan(s, true);
  const turn = r.engine.gateway.send(s, "muda o login");
  const ask = await untilPlan(r);
  expect(prompts(r)).toEqual([`prompt r1 ${acpIdeContext("/w")}\n${ACP_PLAN_NOTE}\nmuda o login`]);
  expect(ACP_PLAN_NOTE.endsWith("The person's request:")).toBe(true); // o título e o histórico ficam só com o pedido
  expect(r.events.some(([, e]) => e.kind === "done")).toBe(false); // o turno espera pela pessoa
  expect(await r.engine.gateway.approve(s, ask.call.id, true)).toBe(true);
  await turn;
  expect(prompts(r)[1]).toBe(`prompt r1 ${ACP_PLAN_APPROVED}`);
  expect(r.events.at(-1)?.[1]).toEqual({ kind: "done", outcome: { type: "done", truncated: false } });
  // aprovado, o modo plano acabou
  await r.engine.gateway.send(s, "e agora os testes");
  expect(prompts(r)[2]).toBe("prompt r1 e agora os testes");
  expect(r.plannings).toEqual([true, false, false]); // o backend recusa os comandos que mudam só antes de aprovado
});

test("/plano: «continuar a planear» não executa nada e o pedido seguinte continua em modo plano", async () => {
  const r = rig();
  const s = await r.start();
  await r.engine.gateway.setPlan(s, true);
  const turn = r.engine.gateway.send(s, "muda o login");
  await r.engine.gateway.approve(s, (await untilPlan(r)).call.id, false);
  await turn;
  expect(prompts(r)).toHaveLength(1);
  const next = r.engine.gateway.send(s, "sem mexer na base de dados");
  await r.engine.gateway.approve(s, (await untilPlan(r, 2)).call.id, false);
  await next;
  expect(prompts(r)[1]).toBe(`prompt r1 ${ACP_PLAN_NOTE}\nsem mexer na base de dados`);
});

test("/plano: parar ou fechar enquanto o plano espera acaba o turno, sem executar", async () => {
  for (const how of ["cancel", "close"] as const) {
    const r = rig();
    const s = await r.start();
    await r.engine.gateway.setPlan(s, true);
    const turn = r.engine.gateway.send(s, "muda o login");
    await untilPlan(r);
    await r.engine.gateway[how](s);
    await turn;
    expect(prompts(r)).toHaveLength(1);
    expect(r.events.at(-1)?.[1]).toEqual({ kind: "done", outcome: { type: "cancelled" } });
  }
});

test("/plano: uma edição do agente é recusada sem chegar ao editor; um comando continua a perguntar", async () => {
  const options = [{ optionId: "once", name: "Uma vez", kind: "allow_once" }, { optionId: "no", name: "Não", kind: "reject_once" }];
  let edit = (): void => undefined;
  const r = rig({ during: () => edit() });
  const s = await r.start();
  edit = () => {
    r.emit({ run: "r1", kind: "hunk", event: { kind: "hunk_start", hunk: "acp-5:1", call: "acp-5", path: "src/login.rs" } });
    r.emit({ run: "r1", kind: "hunk", event: { kind: "hunk_review", call: "acp-5", hunks: ["acp-5:1", "acp-5:2"], reason: "" } });
    r.emit({ run: "r1", kind: "notice", code: "shell_reviewed", by: "shell", path: "src/login.rs", kept: "logo.png (binário)" });
    r.emit({ run: "r1", kind: "notice", code: "plan_command", path: "rm -r dist" });
    r.emit({ run: "r1", kind: "permission", request: "p1", toolCall: { kind: "delete", title: "Apagar old.rs" }, options });
    r.emit({ run: "r1", kind: "permission", request: "p2", toolCall: { kind: "execute", title: "ls" }, options });
  };
  await r.engine.gateway.setPlan(s, true);
  const turn = r.engine.gateway.send(s, "muda o login");
  const ask = await untilPlan(r);
  const reason = "plan mode: nothing changes until the person approves the plan";
  expect(r.calls).toContain(`review r1 acp-5 ${JSON.stringify([{ hunk: "acp-5:1", accept: false, reason }, { hunk: "acp-5:2", accept: false, reason }])}`);
  expect(r.calls).toContain("permission r1 p1 no");
  expect(r.hunkEvents).toEqual([]);
  expect(r.approvals.map(([, a]) => a.call.id)).toEqual(["p2", ask.call.id]);
  const said = r.events.flatMap(([, e]) => (e.kind === "notice" && e.text.startsWith("acpPlanRefused") ? [e.text] : []));
  expect(said).toEqual([expect.stringContaining("src/login.rs"), expect.stringContaining("Apagar old.rs")]);
  const notices = r.events.flatMap(([, e]) => (e.kind === "notice" ? [e.text] : []));
  expect(notices).toContain('acpPlanCommand {"label":"Gemini CLI","command":"rm -r dist"}');
  expect(notices.some((n) => n.startsWith("acpShellKept"))).toBe(true); // o que não se pôde repor diz-se
  expect(notices.some((n) => n.startsWith("acpShellReviewed"))).toBe(false); // e não se manda ver blocos que não há
  edit = () => undefined;
  await r.engine.gateway.approve(s, ask.call.id, true);
  await turn;
  // o fim da revisão recusada chega tarde e não vai ao editor; uma edição depois da aprovação vai
  r.emit({ run: "r1", kind: "hunk", event: { kind: "hunk_rejected", hunk: "acp-5:1", by: "human", reason } });
  expect(r.hunkEvents).toEqual([]);
  r.emit({ run: "r1", kind: "hunk", event: { kind: "hunk_review", call: "acp-6", hunks: ["acp-6:1"], reason: "" } });
  expect(r.hunkEvents).toHaveLength(1);
});

test("/plano pelo encaminhador, e a razão por que uma conversa da conta não tem pontos de restauro", async () => {
  const r = rig();
  const v2 = { available: () => true, start: async () => "v2-1", subscribe: async () => () => undefined } as unknown as AgentGateway;
  const g = routedGateway(v2, r.engine, () => "gemini", () => null);
  const s = await g.start({ root: "/w", provider: "claude", model: "m", effort: "high", testCmd: null, lintCmd: null, mode: "assist", planning: true });
  await g.setPlan(s, true);
  const turn = g.send(s, "muda o login");
  await g.approve(s, (await untilPlan(r)).call.id, false);
  await turn;
  expect(prompts(r)[0]).toContain(ACP_PLAN_NOTE);
  expect(g.noRewind!(s)).toBe('acpNoRewind {"label":"Gemini CLI"}');
  expect(g.noRewind!("v2-1")).toBeNull();
  await g.close(s);
  expect(g.noRewind!(s)).toBeNull(); // o painel relê depois de fechar: sem erro
});
