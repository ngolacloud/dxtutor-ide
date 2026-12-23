// O Co-Dev completa o exercício do Learning Track (2026-12-07): o domínio (o que propor, os pontos, o pedido no chat),
// o caso de uso com portas falsas, e o fluxo na cadeia real — o botão, os blocos no editor do exercício pela revisão de
// hunks do Co-Dev, «Submit» a passar com 0 pontos, e «Tentar sozinho» que devolve os pontos a quem passar sem ajuda.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asksToComplete, pointsOf, proposalsOf, starterOf, stillOpen, type Completion } from "../src/features/learn/domain/assist";
import { completeExercise, type CompletePorts, type CompleteRequest } from "../src/features/learn/application/complete-exercise";
import { bootApp } from "./harness";
import { plugin, rustCourse, serve, type Backend } from "./learn-backend";

const completion = (o: Partial<Completion>): Completion => ({
  code: null, files: {}, ignored: [], note: "", provider: "claude", model: "claude-haiku-5-5", inputTokens: 1000, outputTokens: 200, costUsd: 0.002, ...o,
});
const project = { main: "src/cart.py", files: { "src/cart.py": "def total(c):\n    pass\n", "src/model.py": "ITEMS = []\n", "src/util.py": "" }, readonly: ["src/model.py"] };

describe("domínio", () => {
  it("o chat: um pedido para completar conta, uma pergunta não", () => {
    for (const q of ["completa o exercício", "Resolve isto por mim", "termina o exercicio", "faz o que falta", "complete the exercise", "please solve this", "finish it",
      "delega ao Co-Dev escrever o código no editor", "escreve o código no editor", "implementa a função", "co-dev, escreve a solução",
      "preenche o código que falta", "podes escrever o código?", "write the code", "implement the function", "fill in the code"])
      expect(asksToComplete(q), q).toBe(true);
    for (const q of ["porque é que o teste falha?", "explica o exercício", "dá-me uma dica", "what is ownership?", "", "olá",
      "não escrevas o código, quero tentar", "don't write the code", "o que faz esta função?", "como faço o exercício?", "what does this code do?",
      "o código falha na linha 3"])
      expect(asksToComplete(q), q).toBe(false);
  });

  it("propõe só o que muda; num projecto só os editáveis, o principal primeiro", () => {
    expect(proposalsOf(completion({ code: "fn a() {}\n" }), undefined, () => "fn a() {}")).toEqual([]);
    expect(proposalsOf(completion({ code: "fn a() { 1 }\n" }), undefined, () => "fn a() {}")).toEqual([{ rel: "", content: "fn a() { 1 }\n" }]);
    const c = completion({ files: { "src/util.py": "X = 1\n", "src/cart.py": "def total(c):\n    return sum(c)\n", "src/model.py": "ITEMS = [1]\n" } });
    expect(proposalsOf(c, project, rel => project.files[rel as keyof typeof project.files]).map(p => p.rel)).toEqual(["src/cart.py", "src/util.py"]);
  });

  it("os pontos: só passado sem ajuda; «Tentar sozinho» reabre sem os pontos", () => {
    expect(pointsOf({ done: true, assisted: false, redo: false }, 10)).toBe(10);
    expect(pointsOf({ done: true, assisted: true, redo: false }, 10)).toBe(0);
    expect(pointsOf({ done: true, assisted: false, redo: true }, 10)).toBe(0);
    expect(stillOpen({ done: true, assisted: false, redo: true })).toBe(true);
    expect(stillOpen({ done: true, assisted: true, redo: false })).toBe(false);
    expect(starterOf("\nfn a() {}\n", undefined)).toEqual([{ rel: "", content: "fn a() {}\n" }]);
    expect(starterOf("", project).map(p => p.rel)).toEqual(["src/cart.py", "src/util.py"]);
  });
});

