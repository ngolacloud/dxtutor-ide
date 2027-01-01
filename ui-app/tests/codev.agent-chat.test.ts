// Caso de uso agent-chat (ADR-0003, F4) com fakes: gateway guionado, presenter que
// regista chamadas e gate que escolhe um botão. Sem DOM, sem Tauri.
import { test, expect, vi } from "vitest";
import { translator } from "../src/app/i18n";
import { fixedCopy } from "../src/app/i18n-copy";
import { CODEV_ENGINE_MESSAGES, ptCopy } from "../src/features/codev/application/messages";
import { makeAgentChat } from "../src/features/codev/application/agent-chat";
import type { AgentChatDeps, AgentGateway } from "../src/features/codev/application/ports";
import type { AgentEvent, ApprovalRequest, HistoryItem, SessionSummary } from "../src/features/codev/domain/agent-events";
import { isAgentProvider, isNoToolsError, parseAgentEvent, parseApproval, describeCall, outcomeNotice, summarizeResult, describeSession, parseSessions, parseHistory, ago, parseExtensions } from "../src/features/codev/domain/agent-events";
import { cacheHitPercent, costUSD, formatUsage } from "../src/features/codev/domain/pricing";
import { architectureSession, isArchitectureRequest } from "../src/features/codev/domain/session-kind";

type H = Parameters<AgentGateway["subscribe"]>[0];

function setup(choice: unknown = "allow", extra: Partial<AgentChatDeps> = {}) {
  const prov = { id: "claude", model: "claude-opus-5-5" };
  let h!: H;
  const calls: string[] = [];
  const log = (s: string) => calls.push(s);
  let script: (session: string) => void = () => undefined;
  const gateway: AgentGateway = {
    available: () => true,
    start: vi.fn(async () => "S1"),
    send: vi.fn(async (s: string) => {
      setTimeout(() => script(s), 0);
    }),
    approve: vi.fn(async () => true),
    cancel: vi.fn(async () => true),
    setMode: vi.fn(async () => true),
    close: vi.fn(async () => true),
    sessions: vi.fn(async () => [] as SessionSummary[]),
    history: vi.fn(async () => [] as HistoryItem[]),
    setPlan: vi.fn(async () => undefined),
    checkpoints: vi.fn(async () => [] as Array<{ id: number; label: string; created: number }>),
    rewind: vi.fn(async () => "ficheiros repostos para o checkpoint 1 («x»): 2 reposto(s), 1 apagado(s)"),
    extensions: vi.fn(async () => ({
      commands: [{ name: "rever", description: "Revê um ficheiro" }],
      skills: [{ name: "migracoes", description: "Migrações SQL" }],
      hooks: { present: true, trusted: false },
      mcp: { present: false, trusted: false },
      mcpServers: ["github"],
    })),
    trust: vi.fn(async () => undefined),
    subscribe: vi.fn(async (handlers: H) => {
      h = handlers;
      return () => undefined;
    }),
  };
  const abort = new AbortController();
  const presenter = new Proxy(
    {
      thinking: () => ({ tools: "TOOLS", body: "BODY" }),
      startAbort: () => abort.signal,
      toolLine: (_h: unknown, name: string, label: string) => {
        log(`toolLine ${name} ${label}`);
        return `ref:${name}`;
      },
      assistantText: (_c: unknown, t: string) => log(`text ${t}`),
      toolRunResult: (_r: unknown, ok: boolean, s: string, o?: { quiet?: boolean }) => log(`result ${ok}${o?.quiet ? " quiet" : ""} ${s}`),
      toolReason: (_r: unknown, why: string, d: boolean) => log(`reason ${d} ${why}`),
      toolProgress: (_r: unknown, text: string, d: boolean) => log(`progress ${d} ${text}`),
      agentNote: (_c: unknown, k: string, t: string) => log(`note ${k} ${t}`),
      agentQuestion: (_c: unknown, q: { question: string; options: string[] }) => log(`question ${q.question} [${q.options.join("|")}]`),
      agentReasoning: (_c: unknown, t: string) => log(`reasoning ${t}`),
      agentTodos: (_c: unknown, todos: Array<{ content: string; status: string }>) =>
        log(`todos ${todos.map((x) => `${x.status}:${x.content}`).join("|")}`),
      agentPlan: (_r: unknown, m: string) => log(`plan ${m}`),
      toolDiffLink: (_r: unknown, onDiff: () => void) => {
        log("difflink");
        diffClicks.push(onDiff);
      },
      liveError: (_c: unknown, _a: boolean, _code: unknown, m: string) => log(`error ${m}`),
    },
    { get: (t: Record<string, unknown>, k: string) => t[k] ?? (() => undefined) },
  );
  const gateButtons: string[][] = [];
  const diffClicks: Array<() => void> = [];
  const deps: AgentChatDeps = {
    gateway,
    presenter: presenter as unknown as AgentChatDeps["presenter"],
    gate: {
      ask: async <T>(_h: unknown, btns: Array<{ l: string; v: T }>) => {
        gateButtons.push(btns.map((b) => b.l));
        const b = btns.find((x) => (x.v as unknown) === choice) ?? btns[btns.length - 1];
        return b.v;
      },
    },
    verify: { real: () => true, command: (k) => (k === "test" ? { cmd: "cargo test", from: "Cargo.toml", trusted: true } : null) },
    workspace: { root: () => "/proj" },
    reloadFromDisk: vi.fn(async () => undefined),
    provider: () => prov.id,
    model: () => prov.model,
    mode: () => "assist",
    speaker: () => "co-dev · agente",
    nowSecs: () => 10_000,
    openDiff: vi.fn(),
    ...extra,
  };
  const chat = makeAgentChat(deps);
  const emit = (e: AgentEvent, s = "S1") => h.event(s, e);
  return { chat, gateway, deps, prov, calls, gateButtons, diffClicks, abort, emit, h: () => h, setScript: (f: (s: string) => void) => (script = f) };
}

const stream = (event: unknown): AgentEvent => ({ kind: "stream", event }) as AgentEvent;
const done = (outcome: unknown = { type: "done", truncated: false }): AgentEvent => ({ kind: "done", outcome }) as AgentEvent;

test("H2: the session of an issue opens in the issue's project, a chat in the current one", async () => {
  const t = setup("allow", { project: () => "services/orders" });
  t.setScript(() => t.emit(done()));
  await t.chat.issue({ key: "DX-1", text: "do it", scope: [], template: "v1", project: "apps/web" });
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ issue: "DX-1", project: "apps/web" }));
  await t.chat.issue({ key: "DX-2", text: "do it", scope: [], template: "v1" });
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ issue: "DX-2", project: null }));
  t.chat.reset();
  await t.chat.send("olá");
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ issue: null, project: "services/orders" }));
});

test("abre a sessão com os comandos detectados e o modo, faz streaming do texto e mostra o custo", async () => {
  const t = setup();
  t.setScript(() => {
    t.emit(stream({ type: "message_start", model: "claude-opus-5-5" }));
    t.emit(stream({ type: "thinking_delta", index: 0, text: "vou ver" }));
    t.emit(stream({ type: "text_delta", index: 1, text: "Olá " }));
    t.emit(stream({ type: "text_delta", index: 1, text: "mundo" }));
    t.emit({ kind: "usage", request: u(1000, 50), turn: u(1000, 50) });
    t.emit(done());
  });
  await t.chat.send("olá");
  expect(t.gateway.start).toHaveBeenCalledWith({
    root: "/proj", provider: "claude", model: "claude-opus-5-5", effort: "high", testCmd: "cargo test", lintCmd: null, mode: "assist",
    // live hunks only when the chat has somewhere to draw them (deps.hunks)
    reviewEdits: false,
    // the Project issue, when the conversation starts from one (A5)
    issue: null,
    // toolset 9: an architecture session only when the deps say so (Studio open / the request)
    architecture: false,
    // toolset 11: a backlog session only for /backlog and /project
    backlog: false,
    // H2: the project of the workspace (none here)
    project: null,
  });
  expect(t.gateway.send).toHaveBeenCalledWith("S1", "olá", { kind: "chat" });
  expect(t.calls).toContain("reasoning vou ver");
  expect(t.calls).toContain("text Olá mundo");
  expect(t.calls.some((c) => c.startsWith("note usage 1.0k entrada · 50 saída · $"))).toBe(true);
  expect(t.deps.reloadFromDisk).toHaveBeenCalled();

  // a segunda mensagem reutiliza a sessão
  t.setScript(() => t.emit(done()));
  await t.chat.send("de novo");
  expect(t.gateway.start).toHaveBeenCalledTimes(1);
});

