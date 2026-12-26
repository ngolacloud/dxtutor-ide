// RF-G06: a pergunta do Co-Dev (`ask_human`) — separada das opções (domínio) e mostrada num cartão próprio, com cada
// opção como resposta num clique (vista).
import { expect, test, vi } from "vitest";
import { answerContent, answerText, askedQuestions, formQuestions, questionParts, questionsOf } from "../src/features/codev/domain/question";
import { parseElicitForm } from "../src/features/codev/domain/elicit";
import { fillQuestionCard, type QuestionCard } from "../src/features/codev/ui/question-card";
import { CODEV_CHAT_MESSAGES } from "../src/features/codev/ui/chat-messages";
import { translator } from "../src/app/i18n";

test("the options at the end come apart; anything else is the whole question", () => {
  expect(questionParts("Uso clap ou argumentos à mão? (clap / à mão)")).toEqual({ question: "Uso clap ou argumentos à mão?", options: ["clap", "à mão"] });
  expect(questionParts("cursor ou página?")).toEqual({ question: "cursor ou página?", options: [] });
  expect(questionParts("Qual porta (a do .env)?")).toEqual({ question: "Qual porta (a do .env)?", options: [] });
  expect(questionParts("  a / b?  ")).toEqual({ question: "a / b?", options: [] });
});

test("the view shows the question apart, and an option answers it once", async () => {
  vi.resetModules();
  const asked: string[] = [];
  vi.doMock("../src/app/codev-ask", () => ({
    codevAsk: { available: () => true, ask: async (r: { text: string }) => void asked.push(r.text) },
  }));
  const { presenter: chatView } = await import("../src/features/codev/ui/chat-view");
  document.body.innerHTML = '<div id="ag-msgs"><div class="msg"><div class="bub"><div class="bd"></div></div></div></div>';
  const el = document.querySelector(".msg") as HTMLElement;
  const ref = { el, bd: el.querySelector(".bd") as HTMLElement, tools: el.querySelector(".bd") as HTMLElement } as never;
  chatView.agentQuestion(ref, { question: "Uso <b>clap</b>?", options: ["clap", "à mão"] });
  const box = el.querySelector(".agent-question") as HTMLElement;
  expect(box.querySelector(".aq-q")?.textContent).toBe("Uso <b>clap</b>?");
  expect(box.querySelector(".aq-q b")).toBeNull();
  const opts = [...box.querySelectorAll<HTMLButtonElement>(".aq-opt")];
  expect(opts.map((b) => b.textContent)).toEqual(["clap", "à mão"]);
  // the button's own handler (a bubbling click would reach the shell's document listeners, absent here)
  opts[1].onclick!(new MouseEvent("click"));
  expect(asked).toEqual(["à mão"]);
  expect(opts.every((b) => b.disabled)).toBe(true);
  // a question without options: the hint says to answer in the box
  chatView.agentQuestion(ref, { question: "Qual host?", options: [] });
  expect(el.querySelectorAll(".agent-question")).toHaveLength(1);
  expect(el.querySelector(".aq-opts")).toBeNull();
});

// os cliques dos cartões não chegam aos ouvintes que o chat-view, importado acima, deixou no documento: a moldura da
// app, de que eles precisam, não existe aqui
document.body.addEventListener("click", (e) => e.stopPropagation());

// o que o Rust manda de um `AskUserQuestion` do Claude Code (dois campos por pergunta: a escolha e a outra resposta)
const form = (fields: unknown[], message = "Please answer the following questions.") =>
  parseElicitForm({ session: "codev-acp:r1", request: "el-1", server: "Claude Code", message, fields })!;
const single = { name: "question_0", title: "Database", description: "Which database?", required: false, hints: { SQLite: "one file" }, kind: { type: "choice", options: [["SQLite", "SQLite"], ["Postgres", "Postgres"]] } };
const multi = { name: "question_1", title: "Targets", description: "Which targets?", required: false, kind: { type: "multiChoice", options: [["mac", "macOS"], ["linux", "Linux"]] } };
const other = (n: number) => ({ name: `question_${n}_custom`, title: "Other", required: false, kind: { type: "text" } });

test("an agent's form becomes questions; one that asks for more than choices stays a form", () => {
  const r = formQuestions(form([single, other(0), multi, other(1)]))!;
  expect(r.message).toBe("");
  expect(r.questions).toMatchObject([
    { id: "question_0", header: "Database", question: "Which database?", multi: false, custom: true, options: [{ value: "SQLite", hint: "one file" }, { value: "Postgres", hint: "" }] },
    { id: "question_1", header: "Targets", multi: true, custom: true },
  ]);
  // one question: the message is the question
  const one = formQuestions(form([{ ...single, description: undefined }, other(0)], "Which one?"))!;
  expect(one).toMatchObject({ message: "", questions: [{ question: "Which one?" }] });
  expect(formQuestions(form([single, { name: "email", title: "Email", required: true, kind: { type: "text" } }]))).toBeNull();
  expect(formQuestions(form([{ name: "question_9_custom", title: "x", required: false, kind: { type: "text" } }]))).toBeNull();
});

