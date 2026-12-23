// O streaming no chat (F3.2/F3.3 dos RF restantes, RF-S01/S08): onde cada bloco está a ser escrito
// e onde cai no plano aprovado; o bloco de código longo que fica fora do chat traz um botão que
// pede a alteração no editor. Domínio puro, e a vista do chat no harness real.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootApp } from "./harness";
import { linesInPlan, planFiles, placeInPlan, plannedLabel, plannedLines, rangeLabel, PLAN_LINE_SLACK } from "../src/features/codev/domain/plan-order";
import { proseOnly } from "../src/features/codev/domain/prose";
import { CODEV_ENGINE_MESSAGES } from "../src/features/codev/application/messages";
import type { PlanStep } from "../src/features/codev/domain/run-state";

const steps: PlanStep[] = [
  { text: "tokens", files: [{ path: "src/lexer.rs", start: 1, end: 20 }, { path: "./src/token.rs" }] },
  { text: "árvore", files: [{ path: "src/parser.rs" }, { path: "src/lexer.rs" }] },
  { text: "sem ficheiros", files: [] },
];

describe("domínio", () => {
  it("os ficheiros do plano pela ordem dos passos, cada um uma vez", () => {
    expect(planFiles(steps)).toEqual(["src/lexer.rs", "src/token.rs", "src/parser.rs"]);
    expect(planFiles([])).toEqual([]);
  });

  it("um bloco pela ordem, à frente do plano, fora dele, ou sem plano", () => {
    expect(placeInPlan(steps, [], "src/lexer.rs")).toEqual({ kind: "in-order", step: 1 });
    expect(placeInPlan(steps, [], "src/parser.rs")).toEqual({ kind: "ahead", step: 2, pending: ["src/lexer.rs", "src/token.rs"] });
    expect(placeInPlan(steps, ["./src/lexer.rs", "src/token.rs"], "src/parser.rs")).toEqual({ kind: "in-order", step: 2 });
    expect(placeInPlan(steps, [], "README.md")).toEqual({ kind: "outside" });
    expect(placeInPlan([], [], "src/lexer.rs")).toEqual({ kind: "none" });
    expect(placeInPlan([{ text: "x", files: [] }], [], "a")).toEqual({ kind: "none" });
  });

  it("RF-G08: o bloco contra as linhas do passo, com folga; sem linhas no plano não se sabe", () => {
    // src/lexer.rs: 1–20 no passo 1 (o passo 2 nomeia-o sem linhas); src/token.rs sem linhas
    expect(plannedLines(steps, "./src/lexer.rs")).toEqual([[1, 20]]);
    expect(linesInPlan(steps, "src/lexer.rs", 10, 12)).toEqual({ kind: "in" });
    expect(PLAN_LINE_SLACK).toBe(3);
    expect(linesInPlan(steps, "src/lexer.rs", 23, 30)).toEqual({ kind: "in" }); // 3 linhas de folga
    expect(linesInPlan(steps, "src/lexer.rs", 24, 30)).toEqual({ kind: "out", planned: [[1, 20]] });
    expect(linesInPlan(steps, "src/lexer.rs", 24, 23)).toEqual({ kind: "out", planned: [[1, 20]] }); // uma inserção
    expect(linesInPlan(steps, "src/token.rs", 500, 510)).toEqual({ kind: "unknown" });
    expect(linesInPlan(steps, "README.md", 1, 1)).toEqual({ kind: "unknown" });
    expect(linesInPlan([], "src/lexer.rs", 1, 1)).toEqual({ kind: "unknown" });
    const two: PlanStep[] = [{ text: "a", files: [{ path: "x.rs", start: 90 }, { path: "x.rs", start: 40, end: 52 }] }, { text: "b", files: [{ path: "x.rs", start: 40, end: 52 }] }];
    expect(plannedLines(two, "x.rs")).toEqual([[40, 52], [90, 90]]);
    expect(plannedLabel(plannedLines(two, "x.rs"))).toBe("40–52, 90");
    expect(linesInPlan(two, "x.rs", 70, 75)).toEqual({ kind: "out", planned: [[40, 52], [90, 90]] });
  });

  it("o intervalo: a–b, ou uma linha (inserção)", () => {
    expect(rangeLabel(40, 52)).toBe("40–52");
    expect(rangeLabel(7, 7)).toBe("7");
    expect(rangeLabel(7, 6)).toBe("7");
  });
});