test("aprovação: razão, «Permitir sempre» quando a política sugere regra, e a resposta vai ao backend", async () => {
  const t = setup("always");
  const req: ApprovalRequest = {
    call: { id: "tu1", name: "bash", input: { command: "npm run build" }, read_only: false, command: "npm run build" },
    reason: "npm não está na lista de comandos seguros",
    dangerous: false,
    suggestedRule: "bash:npm run",
  };
  t.setScript(() => {
    t.h().approval("S1", req);
    setTimeout(() => {
      t.emit({ kind: "tool_start", id: "tu1", name: "bash", input: { command: "npm run build" } });
      t.emit({ kind: "tool_result", id: "tu1", name: "bash", is_error: false, content: "exit 0\n--- stdout\nok" });
      t.emit(done());
    }, 5);
  });
  await t.chat.send("constrói");
  expect(t.calls).toContain("toolLine bash $ npm run build");
  expect(t.calls).toContain("reason false Pediu a tua decisão: npm não está na lista de comandos seguros");
  expect(t.gateButtons[0]).toEqual(["Permitir", "Permitir sempre", "Recusar"]);
  expect(t.gateway.approve).toHaveBeenCalledWith("S1", "tu1", true, undefined, true);
  // a mesma linha de ferramenta recebe o resultado (não se duplica)
  expect(t.calls.filter((c) => c.startsWith("toolLine")).length).toBe(1);
  expect(t.calls).toContain("result true exit 0 (mais 2 linhas)");
});

test("a tool error goes back to the model and is shown quietly (it asks nothing of the human)", async () => {
  const t = setup("always");
  t.setScript(() => {
    setTimeout(() => {
      t.emit({ kind: "tool_start", id: "e1", name: "edit", input: { path: "src/lib.rs" } });
      t.emit({ kind: "tool_result", id: "e1", name: "edit", is_error: true, content: "src/lib.rs: old_string e new_string são iguais: nada a mudar" });
      t.emit({ kind: "tool_result", id: "e2", name: "read", is_error: false, content: "fn main() {}" });
      t.emit(done());
    }, 5);
  });
  await t.chat.send("muda");
  expect(t.calls).toContain("result false quiet src/lib.rs: old_string e new_string são iguais: nada a mudar");
  expect(t.calls.some((c) => c.startsWith("result true quiet"))).toBe(false);
});

test("a sub-agent works in sight: its card says its role and task, then each step, then the total", async () => {
  const t = setup();
  t.setScript(() => {
    t.emit({ kind: "tool_start", id: "tk1", name: "task", input: { role: "explorer", description: "map the crates", prompt: "…" } });
    const sub = t.h().subagent!;
    sub("S1", "tk1", { type: "started", role: "explorer" });
    sub("S1", "tk1", { type: "tool_start", id: "a", name: "grep", input: { pattern: "fn main" } });
    sub("S1", "tk1", { type: "usage", turn: { input_tokens: 9000, output_tokens: 500, cache_read_input_tokens: 2500, cache_creation_input_tokens: 0 } });
    sub("S1", "tk1", { type: "tool_result", id: "a", name: "grep", is_error: false });
    // another session's sub-agent is not this chat's
    sub("S9", "tk1", { type: "tool_start", id: "b", name: "read", input: { path: "x" } });
    t.emit({ kind: "tool_result", id: "tk1", name: "task", is_error: false, content: "the crates are…" });
    t.emit(done());
  });
  await t.chat.send("gera o backlog");
  expect(t.calls).toContain("toolLine task explorer · map the crates");
  expect(t.calls).toContain("progress false explorer · a começar…");
  expect(t.calls).toContain("progress false explorer · grep /fn main/ · 1 chamada(s) · 0 tokens");
  expect(t.calls).toContain("progress false explorer · 1 chamada(s) · 12k tokens");
  expect(t.calls).toContain("progress true explorer · 1 chamada(s) · 12k tokens");
  expect(t.calls.filter((c) => c.includes("read x"))).toEqual([]);
});

test("piso de segurança: sem «Permitir sempre»; recusar chega ao backend com razão", async () => {
  const t = setup("deny");
  t.setScript(() => {
    t.h().approval("S1", {
      call: { id: "x", name: "bash", input: {}, read_only: false, command: "git push" },
      reason: "git push: publica no remoto", dangerous: true, suggestedRule: null,
    });
    setTimeout(() => t.emit(done()), 5);
  });
  await t.chat.send("publica");
  expect(t.gateButtons[0]).toEqual(["Permitir", "Recusar"]);
  expect(t.calls).toContain("reason true Pediu a tua decisão: git push: publica no remoto");
  expect(t.gateway.approve).toHaveBeenCalledWith("S1", "x", false, "o humano recusou", false);
});

test("fins anormais, fallback, repetição e erros chegam ao cartão", async () => {
  const t = setup();
  t.setScript(() => {
    t.emit(stream({ type: "message_start", model: "m" }));
    t.emit(stream({ type: "text_delta", index: 0, text: "parcial" }));
    t.emit({ kind: "retrying", attempt: 1, reason: "Overloaded" });
    t.emit(stream({ type: "message_start", model: "m" }));
    t.emit(stream({ type: "text_delta", index: 0, text: "inteiro" }));
    t.emit({ kind: "served_by", model: "claude-opus-4-8" });
    t.emit(done({ type: "refused", details: { category: "cyber" } }));
  });
  await t.chat.send("x");
  expect(t.calls).toContain("note retry A repetir o pedido (Overloaded)…");
  expect(t.calls).toContain("text inteiro"); // o parcial descartado não volta
  expect(t.calls.filter((c) => c.includes("parcial") && c.includes("inteiro"))).toEqual([]);
  expect(t.calls).toContain("note fallback Respondido por claude-opus-4-8 (fallback do servidor).");
  expect(t.calls.some((c) => c.startsWith("note outcome O modelo recusou") && c.includes("cyber"))).toBe(true);

  const e = setup();
  e.setScript(() => e.h().error("S1", "sem chave da Anthropic"));
  await e.chat.send("x");
  expect(e.calls).toContain("error sem chave da Anthropic");
});

test("eventos de outra sessão são ignorados; Parar cancela; modo e nova conversa vão à sessão", async () => {
  const t = setup();
  t.setScript(() => {
    t.emit(stream({ type: "text_delta", index: 0, text: "de outra sessão" }), "OUTRA");
    t.abort.abort();
    setTimeout(() => t.emit(done({ type: "cancelled" })), 5);
  });
  await t.chat.send("x");
  expect(t.calls.some((c) => c.includes("de outra sessão"))).toBe(false);
  expect(t.gateway.cancel).toHaveBeenCalledWith("S1");
  expect(t.calls.some((c) => c.startsWith("note outcome Interrompido"))).toBe(true);
  t.chat.modeChanged("auto");
  expect(t.gateway.setMode).toHaveBeenCalledWith("S1", "auto");
  t.chat.reset();
  expect(t.gateway.close).toHaveBeenCalledWith("S1");
});

test("falha a abrir a sessão aparece como erro e não deixa o turno pendurado", async () => {
  const t = setup();
  (t.gateway.start as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("a pasta do projecto não existe"));
  await t.chat.send("x");
  expect(t.calls).toContain("error a pasta do projecto não existe");
});

// ───── domínio ─────

function u(input: number, output: number, cacheRead = 0, cacheWrite = 0) {
  return { input_tokens: input, output_tokens: output, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheWrite };
}

test("parse estreita os payloads do IPC e recusa formas desconhecidas", () => {
  expect(parseAgentEvent({ session: "S", event: { kind: "done", outcome: { type: "done", truncated: false } } })?.session).toBe("S");
  expect(parseAgentEvent({ session: "S", event: { kind: "nada" } })).toBeNull();
  expect(parseAgentEvent({ event: {} })).toBeNull();
  expect(parseAgentEvent({ session: "S", event: { kind: "tool_start" } })).toBeNull();
  const a = parseApproval({ session: "S", request: { call: { id: "1", name: "edit", input: { path: "a" } }, reason: "modo" } });
  expect(a?.request).toEqual({
    call: { id: "1", name: "edit", input: { path: "a" }, read_only: false, command: null },
    reason: "modo", dangerous: false, suggestedRule: null,
  });
  expect(parseApproval({ session: "S", request: { call: {} } })).toBeNull();
});

