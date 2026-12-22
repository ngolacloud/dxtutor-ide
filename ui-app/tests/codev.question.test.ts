// RF-G06: a pergunta do Co-Dev (`ask_human`) — separada das opções (domínio) e mostrada num cartão próprio, com cada
// opção como resposta num clique (vista).
import { expect, test, vi } from "vitest";
import { questionParts } from "../src/features/codev/domain/question";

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