let w: any; // eslint-disable-line @typescript-eslint/no-explicit-any — a janela do harness
beforeEach(async () => { w = await bootApp(); });
afterEach(() => { document.getElementById("ag-msgs")?.replaceChildren(); });

describe("a vista do chat", () => {
  it("«Writing path a–b»: o caminho é texto e um link que abre o ficheiro; a etiqueta do plano", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    const opened: string[] = [];
    presenter.hunkWriting!(card, { path: "src/<x>.rs", start: 40, end: 52, place: { kind: "ahead", step: 2, pending: ["src/lexer.rs"] } }, () => opened.push("x"));
    presenter.hunkWriting!(card, { path: "src/lexer.rs", start: 3, end: 3, place: { kind: "in-order", step: 1 } }, () => opened.push("y"));
    presenter.hunkWriting!(card, { path: "README.md", start: 1, end: 2, place: { kind: "outside" } }, () => undefined);
    presenter.hunkWriting!(card, { path: "a.rs", start: 1, end: 2, place: { kind: "none" } }, () => undefined);
    const rows = [...document.querySelectorAll(".cd-writing")];
    expect(rows.map((r) => r.textContent)).toEqual([
      "Writing src/<x>.rs lines 40–52 ahead of the plan: step 2, before src/lexer.rs",
      "Writing src/lexer.rs line 3 step 1 of the plan",
      "Writing README.md lines 1–2 not in the plan",
      "Writing a.rs lines 1–2",
    ]);
    expect(rows[0].querySelector(".cd-writing-path")!.innerHTML).toBe("src/&lt;x&gt;.rs"); // text, never HTML
    expect(rows[0].querySelector(".cd-plan.warn")).not.toBeNull();
    expect(rows[1].querySelector(".cd-plan.warn")).toBeNull();
    (rows[0].querySelector(".cd-writing-path") as HTMLElement).click();
    expect(opened).toEqual(["x"]);
  });

  it("RF-G08: o aviso das linhas do plano na linha «Writing» e na barra de revisão do chat", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    presenter.hunkWriting!(card, { path: "x.rs", start: 70, end: 75, place: { kind: "in-order", step: 1 }, lines: { kind: "out", planned: [[40, 52], [90, 90]] } }, () => undefined);
    presenter.hunkWriting!(card, { path: "y.rs", start: 3, end: 4, place: { kind: "in-order", step: 1 }, lines: { kind: "in" } }, () => undefined);
    const rows = [...document.querySelectorAll(".cd-writing")];
    expect(rows[0].querySelector(".cd-lines.warn")?.textContent).toBe("outside the planned lines (40–52, 90)");
    expect(rows[1].querySelector(".cd-lines")).toBeNull();
    const ref = presenter.toolLine(card.tools, "edit", "x.rs");
    presenter.hunkReview!(ref, { path: "x.rs", count: 3, reason: "", outside: { n: 2, planned: "40–52, 90" } }, { acceptAll: () => undefined, rejectAll: () => undefined, open: () => undefined });
    expect(document.querySelector(".hk-gate .hk-plan.warn")?.textContent).toBe("2 block(s) outside the planned lines (40–52, 90)");
    const ref2 = presenter.toolLine(card.tools, "edit", "y.rs");
    presenter.hunkReview!(ref2, { path: "y.rs", count: 1, reason: "" }, { acceptAll: () => undefined, rejectAll: () => undefined, open: () => undefined });
    expect(document.querySelectorAll(".hk-gate .hk-plan")).toHaveLength(1);
  });

  it("S1 #3: the tool name the model wrote is text, never markup", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    const ref = presenter.toolLine(card.tools, '<button data-action="hx-trust" data-on="hooks">Allow</button>', "x") as HTMLElement;
    expect(ref.querySelector("button")).toBeNull();
    expect(ref.querySelector(".tn")?.textContent).toBe('<button data-action="hx-trust" data-on="hooks">Allow</button>');
  });

  it("a refusal says why on a line of its own (never cut at the card's edge); a result keeps its line", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    const bad = presenter.toolLine(card.tools, "write", "ping.rs") as HTMLElement;
    const why = "chamada recusada: porta guiada do projecto: ping.rs é código de produção <b>";
    presenter.toolRunResult(bad, false, why);
    expect(bad.querySelector(".tr")!.textContent).toBe("✖");
    expect(bad.querySelector(".why.bad.tres")!.textContent).toBe(why); // text, never HTML
    expect(bad.querySelector(".why b")).toBeNull();
    const ok = presenter.toolLine(card.tools, "ide", "spec.show") as HTMLElement;
    presenter.toolRunResult(ok, true, "{ requirements } · 4 linhas");
    expect(ok.querySelector(".tr")!.textContent).toBe("✓ { requirements } · 4 linhas");
    expect(ok.querySelector(".tres")).toBeNull();
  });

  it("an error the agent corrects itself is quiet: grey, folded to one line, opened with a click", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    const line = presenter.toolLine(card.tools, "edit", "src/lib.rs") as HTMLElement;
    const why = "src/lib.rs: old_string e new_string são iguais: nada a mudar <b>";
    presenter.toolRunResult(line, false, why, { quiet: true });
    expect(line.classList.contains("quiet")).toBe(true);
    expect(line.querySelector(".bad")).toBeNull(); // no red
    expect(line.querySelector(".tr")!.textContent).toBe("✕");
    const w = line.querySelector(".why.quiet") as HTMLElement;
    expect(w.textContent).toBe(why); // whole, as text
    expect(w.querySelector("b")).toBeNull();
    w.click();
    expect(w.classList.contains("open")).toBe(true);
  });

  it("the same backlog proposal twice in a turn leaves one card (the latest); another version gets its own", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    const draft = { title: "Ping", summary: "", epics: [], issues: [] };
    const plan = (method: string) => ({ method, iterDays: 7, keyPrefix: "PING", dor: null, dod: null, sprints: [] });
    const proposal = (hash: string, method: string) => ({ kind: "project" as const, path: ".dxtutor/backlog.json", hash, draft, plan: plan(method), rawPlan: plan(method) });
    presenter.backlogProposal!(card, proposal("h1", "kanban"));
    presenter.backlogProposal!(card, proposal("h1", "scrum"));
    const cards = () => [...document.querySelectorAll<HTMLElement>(".bl-card")].filter((x) => x.dataset.proposal?.startsWith("project:"));
    expect(cards().length).toBe(1);
    presenter.backlogProposal!(card, proposal("h2", "kanban"));
    expect(cards().length).toBe(2);
  });

  it("after the decision the run bar no longer says it waits for one", async () => {
    const { presenter, gate, waitingLabel } = await import("../src/features/codev/ui/chat-view");
    presenter.beginRun("Agente Co-Dev");
    const lbl = () => document.getElementById("rc-lbl")!.textContent;
    const card = presenter.thinking("co-dev");
    const ref = presenter.toolLine(card.tools, "bash", "$ rustc x.rs");
    const first = gate.ask(ref, [{ l: "Permitir", v: 1 }]);
    const second = gate.ask(ref, [{ l: "Permitir", v: 2 }]);
    expect(lbl()).toContain(waitingLabel());
    const [a, b] = [...document.querySelectorAll<HTMLButtonElement>("#ag-msgs .gate button")];
    a.click();
    await first;
    // another decision is still open: it still waits
    expect(lbl()).toContain(waitingLabel());
    b.click();
    await second;
    expect(lbl()).toBe("Agente Co-Dev");
    presenter.endRun();
  });

  it("a sub-agent's progress is one line under its card, replaced on each step, text and never HTML", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    const ref = presenter.toolLine(card.tools, "task", "explorer · map") as HTMLElement;
    presenter.toolProgress!(ref, "explorer · read <b>x</b> · 1 call(s)", false);
    presenter.toolProgress!(ref, "explorer · 2 call(s) · 3k tokens", false);
    expect(ref.querySelectorAll(".tprog")).toHaveLength(1);
    expect(ref.querySelector(".tprog")!.textContent).toBe("⟳ explorer · 2 call(s) · 3k tokens");
    presenter.toolProgress!(ref, "explorer · 2 call(s) · 3k tokens", true);
    expect(ref.querySelector(".tprog.done")!.textContent).toBe("explorer · 2 call(s) · 3k tokens");
    expect(ref.querySelector(".tprog b")).toBeNull();
  });

  it("RF-G07: a barra depois do Stop — os ficheiros, «Keep» e «Discard», e o resultado no lugar dela", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const card = presenter.thinking("co-dev");
    const calls: string[] = [];
    const files = ["a.rs", "b.rs", "c.rs", "d.rs", "e.rs", "f.rs", "g<x>.rs"];
    const bar = presenter.stopReview!(card, { checkpoint: 7, files }, { keep: () => calls.push("keep"), discard: () => calls.push("discard") });
    const el = document.querySelector(".stop-review")!;
    expect(el.querySelector(".sr-lead")!.textContent).toBe("Stopped: the turn left 7 file(s) changed — a.rs, b.rs, c.rs, d.rs, e.rs, f.rs … (+1)");
    const btns = [...el.querySelectorAll("button")];
    expect(btns.map((b) => b.textContent)).toEqual(["Keep", "Discard (back to checkpoint 7)"]);
    btns[1].click();
    btns[0].click();
    expect(calls).toEqual(["discard", "keep"]);
    bar.settle("Discarded");
    expect(el.textContent).toBe("Discarded");
    expect(el.querySelectorAll("button")).toHaveLength(0);
  });

  it("o bloco de código longo fica fora do chat, com um botão que pede a alteração no editor", async () => {
    const { presenter } = await import("../src/features/codev/ui/chat-view");
    const { codevAsk } = await import("../src/app/codev-ask");
    const asked: unknown[] = [];
    codevAsk.register(async (r) => { asked.push(r); }, () => undefined);
    const card = presenter.thinking("co-dev");
    const note = CODEV_ENGINE_MESSAGES.en.codeInEditor;
    const text = proseOnly("Aqui está:\n```rust\nfn a() {}\nfn b() {}\nfn c() {}\nfn d() {}\n```\nE pronto.", note);
    expect(text).toContain(note);
    presenter.assistantText(card, text);
    const btn = document.querySelector<HTMLButtonElement>(".cd-apply")!;
    expect(btn.textContent).toBe("Ask Co-Dev to make the change");
    expect(document.querySelector(".cd-code-ed")!.textContent).toBe(note);
    btn.click();
    expect(asked).toEqual([{ intent: "chat", text: expect.stringContaining("edit_lines"), context: [], send: true }]);
    expect(btn.disabled).toBe(true); // once
    // short code (≤ 3 lines) stays in the chat, with no button
    const other = presenter.thinking("co-dev");
    presenter.assistantText(other, proseOnly("```\nx\n```"));
    expect(other.el.querySelector(".cd-apply")).toBeNull();
    vi.restoreAllMocks();
  });
});