describe("caso de uso", () => {
  function ports(answer: Completion | Error, model: { provider: string; model: string } | null = { provider: "claude", model: "claude-opus-5-5" }) {
    const seen: { req?: CompleteRequest; proposed: Array<[string, string]>; shown: string[] } = { proposed: [], shown: [] };
    const p: CompletePorts = {
      complete: async req => { seen.req = req; if (answer instanceof Error) throw answer; return answer; },
      model: () => model,
      propose: async (rel, content) => { seen.proposed.push([rel, content]); return { applied: 1, total: 2 }; },
      show: rel => seen.shown.push(rel),
    };
    return { p, seen };
  }
  const ex = { stepId: "pj", language: "python", locale: "ptAO", project, current: (rel: string) => project.files[rel as keyof typeof project.files] ?? "", grader: "FAILED test_total" };

  it("sem modelo do Co-Dev não pede nada", async () => {
    const { p, seen } = ports(completion({}), null);
    expect(await completeExercise(p, ex, () => "r")).toEqual({ kind: "no-model" });
    expect(seen.req).toBeUndefined();
  });

  it("manda os editáveis e a avaliação falhada, e propõe cada ficheiro depois de o mostrar", async () => {
    const { p, seen } = ports(completion({ files: { "src/cart.py": "def total(c):\n    return sum(c)\n" }, note: "Soma." }));
    const out = await completeExercise(p, ex, c => c.note);
    expect(seen.req).toMatchObject({ stepId: "pj", language: "python", locale: "ptAO", provider: "claude", model: "claude-opus-5-5", grader: "FAILED test_total", code: project.files["src/cart.py"] });
    expect(Object.keys(seen.req!.files!).sort()).toEqual(["src/cart.py", "src/util.py"]);
    expect(seen.shown).toEqual(["src/cart.py"]);
    expect(seen.proposed).toEqual([["src/cart.py", "def total(c):\n    return sum(c)\n"]]);
    expect(out).toMatchObject({ kind: "proposed", applied: 1, total: 2, files: 1 });
  });

  it("um erro do backend e uma resposta sem mudanças dizem-se", async () => {
    expect(await completeExercise(ports(new Error("ANSWER_FORBIDDEN: .clone()")).p, ex, () => "")).toEqual({ kind: "error", message: "ANSWER_FORBIDDEN: .clone()" });
    expect((await completeExercise(ports(completion({ files: { "src/cart.py": project.files["src/cart.py"] } })).p, ex, () => "")).kind).toBe("nothing");
  });
});

