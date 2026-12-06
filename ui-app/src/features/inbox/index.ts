/* ═════════ feature `inbox` — raiz de composição ═════════
   A caixa «Precisa de ti» (fase 6 da UI de agentes), só na app desktop: o que espera pela pessoa — as decisões e as
   revisões do Co-Dev, os turnos acabados por ver, os agentes externos que acabaram ou estão calados, as worktrees
   que falharam e as paragens da autonomia — num contador da barra de estado e numa lista; com a janela sem foco,
   uma notificação do sistema pelo que chega. Avalia DEPOIS de todos os donos que lê (o `main.ts` importa-a no fim)
   e, mesmo assim, só os ouve no primeiro tique (um dono pode registar-se no fim da sua própria avaliação). */
import { translator } from "../../app/i18n";
import { registerActions } from "../../app/actions";
import { services } from "../../app/services";
import { makeInbox } from "./application/inbox-service";
import { desktop, tauriNotifier } from "./infrastructure/tauri";
import { documentFocus, localSettings, servicesActions, servicesSources } from "./infrastructure/sources";
import { paletteCommand } from "./infrastructure/legacy-bridge";
import { makeInboxView, reasonOf } from "./ui/view";
import { INBOX_MESSAGES } from "./ui/messages";

const t = translator(INBOX_MESSAGES);

export const inbox = makeInbox({
  sources: servicesSources,
  actions: servicesActions,
  focus: documentFocus,
  notifier: tauriNotifier(),
  settings: localSettings,
  copy: { reason: (i) => reasonOf(t, i), many: (n) => t("many", { n }) },
  now: () => Date.now(),
  later: (ms, f) => void setTimeout(f, ms),
});
export const inboxView = makeInboxView(inbox, t, () => Date.now());

registerActions({
  "inbox:toggle": { click: () => inboxView.toggle() },
  "inbox:close": { click: () => inboxView.close() },
  "inbox:open": {
    click: (c) => {
      inboxView.close();
      inbox.open(c.on);
    },
  },
  "inbox:dismiss": { click: (c) => inbox.dismiss(c.on) },
  "inbox:retry": { click: (c) => inbox.retry(c.on) },
  "inbox:cancel": { click: (c) => inbox.cancel(c.on) },
  "inbox:clear": { click: () => inbox.clearRead() },
  "inbox:notify": { change: (c) => inbox.setNotify((c.el as HTMLInputElement).checked) },
});

/** Liga a caixa aos donos e à barra de estado (no arranque da app; os testes chamam-no). */
export function startInbox(): void {
  inbox.onChange(() => inboxView.draw());
  servicesSources.onChange(() => inbox.refresh());
  // os silêncios dos agentes e o «há quanto tempo» andam sem que nenhum dono mude
  setInterval(() => {
    inbox.refresh();
    inboxView.draw();
  }, 5000);
  document.addEventListener("mousedown", (e) => {
    if (!inboxView.isOpen()) return;
    const el = e.target as Element | null;
    if (el?.closest?.("#inbox-pop, #st-inbox")) return;
    inboxView.close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && inboxView.isOpen()) inboxView.close();
  });
  inbox.refresh();
  inboxView.draw();
}

if (desktop()) {
  services.inbox = { open: () => inboxView.open(), count: () => inbox.count() };
  paletteCommand(t("cmdShow"), "", () => inboxView.open());
  setTimeout(startInbox, 0);
}
