// «Perguntar ao Tutor» (ADR-0014 P7a): o pedido vai ao modelo em uso, seja qual for o fornecedor, com o enunciado, o
// código do aluno e a avaliação falhada; a resposta fica na conversa e nada se propõe no editor.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_CODE, MAX_GRADER, tutorContext } from "../src/features/learn/domain/tutor";
import type { Step } from "../src/features/learn/domain/types";
import { bootApp } from "./harness";
import { plugin, rustCourse, serve, type Backend } from "./learn-backend";

const step = (o: Partial<Step>): Step => ({
  kind: "challenge", id: "s1", title: "Greet", points: 5, intro: "Say hello.", difficulty: 1, body: "", prompt: "", target: "", explanation: "",
  line_comments: [], placeholder_policy: "", instructions: "Write `greet`.", entry: "", starter: "fn greet() {}\n", ...o,
});

describe("o que se leva ao modelo", () => {
  it("o enunciado e o código escrito; a avaliação só quando falhou; nunca a solução", () => {
    const s = step({ gabarito: { solution: "SEGREDO", time: "", space: "", justification: "" }, tests: "TESTES" });
    const c = tutorContext(s, "rust", () => "fn greet() { 1 }\n");
    expect(c.map((x) => x.label)).toEqual(["Greet", "s1"]);
    expect(c[0].text).toBe("Say hello.\n\nWrite `greet`.");
    expect(c[1].text).toBe("```rust\nfn greet() { 1 }\n```");
    const failed = tutorContext(s, "rust", () => undefined, "FAILED test_greet\n");
    expect(failed[1].text).toContain("fn greet() {}");
    expect(failed[2]).toEqual({ label: "grader", text: "```text\nFAILED test_greet\n```" });
    expect(JSON.stringify(failed)).not.toMatch(/SEGREDO|TESTES/);
  });

  it("um conceito não leva código; um projecto leva os seus ficheiros, o principal primeiro, com tecto", () => {
    expect(tutorContext(step({ kind: "concept" }), "rust", () => "x")).toHaveLength(1);
    const project = { main: "src/b.py", files: { "src/a.py": "A = 1\n", "src/b.py": "B = 1\n" }, readonly: ["src/a.py"] };
    const c = tutorContext(step({ project }), "python", (rel) => (rel === "src/b.py" ? "B = 2\n" : undefined));
    expect(c.slice(1).map((x) => x.label)).toEqual(["src/b.py", "src/a.py"]);
    expect(c[1].text).toBe("```py\nB = 2\n```");
    const big = tutorContext(step({ project }), "python", () => "x".repeat(MAX_CODE * 2), "y".repeat(MAX_GRADER * 2));
    expect(big.map((x) => x.label)).toEqual(["Greet", "src/b.py", "grader"]);
    expect(big[1].text.length).toBeLessThan(MAX_CODE + 50);
    expect(big[2].text.length).toBeLessThan(MAX_GRADER + 50);
  });
});

