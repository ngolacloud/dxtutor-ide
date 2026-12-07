/* ═════════ feature `worktrees` — raiz de composição ═════════
   Worktrees prontas a usar (fase 5a da UI de agentes): «Worktrees: Configure Setup…» na paleta abre o editor do
   que cada worktree nova do repositório aberto recebe da árvore principal (ligações e cópias). As worktrees do
   Co-Dev (Multi Co-Dev fase 3) e as dos agentes externos lêem-no no backend quando planeiam uma worktree. Só na app
   desktop com uma pasta aberta.

   Fase 5b: o cartão das worktrees a serem criadas (`#wt-progress`, os passos do evento `worktree://progress`, com
   «Tentar outra vez»/«Cancelar» quando uma falha), o escolhedor «a partir de» e a lista do setup para o diálogo de
   aprovação — registados em `services.worktrees` para o Co-Dev e os agentes externos, que avaliam antes.

   Fase 10b: «Worktrees: Manage Worktrees…» abre o `#wt-res` com cada worktree do repositório (a principal, as do
   Co-Dev, as dos agentes, outras): tamanho, alterações, última actividade, processos, e «Adormecer…»/«Remover…»
   pelo diálogo de aprovação partilhado. */
import { translator } from "../../app/i18n";
import { requestApproval } from "../../app/approval";
import { registerActions } from "../../app/actions";
import { services } from "../../app/services";
import { toast } from "../../core";
import { makeWorktreeSetup } from "./application/setup-service";
import { makeCreations } from "./application/creations";
import { fromOf, type BaseRef } from "./domain/bases";
import { planList, type PlanSetup } from "./domain/plan-list";
import { parseProgress } from "./domain/progress";
import { onProgress, tauriBases, tauriResources, tauriSetup } from "./infrastructure/tauri";
import { makeResources, type Done } from "./application/resources-service";
import { RESOURCES_MESSAGES } from "./application/resources-messages";
import { renderResources, resourcesHost } from "./ui/resources-view";
import { paletteCommand, pick, workspacePort } from "./infrastructure/legacy-bridge";
import { renderSetup, setupHost } from "./ui/view";
import { creationsHost, renderCreations } from "./ui/progress-view";
import { WORKTREES_MESSAGES, type WorktreesKey } from "./ui/messages";

const t = translator(WORKTREES_MESSAGES);

export const worktreeSetup = makeWorktreeSetup({ backend: tauriSetup(), workspace: workspacePort });

const close = (): void => {
  const o = document.getElementById("wt-setup");
  if (o) {
    o.classList.remove("show");
    o.innerHTML = "";
  }
};

/** Abre o editor do setup do repositório aberto. */
export async function openSetup(): Promise<boolean> {
  if (!worktreeSetup.available()) {
    toast(t("needFolder"));
    return false;
  }
  const r = await worktreeSetup.load();
  if (!r.ok) {
    toast(t("loadFailed", { error: r.error }));
    return false;
  }
  const o = setupHost(close);
  o.innerHTML = renderSetup(r.state, t);
  o.classList.add("show");
  (document.getElementById("wt-link") as HTMLTextAreaElement | null)?.focus();
  return true;
}

async function save(): Promise<void> {
  const link = (document.getElementById("wt-link") as HTMLTextAreaElement | null)?.value ?? "";
  const copy = (document.getElementById("wt-copy") as HTMLTextAreaElement | null)?.value ?? "";
  const r = await worktreeSetup.save(link, copy);
  const o = document.getElementById("wt-setup");
  if (!o) return;
  if (!r.ok) {
    const err = document.getElementById("wt-err");
    if (err) err.textContent = r.error;
    return;
  }
  o.innerHTML = renderSetup(r.state, t);
  toast(t("saved"));
}

/* ───── fase 5b: as worktrees a serem criadas ───── */
export const creations = makeCreations({ later: (ms, f) => void setTimeout(f, ms) });
creations.onChange(() => {
  const list = creations.list();
  if (!list.length && !document.getElementById("wt-progress")) return;
  creationsHost().innerHTML = renderCreations(list, t);
});
onProgress((p) => {
  const e = parseProgress(p);
  if (e) creations.event(e);
});

const bases = tauriBases();
const FROM: Record<BaseRef["kind"], [WorktreesKey, WorktreesKey]> = {
  head: ["fromHead", "fromHeadD"], branch: ["fromBranch", "fromBranchD"], remote: ["fromRemote", "fromRemoteD"], tag: ["fromTag", "fromTagD"],
};

/** De onde começa o ramo novo de uma worktree do repositório de `root`: `{from: null}` = o ramo actual (também quando
 *  não há outro por onde escolher), `null` = a pessoa fechou sem escolher. */
