/* ═══════════ Co-Dev — ui: o cartão de uma pergunta à pessoa ═══════════
   O mesmo cartão para a pergunta do Co-Dev (`ask_human`) e para a de um agente da conta (`AskUserQuestion`, por ACP):
   cada pergunta com o tema, as opções em linhas (o nome e o que implica), escolha única (`radio`) ou várias
   (`checkbox`), e «Outra resposta» quando se pode escrever. Uma só pergunta de escolha única responde-se num clique;
   as outras com «Enviar», que liga com a primeira resposta. Texto por `textContent`: vem do modelo.
   Depois da resposta o cartão fica fechado, só com o que se escolheu. */

import { answered, type AskedQuestion, type QuestionAnswers } from "../domain/question";
import type { CodevChatKey } from "./chat-messages";

type T = (k: CodevChatKey, p?: Record<string, string | number>) => string;

export interface QuestionCard {
  title: string;
  /** o que quem pergunta diz antes das perguntas */
  message?: string;
  questions: AskedQuestion[];
  /** pode-se passar à frente (o agente continua sem resposta) */
  skippable: boolean;
  /** a linha do fim: o que acontece até responder */
  hint?: string;
}

/** A resposta da pessoa (`null`: saltou). Devolve o erro a mostrar (o cartão continua aberto) ou `null`. */
export type AnswerQuestions = (a: QuestionAnswers | null) => Promise<string | null>;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

let seq = 0;

/** Enche `box` com o cartão. */
export function fillQuestionCard(box: HTMLElement, card: QuestionCard, t: T, decide: AnswerQuestions, disabled = false): void {
  const { questions } = card;
  const uid = `aq${++seq}`;
  const answers: QuestionAnswers = {};
  for (const q of questions) answers[q.id] = { picked: [...q.initial], custom: "" };
  const oneClick = questions.length === 1 && !questions[0].multi && !questions[0].initial.length;
  const controls: Array<HTMLButtonElement | HTMLInputElement> = [];
  const paints: Array<() => void> = [];

  const err = el("div", "aq-err");
  err.setAttribute("role", "alert");
  err.hidden = true;
  const send = el("button", "gb pri", t("questionSend"));
  const outcome = el("div", "gdone");
  outcome.hidden = true;

  const refresh = (): void => {
    paints.forEach((p) => p());
    send.disabled = disabled || !answered(questions, answers);
  };
  const lock = (on: boolean): void => controls.forEach((c) => { c.disabled = on; });
  let busy = false;
  const finish = async (a: QuestionAnswers | null): Promise<void> => {
    if (busy || disabled) return;
    busy = true;
    lock(true);
    const e = await decide(a).catch((x: unknown) => String((x as Error)?.message ?? x));
    busy = false;
    if (e !== null) {
      lock(false);
      err.textContent = e;
      err.hidden = false;
      refresh();
      return;
    }
    err.hidden = true;
    outcome.textContent = t(a ? "questionAnswered" : "questionSkipped");
    outcome.hidden = false;
    box.classList.remove("open");
    box.classList.add("done");
  };

  box.classList.add("agent-question", "open");
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", card.title);
  const parts: HTMLElement[] = [el("div", "aq-h", card.title)];
  if (card.message) parts.push(el("div", "aq-m", card.message));

  questions.forEach((q, qi) => {
    const block = el("div", "aq-block");
    const head = el("div", "aq-top");
    if (q.header) head.append(el("span", "aq-tag", q.header));
    if (q.multi && q.options.length) head.append(el("span", "aq-kind", t("questionMany")));
    if (head.childElementCount) block.append(head);
    const text = el("div", "aq-q", q.question);
    text.id = `${uid}-${qi}`;
    block.append(text);
    const mine = answers[q.id];

    let other: HTMLInputElement | null = null;
    if (q.options.length) {
      const list = el("div", "aq-opts");
      list.setAttribute("role", q.multi ? "group" : "radiogroup");
      list.setAttribute("aria-labelledby", text.id);
      const rows = q.options.map((o) => {
        const b = el("button", "aq-opt");
        b.type = "button";
        b.setAttribute("role", q.multi ? "checkbox" : "radio");
        const words = el("span", "aq-words");
        words.append(el("span", "aq-label", o.label));
        if (o.hint) words.append(el("span", "aq-desc", o.hint));
        b.append(el("span", "aq-mark"), words);
        b.onclick = () => {
          if (q.multi) mine.picked = mine.picked.includes(o.value) ? mine.picked.filter((v) => v !== o.value) : [...mine.picked, o.value];
          else {
            mine.picked = [o.value];
            mine.custom = "";
            if (other) other.value = "";
          }
          refresh();
          if (oneClick) void finish(answers);
        };
        controls.push(b);
        list.append(b);
        return b;
      });
      paints.push(() => rows.forEach((b, i) => b.setAttribute("aria-checked", String(mine.picked.includes(q.options[i].value)))));
      // as setas andam entre as opções; escolher é o espaço, o Enter ou o clique
      list.addEventListener("keydown", (e) => {
        const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        const at = rows.indexOf(document.activeElement as HTMLButtonElement);
        if (!step || at < 0) return;
        e.preventDefault();
        rows[(at + step + rows.length) % rows.length].focus();
      });
      block.append(list);
    }
    if (q.custom) {
      other = el("input", "aq-other");
      other.type = "text";
      other.placeholder = t(q.options.length ? "questionOther" : "questionWrite");
      other.setAttribute("aria-label", `${other.placeholder} — ${q.question}`);
      other.autocomplete = "off";
      const field = other;
      field.oninput = () => {
        mine.custom = field.value;
        // na escolha única, a resposta escrita é a resposta
        if (!q.multi && field.value.trim()) mine.picked = [];
        refresh();
      };
      field.onkeydown = (e) => {
        if (e.key !== "Enter" || e.isComposing || send.disabled) return;
        e.preventDefault();
        void finish(answers);
      };
      controls.push(field);
      block.append(field);
    }
    parts.push(block);
  });

  const answerable = questions.some((q) => q.options.length || q.custom);
  const foot = el("div", "aq-foot");
  if (answerable) {
    send.type = "button";
    send.onclick = () => void finish(answers);
    controls.push(send);
    foot.append(send);
  }
  if (card.skippable) {
    const skip = el("button", "gb", t("questionSkip"));
    skip.type = "button";
    skip.onclick = () => void finish(null);
    controls.push(skip);
    foot.append(skip);
  }
  if (card.hint) foot.append(el("span", "aq-hint", card.hint));
  parts.push(err, foot, outcome);
  box.replaceChildren(...parts);
  if (disabled) lock(true);
  refresh();
}
