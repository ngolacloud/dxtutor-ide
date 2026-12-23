// W4: os agentes externos pelo Agent Client Protocol — a transcrição (domínio), o caso de uso com fakes (aprovar e
// auditar antes de lançar, o comando EXACTO, as escritas na revisão de hunks, as permissões, o fim do turno, parar)
// e a vista do separador (a caixa de texto sobrevive a cada actualização).
import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
import { bootApp, store } from "./harness";
import { acpCommand, MAX_ENTRIES, parseAuthRefusal, parsePermission, reduceUpdate, speaksAcp, stopNote, type AcpEntry } from "../src/features/agents/domain/acp";
import { makeAcpRuns } from "../src/features/agents/application/acp-service";
import type { AcpBackend } from "../src/features/agents/application/ports";
import type { AgentCli } from "../src/features/agents/domain/agents";
import { authHtml, makeAcpViews, transcriptHtml } from "../src/features/agents/ui/acp-view";
import { translator } from "../src/app/i18n";
import { AGENTS_MESSAGES, type AgentsKey } from "../src/features/agents/ui/messages";

const t = translator(AGENTS_MESSAGES);
const tt = (k: string, p?: Record<string, string | number>): string => t(k as AgentsKey, p);

const chunk = (text: string, kind = "agent_message_chunk") => ({ sessionUpdate: kind, content: { type: "text", text } });