describe("na cadeia real (desktop com um backend falso)", () => {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  let w: any;
  let LM: any;
  let S: any;
  let b: Backend;
  let reviewer: unknown;
  const STEP = "ch1-greet";
  const SOLVED = 'pub fn greet(name: &str) -> String {\n    format!("Hello, {name}!")\n}\n';
  const at = (sel: string) => document.querySelector<HTMLElement>(sel)!;
  const click = (el: Element) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

  beforeEach(async () => {
    w = await bootApp();
    b = serve(w, [rustCourse()], [plugin("rust", "Rust", "2.1.0")]);
    LM = await import("../src/features/learn");
    S = (await import("../src/app/services")).services;
    reviewer = S.codevReview;
    S.codevReview = { ...(S.codevReview ?? {}), reviewer: () => ({ provider: "claude", model: "claude-opus-5-5" }) };
    LM.course();
    Object.assign(LM.LTS, { lang: null, levels: [], cur: null, done: {}, assisted: {}, redo: {} });
    LM.ltOnboard(1);
    await vi.waitFor(() => expect(b.calls.some(([c]) => c === "get_course")).toBe(true));
    LM.LTS.lang = "rust";
    LM.LTS.levels = ["basic", "intermediate"];
    await vi.waitFor(() => expect(LM.course().units.length).toBe(2));
    document.getElementById("onb")!.classList.remove("show");
    for (const id of ["c1-what-is-a-program", "ch1-door"]) LM.LTS.done[`rust:${id}`] = 1;
  });
  afterEach(() => {
    S.codevReview = reviewer;
    delete w.__TAURI__;
    document.getElementById("onb")?.remove();
  });

  it("o botão pede ao backend, os blocos aparecem no editor, aceitar e passar vale 0 pontos; «Tentar sozinho» devolve-os", async () => {
    LM.ltOpen(STEP);
    await vi.waitFor(() => expect(b.calls.some(([c]) => c === "course_prepare_status")).toBe(true));
    await new Promise((r) => setTimeout(r, 0));
    const step = LM.course().units[0].steps.find((s: { id: string }) => s.id === STEP);
    const starter = (at("#ed-ta") as HTMLTextAreaElement).value;
    const before = LM.ltPts();
    let sent: any = null;
    b.answer = (cmd, a) => {
      if (cmd === "learn_complete") { sent = a; return completion({ code: SOLVED, note: "Formats the greeting." }); }
      if (cmd === "submit_step") return { correctness: { passed: true, summary: "ok", raw: "" }, gabarito: null };
      return undefined;
    };
    click(at('#lt-res [data-action="lt-complete"]'));
    // a proposta chega ao editor do exercício pela revisão de hunks: a textarea mostra as linhas propostas
    await vi.waitFor(() => expect(document.querySelector('[data-action="hunk-accept"]')).not.toBeNull(), { timeout: 20000 });
    // nada dos testes nem da solução sai da página: só o passo, o código e a configuração do modelo
    expect(Object.keys(sent).filter((k) => sent[k] !== undefined).sort()).toEqual(["code", "language", "locale", "model", "provider", "stepId"]);
    expect(sent).toMatchObject({ stepId: STEP, language: "rust", code: starter, provider: "claude", model: "claude-opus-5-5" });
    expect((at("#ed-ta") as HTMLTextAreaElement).value).toContain('format!("Hello, {name}!")');
    click(at('[data-action="hunk-accept"]'));
    await vi.waitFor(() => expect(at("#lt-res").textContent).toMatch(/block\(s\) accepted/), { timeout: 20000 });
    expect(at("#lt-res .lt-kind b").textContent).toBe("with the Co-Dev's help · 0 pts");
    expect(at("#lt-res").textContent).toMatch(/claude-haiku-5-5 · 1200 tokens/);

    click(at("#lt-go"));
    await vi.waitFor(() => expect(at("#lt-res").textContent).toMatch(/Passed with the Co-Dev's help/));
    expect(b.calls.find(([c]) => c === "submit_step")![1].code).toContain('format!("Hello, {name}!")');
    expect(LM.ltDone(STEP)).toBe(true);
    expect(LM.ltPts()).toBe(before);

    // «Tentar sozinho»: volta ao início, o passo fica aberto sem os pontos, e passar sem ajuda dá-os
    click(at('#lt-res [data-action="lt-try"]'));
    await vi.waitFor(() => expect((at("#ed-ta") as HTMLTextAreaElement).value.trim()).toBe(starter.trim()));
    expect(LM.LTS.redo[`rust:${STEP}`]).toBe(1);
    expect(LM.LTS.assisted[`rust:${STEP}`]).toBeUndefined();
    expect(at("#lt-res").textContent).toMatch(/pass on your own/);
    expect(LM.ltPts()).toBe(before);
    click(at("#lt-go"));
    await vi.waitFor(() => expect(LM.LTS.redo[`rust:${STEP}`]).toBeUndefined());
    expect(LM.ltPts()).toBe(before + step.points);
  }, 60000);

  it("no chat, «delega ao Co-Dev escrever o código no editor» chega ao editor do exercício, não ao chat do tutor", async () => {
    LM.ltOpen(STEP);
    await vi.waitFor(() => expect(b.calls.some(([c]) => c === "course_prepare_status")).toBe(true));
    await new Promise((r) => setTimeout(r, 0));
    b.answer = (cmd) => (cmd === "learn_complete" ? completion({ code: SOLVED, note: "Formats the greeting." }) : undefined);
    (await import("../src/features/codev")).handlePrompt("delega ao Co-Dev escrever o código no editor");
    await vi.waitFor(() => expect(document.querySelector('[data-action="hunk-accept"]')).not.toBeNull(), { timeout: 20000 });
    expect(b.calls.filter(([c]) => c === "learn_complete")).toHaveLength(1);
    expect((at("#ed-ta") as HTMLTextAreaElement).value).toContain('format!("Hello, {name}!")');
    expect(document.getElementById("ag-msgs")!.textContent).toContain("delega ao Co-Dev escrever o código no editor");
  }, 60000);

  it("no chat, com o exercício aberto, «completa o exercício» segue este caminho; uma pergunta e um passo já feito não", () => {
    LM.ltOpen(STEP);
    expect(LM.wantsCompletion("completa o exercício")).toBe(true);
    expect(LM.wantsCompletion("porque é que falha?")).toBe(false);
    LM.LTS.done[`rust:${STEP}`] = 1;
    expect(LM.wantsCompletion("completa o exercício")).toBe(false);
  });
});
