/* ADR-0024 N4: a fase do projecto propõe a seguinte num botão, e o que a pessoa responde vai para o brief. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makePhases } from "../src/features/codev/application/phases";
import { asStanding, type Standing } from "../src/features/codev/domain/phase";
import { answerPairs, askedQuestions, typedAnswer } from "../src/features/codev/domain/question";
import { phaseCommand, phaseHtml } from "../src/features/codev/ui/phase-view";
import { CODEV_PHASE_MESSAGES } from "../src/features/codev/ui/phase-messages";
import { translator } from "../src/app/i18n";

const t = translator(CODEV_PHASE_MESSAGES);
const at = (phase: Standing["phase"], more: Partial<Standing> = {}): Standing => ({ phase, requirements: 0, errors: 0, gaps: 0, issues: 0, ...more });

describe("a fase, como o Rust a diz", () => {
  it("estreita a resposta; o que não se conhece não é fase nenhuma", () => {
    expect(asStanding({ phase: "backlog", requirements: 3, errors: 0, gaps: 2, issues: 0 })).toEqual(at("backlog", { requirements: 3, gaps: 2 }));
    expect([null, undefined, {}, { phase: "deploy" }].map(asStanding)).toEqual([null, null, null, null]);
  });

  it("o cartão diz onde o projecto está e tem um só botão, com a fase", () => {
    const box = document.createElement("div");
    const html = (s: Standing): string => phaseHtml(t, s as Parameters<typeof phaseHtml>[1]);
    for (const [s, says] of [
      [at("spec"), "nothing else is written yet"],
      [at("spec", { requirements: 2, errors: 1 }), "Requirements written: 2. Errors to fix: 1."],
      [at("backlog", { requirements: 3, gaps: 4 }), "Requirements: 3. Questions still open: 4."],
      [at("project", { issues: 5 }), "Issues: 5."],
    ] as const) {
      box.innerHTML = html(s);
      expect(box.textContent).toContain(says);
      expect([...box.querySelectorAll<HTMLElement>("button")].map((b) => [b.dataset.action, b.dataset.on])).toEqual([["project-phase", s.phase]]);
    }
    expect(phaseCommand(t, "backlog")).toMatch(/^\/backlog \S/);
  });
});

describe("quando se propõe", () => {
  let now: Standing | null, root: string | null, quiet: boolean, log: string[], timers: Array<() => void>;
  const make = () => makePhases({
    root: () => root, read: async () => now, quiet: () => quiet,
    show: (s) => void log.push("show " + s.phase), clear: () => void log.push("clear"),
    start: (p) => void log.push("start " + p), moved: () => void log.push("moved"), later: (f) => void timers.push(f),
  });
  const settle = async (): Promise<void> => { timers.splice(0).forEach((f) => f()); await vi.waitFor(() => undefined); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
  beforeEach(() => { now = at("backlog"); root = "/p"; quiet = false; log = []; timers = []; });

  it("relê uma vez por vários pedidos, e o Project já não propõe nada", async () => {
    const p = make();
    p.refresh(); p.refresh();
    await settle();
    expect(log).toEqual(["clear", "show backlog"]);
    now = at("build", { issues: 4 });
    p.refresh();
    await settle();
    expect(log.slice(2)).toEqual(["clear"]);
  });

  it("com um turno a correr não há proposta, nem uma leitura que acaba depois de ele começar", async () => {
    const p = make();
    quiet = true;
    p.refresh();
    await settle();
    expect(log).toEqual([]);
    quiet = false;
    p.refresh();
    timers.splice(0).forEach((f) => f());
    p.started();
    await settle();
    expect(log).toEqual(["clear"]);
  });

  it("o botão começa a fase; se o projecto já avançou, mostra onde está e não começa nada", async () => {
    const p = make();
    await p.start("backlog");
    expect(log.slice(-1)).toEqual(["start backlog"]);
    log = [];
    await p.start("spec");
    expect(log).toEqual(["clear", "show backlog", "moved"]);
    log = [];
    await p.start("rm -rf");
    await p.start("build");
    expect(log).toEqual([]);
  });
});

it("as respostas: só as perguntas respondidas; o que se escreve na conversa responde a todas", () => {
  const qs = askedQuestions([{ question: "Moeda?", options: [{ label: "AOA" }, { label: "USD" }], multi_select: true }, { question: "Prazo?" }])!;
  expect(answerPairs(qs, { q0: { picked: ["AOA"], custom: "e euros" } })).toEqual([{ question: "Moeda?", answer: "AOA, e euros" }]);
  expect(typedAnswer(qs, " kwanza, em Março ")).toEqual([{ question: "Moeda? · Prazo?", answer: "kwanza, em Março" }]);
});
