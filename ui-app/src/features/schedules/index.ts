/* ═════════ feature `schedules` — raiz de composição ═════════
   O painel dos agentes agendados (fase 10a da UI de agentes) sobre o H6c (`src-tauri/src/schedule.rs`): «Agents:
   Scheduled Agents…» na paleta abre o `#sched` com cada agendamento — estado, próxima e última execução, as últimas
   execuções — e as acções: correr agora, pausar/retomar, remover, e acrescentar um novo para a pasta aberta (a partir
   de um modelo ou de raiz). Acrescentar, remover e correr passam pelo diálogo de aprovação partilhado com os
   comandos exactos; o Rust audita cada acção. Só na app desktop. Enquanto o painel está aberto, relê o estado de 5
   em 5 s (uma execução acaba sozinha). */
import { translator } from "../../app/i18n";
import { registerActions } from "../../app/actions";
import { requestApproval } from "../../app/approval";
import { toast } from "../../core";
import { makeSchedules, type Done } from "./application/schedules-service";
import { SCHEDULES_MESSAGES } from "./application/messages";
import { templateOf, whenOf } from "./domain/schedules";
import { tauriSchedules } from "./infrastructure/tauri";
import { paletteCommand, workspacePort } from "./infrastructure/legacy-bridge";
import { emptyForm, formOf, panelHost, readForm, renderPanel, type FormState } from "./ui/view";

const t = translator(SCHEDULES_MESSAGES);

export const schedules = makeSchedules({
  backend: tauriSchedules(),
  workspace: workspacePort,
  human: { approve: (req) => requestApproval(req) },
  copy: t,
});

let form: FormState = emptyForm();
let timer: ReturnType<typeof setInterval> | null = null;
let error = "";

const isOpen = (): boolean => document.getElementById("sched")?.classList.contains("show") === true;

function draw(): void {
  const o = document.getElementById("sched");
  if (!o || !isOpen()) return;
  form = readForm(form);
  const focus = document.activeElement?.id ?? "";
  // as «Últimas execuções» abertas continuam abertas depois de cada releitura
  const open = new Set([...o.querySelectorAll(".sc-item")].filter((i) => i.querySelector("details[open]")).map((i) => i.getAttribute("data-id")));
  o.innerHTML = renderPanel(schedules.last(), form, schedules.root(), t, error);
  for (const i of o.querySelectorAll(".sc-item")) if (open.has(i.getAttribute("data-id"))) i.querySelector("details")?.setAttribute("open", "");
  if (focus) (document.getElementById(focus) as HTMLElement | null)?.focus();
}

async function reload(): Promise<void> {
  const r = await schedules.refresh();
  error = r.ok ? "" : t("loadFailed", { error: r.error });
  draw();
}

const close = (): void => {
  const o = document.getElementById("sched");
  if (timer) clearInterval(timer);
  timer = null;
  if (o) {
    o.classList.remove("show");
    o.innerHTML = "";
  }
};

/** Abre o painel (no browser só o diz). */
export async function openSchedules(): Promise<boolean> {
  if (!schedules.available()) {
    toast(t("desktopOnly"));
    return false;
  }
  error = "";
  const o = panelHost(close);
  o.classList.add("show");
  o.innerHTML = renderPanel(schedules.last(), form, schedules.root(), t);
  await reload();
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    // não redesenha a meio de uma escrita no formulário: só a lista muda, e o que se escreveu fica (readForm)
    if (isOpen()) void reload();
    else close();
  }, 5000);
  return true;
}

function report(r: Done): void {
  if (r.ok) {
    error = "";
    toast(r.message);
  } else if (!r.cancelled) {
    error = t("failed", { error: r.error });
  }
  draw();
}

async function add(): Promise<void> {
  form = readForm(form);
  const when = whenOf(form.when);
  if (!when) {
    error = t("badTime");
    draw();
    return;
  }
  const r = await schedules.add({ name: form.name, when, prompt: form.prompt, write: form.write });
  if (r.ok) form = emptyForm();
  report(r);
}

function kind(): void {
  const k = (document.getElementById("sc-kind") as HTMLSelectElement | null)?.value;
  document.getElementById("sc-day-l")?.toggleAttribute("hidden", k !== "weekly");
  document.getElementById("sc-time-l")?.toggleAttribute("hidden", k === "hourly");
}

registerActions({
  "schedules:close": { click: () => close() },
  "schedules:refresh": { click: () => void reload() },
  "schedules:add": { click: () => void add() },
  "schedules:kind": { change: () => kind() },
  "schedules:template": {
    click: (c) => {
      const tpl = templateOf(c.on);
      if (!tpl) return;
      form = formOf(tpl);
      const o = document.getElementById("sched");
      if (o) o.innerHTML = renderPanel(schedules.last(), form, schedules.root(), t, error);
    },
  },
  "schedules:run": { click: (c) => void schedules.run(c.on).then(report) },
  "schedules:pause": { click: (c) => void schedules.pause(c.on, true).then(report) },
  "schedules:resume": { click: (c) => void schedules.pause(c.on, false).then(report) },
  "schedules:remove": { click: (c) => void schedules.remove(c.on).then(report) },
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && isOpen() && !document.getElementById("approval")) close();
});

paletteCommand(t("cmd"), "", () => void openSchedules());