test("the transcript joins the chunks, follows the tool calls and keeps one plan", () => {
  let e: AcpEntry[] = [];
  e = reduceUpdate(e, chunk("Let me "));
  e = reduceUpdate(e, chunk("look."));
  e = reduceUpdate(e, chunk("hmm", "agent_thought_chunk"));
  e = reduceUpdate(e, { sessionUpdate: "tool_call", toolCallId: "t1", title: "Edit a.ts", kind: "edit", status: "pending" });
  e = reduceUpdate(e, { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" });
  e = reduceUpdate(e, { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "nonsense" });
  e = reduceUpdate(e, { sessionUpdate: "plan", entries: [{ content: "a", status: "pending" }] });
  e = reduceUpdate(e, { sessionUpdate: "plan", entries: [{ content: "a", status: "completed" }, { content: "b", status: "pending" }] });
  e = reduceUpdate(e, { sessionUpdate: "available_commands_update", availableCommands: [] });
  expect(e).toEqual([
    { kind: "agent", text: "Let me look." },
    { kind: "thought", text: "hmm" },
    { kind: "tool", id: "t1", title: "Edit a.ts", tool: "edit", status: "completed" },
    { kind: "plan", items: [{ content: "a", status: "completed" }, { content: "b", status: "pending" }] },
  ]);
  let many: AcpEntry[] = [];
  for (let i = 0; i < MAX_ENTRIES + 5; i++) many = reduceUpdate(many, { sessionUpdate: "tool_call", toolCallId: `t${i}`, title: "x" });
  expect(many.length).toBe(MAX_ENTRIES);
  expect(stopNote("end_turn")).toBeNull();
  expect(stopNote("refusal")).toBe("refusal");
  expect(parsePermission({ request: "perm-1", toolCall: { title: "Run tests" }, options: [{ optionId: "y", name: "Allow", kind: "allow_once" }, { bad: 1 }] }))
    .toEqual({ request: "perm-1", title: "Run tests", options: [{ optionId: "y", name: "Allow", kind: "allow_once" }] });
  expect(parsePermission({ options: [] })).toBeNull();
});

const CLI: AgentCli = {
  id: "gemini-cli", label: "Gemini CLI", program: "gemini", found: "/bin/gemini", install: "npm i -g g",
  acp: { program: "gemini", args: ["--acp"], found: "/bin/gemini", install: "npm i -g g" },
};

test("the command approved is the one the backend runs, and only installed entry points count", () => {
  expect(acpCommand(CLI.acp!)).toBe("/bin/gemini --acp");
  expect(speaksAcp(CLI)).toBe(true);
  expect(speaksAcp({ ...CLI, acp: { ...CLI.acp!, found: null } })).toBe(false);
  expect(speaksAcp({ ...CLI, acp: null })).toBe(false);
});

function world(o: { approve?: boolean; auditFails?: boolean; startFails?: boolean; choose?: string | null; startErrors?: string[]; promptError?: string } = {}) {
  const startErrors = [...(o.startErrors ?? [])];
  const signIns: string[] = [];
  let n = 0;
  const log: string[] = [];
  const audits: Record<string, unknown>[] = [];
  const toasts: string[] = [];
  const hunkEvents: unknown[] = [];
  const approvals: { command: string; list?: { items: string[] } }[] = [];
  let reviewer: ((call: string, d: { hunk: string; accept: boolean }[]) => Promise<void>) | null = null;
  let finishTurn: (r: string) => void = () => {};
  const backend: AcpBackend = {
    available: () => true,
    start: async (root, agent, command) => {
      log.push(`start ${root} ${agent} ${command}`);
      if (o.startFails) throw new Error("the agent exited: boom");
      const err = startErrors.shift();
      if (err) throw new Error(err);
      return { run: `acp-${++n}`, agent, label: "Gemini CLI", command, root };
    },
    prompt: (run, text) => {
      log.push(`prompt ${run} ${text}`);
      if (o.promptError) return Promise.reject(new Error(o.promptError));
      return new Promise((r) => { finishTurn = r; });
    },
    cancel: async (run) => { log.push(`cancel ${run}`); },
    review: async (run, call, d) => { log.push(`review ${run} ${call} ${d.map((x) => `${x.hunk}:${x.accept}`).join(",")}`); },
    permission: async (run, request, option) => { log.push(`permission ${run} ${request} ${option}`); },
    stop: async (run) => { log.push(`stop ${run}`); },
    onEvent: () => {},
  };
  const acp = makeAcpRuns({
    backend,
    human: { approve: async (r) => { approvals.push(r); return { approved: o.approve ?? true, reason: "", decidedAt: 7 }; } },
    choose: async () => (o.choose === undefined ? "y" : o.choose),
    audit: { record: async (_root, e) => { if (o.auditFails) throw new Error("no db"); audits.push(e); } },
    workspace: { root: () => "/w" },
    notifier: { toast: (m) => toasts.push(m) },
    copy: tt,
    hunks: (session, review) => { log.push(`hunks ${session}`); reviewer = review; return { event: (e) => hunkEvents.push(e), close: () => log.push(`close ${session}`) }; },
    signIn: async (agent) => { signIns.push(agent); },
    cliOf: async (agent) => (agent === CLI.id ? CLI : undefined),
    now: () => 1000,
  });
  return { acp, log, audits, toasts, hunkEvents, approvals, signIns, review: () => reviewer!, finish: (r: string) => finishTurn(r) };
}

test("starting asks with the exact command, audits before and with the result, and opens the editor review", async () => {
  const w = world();
  const r = await w.acp.start(CLI);
  expect(r?.id).toBe("acp-1");
  expect(w.approvals[0].command).toBe("/bin/gemini --acp");
  // os comandos dele correm fora da sandbox; numa pasta git o que escrevem volta como blocos (2026-12-22)
  expect(w.approvals[0].list!.items.join(" ")).toMatch(/outside dxtutor's sandbox\. In a git folder, the files a command changed are put back/);
  expect(w.audits.map((a) => [a.action, a.outcome])).toEqual([["agents.acp.start", undefined], ["agents.acp.start", "ok"]]);
  expect(w.log).toEqual(["start /w gemini-cli /bin/gemini --acp", "hunks acp:acp-1"]);
  // the writes go to the editor; the decisions back to this run
  await w.acp.handle({ run: "acp-1", kind: "hunk", event: { kind: "hunk_review", call: "acp-1", hunks: ["h1"] } });
  await w.acp.handle({ run: "acp-9", kind: "hunk", event: { kind: "x" } });
  expect(w.hunkEvents).toEqual([{ kind: "hunk_review", call: "acp-1", hunks: ["h1"] }]);
  await w.review()("acp-1", [{ hunk: "h1", accept: true }]);
  expect(w.log).toContain("review acp-1 acp-1 h1:true");
});

test("refused, unaudited or failed starts run nothing", async () => {
  const no = world({ approve: false });
  expect(await no.acp.start(CLI)).toBeNull();
  expect(no.log).toEqual([]);
  expect(no.audits[0]).toMatchObject({ approved: false });
  const blind = world({ auditFails: true });
  expect(await blind.acp.start(CLI)).toBeNull();
  expect(blind.log).toEqual([]);
  expect(blind.toasts[0]).toMatch(/audit log/);
  const bad = world({ startFails: true });
  expect(await bad.acp.start(CLI)).toBeNull();
  expect(bad.audits.map((a) => a.outcome)).toEqual([undefined, "failed"]);
  const none = world();
  expect(await none.acp.start({ ...CLI, acp: { ...CLI.acp!, found: null } })).toBeNull();
  expect(none.toasts[0]).toMatch(/not installed/);
  expect(await none.acp.start({ ...CLI, acp: null })).toBeNull();
});

test("a turn: one prompt at a time, the updates, a permission the person picks, the end", async () => {
  const w = world();
  await w.acp.start(CLI);
  const turn = w.acp.prompt("acp-1", "  fix the bug ");
  void w.acp.prompt("acp-1", "again");
  expect(w.acp.get("acp-1")!.busy).toBe(true);
  await w.acp.handle({ run: "acp-1", kind: "update", update: chunk("On it.") });
  await w.acp.handle({ run: "acp-1", kind: "permission", request: "perm-1", toolCall: { title: "Run tests" }, options: [{ optionId: "y", name: "Allow", kind: "allow_once" }] });
  w.finish("refusal");
  await turn;
  const r = w.acp.get("acp-1")!;
  expect(r.busy).toBe(false);
  expect(w.log.filter((l) => l.startsWith("prompt"))).toEqual(["prompt acp-1 fix the bug"]);
  expect(w.log).toContain("permission acp-1 perm-1 y");
  expect(r.entries.map((e) => e.kind)).toEqual(["you", "agent", "note", "note"]);
  expect(transcriptHtml(r, tt)).toMatch(/turn ended: refusal/);
  // a dismissed permission is a refusal
  const w2 = world({ choose: null });
  await w2.acp.start(CLI);
  await w2.acp.handle({ run: "acp-1", kind: "permission", request: "perm-2", toolCall: {}, options: [{ optionId: "y", name: "Allow", kind: "allow_once" }] });
  expect(w2.log).toContain("permission acp-1 perm-2 null");
  // stopping closes the editor review; only then can it be dismissed
  w.acp.dismiss("acp-1");
  expect(w.acp.get("acp-1")).toBeDefined();
  await w.acp.stop("acp-1");
  expect(w.log.slice(-2)).toEqual(["stop acp-1", "close acp:acp-1"]);
  await w.acp.prompt("acp-1", "more");
  expect(w.log.filter((l) => l.startsWith("prompt")).length).toBe(1);
  w.acp.dismiss("acp-1");
  expect(w.acp.get("acp-1")).toBeUndefined();
});

test("an edit the backend could not review is said in the transcript", async () => {
  const w = world();
  await w.acp.start(CLI);
  expect(w.approvals[0].list!.items.join(" ")).toMatch(/ask first/);
  await w.acp.handle({ run: "acp-1", kind: "notice", code: "edit_unreviewed", path: "other.txt" });
  await w.acp.handle({ run: "acp-1", kind: "notice", code: "edit_differs", path: "notes.txt" });
  await w.acp.handle({ run: "acp-1", kind: "notice", code: "unknown", path: "x" });
  await w.acp.handle({ run: "acp-1", kind: "notice", code: "permission_unrecorded", path: "cargo test", error: "disk full" });
  const notes = w.acp.get("acp-1")!.entries.filter((e) => e.kind === "note");
  expect(notes).toEqual([
    { kind: "note", text: expect.stringMatching(/^other\.txt: the agent changed this file without asking/), tone: "error" },
    { kind: "note", text: expect.stringMatching(/^notes\.txt: what the agent wrote is not what you accepted/), tone: "error" },
    { kind: "note", text: expect.stringMatching(/^«cargo test» was refused: .*disk full/), tone: "error" },
  ]);
});

test("the tab keeps what is being typed while the transcript redraws, and Ctrl+Enter sends", async () => {
  const w = world();
  await w.acp.start(CLI);
  const views = makeAcpViews(w.acp, tt);
  const host = document.createElement("div");
  document.body.appendChild(host);
  views.mount("acp-1", host);
  expect(host.textContent).toMatch(/outside dxtutor's policy/);
  const box = host.querySelector<HTMLTextAreaElement>(".acp-in")!;
  box.value = "half typed";
  await w.acp.handle({ run: "acp-1", kind: "update", update: chunk("Hello <b>") });
  expect(host.querySelector(".acp-log")!.innerHTML).toContain("Hello &lt;b&gt;");
  expect(box.value).toBe("half typed");
  box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }));
  expect(box.value).toBe("");
  expect(w.log).toContain("prompt acp-1 half typed");
  expect(host.querySelector<HTMLButtonElement>('[data-action="agents:acp-send"]')!.disabled).toBe(true);
  w.finish("end_turn");
  await Promise.resolve();
  await Promise.resolve();
  expect(host.querySelector<HTMLButtonElement>('[data-action="agents:acp-send"]')!.disabled).toBe(false);
  const gone = document.createElement("div");
  views.mount("acp-9", gone);
  expect(gone.textContent).toMatch(/no longer running/);
});

/* ───── na cadeia real: os hunks de um agente ACP na revisão do Co-Dev ───── */
describe("ACP hunks in the real review (harness)", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any — o mundo e o módulo da cadeia do bootApp
  let w: any, CI: any;
  beforeEach(async () => {
    vi.useFakeTimers();
    w = await bootApp();
    CI = await import("../src/features/codev/index");
    store().workspaceStore.files[store().workspaceStore.root + "src/a.rs"] = { content: "fn a() {}\n", orig: "fn a() {}\n" };
  });
  afterEach(() => vi.useRealTimers());

  it("an agent's block is drawn and its decision goes back to the agent, never to the Co-Dev backend", async () => {
    const decided: unknown[] = [];
    const h = CI.externalHunks("acp:acp-1", async (call: string, d: unknown) => { decided.push([call, d]); });
    h.event({ kind: "hunk_start", hunk: "acp-1:h1", call: "acp-1", path: "src/a.rs", op: "replace", range: { start: 1, end: 1 }, base: null, old: "fn a() {}\n" });
    h.event({ kind: "hunk_chunk", hunk: "acp-1:h1", text: "fn a() -> u8 { 1 }\n" });
    h.event({ kind: "hunk_end", hunk: "acp-1:h1", text: "fn a() -> u8 { 1 }\n", lines: { added: 1, removed: 1 } });
    h.event({ kind: "hunk_review", call: "acp-1", hunks: ["acp-1:h1"], reason: "Gemini CLI (ACP) quer mudar src/a.rs", why: "Return a number." });
    h.event({ nonsense: true });
    const st = CI.hunkReview.state();
    expect(st.hunks.map((x: { id: string; status: string }) => [x.id, x.status])).toEqual([["acp-1:h1", "review"]]);
    CI.hunkReview.decide("acp-1:h1", true);
    await vi.advanceTimersByTimeAsync(50);
    expect(decided).toEqual([["acp-1", [{ hunk: "acp-1:h1", accept: true }]]]);
    // nothing was written by the UI: the agent's backend applies the accepted blocks
    expect(store().workspaceStore.files[store().workspaceStore.root + "src/a.rs"].content).toBe("fn a() {}\n");
    h.close();
  });
});

