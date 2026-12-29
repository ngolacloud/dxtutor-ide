// Os agentes externos pelo Agent Client Protocol: a linha aprovada, a recusa por falta de conta, a escolha «No chat do
// Co-Dev» (ADR-0010 A8: não há outro chat, nenhum separador novo) e os blocos na revisão do editor.
import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
import { bootApp, store, toastSpy } from "./harness";
import { acpCommand, parseAuthRefusal, speaksAcp } from "../src/features/agents/domain/acp";
import type { AgentCli } from "../src/features/agents/domain/agents";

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

/* ───── ADR-0010 A8: o agente conversa no painel do Co-Dev ───── */
describe("an ACP agent talks in the Co-Dev chat", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any — o mundo da cadeia do bootApp
  let w: any, calls: string[];
  const services = async () => (await import("../src/app/services")).services;
  beforeEach(async () => {
    localStorage.clear();
    calls = [];
    w = await bootApp();
    w.DXR = { root: "/w" };
    w.__TAURI__ = {
      core: { invoke: async (cmd: string) => { calls.push(cmd); return cmd === "agents_detect" ? [CLI, { ...CLI, id: "codex-cli", label: "Codex", acp: { ...CLI.acp!, program: "codex-acp", found: null } }, { ...CLI, id: "aider", label: "Aider", acp: null }] : null; } },
      event: { listen: async () => () => {} },
    };
    await import("../src/features/agents/index");
  });
  afterEach(() => { delete w.DXR; delete w.__TAURI__; localStorage.clear(); });

  const launch = async (id: string, pick: RegExp) => {
    const flow = (await services()).agents!.start(id);
    await vi.waitFor(() => expect(document.querySelector("#pal.show #pal-list .pi")).not.toBeNull());
    const rows = [...document.querySelectorAll("#pal.show #pal-list .pi")].map((e) => e.textContent ?? "");
    const at = rows.findIndex((r) => pick.test(r));
    expect(at).toBeGreaterThanOrEqual(0);
    (await import("../src/features/palette")).palRun(at); // the click is wired by the boot, which the harness leaves out
    await flow;
    return rows;
  };

  it("choosing it makes it the engine of the conversation: no tab, nothing runs yet, the box is focused", async () => {
    const { editorStore } = await import("../src/app/store/editor");
    const tabs = editorStore.tabs.length;
    const toast = toastSpy();
    const rows = await launch("gemini-cli", /Co-Dev chat/);
    expect(rows[0]).toContain("/bin/gemini --acp");
    expect(localStorage.getItem("dx2.codevAcp")).toBe("true");
    expect(localStorage.getItem("dx2.codevEngine")).toBe("gemini-cli");
    expect(editorStore.tabs.length).toBe(tabs);
    expect(document.activeElement?.id).toBe("ag-input");
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/now runs on Gemini CLI/));
    expect(calls).not.toContain("agents_acp_start"); // só no 1.º pedido, com o comando no diálogo
  });

  it("without its adapter it is still offered, and says what is missing; an agent without ACP is not", async () => {
    const rows = await launch("codex-cli", /Co-Dev chat/);
    expect(rows[0]).toMatch(/needs codex-acp/);
    expect(localStorage.getItem("dx2.codevEngine")).toBe("codex-cli");
    const aider = (await services()).agents!.start("aider");
    await vi.waitFor(() => expect(document.querySelector("#pal.show #pal-list .pi")).not.toBeNull());
    expect(document.querySelector("#pal-list")!.textContent).not.toMatch(/Co-Dev chat/);
    document.getElementById("pal")!.classList.remove("show");
    await aider;
  });

  it("while Co-Dev works the engine does not change", async () => {
    const { agentStore } = await import("../src/app/store/agent");
    const toast = toastSpy();
    agentStore.run.active = true;
    try {
      expect((await services()).codev!.useAccount("gemini-cli", "Gemini CLI")).toBe(false);
    } finally { agentStore.run.active = false; }
    expect(localStorage.getItem("dx2.codevEngine")).toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/still working/));
  });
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
