/* ═════════ feature `quota` — raiz de composição ═════════
   As quotas dos fornecedores na barra de estado (fase 4b da UI de agentes), só na app desktop: o `quota_status` diz o
   que os cabeçalhos de limite da última resposta de cada provedor do Co-Dev disseram e os limites do plano do Codex
   CLI (a sessão mais recente). Lê-se no arranque, no fim de cada volta do Co-Dev e de minuto a minuto (a barra
   também se redesenha para o «quanto falta» andar); trocar de provedor muda a janela da barra. Nada é estimado: sem
   números, o item não aparece. */
import { translator } from "../../app/i18n";
import { bus } from "../../app/bus";
import { agentStore } from "../../app/store";
import { registerActions } from "../../app/actions";
import { makeQuota } from "./application/quota-service";
import { desktop, tauriQuota } from "./infrastructure/tauri";
import { makeQuotaView } from "./ui/view";
import { QUOTA_MESSAGES } from "./ui/messages";

const t = translator(QUOTA_MESSAGES);

export const quota = makeQuota({ source: tauriQuota(), now: () => Math.floor(Date.now() / 1000) });
export const quotaView = makeQuotaView(quota, t, () => agentStore.provider);

registerActions({
  "quota:toggle": { click: () => quotaView.toggle() },
  "quota:close": { click: () => quotaView.close() },
});

if (desktop()) {
  quota.onChange(() => quotaView.draw());
  bus.on("agent:run", (p) => { if (!p.active) void quota.refresh(); });
  bus.on("agent:provider", () => quotaView.draw());
  document.addEventListener("mousedown", (e) => {
    if (!quotaView.isOpen()) return;
    const el = e.target as Element | null;
    if (el?.closest?.("#quota-pop, #st-quota")) return;
    quotaView.close();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && quotaView.isOpen()) quotaView.close(); });
  setInterval(() => void quota.refresh(), 60_000);
  setTimeout(() => void quota.refresh(), 0);
}