test("rótulos, resumos e custo", () => {
  expect(describeCall("edit", { path: "src/a.rs" })).toBe("src/a.rs");
  expect(describeCall("web_search", { query: "tauri 2.12 wry" })).toBe("tauri 2.12 wry");
  expect(describeCall("tool_search", { query: "jira issue" })).toBe("jira issue");
  expect(describeCall("grep", { pattern: "TODO", glob: "*.ts" })).toBe("/TODO/ *.ts");
  expect(describeCall("bash", {}, "cargo test")).toBe("$ cargo test");
  // H5a: a page read names its URL (and where it continues)
  expect(describeCall("web_fetch", { url: "https://docs.rs/serde" })).toBe("https://docs.rs/serde");
  expect(describeCall("web_fetch", { url: "https://docs.rs/serde", offset: 20000 })).toBe("https://docs.rs/serde @20000");
  // H3/H4: an `ide` call names its action and what it is about
  expect(describeCall("ide", { action: "project.issue", args: { key: "SHOP-3" } })).toBe("project.issue SHOP-3");
  expect(describeCall("ide", { action: "runbook.check", args: { path: "runbooks/checkout.md", step: 2 } })).toBe("runbook.check runbooks/checkout.md 2");
  expect(describeCall("ide", { action: "incident.open", args: { title: "checkout 500s", severity: "SEV-2" } })).toBe("incident.open checkout 500s SEV-2");
  expect(describeCall("bash", { command: "ls -la" })).toBe("$ ls -la");
  expect(describeCall("task", { role: "reviewer", description: "check the diff" })).toBe("reviewer · check the diff");
  expect(describeCall("task", { agent: "db-expert", prompt: "look at the schema\nmore" })).toBe("db-expert · look at the schema");
  expect(summarizeResult("\nlinha 1\nlinha 2\n", ptCopy)).toBe("linha 1 (mais 1 linha)");
  // a JSON answer is said by its shape, never by its lone first «{»
  expect(summarizeResult('{\n  "requirements": [],\n  "rules": []\n}', ptCopy)).toBe("{ requirements, rules } · 4 linhas");
  expect(summarizeResult('[1, 2, 3]', ptCopy)).toBe("3 itens");
  expect(summarizeResult('{"a":1,"b":2,"c":3,"d":4,"e":5}', ptCopy)).toBe("{ a, b, c, d, … }");
  expect(summarizeResult("{ not json", ptCopy)).toBe("{ not json");
  // Opus 5.5: $4/M entrada, $20/M saída, $0.20/M leitura de cache, escrita 1.25×
  expect(costUSD("claude-opus-5-5", u(1_000_000, 0))).toBeCloseTo(4);
  expect(costUSD("claude-opus-5-5", u(0, 1_000_000))).toBeCloseTo(20);
  expect(costUSD("claude-opus-5-5", u(0, 0, 1_000_000, 1_000_000))).toBeCloseTo(0.2 + 5);
  expect(costUSD("modelo-desconhecido", u(1, 1))).toBeNull();
  // H7: each web search of the server's tool is a cent on top of the tokens
  expect(costUSD("claude-opus-5-5", { ...u(1_000_000, 0), web_search_requests: 3 })).toBeCloseTo(4.03);
  expect(formatUsage("claude-opus-5-5", u(2000, 300, 10_000), ptCopy)).toBe("12k entrada (10k da cache) · 300 saída · $0.016");
});

test("/retomar: lista as conversas, abre a escolhida com resume (sem criar outra) e redesenha-a", async () => {
  const t = setup("sess-b");
  (t.gateway.sessions as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
    { id: "sess-b", title: "corrige o <b>lexer</b>", messages: 6, model: "m", created: 1, updated: 10_000 - 7200 },
    { id: "sess-a", title: "primeira", messages: 2, model: "m", created: 1, updated: 1 },
  ]);
  (t.gateway.start as ReturnType<typeof vi.fn>).mockResolvedValueOnce("sess-b");
  (t.gateway.history as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
    { role: "user", text: "corrige o lexer", tools: [] },
    { role: "assistant", text: "Feito.", tools: ["read", "edit"] },
  ]);
  await t.chat.resumeMenu();
  expect(t.gateway.sessions).toHaveBeenCalledWith("/proj");
  // rótulos em texto simples (o gate insere-os como texto, não HTML)
  expect(t.gateButtons[0]).toEqual(["corrige o <b>lexer</b> · há 2 h · 6 mensagens", "primeira · há 0 dias · 2 mensagens".replace("há 0 dias", ago(1, 10_000, ptCopy)), "Cancelar"]);
  expect(t.gateway.start).toHaveBeenCalledTimes(1);
  expect(t.gateway.start).toHaveBeenCalledWith(expect.objectContaining({ resume: "sess-b", mode: "assist" }));
  expect(t.calls).toContain("text Feito.");
  expect(t.calls).toContain("note tools 2 chamada(s): read, edit");
  // a mensagem seguinte vai para a sessão retomada
  t.setScript(() => t.emit(done(), "sess-b"));
  await t.chat.send("e agora?");
  expect(t.gateway.send).toHaveBeenLastCalledWith("sess-b", "e agora?", { kind: "chat" });
});

test("/retomar: a conversa volta à issue dela, e a issue da conversa anterior não fica (ADR-0022 W1)", async () => {
  const at: { now: { key: string; project: string | null; worktree: boolean } | null } = { now: { key: "DX-9", project: "apps/web", worktree: true } };
  const t = setup("sess-b", { resumed: vi.fn(async () => at.now) });
  const start = t.gateway.start as ReturnType<typeof vi.fn>;
  t.setScript((s) => t.emit(done(), s));
  await t.chat.issue({ key: "DX-1", text: "faz", scope: ["src/**"], template: "v1" });
  expect(t.chat.issueKey()).toBe("DX-1");
  const saved = [{ id: "sess-b", title: "pagar", messages: 6, model: "m", created: 1, updated: 1, issue: "DX-2" }];
  (t.gateway.sessions as ReturnType<typeof vi.fn>).mockResolvedValue(saved);
  start.mockResolvedValue("sess-b");
  await t.chat.resumeMenu();
  // the key it has now (another one than when it was saved)
  expect(t.chat.issueKey()).toBe("DX-9");
  expect(t.calls).toContain("text Conversa retomada na issue DX-9. Continua a escrever — o agente tem o histórico completo e o ponto da situação.");
  t.setScript(() => t.emit(done(), "sess-b"));
  await t.chat.send("continua");
  expect(t.gateway.send).toHaveBeenLastCalledWith("sess-b", "continua", expect.objectContaining({ kind: "issue", issue: "DX-9" }));
  expect((t.gateway.send as ReturnType<typeof vi.fn>).mock.lastCall![2]).not.toHaveProperty("scope");
  // the issue left the Project: no issue, and it is said
  at.now = null;
  await t.chat.resumeMenu();
  expect(t.chat.issueKey()).toBeNull();
  expect(t.calls).toContain("note issue A issue DX-2 já não está no Project: esta conversa continua sem issue.");
});

test("/retomar sem sessões ou cancelado não abre nada", async () => {
  const t = setup("");
  await t.chat.resumeMenu();
  expect(t.calls).toContain("text Ainda não há conversas anteriores neste projecto.");
  (t.gateway.sessions as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
    { id: "x", title: "t", messages: 1, model: "m", created: 1, updated: 1 },
  ]);
  await t.chat.resumeMenu();
  expect(t.gateway.start).not.toHaveBeenCalled();
});

test("parse e rótulos das sessões", () => {
  expect(describeSession({ id: "a", title: "pagar", messages: 1, model: "m", created: 1, updated: 2, issue: "DX-2" }, 2, ptCopy)).toMatch(/^DX-2 · pagar · /);
  expect(parseSessions([{ id: "a", title: "t", messages: 1, model: "m", created: 1, updated: 2 }, { id: 3 }, null]).length).toBe(1);
  expect(parseSessions("nada")).toEqual([]);
  expect(parseHistory([{ role: "user", text: "olá" }, { role: "system", text: "x" }])).toEqual([{ role: "user", text: "olá", tools: [] }]);
  expect(ago(100, 130, ptCopy)).toBe("agora");
  expect(ago(0, 600, ptCopy)).toBe("há 10 min");
  expect(ago(0, 86_400, ptCopy)).toBe("há 1 dia");
  expect(describeSession({ id: "a", title: "x".repeat(80), messages: 3, model: "m", created: 0, updated: 0 }, 0, ptCopy)).toMatch(/^x{59}… · agora · 3 mensagens$/);
});

test("F6: checklist de tarefas, aviso de checkpoint e diff no pedido de aprovação de uma edição", async () => {
  const t = setup("allow");
  t.setScript(() => {
    t.emit({ kind: "tool_start", id: "td", name: "todo_write", input: { todos: [
      { content: "ler", status: "completed" }, { content: "corrigir", status: "in_progress" }, { content: 3 },
    ] } });
    t.emit({ kind: "tool_result", id: "td", name: "todo_write", is_error: false, content: "[x] ler" });
    t.h().approval("S1", {
      call: { id: "e1", name: "edit", input: { path: "src/a.rs", old_string: "a", new_string: "b" }, read_only: false, command: null },
      reason: "modo Manual", dangerous: false, suggestedRule: "edit",
    });
    setTimeout(() => {
      t.emit({ kind: "checkpoint", id: 1, label: "corrige" });
      t.emit({ kind: "notice", text: "aviso qualquer" });
      t.emit(done());
    }, 5);
  });
  await t.chat.send("corrige");
  expect(t.calls).toContain("todos completed:ler|in_progress:corrigir");
  expect(t.calls.some((c) => c.startsWith("toolLine todo_write"))).toBe(false);
  expect(t.calls.some((c) => c.startsWith("result") && c.includes("[x] ler"))).toBe(false);
  expect(t.calls).toContain("difflink");
  t.diffClicks[0]();
  expect(t.deps.openDiff).toHaveBeenCalledWith("src/a.rs", "a", "b", "proposta do agente");
  expect(t.calls).toContain("note checkpoint Checkpoint 1 guardado antes das alterações — /reverter para voltar atrás.");
  expect(t.calls).toContain("note notice aviso qualquer");
});