export async function chooseFrom(root: string): Promise<{ from: string | null } | null> {
  const list = await bases(root).catch((): BaseRef[] => []);
  if (list.length < 2) return { from: null };
  const chosen = await pick(
    t("pickFrom"),
    list.map((b, i) => ({ id: String(i), label: t(FROM[b.kind][0], { ref: b.ref }), detail: t(FROM[b.kind][1]) })),
  );
  return chosen === null ? null : { from: fromOf(list[Number(chosen)]) };
}

/** O que o diálogo de aprovação mostra antes do comando de uma worktree nova (a forma do `ApprovalRequest.list`). */
export function approvalList(p: PlanSetup): { heading: string; items: string[]; note?: string } | undefined {
  const l = planList(p);
  if (!l) return undefined;
  const tr = (x: { key: string; params?: Record<string, string> }): string => {
    const params = { ...(x.params ?? {}) };
    if (params.why) params.why = t(params.why as WorktreesKey);
    return t(x.key as WorktreesKey, params);
  };
  return { heading: tr(l.heading), items: l.items.map(tr), note: l.note.map(tr).join("\n") || undefined };
}

services.worktrees = {
  chooseFrom,
  approvalList,
  begin: (owner, key, title, project) => creations.begin(owner, key, title, project),
  fail: (owner, key, error, project) => creations.fail(owner, key, error, project),
  finish: (owner, key, project) => creations.finish(owner, key, project),
  // fase 6: as criações que falharam e esperam pela pessoa (a caixa «Precisa de ti»)
  failures: () => creations.list().filter((c) => c.status === "failed").map((c) => ({ id: c.id, title: c.title, error: c.error ?? "", attempt: c.attempt })),
  retry: (id) => creations.retry(id),
  cancel: (id) => creations.cancel(id),
  onChange: (f) => creations.onChange(f),
};

/* ───── fase 10b: a vista dos recursos ───── */
const tr = translator(RESOURCES_MESSAGES);
export const resources = makeResources({
  backend: tauriResources(),
  workspace: workspacePort,
  human: { approve: (req) => requestApproval(req) },
  copy: tr,
});
let resError = "";

const resOpen = (): boolean => document.getElementById("wt-res")?.classList.contains("show") === true;
function drawResources(): void {
  const o = document.getElementById("wt-res");
  if (!o || !resOpen()) return;
  const open = new Set([...o.querySelectorAll(".wt-res-item")].filter((i) => i.querySelector("details[open]")).map((i) => i.getAttribute("data-path")));
  o.innerHTML = renderResources(resources.last(), tr, Date.now(), resError);
  for (const i of o.querySelectorAll(".wt-res-item")) if (open.has(i.getAttribute("data-path"))) i.querySelector("details")?.setAttribute("open", "");
}
async function reloadResources(): Promise<void> {
  const r = await resources.refresh();
  resError = r.ok ? "" : tr("loadFailed", { error: r.error });
  drawResources();
}
const closeResources = (): void => {
  const o = document.getElementById("wt-res");
  if (o) {
    o.classList.remove("show");
    o.innerHTML = "";
  }
};

/** Abre a vista das worktrees do repositório aberto (no browser, ou sem pasta, só o diz). */
export async function openResources(): Promise<boolean> {
  if (!resources.available()) {
    toast(tr("desktopOnly"));
    return false;
  }
  if (!resources.root()) {
    toast(tr("needFolder"));
    return false;
  }
  resError = "";
  resources.forget();
  const o = resourcesHost(closeResources);
  o.classList.add("show");
  o.innerHTML = renderResources(null, tr, Date.now());
  await reloadResources();
  return true;
}

function reportRes(r: Done): void {
  if (r.ok) {
    resError = "";
    toast(r.message);
  } else if (!r.cancelled) {
    resError = tr("failed", { error: r.error });
  }
  drawResources();
}

registerActions({
  "worktrees:res-refresh": { click: () => void reloadResources() },
  "worktrees:res-close": { click: () => closeResources() },
  "worktrees:res-remove": { click: (c) => void resources.remove(c.on).then(reportRes) },
  "worktrees:res-sleep": { click: (c) => void resources.sleep(c.on).then(reportRes) },
});

registerActions({
  "worktrees:save": { click: () => void save() },
  "worktrees:close": { click: () => close() },
  "worktrees:retry": { click: (c) => creations.retry(c.on) },
  "worktrees:cancel": { click: (c) => creations.cancel(c.on) },
  "worktrees:dismiss": { click: (c) => creations.dismiss(c.on) },
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.getElementById("wt-setup")?.classList.contains("show")) close();
  if (e.key === "Escape" && resOpen() && !document.getElementById("approval")) closeResources();
});

paletteCommand(t("cmd"), "", () => void openSetup());
paletteCommand(tr("cmd"), "", () => void openResources());
