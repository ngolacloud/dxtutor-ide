/* ═════════ feature `update` — raiz de composição ═════════
   As actualizações do próprio IDE, só na app desktop: o `app_update_check` pergunta pela última release PUBLICADA
   e assinada (30 s depois do arranque e de 6 em 6 horas, e na paleta «Procurar actualizações»); havendo versão nova,
   a barra de estado mostra-a e o popover deixa instalá-la — com a aprovação partilhada e a linha de auditoria (r23
   F1). Uma build sem chave de actualização não pergunta à rede. */
import { translator } from "../../app/i18n";
import { registerActions } from "../../app/actions";
import { requestApproval } from "../../app/approval";
import { CMD } from "../../app/commands";
import { services } from "../../app/services";
import { toast } from "../../core";
import { makeUpdate } from "./application/update-service";
import { desktop, tauriAudit, tauriUpdate } from "./infrastructure/tauri";
import { openRoot } from "./infrastructure/legacy-bridge";
import { makeUpdateView } from "./ui/view";
import { UPDATE_MESSAGES, type UpdateKey } from "./ui/messages";

const t = translator(UPDATE_MESSAGES);

export const update = makeUpdate({
  backend: tauriUpdate(),
  human: { approve: (r) => requestApproval(r) },
  audit: tauriAudit(),
  root: openRoot,
  copy: (k, p) => t(k as UpdateKey, p),
});
export const updateView = makeUpdateView(update, t);

/** A paleta: pergunta já e diz o resultado (a versão nova abre o popover). */
export async function checkNow(): Promise<void> {
  await update.check();
  const st = update.status();
  if (update.error() === "check") toast(t("errCheck"));
  else if (!st) return;
  else if (!st.configured) toast(t("off"));
  else if (st.available) updateView.open();
  else toast(t("checked", { current: st.current }));
}

registerActions({
  "update:toggle": { click: () => updateView.toggle() },
  "update:close": { click: () => updateView.close() },
  "update:install": { click: () => void update.install() },
});

if (desktop()) {
  CMD.push([t("paletteCheck"), "", () => void checkNow()]);
  services.update = { check: () => void checkNow() };
  update.onChange(() => updateView.draw());
  document.addEventListener("mousedown", (e) => {
    if (!updateView.isOpen()) return;
    const el = e.target as Element | null;
    if (el?.closest?.("#update-pop, #st-update, #approval")) return;
    updateView.close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && updateView.isOpen() && !document.getElementById("approval")) updateView.close();
  });
  setTimeout(() => void update.check(), 30_000);
  setInterval(() => void update.check(), 6 * 3600_000);
}
