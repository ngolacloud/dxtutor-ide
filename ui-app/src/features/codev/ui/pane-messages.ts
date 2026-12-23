/* Os textos do painel lateral «Co-Dev» que nasceram por chave (2026-12-22): o que cada membro da equipa pode escrever e
   o estado do backlog, em palavras. */
import type { Messages } from "../../../app/i18n";

export const CODEV_PANE_MESSAGES = {
  en: { readOnly: "read-only", whole: "whole project", more: "+{n}", empty: "no issues", open: "{n} open", done: "{n} done", planned: "{n} planned" },
  ptAO: { readOnly: "só leitura", whole: "todo o projecto", more: "+{n}", empty: "sem issues", open: "{n} por fazer", done: "{n} feitas", planned: "{n} planeados" },
} satisfies Messages<string>;
