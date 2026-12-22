// ADR-0010 A2: um agente ACP (com a conta da pessoa) como motor da conversa do Co-Dev — a tradução dos eventos, o
// arranque aprovado e auditado (sem auditoria não corre), as permissões de uma vez, o fim do turno e o encaminhador
// entre o agente v2 e o ACP.
import { test, expect } from "vitest";
import { acpDone, acpIdeContext, acpOption, acpPermission, acpPromptText, acpUpdateEvents, isAcpSession, type AcpToolInfo } from "../src/features/codev/domain/acp-engine";
import { makeAcpEngine, routedGateway, type AcpAudit, type AcpEngineBackend } from "../src/features/codev/application/acp-engine";
import type { AgentGateway } from "../src/features/codev/application/ports";
import type { AgentEvent, ApprovalRequest } from "../src/features/codev/domain/agent-events";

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

function rig(o: { approve?: boolean; audit?: boolean; stopReason?: string } = {}) {
  const calls: string[] = [];
  let emit: (e: unknown) => void = () => undefined;
  const audits: AcpAudit[] = [];
  const hunkEvents: unknown[] = [];
  let reviewer: ((call: string, d: Array<{ hunk: string; accept: boolean }>) => Promise<void>) | null = null;
  const backend: AcpEngineBackend = {
    available: () => true,
    start: async (root, agent, command) => {
      calls.push(`start ${root} ${agent} ${command}`);
      return { run: "r1", label: "Gemini CLI", command, root };
    },
    prompt: async (run, t) => {
      calls.push(`prompt ${run} ${t}`);
      emit({ run, kind: "update", update: { sessionUpdate: "agent_message_chunk", content: text("feito") } });
      return o.stopReason ?? "end_turn";
    },
    cancel: async (run) => void calls.push(`cancel ${run}`),
    review: async (run, call, d) => void calls.push(`review ${run} ${call} ${JSON.stringify(d)}`),
    permission: async (run, req, opt) => void calls.push(`permission ${run} ${req} ${opt}`),
    stop: async (run) => void calls.push(`stop ${run}`),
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
    copy: (k, p) => `${k}${p ? " " + JSON.stringify(p) : ""}`,
  });
  const events: Array<[string, AgentEvent]> = [];
  const approvals: Array<[string, ApprovalRequest]> = [];
  void engine.gateway.subscribe({ event: (s, e) => void events.push([s, e]), approval: (s, r) => void approvals.push([s, r]), error: () => undefined });
  const start = () =>
    engine.gateway.start({ root: "/w", provider: "acp:gemini", model: "gemini", effort: "high", testCmd: null, lintCmd: null, mode: "assist" });
  return { engine, calls, audits, events, approvals, hunkEvents, emit: (e: unknown) => emit(e), start, reviewer: () => reviewer };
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
  expect(await r.engine.gateway.approve(s, "perm-1", true)).toBe(true);
  expect(r.calls).toContain("permission r1 perm-1 once");
  expect(await r.engine.gateway.approve(s, "perm-1", true)).toBe(false); // já respondido
  r.emit({ run: "r1", kind: "permission", request: "perm-2", toolCall: { kind: "edit", title: "a.rs" }, options });
  await r.engine.gateway.approve(s, "perm-2", false);
  expect(r.calls).toContain("permission r1 perm-2 no");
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
  expect(await g.start({ ...o, backlog: true })).toBe("v2-1");
  await g.send(s, "olá");
  await g.send("v2-1", "olá");
  expect(r.calls).toContain(`prompt r1 ${acpIdeContext("/w")}\nolá`);
  expect(v2calls).toEqual(["start claude", "start claude backlog", "send v2-1 olá"]);
  expect(await g.interject!(s, "mais")).toBe(false); // a meio do turno não entra: vai na fila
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
  expect(r.events).toEqual([
    [s, { kind: "notice", text: 'acpShellReviewed {"path":"greet.txt, new.txt"}' }],
    [s, { kind: "notice", text: 'acpShellKept {"kept":"logo.png (binário)"}' }],
    [s, { kind: "notice", text: "acpShellUnreviewable" }],
    [s, { kind: "notice", text: 'acpEditPutBack {"path":"main.rs"}' }],
  ]);
});
