/* O painel lateral «Co-Dev», em palavras (2026-12-22): os padrões de caminhos e as contagens por coluna são dados da
   máquina; aqui viram o que a pessoa quer saber. O padrão completo fica na dica desse texto. */
import { translator } from "../../../app/i18n";
import { CODEV_PANE_MESSAGES } from "./pane-messages";

const t = translator(CODEV_PANE_MESSAGES);
const SHOWN = 2;

/** Onde um membro da equipa escreve: «whole project», «docs, .dxtutor +3» ou «read-only». */
export function scopeLabel(paths: string[]): string {
  if (!paths.length) return t("readOnly");
  if (paths.includes("**")) return t("whole");
  const names = [...new Set(paths.map((p) => p.replace(/^\*\*\//, "").replace(/\/\*+$/, "")))];
  const rest = names.length - SHOWN;
  return names.slice(0, SHOWN).join(", ") + (rest > 0 ? " " + t("more", { n: rest }) : "");
}

/** O backlog numa frase curta, em vez de um número por coluna sem nome. */
export function backlogLabel(stages: string[]): string {
  if (!stages.length) return t("empty");
  const done = stages.filter((s) => s === "done").length, open = stages.length - done;
  return [open ? t("open", { n: open }) : "", done ? t("done", { n: done }) : ""].filter(Boolean).join(" · ");
}

/** Os componentes do Studio ainda por construir (nada a dizer quando não há). */
export const plannedLabel = (n: number): string => (n ? t("planned", { n }) : "");
