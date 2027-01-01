/* ═════════ feature `workflow` — raiz de composição (ADR-0022) ═════════
   O separador «Workflow»: o desenho que os agentes seguem, um por tipo de issue. O `/workflow` do Co-Dev propõe-o; a
   pessoa aceita, muda e activa. */
import { VIEW } from "../../app/store/registry";
import { tabHostLive } from "../../app/tab-host";
import { translator } from "../../app/i18n";
import { services } from "../../app/services";
import { registerActions } from "../../app/actions";
import { makeWorkflow } from "./application/workflow-service";
import { addAfter, patchStep, removeStep, setKind, STEP_KINDS, type Step, type Workflow } from "./domain/workflow";
import * as B from "./infrastructure/legacy-bridge";
import { desktop, loadWorkflow, onProposal, saveWorkflow } from "./infrastructure/tauri";
import { WORKFLOW_MESSAGES } from "./ui/messages";
import { renderWorkflow } from "./ui/view";

const KIND = "workflow";
const t = translator(WORKFLOW_MESSAGES);
let host: HTMLElement | null = null;
/** o pedido que a pessoa está a escrever */
let request = "";
const ask = (): void => { const q = request.trim(); request = ""; B.ask(q ? `/workflow ${q}` : "/workflow"); if (tabHostLive(host, KIND)) draw(); };

export const workflow = makeWorkflow({ root: B.root, load: (r) => loadWorkflow(r), save: (r, f, seen, on) => saveWorkflow(r, f, seen, on) }, () => { if (tabHostLive(host, KIND)) draw(); });

/** Redesenhar não rouba o foco nem o sítio onde a pessoa ia. */
function draw(): void {
  const at = document.activeElement as HTMLElement | null;
  const key = at && host!.contains(at) ? { a: at.dataset.action, on: at.dataset.on } : null;
  const top = host!.firstElementChild?.scrollTop ?? 0;
  host!.innerHTML = renderWorkflow(t, workflow.state(), desktop(), request);
  if (host!.firstElementChild) host!.firstElementChild.scrollTop = top;
  if (key?.a) [...host!.querySelectorAll<HTMLElement>(`[data-action="${key.a}"]`)].find((e) => e.dataset.on === key.on)?.focus();
}

VIEW[KIND] = (_t, h) => {
  if (host !== h) h.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.target as HTMLElement).dataset?.action === "workflow:request") ask(); });
  host = h;
  draw();
  if (desktop()) void workflow.refresh();
};

export const openWorkflow = (): void => B.openTab(t("tab"));
services.workflow = { open: openWorkflow };
onProposal((p) => { openWorkflow(); void workflow.propose(p); });

const change = (f: (w: Workflow) => Workflow): void => {
  const file = workflow.state().draft;
  if (file) workflow.edit({ ...file, workflows: file.workflows.map((w) => (w.id === workflow.state().at ? f(w) : w)) });
};
const field = (to: (v: string) => Partial<Step>) => ({ change: (c: { on: string; el: Element }) => change((w) => patchStep(w, c.on, to((c.el as HTMLInputElement).value))) });
const num = (v: string): number | undefined => (v.trim() && Number.isInteger(Number(v)) ? Number(v) : undefined);

registerActions({
  "workflow:choose": { click: (c) => workflow.choose(c.on) },
  "workflow:ask": { click: ask },
  "workflow:request": { input: (c) => { request = (c.el as HTMLInputElement).value; } },
  "workflow:accept": { click: () => { void workflow.accept(); } },
  "workflow:discard": { click: () => workflow.discard() },
  "workflow:save": { click: () => { void workflow.save(false); } },
  "workflow:activate": { click: () => { void workflow.save(true); } },
  "workflow:off": { click: () => { void workflow.save(false); } },
  "workflow:revert": { click: () => workflow.revert() },
  "workflow:usual": { click: () => { const s = workflow.state(); if (s.draft && s.at) workflow.edit({ ...s.draft, default: s.at }); } },
  "workflow:kind": { change: (c) => { const s = workflow.state(); if (s.draft && s.at) workflow.edit(setKind(s.draft, s.at, c.on, (c.el as HTMLInputElement).checked)); } },
  "workflow:title": field((title) => ({ title })),
  "workflow:note": field((note) => ({ note })),
  "workflow:count": field((v) => ({ count: num(v) })),
  "workflow:returns": field((v) => ({ returns: num(v) })),
  "workflow:add": { change: (c) => { const k = STEP_KINDS.find((x) => x === (c.el as HTMLSelectElement).value); if (k) change((w) => addAfter(w, c.on, k, t(`s_${k}`))); } },
  "workflow:remove": { click: (c) => change((w) => removeStep(w, c.on)) },
});
