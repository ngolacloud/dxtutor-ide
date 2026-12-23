/* Textos da lista de passos do Learning Track (texto NOVO, sem par no motor de tradução). */
import type { Messages } from "../app/i18n";

export const TUTOR_STEP_MESSAGES = {
  en: {
    concept: "Lesson", drill: "Drill", challenge: "Challenge",
    points: "{n} points",
    done: "done",
    locked: "finish the previous step first",
    basic: "Basic", intermediate: "Intermediate", advanced: "Advanced",
  },
  ptAO: {
    concept: "Lição", drill: "Treino", challenge: "Desafio",
    points: "{n} pontos",
    done: "feito",
    locked: "acaba primeiro o passo anterior",
    basic: "Básico", intermediate: "Intermédio", advanced: "Avançado",
  },
} satisfies Messages<string>;
