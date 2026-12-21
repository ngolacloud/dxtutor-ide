/* ═════════ feature `editing` — as teclas na textarea do editor ═════════
   Quem tem uma textarea de código (a vista do ficheiro, o editor do Learning Track) chama `autoEditKey` no
   seu `keydown`, depois dos seus próprios atalhos: as regras (`domain/auto-edit.ts`) dizem a edição e aqui
   aplica-se pelo `insertText` (o desfazer do browser e o `input` que o editor já ouve), ou pelo `setRangeText`
   quando o browser não o tem. Uma tecla que outro já tratou (o Enter da lista de sugestões, na captura) fica. */

import { languageFor } from "../../lsp/domain/registry";
import { handles, onBackspace, onChar, onEnter, onTab, rulesFor, type Edit } from "../domain/auto-edit";

export interface AutoEditOptions {
  /** a chave do ficheiro (dá a linguagem); `null` = texto sem linguagem */
  path: string | null;
  /** a indentação quando o ficheiro ainda não tem nenhuma (a do curso, no Learning Track) */
  fallbackUnit?: string;
}

/** Trata a tecla se for para estas regras; `true` = tratada (o evento ficou com `preventDefault`). O Tab nunca
 *  sai do editor, mesmo quando não há nada a fazer (Shift+Tab numa linha sem indentação). */
export function autoEditKey(ta: HTMLTextAreaElement, e: KeyboardEvent, o: AutoEditOptions): boolean {
  if (e.defaultPrevented || e.isComposing || ta.readOnly || e.metaKey || !handles(e.key)) return false;
  const typed = e.key.length === 1;
  // o AltGr chega como Ctrl+Alt no WebKitGTK (o `{` e o `[` de um teclado português): só um deles é atalho
  if (typed ? e.ctrlKey !== e.altKey : e.ctrlKey || e.altKey) return false;
  const s = { text: ta.value, start: ta.selectionStart, end: ta.selectionEnd };
  const lang = o.path ? (languageFor(o.path, s.text)?.id ?? null) : null;
  const r = rulesFor(lang, s.text, o.fallbackUnit);
  const edit =
    e.key === "Enter" ? onEnter(s, r)
    : e.key === "Tab" ? onTab(s, r, e.shiftKey)
    : e.key === "Backspace" ? onBackspace(s, r)
    : onChar(s, e.key, r);
  if (!edit) {
    if (e.key !== "Tab") return false;
    e.preventDefault();
    return true;
  }
  e.preventDefault();
  applyEdit(ta, edit);
  return true;
}

/** Aplica a edição na textarea: o texto (com um `input`, como a escrita) e a selecção. */
export function applyEdit(ta: HTMLTextAreaElement, ed: Edit): void {
  if (ed.from === ed.to && !ed.insert) {
    ta.setSelectionRange(ed.selStart, ed.selEnd);
    return;
  }
  ta.setSelectionRange(ed.from, ed.to);
  let done: boolean;
  try {
    done = ed.insert ? document.execCommand("insertText", false, ed.insert) : document.execCommand("delete");
  } catch {
    done = false;
  }
  // o browser não o fez (o jsdom não tem execCommand) ou não mudou o texto
  if (!done) {
    ta.setRangeText(ed.insert, ed.from, ed.to, "end");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  ta.setSelectionRange(ed.selStart, ed.selEnd);
}
