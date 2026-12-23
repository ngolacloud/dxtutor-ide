/* Textos novos do pane Tasks com as issues do Project (ADR-0014 P4b1). Sem par no motor de tradução: en + ptAO. */
import type { Messages } from "../app/i18n";

export const TASKS_PROJECT_MESSAGES = {
  en: {
    project: "Project",
    points: "pts",
    waiting: "waiting for your validation",
    blocked: "Blocked",
    unassigned: "Unassigned",
  },
  ptAO: {
    project: "Project",
    points: "pts",
    waiting: "à espera da tua validação",
    blocked: "Bloqueada",
    unassigned: "Sem responsável",
  },
} satisfies Messages<string>;