test("F6: o plano aparece no pedido de aprovação; aprovar ou continuar a planear vai ao backend", async () => {
  for (const [choice, allow] of [[true, true], [false, false]] as const) {
    const t = setup(choice);
    t.setScript(() => {
      t.h().approval("S1", {
        call: { id: "p1", name: "exit_plan", input: { plan: "1. ler\n2. corrigir" }, read_only: false, command: null },
        reason: "aprovar o plano proposto", dangerous: false, suggestedRule: null,
      });
      setTimeout(() => t.emit(done()), 5);
    });
    await t.chat.send("planeia");
    expect(t.calls).toContain("plan 1. ler\n2. corrigir");
    expect(t.calls).toContain("toolLine exit_plan plano proposto");
    expect(t.gateButtons[0]).toEqual(["Aprovar plano", "Continuar a planear"]);
    expect(t.gateway.approve).toHaveBeenCalledWith("S1", "p1", allow, allow ? undefined : "o humano quer continuar a planear: ajusta o plano");
  }
});

test("F6: /plano liga o modo plano antes de enviar; /reverter repõe e relê o disco", async () => {
  const t = setup(2);
  t.setScript(() => t.emit(done()));
  await t.chat.plan("acrescenta paginação");
  expect(t.gateway.setPlan).toHaveBeenCalledWith("S1", true);
  expect(t.gateway.send).toHaveBeenCalledWith("S1", "acrescenta paginação", { kind: "chat" });
  expect((t.gateway.setPlan as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]).toBeLessThan(
    (t.gateway.send as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0],
  );

  (t.gateway.checkpoints as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
    { id: 1, label: "primeiro pedido", created: 10_000 - 120 },
    { id: 2, label: "segundo pedido", created: 10_000 - 30 },
  ]);
  (t.deps.reloadFromDisk as ReturnType<typeof vi.fn>).mockClear();
  await t.chat.rewindMenu();
  expect(t.gateButtons.at(-1)).toEqual(["#2 · segundo pedido · agora", "#1 · primeiro pedido · há 2 min", "Cancelar"]);
  expect(t.gateway.rewind).toHaveBeenCalledWith("S1", 2);
  expect(t.deps.reloadFromDisk).toHaveBeenCalled();
  expect(t.calls.some((c) => c.startsWith("note rewind Ficheiros repostos para o checkpoint 1"))).toBe(true);
});

test("F6: /reverter sem sessão ou sem checkpoints explica porquê", async () => {
  const t = setup();
  await t.chat.rewindMenu();
  expect(t.calls.some((c) => c.startsWith("text Ainda não há checkpoints"))).toBe(true);
  expect(t.gateway.rewind).not.toHaveBeenCalled();
});

test("/reverter num agente da conta diz porque não há e o que usar, sem perguntar pelos checkpoints", async () => {
  const t = setup();
  t.setScript(() => t.emit(done()));
  await t.chat.send("olá");
  t.gateway.noRewind = () => "usa o Source Control";
  await t.chat.rewindMenu();
  expect(t.calls).toContain("text usa o Source Control");
  expect(t.gateway.checkpoints).not.toHaveBeenCalled();
  expect(t.gateway.rewind).not.toHaveBeenCalled();
});

test("F7: /comandos lista comandos, skills, hooks e MCP; confiar nos hooks fecha a sessão para a próxima os ligar", async () => {
  const t = setup("hooks");
  t.setScript(() => t.emit(done()));
  await t.chat.send("olá"); // abre a sessão S1
  await t.chat.commandsMenu();
  const listing = t.calls.find((c) => c.startsWith("text **Comandos do projecto**"))!;
  expect(listing).toContain("`/rever` — Revê um ficheiro");
  expect(listing).toContain("- migracoes — Migrações SQL");
  expect(listing).toContain("**Hooks** (`.dxtutor/hooks.json`): **por confiar**");
  expect(listing).toContain("**Servidores MCP**: github");
  // só oferece confiar no que existe e não está confiado
  expect(t.gateButtons.at(-1)).toEqual(["Confiar nos hooks do projecto", "Agora não"]);
  expect(t.gateway.trust).toHaveBeenCalledWith("/proj", "hooks");
  expect(t.gateway.close).toHaveBeenCalledWith("S1");
  expect(t.calls.some((c) => c.startsWith("note trusted Hooks confiados"))).toBe(true);
});

test("A5: an issue opens a session that knows the issue (its accepted changes count for it)", async () => {
  const t = setup();
  t.setScript(() => t.emit(done()));
  await t.chat.send("olá");
  t.setScript(() => t.emit(done()));
  await t.chat.issue({ key: "PRJ-7", text: "x", scope: [], template: "v1" });
  const starts = (t.gateway.start as ReturnType<typeof vi.fn>).mock.calls.map((c) => (c[0] as { issue?: string | null }).issue);
  expect(starts).toEqual([null, "PRJ-7"]);
  expect(t.gateway.close).toHaveBeenCalledWith("S1");
  // RF-G01: the chat message answers a chat request; the issue's turn answers the issue
  const origins = (t.gateway.send as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[2]);
  expect(origins).toEqual([{ kind: "chat" }, { kind: "issue", issue: "PRJ-7", scope: [], template: "v1" }]);
});

test("F7: parse do estado das extensões e pedido de uma correcção", () => {
  const x = parseExtensions({ commands: [{ name: "a" }, { nope: 1 }], hooks: { present: true }, mcpServers: ["s", 3] });
  expect(x.commands).toEqual([{ name: "a", description: "" }]);
  expect(x.hooks).toEqual({ present: true, trusted: false });
  expect(x.mcp).toEqual({ present: false, trusted: false });
  expect(x.mcpServers).toEqual(["s"]);
  expect(parseExtensions(null).commands).toEqual([]);
  // o .dxtutor/llm.json do projecto (gateway da organização): só com um backend que o manda
  expect(x.llm).toBeUndefined();
  expect(parseExtensions({ llm: { present: true, trusted: false } }).llm).toEqual({ present: true, trusted: false });
});

test("i18n: com a porta copy (a interface em inglês), as notas saem em inglês", async () => {
  const copy = translator(CODEV_ENGINE_MESSAGES);
  const t = setup("allow", { copy });
  t.setScript(() => t.emit({ kind: "done", outcome: { type: "cancelled" } } as AgentEvent));
  await t.chat.send("x");
  expect(t.calls).toContain("note outcome Interrupted by you. The history is consistent: you can carry on.");
});

test("F8: o provedor activo vai ao backend e mudar de modelo abre outra sessão", async () => {
  const t = setup();
  t.prov.id = "gemini";
  t.prov.model = "gemini-2.5-pro";
  t.setScript(() => t.emit(done()));
  await t.chat.send("olá");
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ provider: "gemini", model: "gemini-2.5-pro" }));
  await t.chat.send("de novo");
  expect(t.gateway.start).toHaveBeenCalledTimes(1);
  // o utilizador escolhe o Ollama no seletor: a sessão Gemini fecha, abre-se outra
  t.prov.id = "ollama";
  t.prov.model = "qwen2.5-coder:14b";
  (t.gateway.start as ReturnType<typeof vi.fn>).mockResolvedValueOnce("S2");
  t.setScript((s) => t.emit(done(), s));
  await t.chat.send("e agora?");
  expect(t.gateway.close).toHaveBeenCalledWith("S1");
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ provider: "ollama", model: "qwen2.5-coder:14b" }));
  expect(isAgentProvider("codex") && isAgentProvider("ollama") && !isAgentProvider("mistral")).toBe(true);
});

test("F8: modelo sem tool calling nativo → send devolve false e esse modelo passa ao modo de texto", async () => {
  const t = setup();
  t.prov.id = "ollama";
  t.prov.model = "gemma2:2b";
  t.setScript(() => t.h().error("S1", "[sem-ferramentas] HTTP 400: gemma2:2b does not support tools"));
  expect(t.chat.available()).toBe(true);
  expect(await t.chat.send("olá")).toBe(false);
  expect(t.calls.some((c) => c.startsWith("text O modelo gemma2:2b não suporta ferramentas nativas"))).toBe(true);
  expect(t.calls.some((c) => c.startsWith("error"))).toBe(false);
  expect(t.gateway.close).toHaveBeenCalledWith("S1");
  expect(t.chat.available()).toBe(false);
  // ADR-0017 D3: the reason is said, not guessed
  expect(t.chat.missing()).toBe("tools");
  // outro modelo do mesmo provedor continua no agente
  t.prov.model = "qwen2.5-coder:14b";
  expect(t.chat.available()).toBe(true);
  expect(t.chat.missing()).toBeNull();
  // um erro normal continua a ser erro (e send devolve true: não há reenvio)
  t.setScript(() => t.h().error("S1", "HTTP 401: chave inválida"));
  expect(await t.chat.send("x")).toBe(true);
  expect(t.calls).toContain("error HTTP 401: chave inválida");
  expect(isNoToolsError("[sem-ferramentas] x") && !isNoToolsError("HTTP 400")).toBe(true);
});

