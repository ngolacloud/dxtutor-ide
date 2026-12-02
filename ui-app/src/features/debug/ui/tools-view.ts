/* O aviso do painel «Run and Debug» quando falta um depurador (D1): o que falta, o comando que o instala neste sistema
   (com «Copiar»; o dxtutor nunca corre um `sudo`) e «Verificar de novo». Só markup. */
import { esc } from "../../../core";
import type { ToolsNotice } from "../domain/caps";
import type { DebugToolsKey } from "./tools-messages";

export function toolsNoticeHtml(t: (k: DebugToolsKey) => string, n: ToolsNotice | null): string {
  if (!n) return "";
  const head = n.level === "none" ? t("noneTitle") : t("gdbOnlyTitle");
  const body = n.level === "none" ? t("noneBody") : t("gdbOnlyBody");
  const cmds = n.hints.length
    ? n.hints.map((h) => `<div class="dbg-inst"><code class="notr">${esc(h.command)}</code><button class="mini" data-action="dbg-copy-cmd" data-on="${esc(h.command)}">${esc(t("copy"))}</button></div>`).join("")
    : `<div class="dbg-tools-b">${esc(t("noHints"))}</div>`;
  return `<div class="dbg-tools ${n.level}" id="dbg-tools"><b>${esc(head)}</b><div class="dbg-tools-b">${esc(body)}</div>${cmds}<div class="dbg-tools-w">${esc(t("where"))}</div><button class="btn ghost" data-action="dbg-recheck">${esc(t("recheck"))}</button></div>`;
}
