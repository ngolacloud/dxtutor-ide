/* Os nomes do método na língua da interface: as colunas, a descrição, as vistas e a caixa de tempo. As regras e a ordem
   dos estados são do domínio (`METHOD_INFO`); aqui só se escolhe a palavra. */
import { translator } from "../../../app/i18n";
import { METHOD_INFO, type View } from "../domain/board";
import type { Method, State } from "../domain/types";
import { PROJECT_LABEL_MESSAGES } from "./label-messages";

export const lb = translator(PROJECT_LABEL_MESSAGES);
type Key = keyof typeof PROJECT_LABEL_MESSAGES.en;

const LABELS: Record<Method, Record<State, Key>> = {
  kanban: { todo: "k_todo", progress: "k_progress", review: "k_review", accept: "k_accept", done: "k_done" },
  scrum: { todo: "s_todo", progress: "k_progress", review: "s_review", accept: "k_accept", done: "k_done" },
  xp: { todo: "x_todo", progress: "x_progress", review: "k_review", accept: "x_accept", done: "k_done" },
  scrumxp: { todo: "s_todo", progress: "x_progress", review: "s_review", accept: "x_acceptance", done: "k_done" },
};

/** The name of each column in the method. */
export function stateLabels(m: Method): Record<State, string> {
  const l = LABELS[m];
  return { todo: lb(l.todo), progress: lb(l.progress), review: lb(l.review), accept: lb(l.accept), done: lb(l.done) };
}
export const methodDesc = (m: Method): string => lb(`d_${m}`);
export const viewLabel = (v: View): string => lb(`v_${v}`);
/** The method's time box is an iteration (XP), not a sprint. */
export const iterates = (m: Method): boolean => METHOD_INFO[m].box === "Iteration";