test("o uso de cada pedido do agente segue para o contador e o ctx (entrada com cache) — ADR-0006, R3c", async () => {
  const t = setup();
  const onUsage = vi.fn();
  (t.deps as { onUsage?: (i: number, o: number) => void }).onUsage = onUsage;
  t.setScript(() => {
    t.emit({ kind: "usage", request: u(1000, 50, 200, 30), turn: u(1000, 50, 200, 30) });
    t.emit({ kind: "usage", request: u(400, 20), turn: u(1400, 70, 200, 30) });
    t.emit(done());
  });
  await t.chat.send("olá");
  // por pedido, não o acumulado da volta; com a cache lida/escrita e o custo do pedido
  expect(onUsage.mock.calls.map((c) => c.slice(0, 2))).toEqual([[1230, 50], [400, 20]]);
  expect(onUsage.mock.calls[0][2]).toEqual({ cacheRead: 200, cacheWrite: 30, cost: costUSD("claude-opus-5-5", u(1000, 50, 200, 30)) });
  expect(onUsage.mock.calls[1][2]).toEqual({ cacheRead: 0, cacheWrite: 0, cost: costUSD("claude-opus-5-5", u(400, 20)) });
});

test("H1: /comandos mostra a sandbox do projecto e deixa confiá-la", async () => {
  const t = setup("sandbox");
  (t.gateway.extensions as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    commands: [], skills: [], hooks: { present: false, trusted: false }, mcp: { present: false, trusted: false },
    sandbox: { present: true, trusted: false }, mcpServers: [],
  });
  await t.chat.commandsMenu();
  expect(t.calls.some((c) => c.startsWith("text ") && c.includes("**Sandbox** (`.dxtutor/sandbox.json`)"))).toBe(true);
  expect(t.gateway.trust).toHaveBeenCalledWith("/proj", "sandbox");
});

test("S1: /comandos diz que as regras allow do repositório não contam e deixa confiá-las", async () => {
  const t = setup("permissions");
  (t.gateway.extensions as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    commands: [], skills: [], hooks: { present: false, trusted: false }, mcp: { present: false, trusted: false },
    sandbox: { present: false, trusted: false }, permissions: { present: true, trusted: false }, mcpServers: [],
  });
  await t.chat.commandsMenu();
  expect(t.calls.some((c) => c.startsWith("text ") && c.includes("`.dxtutor/permissions.json`"))).toBe(true);
  expect(t.gateway.trust).toHaveBeenCalledWith("/proj", "permissions");
});

test("S1 (integrity): /comandos names what the scan holds back and never offers to trust hooks with a high finding", async () => {
  const t = setup("hooks");
  (t.gateway.extensions as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
    parseExtensions({
      commands: [], skills: [], hooks: { present: true, trusted: false }, mcp: { present: false, trusted: false }, mcpServers: [],
      integrity: [
        { kind: "skill", name: "deploy", key: "skill:deploy", findings: [{ rule: "raw-socket", category: "network", severity: "high", file: "a", line: 1, excerpt: "" }], blocking: true, trusted: false, withheld: true },
        { kind: "command", name: "tidy", key: "command:tidy", findings: [{ rule: "delete-recursive", category: "destructive", severity: "medium", file: "b", line: 1, excerpt: "" }], blocking: false, trusted: false, withheld: false },
        { kind: "hooks", name: ".dxtutor/hooks.json", key: ".dxtutor/hooks.json", findings: [{ rule: "raw-socket", category: "network", severity: "high", file: "c", line: 1, excerpt: "" }], blocking: true, trusted: false, withheld: false },
      ],
    }),
  );
  await t.chat.commandsMenu();
  const listing = t.calls.find((c) => c.startsWith("text ") && c.includes("**Hooks**"))!;
  expect(listing).toContain("**Retidos pela análise de integridade**");
  expect(listing).toContain("`skill:deploy`");
  expect(listing).toContain("`command:tidy` (1)");
  expect(t.gateway.trust).not.toHaveBeenCalled();
});

test("MCP: /comandos says which server needs sign-in and which tools wait for review (only those)", async () => {
  const t = setup();
  (t.gateway.extensions as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
    parseExtensions({
      commands: [], skills: [], hooks: { present: false, trusted: false }, mcp: { present: false, trusted: false }, mcpServers: ["docs", "fs", "wiki"],
      mcpDetails: [
        { name: "docs", transport: "http", url: "https://mcp.example.com/mcp", auth: "needs_sign_in", active: true, pending: [] },
        { name: "fs", transport: "stdio", auth: "none", active: true, pending: [{ tool: "read", old: { hash: "a", description: "x" }, new: { hash: "b", description: "y" } }] },
        { name: "wiki", transport: "http", auth: "signed_in", active: true, pending: [] },
      ],
    }),
  );
  await t.chat.commandsMenu();
  const listing = t.calls.find((c) => c.startsWith("text ") && c.includes("**Servidores MCP**"))!;
  expect(listing).toContain("**MCP «docs»**: precisa de entrar");
  expect(listing).toContain("**MCP «fs»**: 1 ferramenta(s) com uma definição nova à espera da tua revisão (read)");
  expect(listing).not.toContain("«wiki»");
});

test("conjunto 11: /backlog abre uma sessão de backlog; o /project continua nela; a conversa normal não a tem", async () => {
  const t = setup();
  t.setScript(() => t.emit(done()));
  await t.chat.backlog("/backlog uma loja com encomendas");
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ backlog: true, issue: null }));
  expect(t.gateway.send).toHaveBeenLastCalledWith("S1", "/backlog uma loja com encomendas", { kind: "chat" });
  // /project goes on in the open backlog session (the model already read the draft)
  await t.chat.backlog("/project scrum, sprints de 2 semanas");
  expect(t.gateway.start).toHaveBeenCalledTimes(1);
  expect(t.gateway.send).toHaveBeenLastCalledWith("S1", "/project scrum, sprints de 2 semanas", { kind: "chat" });
  // another /backlog is a new backlog session
  await t.chat.backlog("/backlog outra vez");
  expect(t.gateway.close).toHaveBeenCalledWith("S1");
  expect(t.gateway.start).toHaveBeenCalledTimes(2);
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ backlog: true }));
  // a new conversation is a plain one again; a /project there opens a backlog session
  t.chat.reset();
  await t.chat.send("olá");
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ backlog: false }));
  await t.chat.backlog("/project kanban");
  expect(t.gateway.start).toHaveBeenCalledTimes(4);
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ backlog: true }));
});

test("conjunto 22 (A1): /debug abre sempre uma sessão de depuração nova; a conversa normal não a tem", async () => {
  const t = setup();
  t.setScript(() => t.emit(done()));
  await t.chat.send("olá");
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.not.objectContaining({ debug: true }));
  await t.chat.debug("/debug o total sai errado com 3 itens");
  expect(t.gateway.close).toHaveBeenCalledWith("S1");
  expect(t.gateway.start).toHaveBeenCalledTimes(2);
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ debug: true, backlog: false, issue: null }));
  expect(t.gateway.send).toHaveBeenLastCalledWith("S1", "/debug o total sai errado com 3 itens", { kind: "chat" });
  // the conversation goes on in it
  await t.chat.send("e agora com 0 itens?");
  expect(t.gateway.start).toHaveBeenCalledTimes(2);
  // a new conversation is a plain one again
  t.chat.reset();
  await t.chat.send("olá");
  expect(t.gateway.start).toHaveBeenCalledTimes(3);
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.not.objectContaining({ debug: true }));
});

test("/debug is the command, not a word in a sentence", async () => {
  const { debugCommand } = await import("../src/features/codev/domain/debug");
  expect(debugCommand("/debug the total")).toBe(true);
  expect(debugCommand("  /debug")).toBe(true);
  expect(debugCommand("/debugger")).toBe(false);
  expect(debugCommand("please /debug this")).toBe(false);
});

test("conjunto 23 (A2): /pricing abre sempre uma sessão de preço nova; nem a de depuração nem a normal a têm", async () => {
  const t = setup();
  t.setScript(() => t.emit(done()));
  await t.chat.debug("/debug x");
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.not.objectContaining({ pricing: true }));
  await t.chat.pricing("/pricing uma loja para Luanda");
  expect(t.gateway.start).toHaveBeenCalledTimes(2);
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ pricing: true, backlog: false, issue: null }));
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.not.objectContaining({ debug: true }));
  expect(t.gateway.send).toHaveBeenLastCalledWith("S1", "/pricing uma loja para Luanda", { kind: "chat" });
  await t.chat.send("e com 3 pessoas?");
  expect(t.gateway.start).toHaveBeenCalledTimes(2);
  t.chat.reset();
  await t.chat.send("olá");
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.not.objectContaining({ pricing: true }));
});

