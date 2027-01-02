/* RF-G06: as perguntas à pessoa. Duas origens, um só formato (`AskedQuestion`):
   - o `ask_human` do Co-Dev — o texto «pergunta (a / b / c)» de sempre e, desde o conjunto 27, as perguntas com as
     opções, o que cada uma implica e se se podem escolher várias;
   - o formulário de um agente da conta (`AskUserQuestion` do Claude Code, por ACP): cada campo de escolha é uma
     pergunta e o campo de texto `<nome>_custom` é a «Outra resposta» dela.
   Puro: lê as perguntas, diz se estão respondidas e escreve a resposta. */

import type { ElicitForm } from "./elicit";

export interface QuestionOption {
  value: string;
  label: string;
  /** o que implica escolhê-la */
  hint: string;
}

export interface AskedQuestion {
  id: string;
  /** o tema, em uma ou duas palavras */
  header: string;
  question: string;
  /** podem escolher-se várias */
  multi: boolean;
  options: QuestionOption[];
  /** pode escrever-se outra resposta */
  custom: boolean;
  /** o que já vem escolhido */
  initial: string[];
}

export interface AgentQuestion {
  question: string;
  options: string[];
  /** conjunto 27: as perguntas inteiras */
  questions?: AskedQuestion[];
}

export type QuestionAnswers = Record<string, { picked: string[]; custom: string }>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function questionParts(text: string): AgentQuestion {
  const t = text.trim();
  const m = /^(.*\S)\s*\(([^()]*\s\/\s[^()]*)\)$/s.exec(t);
  if (!m) return { question: t, options: [] };
  const options = m[2].split(" / ").map((o) => o.trim()).filter(Boolean);
  return options.length >= 2 ? { question: m[1].trim(), options } : { question: t, options: [] };
}

/** As perguntas do evento `question` (conjunto 27); `undefined`: não as traz (ou não se lêem) — fica o texto. */
export function askedQuestions(raw: unknown): AskedQuestion[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.filter(isObj).filter((q) => str(q.question)).map((q, i): AskedQuestion => ({
    id: `q${i}`,
    header: str(q.header),
    question: str(q.question),
    multi: q.multi_select === true,
    options: (Array.isArray(q.options) ? q.options : []).filter(isObj).filter((o) => str(o.label)).map((o) => ({ value: str(o.label), label: str(o.label), hint: str(o.description) })),
    custom: true,
    initial: [],
  }));
  return out.length ? out : undefined;
}

/** As perguntas do cartão. Sem opções numa só pergunta, responde-se na caixa da conversa. */
export function questionsOf(q: AgentQuestion): AskedQuestion[] {
  const all = q.questions ?? [{ id: "q0", header: "", question: q.question, multi: false, options: q.options.map((o) => ({ value: o, label: o, hint: "" })), custom: true, initial: [] }];
  return all.length === 1 && !all[0].options.length ? [{ ...all[0], custom: false }] : all;
}

const CUSTOM = "_custom";

/** O formulário de um agente como perguntas, ou `null` se pede mais do que escolhas (mostra-se como formulário). */
export function formQuestions(form: ElicitForm): { message: string; questions: AskedQuestion[] } | null {
  const fields = form.fields;
  const isChoice = (name: string): boolean => fields.some((f) => f.name === name && (f.kind.type === "choice" || f.kind.type === "multiChoice"));
  const isOther = (f: (typeof fields)[number]): boolean => f.kind.type === "text" && f.name.endsWith(CUSTOM) && isChoice(f.name.slice(0, -CUSTOM.length));
  const asked = fields.filter((f) => !isOther(f));
  if (!asked.length || !asked.every((f) => isChoice(f.name))) return null;
  const alone = asked.length === 1;
  const questions = asked.map((f): AskedQuestion => {
    const options = f.kind.type === "choice" || f.kind.type === "multiChoice" ? f.kind.options : [];
    const known = options.map(([v]) => v);
    const initial = (Array.isArray(f.default) ? f.default : [f.default]).filter((v): v is string => typeof v === "string" && known.includes(v));
    const title = f.title === f.name ? "" : f.title;
    return {
      id: f.name,
      header: title,
      question: f.description || (alone ? form.message : title || f.name),
      multi: f.kind.type === "multiChoice",
      options: options.map(([value, label]) => ({ value, label, hint: f.hints?.[value] ?? "" })),
      custom: fields.some((x) => x.name === f.name + CUSTOM),
      initial,
    };
  });
  // com uma só pergunta a mensagem É a pergunta; com várias, a frase de abertura só se mostra se as perguntas não se explicam
  const said = questions.some((q) => q.question === form.message) || asked.every((f) => f.description);
  return { message: said && !(alone && asked[0].description) ? "" : form.message, questions };
}

const has = (a: QuestionAnswers[string] | undefined): boolean => !!a && (a.picked.length > 0 || !!a.custom.trim());

/** Há resposta para enviar: a pelo menos uma pergunta (o `/spec` pergunta muito, e o que falta fica por responder). */
export const answered = (qs: AskedQuestion[], a: QuestionAnswers): boolean => qs.some((q) => has(a[q.id]));

/** A resposta ao formulário do agente. */
export function answerContent(qs: AskedQuestion[], a: QuestionAnswers): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const q of qs) {
    const r = a[q.id];
    if (!r) continue;
    if (r.picked.length) out[q.id] = q.multi ? r.picked : r.picked[0];
    if (q.custom && r.custom.trim()) out[q.id + CUSTOM] = r.custom.trim();
  }
  return out;
}

/** O que se respondeu a uma pergunta, em palavras. */
const saidTo = (q: AskedQuestion, a: QuestionAnswers): string => {
  const r = a[q.id];
  const labels = q.options.filter((o) => r?.picked.includes(o.value)).map((o) => o.label);
  return [...labels, r?.custom.trim() ?? ""].filter(Boolean).join(", ");
};

/** Uma pergunta e a sua resposta, como ficam no brief do projecto (ADR-0024 N4). */
export interface AnsweredQuestion {
  question: string;
  answer: string;
}

/** As perguntas a que a pessoa respondeu no cartão (as que ficaram por responder não entram). */
export const answerPairs = (qs: AskedQuestion[], a: QuestionAnswers): AnsweredQuestion[] =>
  qs.map((q) => ({ question: q.question, answer: saidTo(q, a) })).filter((x) => x.answer);

/** A resposta escrita na conversa em vez de no cartão: é às perguntas todas, juntas. */
export const typedAnswer = (qs: AskedQuestion[], text: string): AnsweredQuestion[] =>
  text.trim() ? [{ question: qs.map((q) => q.question).join(" · "), answer: text.trim() }] : [];

/** A resposta em palavras: a próxima mensagem da pessoa ao Co-Dev. Com várias perguntas, cada uma diz a que responde. */
export function answerText(qs: AskedQuestion[], a: QuestionAnswers): string {
  return qs.length === 1 ? saidTo(qs[0], a) : qs.map((q) => `- ${q.question} ${saidTo(q, a) || "—"}`).join("\n");
}
