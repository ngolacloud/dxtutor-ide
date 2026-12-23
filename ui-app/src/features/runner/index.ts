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
import { makeRunLog } from "./application/run-log";
import { mountRunLog } from "./ui/log-view";
import { registerActions } from "../../app/actions";
import { isDesktop } from "../../platform/tauri/core";
import { excerpt, type Level } from "./domain/log";
import { statusItem, summarize, type RunSummary } from "./domain/summary";
import { RUN_MESSAGES } from "./ui/messages";
import { tauriAudit, tauriDevcontainer, tauriPlan } from "./infrastructure/tauri";
import { memoryPort, openLogLink, paletteCommand, palettePicker, procPort, setPanelTab, terminalPort, workspacePort } from "./infrastructure/legacy-bridge";

const t = translator(RUN_MESSAGES);
export const runLog = makeRunLog();

/* ───── o separador «Run log» do painel (R3): nasce no primeiro RUN (só no desktop; os goldens não o vêem) ───── */
let view: ReturnType<typeof mountRunLog> | null = null;
function ensureTab(): boolean {
  if (view) return true;
  const tools = document.querySelector(".panel-tabs .panel-tools"), body = document.querySelector(".panel-body");
  if (!tools || !body) return false;
  const b = document.createElement("button");
  b.className = "ptab";
  b.dataset.pt = "runlog";
  b.innerHTML = `${t("tab")} <span class="pb rl-badge" id="pb-runlog"></span>`;
  b.addEventListener("click", () => setPanelTab("runlog"));
  tools.insertAdjacentElement("beforebegin", b);
  const pc = document.createElement("div");
  pc.className = "pcontent";
  pc.id = "pc-runlog";
  body.appendChild(pc);
  view = mountRunLog(pc, t);
  return true;
}
let raf = 0, fallback: ReturnType<typeof setTimeout> | null = null;
function schedule(): void {
  if (raf || !view) return;
  const run = (): void => {
    /* 2026-12-22: o WebKit pausa o requestAnimationFrame com a janela tapada (no macOS, atrás de outra) — o pedido
       ficava pendente, o `raf` nunca voltava a 0 e o Run log deixava de desenhar até ao fim da corrida. Um
       temporizador de reserva desenha na mesma; o primeiro dos dois que chegar anula o outro. */
    if (fallback) { clearTimeout(fallback); fallback = null; }
    if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    raf = 0;
    const s = runLog.state();
    view?.draw(s);
    const badge = document.getElementById("pb-runlog");
    if (badge) {
      const live = s.status === "starting" || s.status === "running" || s.status === "up", errs = s.buffer.counts.error;
      badge.textContent = errs ? String(errs) : live ? "●" : "";
      badge.className = `pb rl-badge${errs ? " bad" : live ? " live" : ""}`;
    }
  };
  raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame(run) : (setTimeout(run, 16) as unknown as number);
  fallback = setTimeout(run, 250);
}
runLog.subscribe(schedule);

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
  log: runLog,
  procs: procPort,
  reveal: () => { if (ensureTab()) { schedule(); setPanelTab("runlog"); } },
});

registerActions({
  "runlog:level": { click: (c) => runLog.toggleLevel(c.on as Level) },
  "runlog:levels-all": { click: () => runLog.resetFilter() },
  "runlog:service": { click: (c) => runLog.toggleService(c.on) },
  "runlog:query": { input: (c) => runLog.setQuery(c.value) },
  "runlog:dev": { click: () => { void runner.toggleDev(); } },
  "runlog:terminal": { click: () => { runner.focusTerminal(); } },
  "runlog:clear": { click: () => runLog.clear() },
  "runlog:stop": { click: () => { void runner.stop(); } },
  "runlog:rerun": { click: () => { void runner.rerun(); } },
  "runlog:status": { click: () => { if (statusItem(summary()).kind === "idle") runProject(); else showLog(); } },
  "runlog:open": { click: (c) => { const [p, l] = c.on.split("|"); openLogLink(p, l ? +l : undefined, runLog.state().cwd); } },
});

/** a última corrida desta pasta e o que o Run log contou dela (o cartão do Services e o `#st-run`, R4) */
function summary(): RunSummary | null {
  const last = runner.last();
  return last ? summarize(last.config, runLog.state()) : null;
}
function showLog(o: { service?: string | null; level?: "error" | "warn" | null } = {}): void {
  if (!ensureTab()) return;
  runLog.focus(o);
  schedule();
  setPanelTab("runlog");
}

/* ───── o `#st-run` da barra de estado (só no desktop): ▶ Run · ● a correr · ✖ saiu mal ───── */
function drawStatus(): void {
  const el = document.getElementById("st-run");
  if (!el) return;
  const it = statusItem(summary());
  const text = it.kind === "live" ? `● ${it.label}` : it.kind === "failed" ? `✖ ${it.label} (${it.code})` : `▶ ${t("stRun")}`;
  if (el.textContent !== text) el.textContent = text;
  el.title = it.kind === "live" ? t("stLive", { label: it.label }) : it.kind === "failed" ? t("stFailed", { label: it.label, code: it.code ?? "" }) : t("stIdle");
  el.className = `si opt st-run ${it.kind}`;
  el.style.display = runner.available() ? "" : "none";
}
if (isDesktop()) {
  const b = document.createElement("button");
  b.id = "st-run";
  b.dataset.action = "runlog:status";
  b.style.display = "none";
  document.getElementById("st-tests")?.insertAdjacentElement("beforebegin", b);
}
/* o cartão do Services e a barra de estado acompanham o RUN, no máximo 3 vezes por segundo (a saída pode ser muita) */
let outside: ReturnType<typeof setTimeout> | null = null;
function notifyOutside(): void {
  if (outside) return;
  outside = setTimeout(() => {
    outside = null;
    drawStatus();
    services.panel?.redrawServices?.();
    services.infra?.infraRunChanged?.();
  }, 300);
}
runLog.subscribe(notifyOutside);
runner.onChange(notifyOutside);

services.runner = {
  available: () => runner.available(),
  run: () => runner.run(),
  select: () => runner.select(),
  stop: () => runner.stop(),
  running: () => runner.running(),
  summary,
  showLog,
  excerpt: () => excerpt(runLog.state().buffer),
};

paletteCommand(t("cmdRun"), "Ctrl+R", runProject);
paletteCommand(t("cmdSelect"), "", () => { void runner.select(); });
paletteCommand(t("cmdStop"), "Shift+F5", stopRunOrDebug);
paletteCommand(t("cmdDev"), "", () => { void runner.toggleDev(); });
if (isDesktop()) paletteCommand(`View: ${t("tab")}`, "", () => { if (ensureTab()) { schedule(); setPanelTab("runlog"); } });
document.addEventListener("dx:workspace", () => { const r = workspacePort.root(); runLog.setDev(!!r && memoryPort.dev(r)); });
document.addEventListener("dx:workspace", () => { runner.folderChanged(); drawStatus(); });