describe("na cadeia real (desktop com um backend falso)", () => {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  let w: any;
  let LM: any;
  let store: any;
  let b: Backend;
  const STEP = "ch1-greet";
  const click = (sel: string) => document.querySelector(sel)!.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  const chat = () => document.getElementById("ag-msgs")!.textContent!;

  beforeEach(async () => {
    w = await bootApp();
    b = serve(w, [rustCourse()], [plugin("rust", "Rust", "2.1.0")]);
    LM = await import("../src/features/learn");
    store = (await import("../src/app/store")).agentStore;
    LM.course();
    Object.assign(LM.LTS, { lang: null, levels: [], cur: null, done: {}, assisted: {}, redo: {} });
    LM.ltOnboard(1);
    await vi.waitFor(() => expect(b.calls.some(([c]) => c === "get_course")).toBe(true));
    LM.LTS.lang = "rust";
    LM.LTS.levels = ["basic", "intermediate"];
    await vi.waitFor(() => expect(LM.course().units.length).toBe(2));
    document.getElementById("onb")!.classList.remove("show");
    for (const id of ["c1-what-is-a-program", "ch1-door"]) LM.LTS.done[`rust:${id}`] = 1;
    LM.ltOpen(STEP);
  });
  afterEach(() => {
    store.sampler = null;
    delete w.__TAURI__;
    document.getElementById("onb")?.remove();
  });

  it("com outro fornecedor que não o Claude responde na mesma, sem o trocar, e a pergunta seguinte sabe do que se fala", async () => {
    const prompts: string[] = [];
    store.sampler = vi.fn(async (q: string) => { prompts.push(q); return { text: "What does the caller expect back?" }; });
    store.providers.claude.on = false;
    store.active = "ollama";
    click('#lt-res [data-action="learn:ask"]');
    await vi.waitFor(() => expect(chat()).toContain("What does the caller expect back?"));
    expect(prompts[0]).toContain("without giving me the solution");
    expect(prompts[0]).toContain((document.getElementById("ed-ta") as HTMLTextAreaElement).value.trim());
    expect(store.active).toBe("ollama");
    expect(store.persona).toBe("tutor");
    expect(store.chat.slice(-2).map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
    expect(document.querySelector('[data-action="hunk-accept"]')).toBeNull();
  }, 60000);

  it("a pergunta seguinte ao agente leva o que o Tutor respondeu, uma vez; uma resposta depois de «nova conversa» não fica", async () => {
    const { codevEngine, codevSessions } = await import("../src/features/codev/index");
    const agent = codevSessions.current();
    const sent: (string | undefined)[] = [];
    const spies = [
      vi.spyOn(agent, "available").mockReturnValue(true),
      vi.spyOn(agent, "send").mockImplementation(async (_q, _i, o) => { sent.push(o?.text); return true; }),
    ];
    store.sampler = vi.fn(async () => ({ text: "What does the caller expect back?" }));
    click('#lt-res [data-action="learn:ask"]');
    await vi.waitFor(() => expect(chat()).toContain("What does the caller expect back?"));
    await codevEngine.chat("/explain x");
    await codevEngine.chat("and then?");
    await codevEngine.chat("and now?");
    expect(sent[0]).toBeUndefined();
    expect(sent[1]!.startsWith("and then?")).toBe(true);
    expect(sent[1]).toContain("without giving me the solution");
    expect(sent[1]).toContain("What does the caller expect back?");
    expect(sent[2]).toBeUndefined();

    let answer = (_: { text: string }): void => undefined;
    store.sampler = vi.fn(() => new Promise((r) => { answer = r as typeof answer; }));
    click('#lt-res [data-action="learn:ask"]');
    await vi.waitFor(() => expect(store.sampler).toHaveBeenCalled());
    (await import("../src/features/codev")).newChat();
    answer({ text: "late" });
    await new Promise((r) => setTimeout(r, 20));
    expect(store.chat).toHaveLength(0);
    await codevEngine.chat("hello");
    expect(sent[3]).toBeUndefined();
    spies.forEach((s) => s.mockRestore());
  }, 60000);

  it("depois de uma avaliação falhada leva o que ela disse; um erro do modelo mostra-se e não fica na conversa", async () => {
    b.answer = (cmd) => (cmd === "submit_step" ? { correctness: { passed: false, summary: "x", raw: "FAILED greets_by_name" }, gabarito: null } : undefined);
    click("#lt-go");
    await vi.waitFor(() => expect(document.getElementById("lt-res")!.textContent).toContain("FAILED greets_by_name"));
    const before = store.chat.length;
    store.sampler = vi.fn(async () => { throw new Error("no key for this provider"); });
    click('#lt-res [data-action="learn:ask"]');
    await vi.waitFor(() => expect(chat()).toContain("no key for this provider"));
    expect(store.sampler.mock.calls[0][0]).toContain("FAILED greets_by_name");
    expect(store.chat.length).toBe(before);
  }, 60000);
});