const REFUSAL = 'ACP_AUTH_REQUIRED: {"agent":"gemini-cli","label":"Gemini CLI","message":"Authentication required","methods":[{"id":"oauth-personal","name":"Log in with Google"}]}';

test("ADR-0010 A1: a sign-in refusal is read with the agent, its words and its ways; other errors are not", () => {
  const fb = { agent: "x", label: "X" };
  expect(parseAuthRefusal(new Error(REFUSAL), fb)).toEqual({
    agent: "gemini-cli", label: "Gemini CLI", message: "Authentication required", methods: [{ id: "oauth-personal", name: "Log in with Google" }],
  });
  expect(parseAuthRefusal("ACP_AUTH_REQUIRED: Please run /login", fb)).toEqual({ agent: "x", label: "X", message: "Please run /login", methods: [] });
  expect(parseAuthRefusal(new Error("the agent exited: boom"), fb)).toBeNull();
  expect(parseAuthRefusal(undefined, fb)).toBeNull();
});

test("ADR-0010 A1: an agent that asks for a sign-in waits for the person, who signs in in its program and tries again", async () => {
  const w = world({ startErrors: [REFUSAL] });
  const r = await w.acp.start(CLI);
  expect(r).toMatchObject({ agent: "gemini-cli", stopped: true, auth: { message: "Authentication required" } });
  expect(r!.id).toMatch(/^acp-auth-gemini-cli-/);
  // no toast: the tab says it; no editor review was opened for a session that never started
  expect(w.toasts).toEqual([]);
  expect(w.log.filter((l) => l.startsWith("hunks"))).toEqual([]);
  expect(w.audits.map((a) => a.outcome)).toEqual([undefined, "failed"]);
  const html = authHtml(r!, tt);
  expect(html).toContain('data-action="agents:acp-login"');
  expect(html).toContain('data-action="agents:acp-retry"');
  expect(html).toMatch(/never signs in for you/);
  expect(html).toContain("Log in with Google");
  expect(html).toMatch(/Login with Google/); // the Gemini CLI hint

  await w.acp.signIn(r!.id);
  expect(w.signIns).toEqual(["gemini-cli"]);
  // signed in: trying again starts it the usual way (a new approval and audit), and the waiting card goes
  const next = await w.acp.retry(r!.id);
  expect(next?.id).toBe("acp-1");
  expect(w.approvals).toHaveLength(2);
  expect(w.acp.get(r!.id)).toBeUndefined();
  expect(w.acp.runs().map((x) => x.id)).toEqual(["acp-1"]);
});

test("ADR-0010 A1: a sign-in that expires mid-conversation keeps the run and only says it", async () => {
  const w = world({ promptError: REFUSAL });
  await w.acp.start(CLI);
  await w.acp.prompt("acp-1", "hi");
  const r = w.acp.get("acp-1")!;
  expect(r.stopped).toBe(false);
  expect(r.busy).toBe(false);
  expect(r.auth?.agent).toBe("gemini-cli");
  expect(r.entries.at(-1)).toMatchObject({ kind: "note", tone: "error" });
  // trying again on a live run only clears the request: the person sends the prompt again
  expect((await w.acp.retry("acp-1"))?.id).toBe("acp-1");
  expect(w.acp.get("acp-1")!.auth).toBeNull();
  expect(w.approvals).toHaveLength(1);
});