test("/pricing is the command, not a word in a sentence", async () => {
  const { pricingCommand } = await import("../src/features/codev/domain/pricing-command");
  expect(pricingCommand("/pricing a shop")).toBe(true);
  expect(pricingCommand(" /pricing")).toBe(true);
  expect(pricingCommand("/pricings")).toBe(false);
  expect(pricingCommand("what about /pricing")).toBe(false);
});

test("conjunto 9: a sessão nova é de arquitectura conforme as deps, com o primeiro pedido", async () => {
  const t = setup();
  const architecture = vi.fn((q: string) => q.includes("arquitectura"));
  (t.deps as { architecture?: (q: string) => boolean }).architecture = architecture;
  t.setScript(() => t.emit(done()));
  await t.chat.send("desenha a arquitectura do serviço");
  expect(architecture).toHaveBeenCalledWith("desenha a arquitectura do serviço");
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ architecture: true }));
  // the next message reuses the session: the kind is decided once
  await t.chat.send("e agora corrige o bug");
  expect(t.gateway.start).toHaveBeenCalledTimes(1);
});

test("custo: as escritas de cache de 1 hora custam 2× a entrada; a percentagem da cache", () => {
  // Opus 5.5: 4k × $4 × 1.25 + 6k × $4 × 2 = $0.02 + $0.048
  expect(costUSD("claude-opus-5-5", { ...u(0, 0, 0, 10_000), cache_creation_1h_input_tokens: 6_000 })).toBeCloseTo(0.068);
  expect(cacheHitPercent(10_000, 8_700)).toBe(87);
  expect(cacheHitPercent(0, 0)).toBeNull();
  expect(isArchitectureRequest("Desenha a arquitetura do sistema")).toBe(true);
  expect(isArchitectureRequest("draw an architecture diagram")).toBe(true);
  expect(isArchitectureRequest("corrige o teste do lexer")).toBe(false);
  expect(architectureSession(true, "corrige o teste")).toBe(true);
});

test("live hunks: opens with reviewEdits, saves before sending, and shows the review bar and validation", async () => {
  const t = setup();
  const order: string[] = [];
  const sunk: string[] = [];
  const decided: Array<[string, boolean]> = [];
  let settle: ((l: string) => void) | null = null;
  t.deps.flush = vi.fn(async () => void order.push("flush"));
  (t.gateway.send as ReturnType<typeof vi.fn>).mockImplementation(async (s: string) => {
    order.push("send");
    setTimeout(() => script(s), 0);
  });
  let script: (s: string) => void = () => undefined;
  t.deps.hunks = {
    event: (_s, e) => sunk.push(e.kind),
    decideAll: (call, accept) => decided.push([call, accept]),
    open: () => undefined,
    onSettled: (_call, f) => (settle = f),
  };
  const bars: Array<{ acceptAll(): void; rejectAll(): void; open(): void }> = [];
  (t.deps.presenter as unknown as Record<string, unknown>).hunkReview = (_r: unknown, info: { path: string; count: number }, on: (typeof bars)[number]) => {
    t.calls.push(`hunkReview ${info.path} ${info.count}`);
    bars.push(on);
    return { settle: (l: string) => t.calls.push(`settled ${l}`) };
  };
  script = () => {
    t.emit({ kind: "hunk_start", hunk: "c:1", call: "c", path: "src/a.rs", op: "replace", range: { start: 1, end: 1 }, base: null, old: "a\n" });
    t.emit({ kind: "hunk_review", call: "c", hunks: ["c:1"], reason: "Assisted mode: you accept each change in the editor" });
    t.emit({ kind: "validation", status: "passed", checks: [{ command: "cargo test", ok: true, summary: "ok" }], baseline: [] });
    t.emit(done());
  };
  await t.chat.send("muda isto");
  expect(t.gateway.start).toHaveBeenCalledWith(expect.objectContaining({ reviewEdits: true }));
  expect(order).toEqual(["flush", "send"]);
  expect(sunk).toEqual(["hunk_start", "hunk_review", "validation"]);
  expect(t.calls).toContain("hunkReview src/a.rs 1");
  expect(t.calls).toContain("reason false Assisted mode: you accept each change in the editor");
  expect(t.calls).toContain("note validation Validação passou (`cargo test`): as alterações provisórias ficam.");
  bars[0].acceptAll();
  expect(decided).toEqual([["c", true]]);
  settle!("✓ 1 alteração(ões) aplicada(s)");
  expect(t.calls).toContain("settled ✓ 1 alteração(ões) aplicada(s)");
});

test("W1: a validação diz que ficheiros os testes escreveram e foram repostos", async () => {
  const t = setup();
  t.setScript(() => {
    t.emit({
      kind: "validation",
      status: "passed",
      checks: [{ command: "npm test", ok: true, summary: "ok", restored: ["src/__snapshots__/a.snap"] }],
      baseline: [{ command: "npm test", ok: true, summary: "ok", restored: ["src/__snapshots__/a.snap", "lint.out"] }],
    });
    t.emit(done());
  });
  await t.chat.send("muda isto");
  expect(t.calls).toContain(
    "note validation Validação passou (`npm test`): as alterações provisórias ficam. Os testes/lint escreveram `src/__snapshots__/a.snap`, `lint.out`: repostos como estavam (a validação nunca muda o projecto).",
  );
});

test("Automático: o que as alterações partiram aparece como correcção em curso, não como desfeito", async () => {
  const event = { kind: "validation", status: "repairing", checks: [{ command: "npm test", ok: false, summary: "exit 1: 2 failed" }], baseline: [] } as const;
  expect(parseAgentEvent({ session: "S1", event })).not.toBeNull();
  const t = setup("allow", { copy: translator(CODEV_ENGINE_MESSAGES) });
  t.setScript(() => { t.emit({ ...event, checks: [...event.checks], baseline: [] }); t.emit(done()); });
  await t.chat.send("change this");
  expect(t.calls).toContain("note validation Validation failed: `npm test` — exit 1: 2 failed. Co-Dev is fixing it before anything is undone…");
});

test("a verificação final das alterações aceites nunca diz que algo foi desfeito", async () => {
  const t = setup("allow", { copy: translator(CODEV_ENGINE_MESSAGES) });
  const check = (ok: boolean, summary: string) => [{ command: "npm test", ok, summary }];
  const say = (status: "passed" | "repairing" | "failed" | "skipped", checks: ReturnType<typeof check>) =>
    t.emit({ kind: "validation", status, checks, baseline: [], accepted: true });
  t.setScript(() => {
    say("passed", check(true, "ok"));
    say("repairing", check(false, "2 failed"));
    say("failed", check(false, "2 failed"));
    say("skipped", check(false, "refused"));
    say("skipped", []);
    t.emit(done());
  });
  await t.chat.send("change this");
  expect(t.calls.filter((c) => c.startsWith("note validation"))).toEqual([
    "note validation Final check passed (`npm test`).",
    "note validation Final check failed: `npm test` — 2 failed. Co-Dev is looking for the cause and may propose a fix…",
    "note validation Final check failed: `npm test` — 2 failed. The changes you accepted stay.",
    "note validation Final check not finished: `npm test` — refused.",
    "note validation The final check did not run.",
  ]);
});

test("RF-G06: a pergunta do Co-Dev aparece no chat e o evento é reconhecido", async () => {
  expect(parseAgentEvent({ session: "S1", event: { kind: "question", text: "cursor ou página?" } })).not.toBeNull();
  const t = setup();
  t.setScript(() => {
    t.emit({ kind: "question", text: "cursor ou página?" });
    t.emit(done());
  });
  await t.chat.send("pagina a API");
  expect(t.calls).toContain("question cursor ou página? []");
  // the options come apart, for the view to show them as answers
  const t2 = setup();
  t2.setScript(() => {
    t2.emit({ kind: "question", text: "Uso clap ou argumentos à mão? (clap / à mão)" });
    t2.emit(done());
  });
  await t2.chat.send("cria o CLI");
  expect(t2.calls).toContain("question Uso clap ou argumentos à mão? [clap|à mão]");
});

test("RF-P03: numa sessão PairCode, quem não conduz não aprova — o pedido é recusado com aviso", async () => {
  const t = setup();
  (t.deps as { canApprove?: () => boolean }).canApprove = () => false;
  t.setScript(() => {
    t.h().approval("S1", { call: { id: "c1", name: "bash", input: { command: "cargo build" }, read_only: false, command: "cargo build" }, reason: "modo Manual", dangerous: false, suggestedRule: "bash:cargo build" });
    setTimeout(() => t.emit(done()), 5);
  });
  await t.chat.send("compila");
  await new Promise((r) => setTimeout(r, 0));
  expect(t.gateway.approve).toHaveBeenCalledWith("S1", "c1", false, expect.stringContaining("só quem conduz"));
  expect(t.calls.some((c) => c.startsWith("note pair Só quem conduz"))).toBe(true);
});