test("the questions of ask_human (toolset 27) are read, and the answer says what each one answers", () => {
  const qs = askedQuestions([
    { question: "Que base?", header: "Dados", options: [{ label: "SQLite", description: "um ficheiro" }, { label: "Postgres" }] },
    { question: "Que plataformas?", multi_select: true, options: [{ label: "macOS" }, { label: "Linux" }] },
  ])!;
  const a = { q0: { picked: ["SQLite"], custom: "" }, q1: { picked: ["macOS", "Linux"], custom: "BSD" } };
  expect(answerText(qs, a)).toBe("- Que base? SQLite\n- Que plataformas? macOS, Linux, BSD");
  expect(answerText([qs[0]], a)).toBe("SQLite");
  expect(answerText(qs, { ...a, q0: { picked: [], custom: "" } })).toMatch(/^- Que base\? —\n/);
  expect(askedQuestions(undefined)).toBeUndefined();
  expect(askedQuestions([{ question: " " }])).toBeUndefined();
  // a lone question without choices is answered in the conversation's box
  expect(questionsOf({ question: "Que nome?", options: [] })[0].custom).toBe(false);
});

const mount = (card: Partial<QuestionCard>, decide: (a: unknown) => Promise<string | null>) => {
  const box = document.createElement("div");
  document.body.replaceChildren(box);
  fillQuestionCard(box, { title: "Claude Code asks you", questions: [], skippable: true, ...card }, translator(CODEV_CHAT_MESSAGES), decide);
  const button = (text: string) => [...box.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent!.startsWith(text))!;
  return { box, button, others: () => [...box.querySelectorAll<HTMLInputElement>(".aq-other")] };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

test("the card: one choice replaces the other, several add up, and Send waits for an answer", async () => {
  const { questions } = formQuestions(form([single, other(0), multi, other(1)]))!;
  const got: unknown[] = [];
  let refuse = true;
  const { box, button, others } = mount({ questions }, async (a) => {
    got.push(answerContent(questions, a as never));
    return refuse ? "not sent" : null;
  });
  expect([...box.querySelectorAll(".aq-opts")].map((o) => o.getAttribute("role"))).toEqual(["radiogroup", "group"]);
  const checked = () => [...box.querySelectorAll('.aq-opt[aria-checked="true"] .aq-label')].map((b) => b.textContent);
  expect(button("Send").disabled).toBe(true);
  button("SQLite").click();
  button("Postgres").click();
  expect(checked()).toEqual(["Postgres"]);
  // /spec asks many at once: what is left without an answer does not hold the others
  expect(button("Send").disabled).toBe(false);
  button("macOS").click();
  button("Linux").click();
  button("macOS").click();
  expect(checked()).toEqual(["Postgres", "Linux"]);
  // a written answer takes the place of a single choice, and joins several
  for (const i of others()) {
    i.value = "mine";
    i.dispatchEvent(new Event("input"));
  }
  expect(checked()).toEqual(["Linux"]);
  button("Send").click();
  await tick();
  // refused: the reason shows and the card still answers
  expect(box.querySelector(".aq-err")!.textContent).toBe("not sent");
  expect(button("Send").disabled).toBe(false);
  refuse = false;
  button("Send").click();
  await tick();
  expect(got[1]).toEqual({ question_0_custom: "mine", question_1: ["linux"], question_1_custom: "mine" });
  expect(box.classList.contains("done")).toBe(true);
  expect([...box.querySelectorAll("button")].every((b) => b.disabled)).toBe(true);
});

test("the card: a lone single choice answers in one click; Skip answers nothing; the arrows only move", async () => {
  const { questions } = formQuestions(form([single, other(0)]))!;
  const got: unknown[] = [];
  const decide = async (a: unknown) => { got.push(a); return null; };
  const m = mount({ questions }, decide);
  m.button("SQLite").focus();
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  expect(document.activeElement).toBe(m.button("Postgres"));
  expect(got).toEqual([]);
  m.button("Postgres").click();
  await tick();
  expect(got).toEqual([{ question_0: { picked: ["Postgres"], custom: "" } }]);
  mount({ questions }, decide).button("Skip").click();
  await tick();
  expect(got[1]).toBeNull();
});
