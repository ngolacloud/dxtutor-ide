/* ═════════ feature `runner` — raiz de composição (o RUN, R2) ═════════
   Correr o projecto como ele diz que corre: o plano do backend (`run_plan`), a escolha lembrada por pasta, a
   aprovação partilhada da primeira vez, a auditoria, o devcontainer, e um terminal de tarefa do painel. Regista-se em
   `services.runner` (as teclas — `app/run-keys.ts` — avaliam antes) e acrescenta à paleta «Run: Run Project»,
   «Run: Select Configuration…» e «Run: Stop». */

import { translator } from "../../app/i18n";
import { requestApproval } from "../../app/approval";
import { services } from "../../app/services";
import { runProject, stopRunOrDebug } from "../../app/run-keys";
import { toast } from "../../core";
import { makeRunner } from "./application/runner";
import { RUN_MESSAGES } from "./ui/messages";
import { tauriAudit, tauriDevcontainer, tauriPlan } from "./infrastructure/tauri";
import { memoryPort, paletteCommand, palettePicker, terminalPort, workspacePort } from "./infrastructure/legacy-bridge";

const t = translator(RUN_MESSAGES);

export const runner = makeRunner({
  plan: tauriPlan(),
  devcontainer: tauriDevcontainer(),
  terminal: terminalPort(),
  workspace: workspacePort,
  picker: palettePicker,
  human: { approve: (r) => requestApproval(r) },
  audit: tauriAudit(),
  memory: memoryPort,
  notifier: { toast },
  copy: (k, p) => t(k as keyof typeof RUN_MESSAGES.en, p),
});

services.runner = {
  available: () => runner.available(),
  run: () => runner.run(),
  select: () => runner.select(),
  stop: () => runner.stop(),
  running: () => runner.running(),
};

paletteCommand(t("cmdRun"), "Ctrl+R", runProject);
paletteCommand(t("cmdSelect"), "", () => { void runner.select(); });
paletteCommand(t("cmdStop"), "Shift+F5", stopRunOrDebug);
document.addEventListener("dx:workspace", () => runner.folderChanged());