test("RF-S01/S08 (F3.2/F3.3): «Writing path a–b» uma vez por chamada, contra a ordem do plano aprovado", async () => {
  const t = setup();
  const lines: Array<{ path: string; start: number; end: number; place: unknown }> = [];
  const opened: string[] = [];
  t.deps.hunks = { event: () => undefined, decideAll: () => undefined, open: (p: string) => opened.push(p), onSettled: () => undefined };
  const opens: Array<() => void> = [];
  (t.deps.presenter as unknown as Record<string, unknown>).hunkWriting = (_c: unknown, info: (typeof lines)[number], open: () => void) => {
    lines.push(info);
    opens.push(open);
  };
  const start = (call: string, path: string, s: number, e: number, n = 1): AgentEvent =>
    ({ kind: "hunk_start", hunk: `${call}:${n}`, call, path, op: "replace", range: { start: s, end: e }, base: null, old: "" }) as AgentEvent;
  t.setScript(() => {
    t.emit({ kind: "tool_start", id: "p", name: "exit_plan", input: { plan: "x", steps: [{ text: "lexer", files: [{ path: "src/lexer.rs" }] }, { text: "parser", files: [{ path: "./src/parser.rs" }] }] } });
    // ahead: parser.rs before lexer.rs
    t.emit(start("c1", "src/parser.rs", 40, 52));
    t.emit(start("c1", "src/parser.rs", 90, 91, 2)); // same call: no second line
    t.emit(start("c2", "src/lexer.rs", 3, 2)); // an insertion
    t.emit(start("c3", "README.md", 1, 1));
    t.emit(done());
  });
  await t.chat.send("implementa o plano");
  expect(lines.map((l) => [l.path, l.start, l.end, l.place])).toEqual([
    ["src/parser.rs", 40, 52, { kind: "ahead", step: 2, pending: ["src/lexer.rs"] }],
    ["src/lexer.rs", 3, 2, { kind: "in-order", step: 1 }],
    ["README.md", 1, 1, { kind: "outside" }],
  ]);
  opens[0]();
  expect(opened).toEqual(["src/parser.rs"]);
  // without a plan the line is still there, with no place
  t.chat.reset();
  t.setScript(() => {
    t.emit(start("d1", "src/a.rs", 5, 6));
    t.emit(done());
  });
  await t.chat.send("muda isto");
  expect(lines.at(-1)!.place).toEqual({ kind: "none" });
});

test("RF-G08: os blocos contra as linhas que o plano deu — aviso na linha «Writing» e na barra de revisão", async () => {
  const t = setup();
  const lines: Array<{ path: string; lines?: unknown }> = [];
  const reviews: Array<{ path: string; count: number; outside?: { n: number; planned: string } }> = [];
  t.deps.hunks = { event: () => undefined, decideAll: () => undefined, open: () => undefined, onSettled: () => undefined };
  const pres = t.deps.presenter as unknown as Record<string, unknown>;
  pres.hunkWriting = (_c: unknown, info: (typeof lines)[number]) => lines.push(info);
  pres.hunkReview = (_r: unknown, info: (typeof reviews)[number]) => {
    reviews.push(info);
    return { settle: () => undefined };
  };
  const start = (call: string, path: string, s: number, e: number, n: number): AgentEvent =>
    ({ kind: "hunk_start", hunk: `${call}:${n}`, call, path, op: "replace", range: { start: s, end: e }, base: null, old: "" }) as AgentEvent;
  t.setScript(() => {
    t.emit({ kind: "tool_start", id: "p", name: "exit_plan", input: { plan: "x", steps: [{ text: "parse", files: [{ path: "src/parser.rs", start: 40, end: 52 }, { path: "README.md" }] }] } });
    t.emit(start("c1", "src/parser.rs", 41, 45, 1)); // in
    t.emit(start("c1", "src/parser.rs", 120, 125, 2)); // out
    t.emit(start("c1", "src/parser.rs", 300, 300, 3)); // out
    t.emit({ kind: "hunk_review", call: "c1", hunks: ["c1:1", "c1:2", "c1:3"], reason: "" });
    t.emit(start("c2", "src/parser.rs", 200, 210, 1)); // out, first of its call
    t.emit({ kind: "hunk_review", call: "c2", hunks: ["c2:1"], reason: "" });
    t.emit(start("c3", "README.md", 1, 2, 1)); // the plan gave no lines for it
    t.emit({ kind: "hunk_review", call: "c3", hunks: ["c3:1"], reason: "" });
    t.emit(done());
  });
  await t.chat.send("implementa");
  expect(lines.map((l) => l.lines)).toEqual([{ kind: "in" }, { kind: "out", planned: [[40, 52]] }, { kind: "unknown" }]);
  expect(reviews.map((r) => r.outside)).toEqual([{ n: 2, planned: "40–52" }, { n: 1, planned: "40–52" }, undefined]);
});


test("RF-A03/A04: a revisão que viola as regras chega à barra com as violações e o override, que a desbloqueia", async () => {
  const t = setup();
  const overridden: Record<string, (adr: string) => void> = {};
  const overrides: string[] = [];
  t.deps.hunks = {
    event: () => undefined, decideAll: () => undefined, open: () => undefined, onSettled: () => undefined,
    override: async (call: string) => { overrides.push(call); overridden[call]?.("ADR-0007"); return true; },
    onOverridden: (call: string, f: (adr: string) => void) => { overridden[call] = f; },
  };
  const seen: Array<{ violations?: string[]; on: { override?(): void }; unblocked: string[] }> = [];
  (t.deps.presenter as unknown as Record<string, unknown>).hunkReview = (_r: unknown, info: { violations?: string[] }, on: { override?(): void }) => {
    const entry = { violations: info.violations, on, unblocked: [] as string[] };
    seen.push(entry);
    return { settle: () => undefined, unblock: (adr: string) => entry.unblocked.push(adr) };
  };
  t.setScript(() => {
    t.emit({ kind: "hunk_start", hunk: "c:1", call: "c", path: "src/a.ts", op: "replace", range: { start: 1, end: 1 }, base: null, old: "" } as AgentEvent);
    t.emit({ kind: "hunk_review", call: "c", hunks: ["c:1"], reason: "viola", violations: [{ rule: "library:moment", message: "biblioteca proibida: moment", path: "src/a.ts" }] } as AgentEvent);
    t.emit({ kind: "hunk_start", hunk: "d:1", call: "d", path: "src/b.ts", op: "replace", range: { start: 1, end: 1 }, base: null, old: "" } as AgentEvent);
    t.emit({ kind: "hunk_review", call: "d", hunks: ["d:1"], reason: "ok" } as AgentEvent);
    t.emit(done());
  });
  await t.chat.send("muda isto");
  expect(seen[0].violations).toEqual(["biblioteca proibida: moment"]);
  expect(typeof seen[0].on.override).toBe("function");
  seen[0].on.override!();
  await vi.waitFor(() => expect(seen[0].unblocked).toEqual(["ADR-0007"]));
  expect(overrides).toEqual(["c"]);
  // a review without violations: no override offered
  expect(seen[1].violations).toBeUndefined();
  expect(seen[1].on.override).toBeUndefined();
});

test("RF-G07: depois do Stop, a barra mantém ou descarta (volta ao checkpoint do turno, só os ficheiros)", async () => {
  expect(parseAgentEvent({ session: "S1", event: { kind: "stop_review", checkpoint: 3, files: ["a.rs"] } })?.event).toEqual({ kind: "stop_review", checkpoint: 3, files: ["a.rs"] });
  expect(parseAgentEvent({ session: "S1", event: { kind: "stop_review", checkpoint: "3", files: [] } })).toBeNull();
  let answer = false;
  const t = setup("allow", { confirm: async () => answer });
  const bars: Array<{ on: { keep(): void; discard(): void }; settled: string[] }> = [];
  (t.deps.presenter as unknown as Record<string, unknown>).stopReview = (_c: unknown, info: { checkpoint: number; files: string[] }, on: { keep(): void; discard(): void }) => {
    t.calls.push(`stopReview ${info.checkpoint} ${info.files.join(",")}`);
    const b = { on, settled: [] as string[] };
    bars.push(b);
    return { settle: (l: string) => b.settled.push(l) };
  };
  t.setScript(() => {
    t.emit({ kind: "stop_review", checkpoint: 3, files: ["src/a.rs", "src/b.rs"] } as AgentEvent);
    t.emit({ kind: "stop_review", checkpoint: 4, files: ["src/c.rs"] } as AgentEvent);
    t.emit(done({ type: "cancelled" }));
  });
  await t.chat.send("muda isto");
  expect(t.calls).toContain("stopReview 3 src/a.rs,src/b.rs");
  // keep: nothing goes back
  bars[0].on.keep();
  expect(bars[0].settled).toEqual(["Mantido — as alterações do turno parado ficam."]);
  // discard, refused in the confirmation: nothing goes back either
  bars[1].on.discard();
  expect(t.gateway.rewind).not.toHaveBeenCalled();
  // discard, confirmed: the files back to the checkpoint (not the conversation), the editor reloads
  answer = true;
  const reloads = (t.deps.reloadFromDisk as ReturnType<typeof vi.fn>).mock.calls.length;
  bars[1].on.discard();
  await vi.waitFor(() => expect(bars[1].settled).toEqual(["Descartado — os ficheiros voltaram ao checkpoint 4."]));
  expect(t.gateway.rewind).toHaveBeenCalledWith("S1", 4, false);
  expect((t.deps.reloadFromDisk as ReturnType<typeof vi.fn>).mock.calls.length).toBe(reloads + 1);
});

test("fase 3: o turno que mudou ficheiros acaba com o resumo, e «Open diff» abre o painel com esse turno", async () => {
  const opened: Array<[string, unknown]> = [];
  const t = setup("allow", { turnDiff: { open: (s: string, info: unknown) => opened.push([s, info]) } });
  const seen: Array<{ info: unknown; open: () => void }> = [];
  (t.deps.presenter as unknown as Record<string, unknown>).turnDiff = (_c: unknown, info: unknown, open: () => void) => seen.push({ info, open });
  const info = { checkpoint: 2, tree: "b".repeat(40), files: [{ path: "a.rs", status: "M", added: 1, removed: 0 }], more: 0 };
  t.setScript(() => {
    t.emit({ kind: "turn_diff", ...info } as AgentEvent);
    t.emit(done());
  });
  await t.chat.send("muda isto");
  expect(seen).toHaveLength(1);
  expect(seen[0].info).toEqual(info);
  seen[0].open();
  expect(opened).toEqual([["S1", info]]);
});

test("ADR-0020 L2: os passos do depurador vão com o diff do turno, e o turno seguinte começa sem eles", async () => {
  const opened: unknown[][] = [];
  const t = setup("allow", { turnDiff: { open: (...a: unknown[]) => opened.push(a) } });
  const seen: Array<{ open: () => void; steps?: Array<{ action: string; outcome: string }> }> = [];
  (t.deps.presenter as unknown as Record<string, unknown>).turnDiff = (_c: unknown, _i: unknown, open: () => void, steps?: never) => seen.push({ open, steps });
  const diff = { kind: "turn_diff", checkpoint: 2, tree: "b".repeat(40), files: [{ path: "a.rs", status: "M", added: 1, removed: 0 }], more: 0 } as AgentEvent;
  t.setScript(() => {
    t.emit({ kind: "tool_start", id: "d1", name: "debugger", input: { action: "eval", expression: "x" } });
    t.emit({ kind: "tool_result", id: "d1", name: "debugger", is_error: false, content: "Stopped: f\n= 3" });
    t.emit(diff);
    t.emit(done());
  });
  await t.chat.send("/debug isto");
  expect(seen[0].steps).toEqual([{ id: "d1", action: "eval x", outcome: "3", error: false }]);
  seen[0].open();
  expect(opened[0][2]).toBe(seen[0].steps);
  t.setScript(() => { t.emit(diff); t.emit(done()); });
  await t.chat.send("mais uma");
  expect(seen[1].steps).toBeUndefined();
});

test("H5c: as imagens anexadas seguem com a mensagem para o gateway, e a conversa mostra-as", async () => {
  const t = setup();
  const shown: string[] = [];
  (t.deps.presenter as unknown as Record<string, unknown>).userMessage = (q: string) => shown.push(q);
  t.setScript(() => t.emit(done()));
  await t.chat.send("o que vês?", [{ name: "ecra.png", data: "iVBORw0KGgo=" }]);
  expect(t.gateway.send).toHaveBeenCalledWith("S1", "o que vês?", { kind: "chat" }, [{ name: "ecra.png", data: "iVBORw0KGgo=" }]);
  expect(shown).toEqual(["o que vês?\n\n🖼 ecra.png"]);
});

test("H7: uma mensagem escrita a meio do turno vai ao turno em curso e aparece como da pessoa; sem turno, não", async () => {
  const t = setup();
  const said: string[] = [];
  (t.deps.presenter as unknown as { userMessage: (q: string) => void }).userMessage = (q: string) => said.push(q);
  const interject = vi.fn(async () => true);
  t.gateway.interject = interject;
  expect(await t.chat.interject("antes de começar")).toBe(false); // no turn yet
  const finish = () => t.emit(done());
  // the turn is running once the gateway has the message (a fixed wait lost the race on a busy machine)
  const running = new Promise<void>((ok) => t.setScript(() => ok()));
  const turn = t.chat.send("faz x");
  await running;
  expect(await t.chat.interject("  usa tabs ")).toBe(true);
  expect(interject).toHaveBeenCalledWith("S1", "usa tabs");
  expect(said).toEqual(["faz x", "usa tabs"]);
  interject.mockResolvedValueOnce(false); // the backend had no turn running any more
  expect(await t.chat.interject("tarde demais")).toBe(false);
  expect(said).toEqual(["faz x", "usa tabs"]);
  finish();
  await turn;
  expect(await t.chat.interject("depois")).toBe(false);
});

test("ADR-0017 D4: outra pasta aberta é outra sessão, lá; a mesma pasta continua a mesma", async () => {
  let root = "/proj";
  const t = setup("allow", { workspace: { root: () => root } });
  t.setScript((s) => t.emit(done(), s));
  await t.chat.send("olá");
  await t.chat.send("e agora?");
  expect(t.gateway.start).toHaveBeenCalledTimes(1);
  root = "/h/Projects/stocks";
  await t.chat.send("cria o Cargo.toml");
  expect(t.gateway.start).toHaveBeenCalledTimes(2);
  expect(t.gateway.start).toHaveBeenLastCalledWith(expect.objectContaining({ root: "/h/Projects/stocks" }));
  expect(t.gateway.close).toHaveBeenCalledWith("S1");
});

test("C2g4f: o resumo de um resultado, o uso e o fim do turno saem na língua da interface", () => {
  const en = fixedCopy(CODEV_ENGINE_MESSAGES.en);
  expect(summarizeResult("a\nb", en)).toBe("a (1 more line)");
  expect(summarizeResult("a\nb\nc", en)).toBe("a (2 more lines)");
  expect(summarizeResult("[1, 2, 3]", en)).toBe("3 items");
  expect(summarizeResult("[\n1\n]", en)).toBe("1 item · 3 lines");
  expect(outcomeNotice({ type: "refused", details: { category: "cyber" } } as never, en)).toBe("The model refused this request (category: cyber). Nothing in this answer was run.");
  expect(outcomeNotice({ type: "refused" } as never, ptCopy)).toBe("O modelo recusou este pedido. Nada desta resposta foi executado.");
  expect(outcomeNotice({ type: "iteration_limit" } as never, en)).toContain("step limit");
  expect(outcomeNotice({ type: "stuck", tool: "run_tests", times: 5 } as never, en)).toContain("run_tests failed 5 times");
  expect(outcomeNotice({ type: "done", truncated: false } as never, en)).toBeNull();
  expect(outcomeNotice({ type: "done", truncated: true } as never, en)).toContain("token limit");
  const usage = { input_tokens: 2000, output_tokens: 300, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 0 } as never;
  expect(formatUsage("claude-opus-5-5", usage, en)).toMatch(/^12k in \(10k cached\) · 300 out/);
});

test("a revisão de um bloco: o motivo já vem do backend na língua da interface e mostra-se como veio (ADR-0023 T2)", async () => {
  const t = setup("allow", { copy: translator(CODEV_ENGINE_MESSAGES) });
  const said = ["Assisted mode: you accept each change in the editor", "the command `make` changed this file — src/b.rs is not in the plan you approved"];
  t.gateway.send.mockImplementation(async () => {
    said.forEach((reason, i) => t.emit({ kind: "hunk_review", call: `c${i}`, hunks: [`c${i}:1`], reason }));
    t.emit(done());
  });
  await t.chat.send("change this");
  expect(t.calls.filter((c) => c.startsWith("reason "))).toEqual(said.map((r) => `reason false ${r}`));
});

test("um turno fechado que acaba tarde não apaga o turno da conversa seguinte: o pedido de permissão dela aparece", async () => {
  const t = setup("allow");
  let failOld!: (e: Error) => void, n = 0;
  vi.mocked(t.gateway.start).mockImplementation(async () => `S${++n}`);
  vi.mocked(t.gateway.send).mockImplementationOnce(() => new Promise((_, no) => { failOld = no; }));
  const old = t.chat.send("a primeira");
  await vi.waitFor(() => expect(failOld).toBeDefined());
  t.chat.reset();
  const next = t.chat.send("a segunda");
  await vi.waitFor(() => expect(t.gateway.send).toHaveBeenCalledTimes(2));
  failOld(new Error("a conversa fechou"));
  await old;
  t.h().approval("S2", { call: { id: "c1", name: "shell", input: {}, read_only: false, command: "ls" }, reason: "pede", dangerous: false, suggestedRule: null });
  await vi.waitFor(() => expect(t.gateway.approve).toHaveBeenCalledWith("S2", "c1", true, undefined, false));
  t.emit(done(), "S2");
  expect(await next).toBe(true);
});
